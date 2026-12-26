import os
import sys
import unittest
from datetime import datetime, timezone

sys.path.insert(0, os.path.join(os.path.dirname(__file__), ".."))
sys.path.insert(0, os.path.dirname(__file__))

import imap_poller  # noqa: E402
from fixtures import body, eml  # noqa: E402


class FakeStore:
    def __init__(self, cursor=None):
        self.cursor = cursor
        self.saved = []
        self.ingested = []
        self.fail_ingest = False

    def get_cursor(self, mid):
        return self.cursor

    def save_cursor(self, mid, validity, last):
        self.saved.append((validity, last))
        self.cursor = {"uidvalidity": validity, "last_uid": last}

    def ingest(self, mid, n):
        if self.fail_ingest:
            raise RuntimeError("caída")
        if any(i.operation == n.operation for i in self.ingested):
            return "duplicate"
        self.ingested.append(n)
        return "verified"


class FakeImap:
    def __init__(self, messages, validity=7, uidnext=None):
        self.messages = messages  # {uid: bytes}
        self.validity = validity
        self.uidnext = uidnext or (max(messages) + 1 if messages else 1)
        self.searches = []
        self.readonly = None

    def select(self, box, readonly=False):
        self.readonly = readonly
        return "OK", [b"1"]

    def status(self, box, what):
        return "OK", [f"INBOX (UIDNEXT {self.uidnext} UIDVALIDITY {self.validity})".encode()]

    def uid(self, cmd, *args):
        if cmd == "SEARCH":
            self.searches.append(args)
            if "UID" in args:
                low = int(args[args.index("UID") + 1].split(":")[0])
                uids = [u for u in self.messages if u >= low] or [max(self.messages)] if self.messages else []
            else:
                uids = list(self.messages)
            return "OK", [" ".join(str(u) for u in sorted(uids)).encode()]
        if cmd == "FETCH":
            assert "BODY.PEEK" in args[1], "debe usar PEEK para no marcar como leído"
            return "OK", [(b"1 (BODY[] {n})", self.messages[int(args[0])]), b")"]
        raise AssertionError(cmd)


NOW = lambda: datetime(2026, 12, 21, 12, 0, tzinfo=timezone.utc)  # noqa: E731


class PollerTests(unittest.TestCase):
    def test_primera_lectura_trae_la_ventana_reciente_y_fija_el_cursor(self):
        imap = FakeImap({10: eml(body(operation="260000000010")), 11: eml(body(operation="260000000011"), sender="x@example.com")})
        store = FakeStore()
        out = imap_poller.poll_once(imap, store, "m1", now=NOW)
        self.assertTrue(imap.readonly)
        self.assertIn("SINCE", imap.searches[0])
        self.assertEqual((out["seen"], out["verified"], out["discarded"]), (2, 1, 1))
        self.assertEqual(store.saved[-1], (7, 11))

    def test_primera_lectura_no_importa_el_historial(self):
        old = eml(body(operation="260000000030"), date="Fri, 18 Dec 2026 10:00:00 +0000")
        new = eml(body(operation="260000000031"), date="Mon, 21 Dec 2026 11:30:00 +0000")
        imap = FakeImap({1: old, 2: new})
        store = FakeStore()
        out = imap_poller.poll_once(imap, store, "m1", now=NOW)
        self.assertEqual([n.operation for n in store.ingested], ["260000000031"])
        self.assertEqual(out["skipped_old"], 1)
        self.assertEqual(store.saved[-1], (7, 2))

    def test_lecturas_siguientes_solo_traen_lo_nuevo(self):
        imap = FakeImap({10: eml(body(operation="260000000010")), 12: eml(body(operation="260000000012"))})
        store = FakeStore({"uidvalidity": 7, "last_uid": 10})
        out = imap_poller.poll_once(imap, store, "m1", now=NOW)
        self.assertEqual((out["seen"], out["verified"]), (1, 1))
        self.assertEqual(store.saved[-1], (7, 12))
        self.assertEqual([n.operation for n in store.ingested], ["260000000012"])

    def test_sin_novedades_no_cambia_el_cursor(self):
        imap = FakeImap({10: eml(body(operation="260000000010"))})
        store = FakeStore({"uidvalidity": 7, "last_uid": 10})
        out = imap_poller.poll_once(imap, store, "m1", now=NOW)
        self.assertEqual(out["seen"], 0)
        self.assertEqual(store.saved, [])

    def test_si_cambia_uidvalidity_se_relee_la_ventana(self):
        imap = FakeImap({3: eml(body(operation="260000000003"))}, validity=99)
        store = FakeStore({"uidvalidity": 7, "last_uid": 500})
        out = imap_poller.poll_once(imap, store, "m1", now=NOW)
        self.assertEqual(out["verified"], 1)
        self.assertEqual(store.saved[-1][0], 99)

    def test_si_falla_la_entrega_el_cursor_no_avanza(self):
        imap = FakeImap({12: eml(body(operation="260000000012"))})
        store = FakeStore({"uidvalidity": 7, "last_uid": 10})
        store.fail_ingest = True
        with self.assertRaises(RuntimeError):
            imap_poller.poll_once(imap, store, "m1", now=NOW)
        self.assertEqual(store.saved, [])

    def test_aviso_repetido_se_cuenta_como_duplicado(self):
        msg = eml(body(operation="260000000020"))
        imap = FakeImap({20: msg, 21: msg})
        store = FakeStore({"uidvalidity": 7, "last_uid": 19})
        out = imap_poller.poll_once(imap, store, "m1", now=NOW)
        self.assertEqual((out["verified"], out["duplicate"]), (1, 1))


if __name__ == "__main__":
    unittest.main()
