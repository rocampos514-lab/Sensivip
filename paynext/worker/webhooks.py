"""Envío de webhooks firmados a los servidores de los comercios.

Reglas: solo https, sin redirecciones, 10 segundos de espera y nunca hacia direcciones privadas o internas
(la conexión se fija a la IP ya verificada para que un cambio de DNS no la desvíe).
"""
from __future__ import annotations

import hashlib
import hmac
import http.client
import ipaddress
import logging
import socket
import ssl
import time
from urllib.parse import urlsplit

log = logging.getLogger("paynext.webhooks")

TIMEOUT = 10


class Blocked(Exception):
    pass


def sign(secret: str, body: bytes) -> str:
    return hmac.new(secret.encode(), body, hashlib.sha256).hexdigest()


def resolve_public(host: str, port: int, resolver=socket.getaddrinfo) -> str:
    """Devuelve una IP pública del destino o lanza Blocked."""
    try:
        infos = resolver(host, port, type=socket.SOCK_STREAM)
    except socket.gaierror:
        raise Blocked("el dominio no se resuelve") from None
    ips = []
    for info in infos:
        ip = ipaddress.ip_address(info[4][0])
        if not ip.is_global or ip.is_multicast:
            raise Blocked("el destino apunta a una dirección interna")
        ips.append(str(ip))
    if not ips:
        raise Blocked("el dominio no se resuelve")
    return ips[0]


class _Pinned(http.client.HTTPSConnection):
    def __init__(self, host: str, ip: str, port: int, timeout: int):
        super().__init__(host, port, timeout=timeout, context=ssl.create_default_context())
        self._ip = ip

    def connect(self):
        sock = socket.create_connection((self._ip, self.port), self.timeout)
        self.sock = self._context.wrap_socket(sock, server_hostname=self.host)


def send(url: str, secret: str, body: str, event_id: str = "") -> tuple[int, int, str | None]:
    """Devuelve (código HTTP o 0, milisegundos, error)."""
    started = time.monotonic()
    ms = lambda: int((time.monotonic() - started) * 1000)  # noqa: E731
    parts = urlsplit(url)
    if parts.scheme != "https" or not parts.hostname:
        return 0, ms(), "la URL debe usar https"
    port = parts.port or 443
    try:
        ip = resolve_public(parts.hostname, port)
    except Blocked as e:
        return 0, ms(), str(e)
    raw = body.encode()
    path = (parts.path or "/") + (("?" + parts.query) if parts.query else "")
    conn = _Pinned(parts.hostname, ip, port, TIMEOUT)
    try:
        conn.request("POST", path, raw, {
            "Content-Type": "application/json",
            "User-Agent": "Paynext-Webhook/1.0",
            "Paynext-Signature": sign(secret, raw),
            "Paynext-Event-Id": event_id,
        })
        resp = conn.getresponse()
        resp.read(2048)
        return resp.status, ms(), None if 200 <= resp.status < 300 else f"respondió {resp.status}"
    except (OSError, http.client.HTTPException, ssl.SSLError) as e:
        return 0, ms(), type(e).__name__
    finally:
        conn.close()


def flush(store, sender=send) -> int:
    """Envía los webhooks vencidos y reporta cada resultado. Devuelve cuántos se entregaron."""
    delivered = 0
    for d in store.pending_webhooks():
        status, ms, err = sender(d["url"], d["secret"], d["body"], "evt_" + d["id"].replace("-", ""))
        store.webhook_done(d["id"], status, ms, err)
        if 200 <= status < 300:
            delivered += 1
        else:
            log.info("webhook %s sin entregar (intento %s): %s", d["id"], d["attempts"] + 1, err)
    return delivered
