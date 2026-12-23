# Documentación de la API de Paynext

Cobrá desde tu tienda por transferencia bancaria o Binance Pay. Paynext verifica cada pago y avisa a tu servidor. El dinero llega directo a tu cuenta: Paynext nunca lo recibe.

## Integración

URL base de la API:

```text
https://bvlyorbtvccfjnvdifqt.supabase.co/functions/v1/api/v1
```

El recorrido de un cobro:

1. Tu servidor crea una orden con el monto y el medio de pago.
2. Redirigís al comprador a la dirección `checkout_url` que devuelve la orden.
3. El comprador paga y completa la verificación en la página de Paynext.
4. Paynext envía un webhook a tu servidor. También podés consultar la orden.
5. Entregás el pedido solo cuando el estado es `verified`.

Antes de empezar necesitás un comercio activo en Paynext, con el método de pago configurado, y una clave secreta generada en el panel, en **API key**.

## Autenticación

Cada solicitud lleva la clave secreta en el encabezado `Authorization`. La clave empieza con `pn_sec_`.

```bash
curl https://bvlyorbtvccfjnvdifqt.supabase.co/functions/v1/api/v1/orders \
  -H "Authorization: Bearer $PAYNEXT_SECRET_KEY"
```

Usá la clave solo desde tu servidor. No la incluyas en el navegador, en una app móvil ni en un repositorio. La API no está pensada para llamarse desde el navegador.

El límite es de 60 solicitudes por minuto por comercio.

En el panel, en **API key**, podés limitar la clave a las direcciones IP de tu servidor. Si la lista está vacía se aceptan solicitudes desde cualquier IP. Si tu servidor sale por IPv6, agregá también esa dirección.

## Crear una orden

`POST /orders` con cuerpo JSON. Responde `201` con la orden.

| Campo | Tipo | Detalle |
| --- | --- | --- |
| `amount` | número | **Obligatorio.** En guaraníes, entero entre 1.000 y 500.000.000. En dólares, de 1 a 100.000 con hasta dos decimales. |
| `method` | `transfer` o `binance` | El medio que eligió el comprador en tu tienda. `transfer` cobra en guaraníes y `binance` en dólares. |
| `currency` | `PYG` o `USD` | Obligatorio si no enviás `method`. Si enviás los dos, tienen que corresponder. |
| `reference` | texto, hasta 64 | Tu número de pedido. No puede haber dos órdenes abiertas con la misma referencia. |
| `customer` | objeto | `name` (hasta 80) y `email` del comprador. Los dos son opcionales. |
| `return_url` | URL https | A dónde vuelve el comprador con el botón «Volver al comercio». |
| `expires_in` | entero | Minutos hasta el vencimiento, de 5 a 1.440. Si no lo enviás, se usa el plazo de tu comercio (15 minutos por defecto). |

Paynext no convierte monedas. Si tu tienda ofrece los dos medios, calculá el monto en la moneda del medio elegido antes de crear la orden.

```bash
curl -X POST https://bvlyorbtvccfjnvdifqt.supabase.co/functions/v1/api/v1/orders \
  -H "Authorization: Bearer $PAYNEXT_SECRET_KEY" \
  -H "Content-Type: application/json" \
  -d '{
    "method": "transfer",
    "amount": 289000,
    "reference": "PED-10432",
    "return_url": "https://tutienda.com/pedido/10432"
  }'
```

```javascript
const res = await fetch("https://bvlyorbtvccfjnvdifqt.supabase.co/functions/v1/api/v1/orders", {
  method: "POST",
  headers: {
    Authorization: `Bearer ${process.env.PAYNEXT_SECRET_KEY}`,
    "Content-Type": "application/json"
  },
  body: JSON.stringify({ method: "transfer", amount: 289000, reference: "PED-10432" })
});
const order = await res.json();
if (!res.ok) throw new Error(order.error.message);
// Redirigí al comprador a order.checkout_url
```

```php
$ch = curl_init("https://bvlyorbtvccfjnvdifqt.supabase.co/functions/v1/api/v1/orders");
curl_setopt_array($ch, [
  CURLOPT_POST => true,
  CURLOPT_RETURNTRANSFER => true,
  CURLOPT_HTTPHEADER => [
    "Authorization: Bearer " . getenv("PAYNEXT_SECRET_KEY"),
    "Content-Type: application/json"
  ],
  CURLOPT_POSTFIELDS => json_encode(["method" => "binance", "amount" => 25.50, "reference" => "PED-10433"])
]);
$order = json_decode(curl_exec($ch), true);
// header("Location: " . $order["checkout_url"]);
```

Respuesta:

```json
{
  "id": "ord_10432",
  "status": "pending",
  "amount": 289000,
  "currency": "PYG",
  "method": "transfer",
  "reference": "PED-10432",
  "customer": { "name": null, "email": null },
  "created_at": "2026-12-19T21:52:00+00:00",
  "expires_at": "2026-12-19T22:00:00+00:00",
  "checkout_url": "https://…/checkout/?t=…"
}
```

Usá `checkout_url` tal como llega, sin armarla ni modificarla. Solo está presente mientras la orden está `pending`.

## Página de pago

Redirigí al comprador a `checkout_url`. Con `transfer` elige su banco, transfiere y sube el comprobante. Con `binance` paga y carga el Order ID. La página no le pide correo.

Si enviaste `return_url`, el botón «Volver al comercio» agrega `order_id`, `status` y `reference` a la dirección. Esos parámetros sirven para mostrar la pantalla correcta, **no como prueba de pago**: cualquiera puede escribirlos. Confirmá siempre con el webhook o consultando la orden.

## Consultar órdenes

`GET /orders/{id}` devuelve una orden, por ejemplo `/orders/ord_10432`.

`GET /orders` devuelve `{ "data": [ … ] }`, de la más reciente a la más antigua.

| Parámetro | Detalle |
| --- | --- |
| `limit` | De 1 a 100. Por defecto 20. |
| `status` | `pending`, `review`, `verified`, `rejected` o `expired`. |
| `reference` | Tu número de pedido. |

Cuando la orden está `verified` o `review`, incluye el pago:

```json
"payment": {
  "method": "transfer",
  "bank_reference": "482139070012",
  "verified_at": "2026-12-19T21:56:12+00:00"
}
```

`bank_reference` es el número de operación del banco o el Order ID de Binance.

## Estados de una orden

| Estado | Significado | Qué hacer |
| --- | --- | --- |
| `pending` | Esperando el pago. | Esperar. |
| `verified` | Pago confirmado. | Entregar el pedido. |
| `review` | Llegó un pago que no coincide del todo, o llegó tarde. | No entregar. Se resuelve a mano en el panel. |
| `rejected` | El pago fue rechazado. | No entregar. |
| `expired` | Venció o el comprador canceló. | Crear otra orden si quiere pagar. |

Una orden `expired` todavía puede pasar a `review` o `verified` si el pago llega después. Respetá siempre el último estado.

## Webhooks

Configurá la dirección y los eventos en el panel, en **Webhook**. La dirección tiene que ser https y pública. Paynext envía un `POST` con JSON y espera una respuesta `2xx` en menos de 10 segundos, sin redirecciones. Si no la recibe, reintenta al minuto, a los 5 minutos y a los 30 minutos.

| Evento | Cuándo |
| --- | --- |
| `order.created` | Se creó la orden. |
| `order.paid` | Se detectó un pago. Llega junto con `order.verified` u `order.review`. |
| `order.verified` | El pago está confirmado. |
| `order.review` | El pago requiere revisión manual. |
| `order.rejected` | El pago fue rechazado. |
| `order.expired` | La orden venció o se canceló. |

```json
{
  "id": "evt_6f1c2a9be0d34c1f9a7b5d2e8c4f0a11",
  "type": "order.verified",
  "created_at": "2026-12-19T21:56:12+00:00",
  "data": {
    "order_id": "ord_10432",
    "status": "verified",
    "reference": "PED-10432",
    "amount": 289000,
    "currency": "PYG",
    "payment": {
      "method": "transfer",
      "bank_reference": "482139070012",
      "verified_at": "2026-12-19T21:56:12+00:00"
    }
  }
}
```

Un evento puede llegar más de una vez. Guardá el `id` y no proceses dos veces el mismo. Para entregar, usá `order.verified` y comprobá que `amount` y `currency` sean los de tu pedido.

## Firma de los webhooks

Cada envío lleva el encabezado `Paynext-Signature`: el HMAC-SHA256 en hexadecimal del cuerpo sin modificar, calculado con el secreto de firma que muestra el panel. El encabezado `Paynext-Event-Id` repite el `id` del evento.

```javascript
import crypto from "node:crypto";
import express from "express";

const app = express();

app.post("/webhooks/paynext", express.raw({ type: "application/json" }), (req, res) => {
  const expected = crypto.createHmac("sha256", process.env.PAYNEXT_WEBHOOK_SECRET).update(req.body).digest("hex");
  const received = req.get("Paynext-Signature") || "";
  const valid = received.length === expected.length &&
    crypto.timingSafeEqual(Buffer.from(received), Buffer.from(expected));
  if (!valid) return res.sendStatus(401);

  const event = JSON.parse(req.body);
  if (event.type === "order.verified") {
    // Buscá el pedido por event.data.reference, comprobá monto y moneda, y entregalo una sola vez.
  }
  res.sendStatus(200);
});
```

```php
$body = file_get_contents("php://input");
$expected = hash_hmac("sha256", $body, getenv("PAYNEXT_WEBHOOK_SECRET"));
if (!hash_equals($expected, $_SERVER["HTTP_PAYNEXT_SIGNATURE"] ?? "")) {
  http_response_code(401);
  exit;
}
$event = json_decode($body, true);
// Si $event["type"] es "order.verified", entregá el pedido una sola vez.
http_response_code(200);
```

## Errores

Todos los errores tienen esta forma. `param` indica el campo cuando corresponde.

```json
{ "error": { "type": "invalid_request", "message": "amount debe ser un número.", "param": "amount" } }
```

| Código | `type` | Causa |
| --- | --- | --- |
| 400 | `invalid_request` | Un campo falta o no es válido. |
| 400 | `method_unavailable` | Tu comercio no tiene habilitado ese medio de pago. |
| 401 | `unauthorized` | Clave ausente, inválida o revocada. |
| 403 | `merchant_inactive` | El comercio está en revisión, en pausa o suspendido. |
| 403 | `ip_not_allowed` | La solicitud llegó desde una IP que no está en tu lista. El mensaje indica cuál. |
| 403 | `quota_exceeded` | Alcanzaste las verificaciones de tu plan en el mes. |
| 404 | `not_found` | La orden o la ruta no existe. |
| 405 | `not_found` | Método HTTP no disponible en esa ruta. |
| 409 | `reference_in_use` | Ya hay una orden abierta con esa `reference`. |
| 429 | `rate_limited` | Más de 60 solicitudes en un minuto. Esperá lo que indica `Retry-After`. |
| 500 | `server_error` | Error de Paynext. Reintentá con espera. |

## Instrucciones para asistentes de IA

Si estás integrando Paynext en una tienda:

- Creá las órdenes en el servidor. La clave secreta va en una variable de entorno, nunca en el código ni en el navegador.
- Calculá el monto en el servidor a partir del pedido. No aceptes el monto que envía el navegador.
- Enviá `method` según lo que elija el comprador: `transfer` con monto en guaraníes o `binance` con monto en dólares. No hay conversión automática.
- Guardá el `id` de la orden junto al pedido y usá tu número de pedido como `reference`.
- Verificá la firma de cada webhook sobre el cuerpo sin modificar y procesá cada evento una sola vez.
- Marcá el pedido como pagado solo con `status` igual a `verified`. Nunca por los parámetros de `return_url`.
- No hay entorno de pruebas: cada orden es real. Probá con montos pequeños y no inventes endpoints ni campos que no figuren acá.
