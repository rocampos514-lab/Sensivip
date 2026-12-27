import os
import socket
import sys
import unittest

sys.path.insert(0, os.path.join(os.path.dirname(__file__), ".."))

import webhooks  # noqa: E402


def fake_resolver(ip):
    return lambda host, port, type=None: [(socket.AF_INET, socket.SOCK_STREAM, 6, "", (ip, port))]


class FakeStore:
    def __init__(self, rows):
        self.rows, self.done = rows, []

    def pending_webhooks(self):
        return self.rows

    def webhook_done(self, did, status, ms, err=None):
        self.done.append((did, status, err))


class WebhooksTest(unittest.TestCase):
    def test_firma_hmac_sha256_del_cuerpo(self):
        # Valor de referencia calculado con: hmac.new(b"pn_whk_x", b'{"a":1}', sha256).hexdigest()
        import hashlib, hmac
        self.assertEqual(webhooks.sign("pn_whk_x", b'{"a":1}'), hmac.new(b"pn_whk_x", b'{"a":1}', hashlib.sha256).hexdigest())

    def test_bloquea_direcciones_internas(self):
        for ip in ("127.0.0.1", "10.0.0.5", "192.168.1.9", "169.254.169.254", "172.16.0.1", "::1"):
            with self.assertRaises(webhooks.Blocked):
                webhooks.resolve_public("tienda.example", 443, fake_resolver(ip))

    def test_acepta_direccion_publica(self):
        self.assertEqual(webhooks.resolve_public("tienda.example", 443, fake_resolver("93.184.216.34")), "93.184.216.34")

    def test_send_rechaza_http_y_sin_host(self):
        st, _, err = webhooks.send("http://tienda.example/hook", "s", "{}")
        self.assertEqual(st, 0)
        self.assertIn("https", err)

    def test_flush_reporta_resultado(self):
        st = FakeStore([{"id": "11111111-2222-3333-4444-555555555555", "url": "https://a.example", "secret": "s", "body": "{}", "attempts": 0},
                        {"id": "99999999-2222-3333-4444-555555555555", "url": "https://b.example", "secret": "s", "body": "{}", "attempts": 1}])
        calls = []

        def sender(url, secret, body, evt):
            calls.append((url, evt))
            return (200, 5, None) if "a." in url else (500, 7, "respondió 500")

        n = webhooks.flush(st, sender)
        self.assertEqual(n, 1)
        self.assertEqual(calls[0][1], "evt_11111111222233334444555555555555")
        self.assertEqual(st.done, [("11111111-2222-3333-4444-555555555555", 200, None), ("99999999-2222-3333-4444-555555555555", 500, "respondió 500")])


if __name__ == "__main__":
    unittest.main()
