// Guarda las claves de un comercio (Gmail y Binance) cifradas en Supabase Vault.
// - Exige sesión: el comercio se deduce del usuario autenticado, nunca del cuerpo.
// - Verifica la clave antes de guardarla y no devuelve ni registra el secreto.
import { createClient } from "npm:@supabase/supabase-js@2";

const ALLOWED = [
  /^https:\/\/(www\.)?paynext\.com\.py$/,
  /^https:\/\/golden-flan-a18bb6\.netlify\.app$/,
  /^https:\/\/deploy-preview-\d+--golden-flan-a18bb6\.netlify\.app$/,
  /^https:\/\/(portal\.)?paynext\.com\.py$/,
];

function cors(origin: string | null) {
  const ok = origin && ALLOWED.some((r) => r.test(origin));
  return {
    "Access-Control-Allow-Origin": ok ? origin! : "https://portal.paynext.com.py",
    "Access-Control-Allow-Headers": "authorization, apikey, content-type, x-client-info",
    "Access-Control-Allow-Methods": "POST, OPTIONS",
    "Vary": "Origin",
  };
}

const json = (body: unknown, status: number, origin: string | null) =>
  new Response(JSON.stringify(body), { status, headers: { ...cors(origin), "Content-Type": "application/json" } });

/** Prueba el acceso IMAP a Gmail. "ok" | "auth" (clave rechazada) | "unknown" (no se pudo comprobar). */
async function checkGmail(address: string, password: string): Promise<"ok" | "auth" | "unknown"> {
  let conn: Deno.TlsConn | null = null;
  try {
    conn = await Deno.connectTls({ hostname: "imap.gmail.com", port: 993 });
    const enc = new TextEncoder(), dec = new TextDecoder();
    const read = async (until: RegExp): Promise<string> => {
      let acc = "";
      const buf = new Uint8Array(4096);
      const deadline = Date.now() + 12000;
      while (Date.now() < deadline) {
        const n = await conn!.read(buf);
        if (n === null) break;
        acc += dec.decode(buf.subarray(0, n));
        if (until.test(acc)) return acc;
      }
      return acc;
    };
    await read(/\* OK/);
    const q = (s: string) => '"' + s.replace(/\\/g, "\\\\").replace(/"/g, '\\"') + '"';
    await conn.write(enc.encode(`a1 LOGIN ${q(address)} ${q(password)}\r\n`));
    const res = await read(/a1 (OK|NO|BAD)/);
    if (/a1 OK/.test(res)) {
      await conn.write(enc.encode("a2 LOGOUT\r\n"));
      return "ok";
    }
    if (/a1 (NO|BAD)/.test(res)) return "auth";
    return "unknown";
  } catch {
    return "unknown";
  } finally {
    try { conn?.close(); } catch { /* ya cerrada */ }
  }
}

async function hmac(secret: string, msg: string): Promise<string> {
  const key = await crypto.subtle.importKey("raw", new TextEncoder().encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const sig = await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(msg));
  return Array.from(new Uint8Array(sig)).map((b) => b.toString(16).padStart(2, "0")).join("");
}

type BinanceCheck = { state: "ok" } | { state: "reject"; message: string } | { state: "unknown"; detail: string };

/** Comprueba que la clave de Binance funcione y sea de solo lectura. */
async function checkBinance(apiKey: string, apiSecret: string): Promise<BinanceCheck> {
  try {
    const qs = `timestamp=${Date.now()}&recvWindow=10000`;
    const url = `https://api.binance.com/sapi/v1/account/apiRestrictions?${qs}&signature=${await hmac(apiSecret, qs)}`;
    const r = await fetch(url, { headers: { "X-MBX-APIKEY": apiKey }, signal: AbortSignal.timeout(12000) });
    const body = await r.json().catch(() => ({}));
    if (r.ok) {
      if (!body.enableReading) return { state: "reject", message: "La clave no tiene habilitada la lectura. Activá «Enable Reading» en Binance." };
      const extra = body.enableWithdrawals || body.enableInternalTransfer || body.enableSpotAndMarginTrading || body.enableFutures || body.enableMargin || body.permitsUniversalTransfer ||
        body.enableVanillaOptions || body.enablePortfolioMarginTrading || body.enableFixApiTrade;
      if (extra) return { state: "reject", message: "La clave tiene permisos de más. Creá una nueva con solo «Enable Reading»: ni retiros, ni transferencias, ni trading." };
      return { state: "ok" };
    }
    if (body.code === -2014) return { state: "reject", message: "El formato de la API key no es válido." };
    if (body.code === -1022) return { state: "reject", message: "El API secret no corresponde a esa API key." };
    if (body.code === -2015) return { state: "unknown", detail: "Binance no validó la clave desde nuestro servidor: puede ser inválida o tener restricción de IP." };
    return { state: "unknown", detail: `Binance respondió ${r.status}; la clave se validará al activar la cuenta.` };
  } catch {
    return { state: "unknown", detail: "No se pudo contactar a Binance; la clave se validará al activar la cuenta." };
  }
}

Deno.serve(async (req) => {
  const origin = req.headers.get("origin");
  if (req.method === "OPTIONS") return new Response(null, { status: 204, headers: cors(origin) });
  if (req.method !== "POST") return json({ error: "Método no permitido" }, 405, origin);

  const url = Deno.env.get("SUPABASE_URL")!;
  const service = createClient(url, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, { auth: { persistSession: false } });

  const token = (req.headers.get("authorization") || "").replace(/^Bearer\s+/i, "");
  const { data: auth } = await service.auth.getUser(token);
  if (!auth?.user) return json({ error: "Iniciá sesión para continuar." }, 401, origin);

  const { data: merchant } = await service.from("merchants").select("id, account_status").eq("owner_id", auth.user.id).maybeSingle();
  if (!merchant) return json({ error: "No encontramos tu comercio." }, 404, origin);

  let body: Record<string, unknown>;
  try { body = await req.json(); } catch { return json({ error: "Solicitud inválida." }, 400, origin); }
  const kind = body.kind;
  if (kind !== "gmail" && kind !== "binance") return json({ error: "Tipo de credencial inválido." }, 400, origin);

  if (body.action === "delete") {
    const { error } = await service.rpc("delete_merchant_credential", { p_merchant: merchant.id, p_kind: kind });
    if (error) return json({ error: "No pudimos quitar la credencial." }, 500, origin);
    if (kind === "gmail") await service.from("merchants").update({ mailbox_address: "" }).eq("id", merchant.id);
    return json({ ok: true }, 200, origin);
  }

  if (kind === "gmail") {
    const address = String(body.address || "").trim().toLowerCase();
    const password = String(body.password || "").replace(/\s+/g, "");
    if (!/^[^\s@]+@(gmail|googlemail)\.com$/.test(address)) return json({ error: "Ingresá una cuenta de Gmail válida (termina en @gmail.com)." }, 422, origin);
    if (!/^[a-z]{16}$/.test(password)) return json({ error: "La contraseña de aplicación tiene 16 letras, sin espacios ni números." }, 422, origin);
    const res = await checkGmail(address, password);
    if (res === "auth") return json({ error: "Google rechazó la clave. Revisá que sea una contraseña de aplicación de esa cuenta y que IMAP esté activado." }, 422, origin);
    const status = res === "ok" ? "verified" : "pending";
    const detail = res === "ok" ? "" : "No pudimos comprobar el acceso ahora; se verificará al activar la cuenta.";
    const { error } = await service.rpc("store_merchant_credential", { p_merchant: merchant.id, p_kind: "gmail", p_secret: JSON.stringify({ user: address, password }), p_hint: address, p_status: status, p_detail: detail });
    if (error) return json({ error: "No pudimos guardar la clave. Probá de nuevo." }, 500, origin);
    await service.from("merchants").update({ mailbox_address: address }).eq("id", merchant.id);
    return json({ ok: true, status, detail, hint: address }, 200, origin);
  }

  const apiKey = String(body.apiKey || "").trim();
  const apiSecret = String(body.apiSecret || "").trim();
  if (!/^[A-Za-z0-9]{32,128}$/.test(apiKey)) return json({ error: "La API key de Binance no tiene un formato válido." }, 422, origin);
  if (!/^[A-Za-z0-9]{32,128}$/.test(apiSecret)) return json({ error: "El API secret de Binance no tiene un formato válido." }, 422, origin);
  const check = await checkBinance(apiKey, apiSecret);
  if (check.state === "reject") return json({ error: check.message }, 422, origin);
  const status = check.state === "ok" ? "verified" : "pending";
  const detail = check.state === "unknown" ? check.detail : "";
  const hint = "…" + apiKey.slice(-4);
  const { error } = await service.rpc("store_merchant_credential", { p_merchant: merchant.id, p_kind: "binance", p_secret: JSON.stringify({ apiKey, apiSecret }), p_hint: hint, p_status: status, p_detail: detail });
  if (error) return json({ error: "No pudimos guardar la clave. Probá de nuevo." }, 500, origin);
  return json({ ok: true, status, detail, hint }, 200, origin);
});
