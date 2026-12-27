// Verificación de pagos recibidos por Binance Pay. Se consulta el historial del propio comercio con su clave de solo lectura.

export type BinanceTx = {
  orderType?: string; transactionId?: string; orderId?: string; transactionTime?: number;
  amount?: string; currency?: string; payerInfo?: { name?: string };
};

const ACCEPTED_TYPES = new Set(["C2C", "PAY"]);
const ACCEPTED_CURRENCIES = new Set(["USDT", "USD"]);
const GRACE_MS = 60_000; // tolerancia por diferencia de relojes antes de la creación de la orden

export const TX_ID = /^[A-Za-z0-9_-]{6,64}$/;

async function hmac(secret: string, msg: string): Promise<string> {
  const key = await crypto.subtle.importKey("raw", new TextEncoder().encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const sig = await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(msg));
  return Array.from(new Uint8Array(sig)).map((b) => b.toString(16).padStart(2, "0")).join("");
}

export type Fetched = { ok: true; rows: BinanceTx[] } | { ok: false; reason: "unavailable" | "busy" };

/** Operaciones recibidas desde `sinceMs`. Un comercio promedio recibe pocas en una ventana de minutos. */
export async function fetchTransactions(apiKey: string, apiSecret: string, sinceMs: number, fetcher: typeof fetch = fetch): Promise<Fetched> {
  const qs = `startTimestamp=${Math.floor(sinceMs)}&endTimestamp=${Date.now()}&limit=100&recvWindow=10000&timestamp=${Date.now()}`;
  const url = `https://api.binance.com/sapi/v1/pay/transactions?${qs}&signature=${await hmac(apiSecret, qs)}`;
  const ctl = new AbortController(); const timer = setTimeout(() => ctl.abort(), 12000);
  try {
    const r = await fetcher(url, { headers: { "X-MBX-APIKEY": apiKey }, signal: ctl.signal });
    if (r.status === 429 || r.status === 418) return { ok: false, reason: "busy" };
    const body = await r.json().catch(() => null);
    if (!r.ok || !body || (body.code !== undefined && body.code !== "000000" && body.code !== 0) || !Array.isArray(body.data)) {
      console.error("binance status", r.status, body && body.code);
      return { ok: false, reason: "unavailable" };
    }
    return { ok: true, rows: body.data as BinanceTx[] };
  } catch (e) {
    console.error("binance error", e instanceof Error ? e.name : "error");
    return { ok: false, reason: "unavailable" };
  } finally { clearTimeout(timer); }
}

const near = (a: number, b: number) => Math.round(a * 1e8) === Math.round(b * 1e8);

export type Verdict =
  | { ok: true; txId: string; time: Date; amount: number; currency: string; payer: string }
  | { ok: false; reason: "not_found" | "amount" | "currency" | "direction" | "time" | "type" };

/** Busca la operación por su Order ID y comprueba monto exacto, moneda, sentido y fecha. */
export function matchTransaction(rows: BinanceTx[], txId: string, order: { amount: number; createdAt: string }): Verdict {
  const hit = rows.find((t) => String(t.transactionId ?? "") === txId || String(t.orderId ?? "") === txId);
  if (!hit) return { ok: false, reason: "not_found" };
  if (!ACCEPTED_TYPES.has(String(hit.orderType ?? "").toUpperCase())) return { ok: false, reason: "type" };
  const amount = Number(hit.amount);
  if (!Number.isFinite(amount) || amount <= 0) return { ok: false, reason: "direction" };
  if (!ACCEPTED_CURRENCIES.has(String(hit.currency ?? "").toUpperCase())) return { ok: false, reason: "currency" };
  if (!near(amount, order.amount)) return { ok: false, reason: "amount" };
  const t = Number(hit.transactionTime);
  if (!Number.isFinite(t) || t < new Date(order.createdAt).getTime() - GRACE_MS || t > Date.now() + GRACE_MS) return { ok: false, reason: "time" };
  return { ok: true, txId: String(hit.transactionId ?? hit.orderId), time: new Date(t), amount, currency: String(hit.currency).toUpperCase(), payer: String(hit.payerInfo?.name ?? "").slice(0, 80) };
}
