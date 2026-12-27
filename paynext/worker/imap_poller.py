"""Lee los avisos de Solar de un buzón de Gmail y los entrega al motor de órdenes.

Solo lectura: BODY.PEEK no marca nada como leído y la carpeta se abre en modo solo lectura.
El cursor (UIDVALIDITY + último UID) vive en la base, así que un reinicio no repite ni pierde avisos;
aun si repitiera, el número de operación es único y el motor ignora los duplicados.
"""
from __future__ import annotations

import imaplib
import logging
import re
from datetime import datetime, timedelta, timezone
from typing import Callable

import solar_parser

log = logging.getLogger("paynext.poller")
SENDER = solar_parser.SENDER
BACKFILL_DAYS = 1
FIRST_RUN_WINDOW = timedelta(hours=2)  # en la primera lectura solo se toman avisos recientes
MAX_PER_CYCLE = 200


class AuthFailed(Exception):
    pass


def open_gmail(address: str, password: str) -> imaplib.IMAP4_SSL:
    conn = imaplib.IMAP4_SSL("imap.gmail.com", 993, timeout=30)
    try:
        conn.login(address, password)
    except imaplib.IMAP4.error as e:
        try:
            conn.logout()
        except Exception:
            pass
        raise AuthFailed(str(e)) from None
    return conn


def _uids(data) -> list[int]:
    if not data or not data[0]:
        return []
    return sorted(int(x) for x in data[0].split())


def _uidnext_and_validity(conn) -> tuple[int, int]:
    status, data = conn.status("INBOX", "(UIDNEXT UIDVALIDITY)")
    text = data[0].decode() if data and data[0] else ""
    nxt = re.search(r"UIDNEXT (\d+)", text)
    val = re.search(r"UIDVALIDITY (\d+)", text)
    return (int(nxt.group(1)) if nxt else 1, int(val.group(1)) if val else 0)


def poll_once(conn, store, merchant_id: str, now: Callable[[], datetime] = lambda: datetime.now(timezone.utc)) -> dict:
    """Un ciclo de lectura. Devuelve un resumen sin datos personales."""
    status, _ = conn.select("INBOX", readonly=True)
    if status != "OK":
        raise RuntimeError("no se pudo abrir INBOX")
    uidnext, validity = _uidnext_and_validity(conn)
    cursor = store.get_cursor(merchant_id)
    if cursor and int(cursor["uidvalidity"]) != validity:
        log.warning("UIDVALIDITY cambió para %s; se vuelve a leer la ventana reciente", merchant_id)
        cursor = None

    if cursor is None:
        since = (now() - timedelta(days=BACKFILL_DAYS)).strftime("%d-%b-%Y")
        status, data = conn.uid("SEARCH", None, "FROM", SENDER, "SINCE", since)
        last = 0
    else:
        last = int(cursor["last_uid"])
        status, data = conn.uid("SEARCH", None, "FROM", SENDER, "UID", f"{last + 1}:*")
    if status != "OK":
        raise RuntimeError("falló la búsqueda")
    uids = [u for u in _uids(data) if u > last][:MAX_PER_CYCLE]

    summary = {"seen": len(uids), "verified": 0, "review": 0, "pending": 0, "duplicate": 0, "ambiguous": 0, "discarded": 0}
    highest = last
    for uid in uids:
        status, msg = conn.uid("FETCH", str(uid), "(BODY.PEEK[])")
        if status != "OK" or not msg or not isinstance(msg[0], tuple):
            raise RuntimeError("falló la descarga de un mensaje")
        parsed = solar_parser.parse(msg[0][1])
        if parsed.notice is not None and cursor is None and parsed.notice.received_at < now() - FIRST_RUN_WINDOW:
            # Un comercio nuevo no tiene órdenes anteriores a su conexión: el historial no se importa.
            summary["skipped_old"] = summary.get("skipped_old", 0) + 1
        elif parsed.notice is None:
            summary["discarded"] += 1
            log.info("uid %s descartado: %s", uid, parsed.reason)
        else:
            result = store.ingest(merchant_id, parsed.notice)
            summary[result if result in summary else "pending"] += 1
            log.info("uid %s: %s", uid, result)
        highest = max(highest, uid)  # el cursor avanza solo después de entregar el aviso

    new_last = max(highest, uidnext - 1) if cursor is None else highest
    if cursor is None or new_last != last:
        store.save_cursor(merchant_id, validity, new_last)
    return summary
