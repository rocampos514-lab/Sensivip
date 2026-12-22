"""Envío de avisos a Telegram. El token del bot vive solo en el entorno del worker."""
from __future__ import annotations

import json
import logging
import urllib.error
import urllib.request

log = logging.getLogger("paynext.notifier")


class TelegramError(Exception):
    pass


def send_message(token: str, chat_id: str, text: str, timeout: int = 15) -> None:
    req = urllib.request.Request(
        f"https://api.telegram.org/bot{token}/sendMessage", method="POST",
        data=json.dumps({"chat_id": chat_id, "text": text[:3500], "disable_web_page_preview": True}).encode(),
        headers={"Content-Type": "application/json"})
    try:
        urllib.request.urlopen(req, timeout=timeout).read()
    except urllib.error.HTTPError as e:
        try:
            desc = json.loads(e.read()).get("description", "")
        except Exception:
            desc = ""
        raise TelegramError(f"{e.code} {desc}"[:180]) from None
    except urllib.error.URLError as e:
        raise TelegramError(str(e.reason)[:180]) from None


def flush(store, token: str, sender=send_message) -> int:
    """Envía los avisos pendientes. Devuelve cuántos salieron."""
    sent = 0
    for n in store.pending_notifications():
        try:
            sender(token, n["chat_id"], n["body"])
            store.notification_done(n["id"], True)
            sent += 1
        except TelegramError as e:
            log.warning("aviso %s no enviado: %s", n["id"], e)
            store.notification_done(n["id"], False, str(e))
    return sent


def answer_commands(token: str, offset: int, sender=send_message, fetch=None) -> int:
    """Responde /start y /id con el chat ID, para que cada usuario sepa qué número cargar. Devuelve el nuevo offset."""
    try:
        if fetch is None:
            req = urllib.request.Request(f"https://api.telegram.org/bot{token}/getUpdates?timeout=0&limit=20&offset={offset}")
            updates = json.loads(urllib.request.urlopen(req, timeout=15).read()).get("result", [])
        else:
            updates = fetch(offset)
    except (urllib.error.URLError, ValueError):
        return offset
    for u in updates:
        offset = max(offset, u["update_id"] + 1)
        msg = u.get("message") or {}
        text = (msg.get("text") or "").strip().lower()
        chat = (msg.get("chat") or {}).get("id")
        if chat is None or not (text.startswith("/start") or text.startswith("/id")):
            continue
        try:
            sender(token, str(chat), f"Tu chat ID es {chat}\n\nPegalo en Paynext, en Notificaciones, y guardá para empezar a recibir tus avisos.")
        except TelegramError as e:
            log.warning("no se pudo responder a %s: %s", chat, e)
    return offset
