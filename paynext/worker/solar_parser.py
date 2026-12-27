"""Lector de avisos de «Transferencia Recibida» de Solar Banco.

Solo se acepta un correo si:
  1. el remitente es exactamente bancaweb@notificaciones.solar.com.py,
  2. Gmail (primer Authentication-Results, el de mx.google.com) certifica DKIM y DMARC
     del dominio notificaciones.solar.com.py,
  3. la primera línea del texto es «Transferencia Recibida» (la de «Enviada» tiene el mismo formato),
  4. el monto está en guaraníes y el número de operación tiene entre 6 y 20 dígitos.

Se lee solo la parte text/plain. Nada de HTML.
"""
from __future__ import annotations

import re
import unicodedata
from dataclasses import dataclass
from datetime import datetime, timezone
from decimal import Decimal, InvalidOperation
from email import message_from_bytes, policy
from email.utils import parseaddr, parsedate_to_datetime
from typing import Optional

SENDER = "bancaweb@notificaciones.solar.com.py"
SENDER_DOMAIN = "notificaciones.solar.com.py"

LABELS = {
    "de": "payer_name",
    "cuenta debito": "payer_account",
    "entidad": "entity",
    "monto": "amount",
    "mensaje": "message",
    "cuenta credito": "credit_account",
    "nro. de operacion": "operation",
    "fecha y hora": "date_text",
}
_LINE = re.compile(r"^\s*([^:]{1,40}):\s*(.*?)\s*$")
_AMOUNT = re.compile(r"^(?:GS|Gs)\.?\s*(\d{1,3}(?:\.\d{3})*|\d+),(\d{2})$")


def _fold(text: str) -> str:
    return "".join(c for c in unicodedata.normalize("NFD", text) if unicodedata.category(c) != "Mn").lower().strip()


@dataclass(frozen=True)
class Notice:
    operation: str
    payer_name: str
    payer_account: str
    entity: str
    amount: Decimal
    credit_account: str
    received_at: datetime
    message_id: str


@dataclass(frozen=True)
class ParseResult:
    notice: Optional[Notice]
    reason: str = ""  # motivo del descarte, sin datos personales


def _sender_authenticated(msg) -> Optional[str]:
    """Devuelve un motivo si el correo no está autenticado por Gmail; None si está bien."""
    name, addr = parseaddr(msg.get("From", ""))
    if addr.lower() != SENDER:
        return "remitente distinto"
    results = msg.get_all("Authentication-Results") or []
    if not results:
        return "sin Authentication-Results"
    # El encabezado más reciente (el primero) es el que agrega el receptor, Gmail. Los demás pueden venir de terceros.
    top = " ".join(str(results[0]).split()).lower()
    if not top.startswith("mx.google.com;"):
        return "Authentication-Results no es de Gmail"
    if not re.search(r"dkim=pass[^;]*header\.i=@?" + re.escape(SENDER_DOMAIN), top) and not re.search(r"dkim=pass[^;]*header\.d=" + re.escape(SENDER_DOMAIN), top):
        return "DKIM no verificado"
    if "dmarc=pass" not in top:
        return "DMARC no verificado"
    return None


def _plain_text(msg) -> Optional[str]:
    part = msg.get_body(preferencelist=("plain",))
    if part is None or part.get_content_type() != "text/plain":
        return None
    try:
        return part.get_content()
    except Exception:
        return None


def parse_amount(text: str) -> Optional[Decimal]:
    m = _AMOUNT.match(text.strip())
    if not m:
        return None
    try:
        value = Decimal(m.group(1).replace(".", "") + "." + m.group(2))
    except InvalidOperation:
        return None
    return value if value > 0 else None


def parse(raw: bytes) -> ParseResult:
    msg = message_from_bytes(raw, policy=policy.default)
    problem = _sender_authenticated(msg)
    if problem:
        return ParseResult(None, problem)
    body = _plain_text(msg)
    if not body:
        return ParseResult(None, "sin texto plano")
    lines = [ln for ln in body.replace("\r", "").split("\n")]
    first = next((ln for ln in lines if ln.strip()), "")
    if _fold(first).rstrip(". ") != "transferencia recibida":
        return ParseResult(None, "no es una transferencia recibida")

    data: dict[str, str] = {}
    for ln in lines:
        m = _LINE.match(ln)
        if not m:
            continue
        key = LABELS.get(_fold(m.group(1)))
        if key and key not in data:
            data[key] = m.group(2)
    for needed in ("payer_name", "payer_account", "entity", "amount", "credit_account", "operation"):
        if not data.get(needed):
            return ParseResult(None, "falta el campo " + needed)

    amount = parse_amount(data["amount"])
    if amount is None:
        return ParseResult(None, "monto inválido o no está en guaraníes")
    operation = re.sub(r"\s+", "", data["operation"])
    if not re.fullmatch(r"\d{6,20}", operation):
        return ParseResult(None, "número de operación inválido")
    try:
        received = parsedate_to_datetime(msg["Date"])
        if received.tzinfo is None:
            received = received.replace(tzinfo=timezone.utc)
    except Exception:
        return ParseResult(None, "fecha ilegible")

    return ParseResult(Notice(
        operation=operation,
        payer_name=" ".join(data["payer_name"].split()),
        payer_account=re.sub(r"\D", "", data["payer_account"]),
        entity=" ".join(data["entity"].split()),
        amount=amount,
        credit_account=re.sub(r"\D", "", data["credit_account"]),
        received_at=received.astimezone(timezone.utc),
        message_id=(msg.get("Message-ID") or "").strip().strip("<>"),
    ))
