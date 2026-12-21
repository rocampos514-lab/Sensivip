// API pública del checkout del comprador. No exige sesión: el comprador solo conoce el token de su orden.
// Toda la lógica de negocio vive en las funciones engine_* de la base (solo ejecutables con service_role).
import { createClient } from "npm:@supabase/supabase-js@2";

const ALLOWED = [
  /^https:\/\/golden-flan-a18bb6\.netlify\.app$/,
  /^https:\/\/deploy-preview-\d+--golden-flan-a18bb6\.netlify\.app$/,
  /^https:\/\/(pay\.|portal\.)?paynext\.com\.py$/,
];

function cors(origin: string | null) {
  const ok = origin && ALLOWED.some((r) => r.test(origin));
  return {
    "Access-Control-Allow-Origin": ok ? origin! : "https://pay.paynext.com.py",
    "Access-Control-Allow-Headers": "authorization, apikey, content-type, x-client-info",
    "Access-Control-Allow-Methods": "POST, OPTIONS",
    "Vary": "Origin",
  };
}

const url = Deno.env.get("SUPABASE_URL")!;
const db = createClient(url, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, { auth: { persistSession: false } });

class Fail extends Error {
  constructor(public code: string, public status = 400) { super(code); }
}

const SLUG = /^[a-z0-9]+(-[a-z0-9]+)*$/;
const TOKEN = /^[a-f0-9]{32,80}$/;
const EMAIL = /^[^\s@]{1,64}@[^\s@]{1,190}\.[^\s@]{2,}$/;
const publicUrl = (bucket: string, path: string | null) => path ? `${url}/storage/v1/object/public/${bucket}/${path}` : null;

/** Comercio y link vigentes, o 404. */
async function loadLink(merchantSlug: unknown, linkSlug: unknown) {
  if (typeof merchantSlug !== "string" || typeof linkSlug !== "string" || !SLUG.test(merchantSlug) || !SLUG.test(linkSlug)) throw new Fail("link_not_found", 404);
  const { data: m } = await db.from("merchants")
    .select("id, trade_name, logo_path, status, account_status, accepts_transfer, order_expiry_min")
    .eq("slug", merchantSlug).maybeSingle();
  if (!m || m.status !== "active" || m.account_status !== "active") throw new Fail("link_not_found", 404);
  const { data: l } = await db.from("payment_links")
    .select("id, title, amount, currency, methods, usage_limit, expires_on, active")
    .eq("merchant_id", m.id).eq("slug", linkSlug).maybeSingle();
  const today = new Date(Date.now() - 3 * 3600_000).toISOString().slice(0, 10);
  if (!l || !l.active || (l.expires_on && l.expires_on < today)) throw new Fail("link_not_found", 404);
  if (l.usage_limit) {
    const { count } = await db.from("orders").select("id", { count: "exact", head: true })
      .eq("link_id", l.id).in("status", ["verified", "review", "pending"]);
    if ((count ?? 0) >= l.usage_limit) throw new Fail("link_full", 410);
  }
  const { count: solar } = await db.from("bank_accounts").select("id", { count: "exact", head: true })
    .eq("merchant_id", m.id).eq("bank", "Solar Banco").eq("active", true);
  const methods: string[] = [];
  if (m.accepts_transfer && l.currency === "PYG" && l.methods.includes("transfer") && (solar ?? 0) > 0) methods.push("transfer");
  return { m, l, methods };
}

async function entities() {
  const { data } = await db.from("bank_entities").select("id, name, icon_path, payer_id_kind").eq("active", true).order("sort").order("name");
  return (data ?? []).map((e) => ({ id: e.id, name: e.name, icon: publicUrl("entity-icons", e.icon_path), kind: e.payer_id_kind }));
}

async function view(token: string) {
  const { data, error } = await db.rpc("engine_order_view", { p_token: token });
  if (error || !data) throw new Fail("order_not_found", 404);
  data.merchant.logo = publicUrl("logos", data.merchant.logo);
  data.entities = (data.entities as Array<{ id: string; name: string; icon: string | null; kind: string }>)
    .map((e) => ({ ...e, icon: publicUrl("entity-icons", e.icon) }));
  return data;
}

function token(body: Record<string, unknown>): string {
  if (typeof body.token !== "string" || !TOKEN.test(body.token)) throw new Fail("order_not_found", 404);
  return body.token;
}

async function handle(body: Record<string, unknown>) {
  switch (body.action) {
    case "link": {
      const { m, l, methods } = await loadLink(body.merchant, body.link);
      return {
        merchant: { name: m.trade_name, logo: publicUrl("logos", m.logo_path) },
        link: { title: l.title, amount: l.amount, currency: l.currency },
        methods, expiry_min: m.order_expiry_min,
      };
    }
    case "open": {
      const { m, l, methods } = await loadLink(body.merchant, body.link);
      const method = body.method;
      if (method !== "transfer" || !methods.includes("transfer")) throw new Fail("method_unavailable");
      const email = typeof body.email === "string" ? body.email.trim() : "";
      if (!EMAIL.test(email)) throw new Fail("invalid_email");
      let amount = l.amount as number | null;
      if (amount == null) {
        amount = Number(body.amount);
        if (!Number.isFinite(amount) || amount < 1000 || amount > 500_000_000 || !Number.isInteger(amount)) throw new Fail("invalid_amount");
      }
      // Freno básico contra creación masiva de órdenes.
      const since = new Date(Date.now() - 10 * 60_000).toISOString();
      const { count } = await db.from("orders").select("id", { count: "exact", head: true }).eq("merchant_id", m.id).eq("status", "pending").gte("created_at", since);
      if ((count ?? 0) >= 100) throw new Fail("too_many_requests", 429);
      const { data, error } = await db.rpc("engine_create_order", {
        p_merchant: m.id, p_method: "transfer", p_amount: amount, p_currency: l.currency, p_link: l.id,
        p_product_name: l.title, p_customer_email: email,
      });
      if (error) throw new Fail(/quota_exceeded|method_unavailable|merchant_inactive/.exec(error.message)?.[0] ?? "order_failed");
      return await view(data.token).then((v) => ({ token: data.token, order: v }));
    }
    case "view":
      return { order: await view(token(body)) };
    case "payer": {
      const t = token(body);
      if (typeof body.entity !== "string" || !/^[0-9a-f-]{36}$/.test(body.entity)) throw new Fail("invalid_entity");
      const ident = typeof body.identifier === "string" ? body.identifier : "";
      const name = typeof body.name === "string" ? body.name.trim().slice(0, 120) : "";
      const { error } = await db.rpc("engine_set_payer", { p_token: t, p_entity: body.entity, p_identifier: ident, p_name: name });
      if (error) throw new Fail(/invalid_identifier|invalid_entity|order_not_found/.exec(error.message)?.[0] ?? "order_failed");
      return { order: await view(t) };
    }
    case "cancel": {
      const t = token(body);
      await db.from("orders").update({ status: "expired" }).eq("public_token", t).eq("status", "pending");
      return { order: await view(t) };
    }
    default:
      throw new Fail("bad_request");
  }
}

Deno.serve(async (req) => {
  const origin = req.headers.get("origin");
  const headers = { ...cors(origin), "Content-Type": "application/json" };
  if (req.method === "OPTIONS") return new Response(null, { status: 204, headers });
  if (req.method !== "POST") return new Response(JSON.stringify({ error: "bad_request" }), { status: 405, headers });
  try {
    const raw = await req.text();
    if (raw.length > 4000) throw new Fail("bad_request");
    const body = JSON.parse(raw);
    if (!body || typeof body !== "object") throw new Fail("bad_request");
    return new Response(JSON.stringify(await handle(body)), { status: 200, headers });
  } catch (e) {
    if (e instanceof Fail) return new Response(JSON.stringify({ error: e.code }), { status: e.status, headers });
    console.error("checkout", e instanceof Error ? e.message : "error");
    return new Response(JSON.stringify({ error: "server_error" }), { status: 500, headers });
  }
});
