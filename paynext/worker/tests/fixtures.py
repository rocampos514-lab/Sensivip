"""Correos de prueba con datos inventados. Nunca copiar acá datos de personas reales."""
from email.message import EmailMessage

GOOD_AUTH = ("mx.google.com; dkim=pass header.i=@notificaciones.solar.com.py header.s=smtp4 header.b=AbCdEf12; "
             "spf=pass (google.com: domain of bancaweb@notificaciones.solar.com.py designates 192.0.2.10 as permitted sender) "
             "smtp.mailfrom=bancaweb@notificaciones.solar.com.py; dmarc=pass (p=REJECT sp=REJECT dis=NONE) header.from=solar.com.py")


def body(title="Transferencia Recibida", payer="PEREZ GOMEZ JUAN CARLOS", debit="00012345678", entity="BANCO EJEMPLO S.A.",
         amount="GS 14.400,00", credit="100200300", operation="260000000001", date="21-DEC-26."):
    return "\n".join([
        title, "_" * 60, f"De: {payer}", f"Cuenta Debito: {debit}", f"Entidad: {entity}", f"Monto: {amount}",
        "Mensaje: La transferencia ha sido acreditada.", f"Cuenta Credito: {credit}", f"Nro. de Operacion: {operation}",
        f"Fecha y Hora: {date}", "", "Para mas detalles consulte su Banca Digital, o contacte al (021) 000 0000 las 24 horas.-"])


def eml(text=None, sender="bancaweb@notificaciones.solar.com.py", auth=GOOD_AUTH, html_only=False,
        date="Mon, 21 Dec 2026 11:50:34 +0000", message_id="<abc123@notificaciones.solar.com.py>", extra_auth=None):
    m = EmailMessage()
    if extra_auth:
        m["Authentication-Results"] = extra_auth
    if auth:
        m["Authentication-Results"] = auth
    m["From"] = sender
    m["To"] = "comercio@example.com"
    m["Subject"] = "Solar Banco: Transferencia a otros bancos"
    m["Date"] = date
    m["Message-ID"] = message_id
    text = text if text is not None else body()
    if html_only:
        m.set_content("<html><body>" + text.replace("\n", "<br>") + "</body></html>", subtype="html")
    else:
        m.set_content(text)
        m.add_alternative("<html><body>" + text.replace("\n", "<br>") + "</body></html>", subtype="html")
    return m.as_bytes()
