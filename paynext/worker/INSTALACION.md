# Instalación del worker de Paynext en el VPS

Se hace como el usuario administrador (`richard`) con `sudo`. Ningún paso pide pegar una clave en el chat.

## 1. Descargar el código
```bash
sudo mkdir -p /opt/paynext && sudo chown richard:richard /opt/paynext
cd /opt/paynext
git clone --depth 1 --branch claude/project-thread-umojo3 https://github.com/rocampos514-lab/Sensivip.git src
rm -rf worker && cp -r src/paynext/worker worker
sudo chown -R paynext:paynext /opt/paynext
```

## 2. Probar el lector antes de encender nada
```bash
cd /opt/paynext/worker && python3 -m unittest discover -s tests
```
Debe terminar con `OK` y 25 pruebas.

## 3. Cargar la clave de servicio
En Supabase: Project Settings → API Keys → **service_role** (la secreta). Es una clave con acceso total a la base: se pone solo en este archivo.
```bash
sudo mkdir -p /etc/paynext
sudo cp /opt/paynext/worker/worker.env.example /etc/paynext/worker.env
sudo nano /etc/paynext/worker.env      # pegá la clave después de SUPABASE_SERVICE_ROLE_KEY=
sudo chown root:paynext /etc/paynext/worker.env && sudo chmod 640 /etc/paynext/worker.env
```

## 4. Encender el servicio
```bash
sudo python3 -m venv /opt/paynext/venv
sudo cp /opt/paynext/worker/paynext-worker.service /etc/systemd/system/
sudo systemctl daemon-reload
sudo systemctl enable --now paynext-worker
```

## 5. Comprobar
```bash
sudo systemctl status paynext-worker --no-pager
sudo journalctl -u paynext-worker -n 50 --no-pager
```
No debe haber errores. Con un comercio activo y su Gmail conectado, al llegar un aviso de Solar aparece una línea `uid N: verified` o similar. Los registros nunca incluyen nombres, cuentas ni claves.

## Actualizar el worker más adelante
```bash
sudo -u paynext git -C /opt/paynext/src pull
sudo -u paynext sh -c 'rm -rf /opt/paynext/worker && cp -r /opt/paynext/src/paynext/worker /opt/paynext/worker'
sudo systemctl restart paynext-worker
```

## 6. Avisos por Telegram
1. En Telegram, hablá con @BotFather, creá un bot con /newbot y copiá el token.
2. En la VPS: `sudo nano /etc/paynext/worker.env` y completá `TELEGRAM_BOT_TOKEN=` con ese token.
3. `sudo systemctl restart paynext-worker`.
Cada usuario le escribe /start al bot, recibe su chat ID y lo carga en Notificaciones.
