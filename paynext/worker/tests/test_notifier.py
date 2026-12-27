import http.client
import os
import sys
import unittest
from unittest import mock

sys.path.insert(0, os.path.join(os.path.dirname(__file__), ".."))

import notifier  # noqa: E402


class FakeStore:
    def __init__(self, rows):
        self.rows, self.done = rows, []

    def pending_notifications(self):
        return self.rows

    def notification_done(self, nid, ok, error=None):
        self.done.append((nid, ok, error))


class NotifierTest(unittest.TestCase):
    def test_envia_y_marca(self):
        st = FakeStore([{"id": 1, "chat_id": "111", "body": "hola"}])
        calls = []
        n = notifier.flush(st, "T", lambda t, c, b: calls.append((t, c, b)))
        self.assertEqual(n, 1)
        self.assertEqual(calls, [("T", "111", "hola")])
        self.assertEqual(st.done, [(1, True, None)])

    def test_error_se_registra_y_sigue(self):
        st = FakeStore([{"id": 1, "chat_id": "1", "body": "a"}, {"id": 2, "chat_id": "2", "body": "b"}])

        def sender(t, c, b):
            if c == "1":
                raise notifier.TelegramError("403 Forbidden: bot was blocked by the user")

        n = notifier.flush(st, "T", sender)
        self.assertEqual(n, 1)
        self.assertEqual(st.done[0][:2], (1, False))
        self.assertEqual(st.done[1], (2, True, None))

    def test_start_responde_chat_id(self):
        sent = []
        ups = [{"update_id": 7, "message": {"text": "/start", "chat": {"id": 555}}},
               {"update_id": 8, "message": {"text": "hola", "chat": {"id": 556}}}]
        off = notifier.answer_commands("T", 0, sender=lambda t, c, b: sent.append((c, b)), fetch=lambda o: ups)
        self.assertEqual(off, 9)
        self.assertEqual(len(sent), 1)
        self.assertEqual(sent[0][0], "555")
        self.assertIn("555", sent[0][1])

    def test_corte_de_red_no_detiene_los_avisos(self):
        for err in (TimeoutError(), ConnectionResetError(), http.client.RemoteDisconnected()):
            with mock.patch("urllib.request.urlopen", side_effect=err):
                with self.assertRaises(notifier.TelegramError):
                    notifier.send_message("T", "1", "a")
                with self.assertRaises(notifier.TelegramError):
                    notifier.send_photo("T", "1", b"x", "a")
                self.assertEqual(notifier.answer_commands("T", 5), 5)


if __name__ == "__main__":
    unittest.main()
