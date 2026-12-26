"""Worker de Paynext: un hilo por buzón de comercio activo."""
from __future__ import annotations

import logging
import os
import signal
import threading
import time

import imap_poller
import notifier
import webhooks
from supabase_store import Store, StoreError

log = logging.getLogger("paynext.worker")
POLL_SECONDS = float(os.environ.get("POLL_SECONDS", "6"))
REFRESH_SECONDS = 30
RECONNECT_SECONDS = 25 * 60


class MailboxThread(threading.Thread):
    def __init__(self, store: Store, merchant_id: str, version: str):
        super().__init__(daemon=True, name="mbx-" + merchant_id[:8])
        self.store, self.merchant_id, self.version = store, merchant_id, version
        self.stop_event = threading.Event()
        self.failed = False

    def run(self):
        backoff = 5
        while not self.stop_event.is_set():
            conn = None
            try:
                secret = self.store.read_gmail_secret(self.merchant_id)
                conn = imap_poller.open_gmail(secret["user"], secret["password"])
                started = time.monotonic()
                backoff = 5
                while not self.stop_event.is_set() and time.monotonic() - started < RECONNECT_SECONDS:
                    imap_poller.poll_once(conn, self.store, self.merchant_id)
                    self.stop_event.wait(POLL_SECONDS)
            except imap_poller.AuthFailed:
                log.error("Google rechazó la clave de %s", self.merchant_id)
                self.failed = True
                self._safe(lambda: self.store.mark_credential(self.merchant_id, "failed", "Google rechazó la contraseña de aplicación. Pedile al comercio que cree una nueva."))
                return  # el administrador de hilos lo reinicia cuando el comercio cambia la clave
            except Exception as e:  # red, Gmail o Supabase: reintentar con espera creciente
                log.warning("buzón %s: %s", self.merchant_id, type(e).__name__)
                self._safe(lambda: self.store.save_error(self.merchant_id, type(e).__name__))
                self.stop_event.wait(backoff)
                backoff = min(backoff * 2, 300)
            finally:
                if conn is not None:
                    try:
                        conn.logout()
                    except Exception:
                        pass

    @staticmethod
    def _safe(fn):
        try:
            fn()
        except Exception:
            pass


def notify_loop(store: Store, token: str, done: threading.Event):
    """Revisa la cola de avisos cada pocos segundos, aparte de los buzones."""
    last_purge = 0.0
    offset = 0
    while not done.is_set():
        try:
            offset = notifier.answer_commands(token, offset)
            notifier.flush(store, token)
            if time.monotonic() - last_purge > 86400:
                store.purge_notifications()
                last_purge = time.monotonic()
        except StoreError as e:
            log.warning("avisos: %s", e)
        except Exception:  # el hilo no puede morir: sin él no sale ningún aviso
            log.exception("avisos: error inesperado")
        done.wait(4)


def webhook_loop(store: Store, done: threading.Event):
    """Entrega los webhooks de los comercios (con reintentos que decide la base)."""
    while not done.is_set():
        try:
            webhooks.flush(store)
        except StoreError as e:
            log.warning("webhooks: %s", e)
        except Exception:
            log.exception("webhooks: error inesperado")
        done.wait(3)


def main():
    logging.basicConfig(level=os.environ.get("LOG_LEVEL", "INFO"), format="%(asctime)s %(name)s %(levelname)s %(message)s")
    store = Store(os.environ["SUPABASE_URL"], os.environ["SUPABASE_SERVICE_ROLE_KEY"])
    threads: dict[str, MailboxThread] = {}
    done = threading.Event()
    signal.signal(signal.SIGTERM, lambda *_: done.set())
    signal.signal(signal.SIGINT, lambda *_: done.set())
    threading.Thread(target=webhook_loop, args=(store, done), daemon=True, name="webhooks").start()
    token = os.environ.get("TELEGRAM_BOT_TOKEN", "").strip()
    if token:
        threading.Thread(target=notify_loop, args=(store, token, done), daemon=True, name="notifier").start()
    else:
        log.info("TELEGRAM_BOT_TOKEN no está definido: los avisos por Telegram quedan sin enviar")
    last_expire = 0.0
    last_purge = -3600.0
    while not done.is_set():
        try:
            rows = store.list_mailboxes()
            # La versión cambia solo cuando el comercio guarda una clave nueva. Un buzón cuya clave
            # fue rechazada no se reintenta hasta entonces.
            wanted = {r["merchant_id"]: r["updated_at"] for r in rows}
            for mid, t in list(threads.items()):
                if mid not in wanted or t.version != wanted[mid]:
                    t.stop_event.set()
                    threads.pop(mid)
            for mid, version in wanted.items():
                t = threads.get(mid)
                if t is not None and not t.is_alive() and not t.failed:
                    threads.pop(mid)
                    t = None
                if t is None:
                    t = MailboxThread(store, mid, version)
                    threads[mid] = t
                    t.start()
            if time.monotonic() - last_expire > 60:
                store.expire_orders()
                last_expire = time.monotonic()
            if time.monotonic() - last_purge > 3600:
                n = store.purge_receipts()
                last_purge = time.monotonic()
                if n:
                    log.info("comprobantes vencidos eliminados: %d", n)
        except StoreError as e:
            log.warning("no se pudo actualizar la lista de buzones: %s", e)
        done.wait(REFRESH_SECONDS)
    for t in threads.values():
        t.stop_event.set()


if __name__ == "__main__":
    main()
