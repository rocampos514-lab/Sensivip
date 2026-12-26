"""Envío de avisos a Telegram. El token del bot vive solo en el entorno del worker."""
from __future__ import annotations

import http.client
import json
import logging
import urllib.error
import urllib.request
import uuid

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
    except (OSError, http.client.HTTPException) as e:  # corte o espera agotada al leer la respuesta
        raise TelegramError(type(e).__name__) from None


def send_photo(token: str, chat_id: str, image: bytes, caption: str, timeout: int = 30) -> None:
    boundary = uuid.uuid4().hex
    body = b""
    for name, value in (("chat_id", chat_id), ("caption", caption[:1024])):
        body += f'--{boundary}\r\nContent-Disposition: form-data; name="{name}"\r\n\r\n{value}\r\n'.encode()
    body += (f'--{boundary}\r\nContent-Disposition: form-data; name="photo"; filename="comprobante.jpg"\r\n'
             "Content-Type: image/jpeg\r\n\r\n").encode() + image + f"\r\n--{boundary}--\r\n".encode()
    req = urllib.request.Request(f"https://api.telegram.org/bot{token}/sendPhoto", method="POST", data=body,
                                 headers={"Content-Type": f"multipart/form-data; boundary={boundary}"})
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
    except (OSError, http.client.HTTPException) as e:  # corte o espera agotada al leer la respuesta
        raise TelegramError(type(e).__name__) from None


def flush(store, token: str, sender=send_message, photo_sender=send_photo) -> int:
    """Envía los avisos pendientes. Devuelve cuántos salieron."""
    sent = 0
    for n in store.pending_notifications():
        try:
            # Si la imagen ya no está disponible, el aviso sale igual como texto.
            image = store.download_receipt(n["photo_path"]) if n.get("photo_path") else None
            if image:
                photo_sender(token, n["chat_id"], image, n["body"])
            else:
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
    except (OSError, http.client.HTTPException, ValueError):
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
