import os
import sys
import unittest
from decimal import Decimal

sys.path.insert(0, os.path.join(os.path.dirname(__file__), ".."))
sys.path.insert(0, os.path.dirname(__file__))

import solar_parser as sp  # noqa: E402
from fixtures import body, eml, GOOD_AUTH  # noqa: E402


class ParserTests(unittest.TestCase):
    def test_transferencia_recibida(self):
        r = sp.parse(eml())
        self.assertIsNotNone(r.notice, r.reason)
        n = r.notice
        self.assertEqual(n.operation, "260000000001")
        self.assertEqual(n.amount, Decimal("14400.00"))
        self.assertEqual(n.payer_name, "PEREZ GOMEZ JUAN CARLOS")
        self.assertEqual(n.payer_account, "00012345678")
        self.assertEqual(n.entity, "BANCO EJEMPLO S.A.")
        self.assertEqual(n.credit_account, "100200300")
        self.assertEqual(n.received_at.isoformat(), "2026-12-21T11:50:34+00:00")
        self.assertEqual(n.message_id, "abc123@notificaciones.solar.com.py")

    def test_montos(self):
        for text, expected in [("GS 1.250.000,00", "1250000.00"), ("GS 500,00", "500.00"), ("GS 12.345.678,50", "12345678.50")]:
            self.assertEqual(sp.parse(eml(body(amount=text))).notice.amount, Decimal(expected))

    def test_monto_en_dolares_se_descarta(self):
        self.assertIsNone(sp.parse(eml(body(amount="USD 10,00"))).notice)

    def test_monto_cero_o_mal_formado(self):
        for text in ("GS 0,00", "GS 14400", "GS 14.400,0", "14.400,00"):
            self.assertIsNone(sp.parse(eml(body(amount=text))).notice, text)

    def test_transferencia_enviada_se_descarta(self):
        r = sp.parse(eml(body(title="Transferencia Enviada")))
        self.assertIsNone(r.notice)
        self.assertIn("no es una transferencia recibida", r.reason)

    def test_remitente_falso(self):
        r = sp.parse(eml(sender="bancaweb@notificaciones-solar.com.py"))
        self.assertIsNone(r.notice)
        self.assertIsNone(sp.parse(eml(sender="Solar <alguien@gmail.com>")).notice)

    def test_nombre_visible_engañoso(self):
        r = sp.parse(eml(sender='"bancaweb@notificaciones.solar.com.py" <fraude@example.com>'))
        self.assertIsNone(r.notice)

    def test_sin_dkim(self):
        r = sp.parse(eml(auth="mx.google.com; dkim=fail header.i=@notificaciones.solar.com.py; dmarc=pass header.from=solar.com.py"))
        self.assertIsNone(r.notice)
        self.assertIn("DKIM", r.reason)

    def test_dkim_de_otro_dominio(self):
        r = sp.parse(eml(auth="mx.google.com; dkim=pass header.i=@example.com; dmarc=pass header.from=solar.com.py"))
        self.assertIsNone(r.notice)

    def test_sin_dmarc(self):
        r = sp.parse(eml(auth="mx.google.com; dkim=pass header.i=@notificaciones.solar.com.py; dmarc=fail header.from=solar.com.py"))
        self.assertIsNone(r.notice)

    def test_sin_authentication_results(self):
        self.assertIsNone(sp.parse(eml(auth=None)).notice)

    def test_authentication_results_inyectado_por_un_tercero(self):
        # Un atacante puede agregar su propio encabezado, pero el de Gmail es el primero.
        forged = "relay.example.net; dkim=pass header.i=@notificaciones.solar.com.py; dmarc=pass header.from=solar.com.py"
        r = sp.parse(eml(auth="mx.google.com; dkim=fail header.i=@evil.test; dmarc=fail header.from=evil.test", extra_auth=forged))
        # extra_auth queda primero en el mensaje, y no es de Gmail
        self.assertIsNone(r.notice)

    def test_solo_html(self):
        r = sp.parse(eml(html_only=True))
        self.assertIsNone(r.notice)

    def test_campos_faltantes(self):
        text = "\n".join(l for l in body().split("\n") if not l.startswith("Nro. de Operacion"))
        r = sp.parse(eml(text))
        self.assertIsNone(r.notice)
        self.assertIn("operation", r.reason)

    def test_operacion_invalida(self):
        self.assertIsNone(sp.parse(eml(body(operation="12ab"))).notice)

    def test_espacios_y_acentos_en_etiquetas(self):
        text = body().replace("Cuenta Debito", "Cuenta Débito").replace("Transferencia Recibida", "  Transferencia Recibida.  ")
        self.assertIsNotNone(sp.parse(eml(text)).notice)

    def test_no_confunde_texto_dentro_del_nombre(self):
        text = body(payer="MONTO: GS 1,00 PEREZ")
        r = sp.parse(eml(text))
        self.assertEqual(r.notice.amount, Decimal("14400.00"))

    def test_resultado_sin_datos_personales_en_el_motivo(self):
        r = sp.parse(eml(body(title="Transferencia Enviada")))
        self.assertNotIn("PEREZ", r.reason)


if __name__ == "__main__":
    unittest.main()
