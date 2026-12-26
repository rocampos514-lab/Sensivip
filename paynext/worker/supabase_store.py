"""Acceso del worker a Supabase por REST con la clave de servicio (solo en el VPS, nunca en el repositorio)."""
from __future__ import annotations

import http.client
import json
from datetime import datetime, timezone
import urllib.error
import urllib.parse
import urllib.request
from typing import Any, Optional


class StoreError(Exception):
    pass


def _now() -> str:
    return datetime.now(timezone.utc).isoformat()


class Store:
    def __init__(self, url: str, service_key: str, timeout: int = 20):
        self.base = url.rstrip("/") + "/rest/v1"
        self.key = service_key
        self.timeout = timeout

    def _call(self, method: str, path: str, body: Any = None, prefer: Optional[str] = None) -> Any:
        headers = {"apikey": self.key, "Authorization": "Bearer " + self.key, "Content-Type": "application/json"}
        if prefer:
            headers["Prefer"] = prefer
        data = json.dumps(body).encode() if body is not None else None
        req = urllib.request.Request(self.base + path, data=data, method=method, headers=headers)
        try:
            with urllib.request.urlopen(req, timeout=self.timeout) as resp:
                raw = resp.read()
                return json.loads(raw) if raw else None
        except urllib.error.HTTPError as e:
            raise StoreError(f"{method} {path.split('?')[0]} -> {e.code}") from None
        except urllib.error.URLError as e:
            raise StoreError(f"{method} {path.split('?')[0]} -> {e.reason}") from None
        except (OSError, http.client.HTTPException, ValueError) as e:
            raise StoreError(f"{method} {path.split('?')[0]} -> {type(e).__name__}") from None

    def list_mailboxes(self) -> list[dict]:
        """Comercios activos con su Gmail conectado y no marcado como fallido."""
        q = ("/merchant_credentials?kind=eq.gmail&select=merchant_id,hint,status,updated_at,merchants!inner(account_status)"
             "&merchants.account_status=eq.active")
        return self._call("GET", q) or []

    def read_gmail_secret(self, merchant_id: str) -> dict:
        secret = self._call("POST", "/rpc/read_merchant_credential", {"p_merchant": merchant_id, "p_kind": "gmail"})
        if not secret:
            raise StoreError("sin credencial")
        return json.loads(secret)

    def get_cursor(self, merchant_id: str) -> Optional[dict]:
        rows = self._call("GET", "/mailbox_cursors?merchant_id=eq." + urllib.parse.quote(merchant_id) + "&select=uidvalidity,last_uid")
        return rows[0] if rows else None

    def save_cursor(self, merchant_id: str, uidvalidity: int, last_uid: int) -> None:
        self._call("POST", "/mailbox_cursors?on_conflict=merchant_id",
                   {"merchant_id": merchant_id, "uidvalidity": uidvalidity, "last_uid": last_uid, "last_ok_at": _now(), "last_error": ""},
                   prefer="resolution=merge-duplicates,return=minimal")

    def save_error(self, merchant_id: str, message: str) -> None:
        self._call("PATCH", "/mailbox_cursors?merchant_id=eq." + urllib.parse.quote(merchant_id), {"last_error": message[:300]}, prefer="return=minimal")

    def mark_credential(self, merchant_id: str, status: str, detail: str) -> None:
        self._call("PATCH", "/merchant_credentials?kind=eq.gmail&merchant_id=eq." + urllib.parse.quote(merchant_id),
                   {"status": status, "status_detail": detail[:300], "checked_at": _now()}, prefer="return=minimal")

    def ingest(self, merchant_id: str, n) -> str:
        res = self._call("POST", "/rpc/engine_ingest_notice", {
            "p_merchant": merchant_id, "p_operation": n.operation, "p_message_id": n.message_id,
            "p_received_at": n.received_at.isoformat(), "p_payer_name": n.payer_name, "p_payer_account": n.payer_account,
            "p_entity": n.entity, "p_amount": str(n.amount), "p_credit_account": n.credit_account})
        return (res or {}).get("result", "")

    def purge_receipts(self, days: int = 30) -> int:
        """Borra del almacenamiento los comprobantes con más de `days` días y limpia las órdenes."""
        rows = self._call("POST", "/rpc/engine_receipts_expired", {"p_days": days}) or []
        cleared = []
        for r in rows:
            path = urllib.parse.quote(r["path"], safe="/")
            req = urllib.request.Request(
                self.base.replace("/rest/v1", "") + "/storage/v1/object/receipts/" + path, method="DELETE",
                headers={"apikey": self.key, "Authorization": "Bearer " + self.key})
            try:
                urllib.request.urlopen(req, timeout=self.timeout).read()
                cleared.append(r["order_id"])
            except urllib.error.HTTPError as e:
                if e.code == 404:  # ya no estaba: igual se limpia la orden
                    cleared.append(r["order_id"])
            except urllib.error.URLError:
                pass
        if cleared:
            self._call("POST", "/rpc/engine_receipts_cleared", {"p_ids": cleared})
        return len(cleared)

    def download_receipt(self, path: str) -> Optional[bytes]:
        req = urllib.request.Request(
            self.base.replace("/rest/v1", "") + "/storage/v1/object/receipts/" + urllib.parse.quote(path, safe="/"),
            headers={"apikey": self.key, "Authorization": "Bearer " + self.key})
        try:
            with urllib.request.urlopen(req, timeout=self.timeout) as resp:
                return resp.read()
        except (OSError, http.client.HTTPException):
            return None

    def expire_orders(self) -> int:
        return self._call("POST", "/rpc/engine_expire_orders", {}) or 0

    def pending_notifications(self, limit: int = 20) -> list[dict]:
        return self._call("POST", "/rpc/engine_notifications_pending", {"p_limit": limit}) or []

    def notification_done(self, notification_id: int, ok: bool, error: str | None = None) -> None:
        self._call("POST", "/rpc/engine_notification_done", {"p_id": notification_id, "p_ok": ok, "p_error": error})

    def purge_notifications(self) -> None:
        self._call("POST", "/rpc/engine_notifications_purge", {})

    def pending_webhooks(self, limit: int = 20) -> list[dict]:
        return self._call("POST", "/rpc/engine_webhooks_pending", {"p_limit": limit}) or []

    def webhook_done(self, delivery_id: str, status: int, ms: int, error: str | None = None) -> None:
        self._call("POST", "/rpc/engine_webhook_done", {"p_id": delivery_id, "p_status": status, "p_ms": ms, "p_error": error})
