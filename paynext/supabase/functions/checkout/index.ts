// API pública del checkout del comprador. No exige sesión: el comprador solo conoce el token de su orden.
// Toda la lógica de negocio vive en las funciones engine_* de la base (solo ejecutables con service_role).
import { createClient } from "npm:@supabase/supabase-js@2";
import { buildPrompt, judge, parseExtraction, phoneNumber, SCHEMA, words } from "./receipt.ts";
import { fetchTransactions, matchTransaction, TX_ID } from "./binance.ts";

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

const BINANCE_REGION = "sa-east-1";
const SLUG = /^[a-z0-9]+(-[a-z0-9]+)*$/;
const TOKEN = /^[a-f0-9]{32,80}$/;
const EMAIL = /^[^\s@]{1,64}@[^\s@]{1,190}\.[^\s@]{2,}$/;
const publicUrl = (bucket: string, path: string | null) => path ? `${url}/storage/v1/object/public/${bucket}/${path}` : null;

/** Comercio y link vigentes, o 404. */
async function loadLink(merchantSlug: unknown, linkSlug: unknown) {
  if (typeof merchantSlug !== "string" || typeof linkSlug !== "string" || !SLUG.test(merchantSlug) || !SLUG.test(linkSlug)) throw new Fail("link_not_found", 404);
  const { data: m } = await db.from("merchants")
    .select("id, trade_name, logo_path, status, account_status, accepts_transfer, accepts_binance, order_expiry_min")
    .eq("slug", merchantSlug).maybeSingle();
  if (!m || m.status !== "active" || m.account_status !== "active") throw new Fail("link_not_found", 404);
  const { data: l } = await db.from("payment_links")
    .select("*")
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
  if (m.accepts_transfer && (l.choice || l.currency === "PYG") && l.methods.includes("transfer") && (solar ?? 0) > 0) methods.push("transfer");
  if (m.accepts_binance && (l.choice || l.currency === "USD") && l.methods.includes("binance")) {
    const { data: bn } = await db.from("binance_accounts").select("id").eq("merchant_id", m.id).maybeSingle();
    const { data: cred } = await db.from("merchant_credentials").select("status").eq("merchant_id", m.id).eq("kind", "binance").maybeSingle();
    if (bn && cred && cred.status !== "failed") methods.push("binance");
  }
  // Si el link entrega un producto, tiene que estar a la venta y quedar disponible.
  let needsShipping = false;
  let product: Product | null = null;
  if (l.delivery === "product") {
    const { data: p } = l.product_id ? await db.from("products").select("*").eq("id", l.product_id).eq("merchant_id", m.id).maybeSingle() : { data: null };
    if (!p || !p.active) throw new Fail("link_not_found", 404);
    const variants = (Array.isArray(p.variants) ? p.variants : []) as Variant[];
    const free: Record<string, number> = {};
    if (p.delivery_type === "license") {
      const { data: keys } = await db.from("product_licenses").select("*").eq("product_id", p.id).is("order_id", null).limit(5000);
      for (const k of keys ?? []) free[k.variant ?? ""] = (free[k.variant ?? ""] ?? 0) + 1;
    }
    // Unidades que se pueden comprar de una vez (tope de 20).
    const left = (variant: string) => Math.min(20, p.delivery_type === "license" ? free[variant] ?? 0 : p.stock ?? 20);
    product = {
      name: p.name, type: p.delivery_type, ask_quantity: !!p.ask_quantity && p.delivery_type !== "link",
      variants: variants.map((v) => ({ id: v.id, name: v.name, price: v.price ?? null, price_usd: v.price_usd ?? null, url: v.url, available: left(v.id) })),
      available: left(""),
    };
    if (product.variants.length ? product.variants.every((v) => v.available! < 1) : product.available < 1) throw new Fail("link_sold_out", 410);
    needsShipping = p.delivery_type === "physical";
  }
  return { m, l, methods, needsShipping, product };
}

type Variant = { id: string; name: string; price?: number | null; price_usd?: number | null; url?: string; available?: number };
type Product = { name: string; type: string; ask_quantity: boolean; variants: Variant[]; available: number };

/** Datos de envío de un producto físico. */
function shippingData(v: unknown) {
  const o = (v && typeof v === "object" ? v : {}) as Record<string, unknown>;
  const clean = (x: unknown) => typeof x === "string" ? x.replace(/\s+/g, " ").trim() : "";
  const s = { name: clean(o.name), phone: clean(o.phone), address: clean(o.address), city: clean(o.city) };
  if (s.name.length < 3 || s.name.length > 80 || !/^[+\d ()-]{6,30}$/.test(s.phone) || s.address.length < 5 || s.address.length > 200 || s.city.length < 2 || s.city.length > 60) throw new Fail("invalid_shipping");
  return s;
}

async function platformIcons() {
  const { data: ic } = await db.from("platform_icons").select("key, icon_path");
  const icons: Record<string, string | null> = {};
  for (const r of ic ?? []) icons[r.key] = publicUrl("entity-icons", r.icon_path);
  return icons;
}

/** Comercio de la plataforma (el que cobra los planes) y los métodos con que puede cobrar. */
async function loadPlatform() {
  const { data: p } = await db.from("merchants")
    .select("id, trade_name, status, account_status, accepts_transfer, accepts_binance")
    .eq("is_platform", true).maybeSingle();
  if (!p || p.status !== "active" || p.account_status !== "active") throw new Fail("plans_unavailable", 503);
  const methods: string[] = [];
  const { count: solar } = await db.from("bank_accounts").select("id", { count: "exact", head: true })
    .eq("merchant_id", p.id).eq("bank", "Solar Banco").eq("active", true);
  if (p.accepts_transfer && (solar ?? 0) > 0) methods.push("transfer");
  if (p.accepts_binance) {
    const { data: bn } = await db.from("binance_accounts").select("id").eq("merchant_id", p.id).maybeSingle();
    const { data: cred } = await db.from("merchant_credentials").select("status").eq("merchant_id", p.id).eq("kind", "binance").maybeSingle();
    if (bn && cred && cred.status !== "failed") methods.push("binance");
  }
  return { p, methods };
}

/** Comercio del usuario que llama (sesión del panel). */
async function callerMerchant(req: Request) {
  const jwt = (req.headers.get("authorization") ?? "").replace(/^Bearer\s+/i, "");
  if (!jwt) throw new Fail("not_authenticated", 401);
  const { data: u, error } = await db.auth.getUser(jwt);
  if (error || !u?.user) throw new Fail("not_authenticated", 401);
  const { data: m } = await db.from("merchants").select("id, trade_name, account_status, plan_id").eq("owner_id", u.user.id).maybeSingle();
  if (!m) throw new Fail("merchant_not_found", 404);
  return { m, email: u.user.email ?? "" };
}

async function view(token: string) {
  const { data, error } = await db.rpc("engine_order_view", { p_token: token });
  if (error || !data) throw new Fail("order_not_found", 404);
  const { data: po } = await db.from("orders").select("*").eq("public_token", token).maybeSingle();
  data.credits = po?.credit_qty ?? null;
  data.plan = !!po?.plan_id || !!po?.credit_qty;
  data.origin = po?.origin ?? "link";
  data.return_url = po?.origin === "api" ? po.return_url : null;
  data.order_id = po ? "ord_" + po.number : null;
  data.merchant_reference = po?.merchant_reference ?? "";
  data.qty = po?.qty ?? 1;
  // Lo que se entrega solo sale de la base cuando el pago está verificado.
  data.delivery = data.status === "verified" ? po?.delivery ?? null : null;
  data.delivery_type = po?.delivery?.type ?? null;
  data.ship_to = po?.shipping ? `${po.shipping.address}, ${po.shipping.city}` : null;
  data.icons = await platformIcons();
  if (data.plan) data.merchant = { name: "Paynext", logo: null };
  else data.merchant.logo = publicUrl("logos", data.merchant.logo);
  data.entities = (data.entities as Array<{ id: string; name: string; icon: string | null; kind: string }>)
    .map((e) => ({ ...e, icon: publicUrl("entity-icons", e.icon) }));
  return data;
}

function token(body: Record<string, unknown>): string {
  if (typeof body.token !== "string" || !TOKEN.test(body.token)) throw new Fail("order_not_found", 404);
  return body.token;
}

/** Base64 → bytes, solo JPEG real (el navegador lo reduce antes de enviarlo). */
function decodeJpeg(v: unknown): Uint8Array {
  if (typeof v !== "string" || v.length < 100 || v.length > 2_800_000 || !/^[A-Za-z0-9+/]+=*$/.test(v)) throw new Fail("invalid_image");
  let bin: string;
  try { bin = atob(v); } catch { throw new Fail("invalid_image"); }
  const b = Uint8Array.from(bin, (c) => c.charCodeAt(0));
  if (b.length > 2_000_000 || b[0] !== 0xff || b[1] !== 0xd8 || b[2] !== 0xff) throw new Fail("invalid_image");
  return b;
}

function b64(b: Uint8Array): string {
  let s = ""; for (let i = 0; i < b.length; i += 0x8000) s += String.fromCharCode(...b.subarray(i, i + 0x8000));
  return btoa(s);
}

async function readWithModel(apiKey: string, bytes: Uint8Array): Promise<string | null> {
  const ctl = new AbortController(); const timer = setTimeout(() => ctl.abort(), 75000);
  // Es una transcripción: con poco razonamiento responde mucho antes. Si el modelo configurado no admite el parámetro, se repite sin él.
  const ask = (reasoning: boolean) => fetch("https://api.openai.com/v1/responses", {
    method: "POST", signal: ctl.signal,
    headers: { Authorization: `Bearer ${apiKey}`, "Content-Type": "application/json" },
    body: JSON.stringify({
      model: Deno.env.get("OPENAI_VISION_MODEL") || "gpt-6.1-terra", store: false, max_output_tokens: 4000,
      ...(reasoning ? { reasoning: { effort: "low" } } : {}),
      input: [{ role: "user", content: [
        { type: "input_text", text: buildPrompt() },
        { type: "input_image", image_url: "data:image/jpeg;base64," + b64(bytes), detail: "original" },
      ] }],
      text: { format: { type: "json_schema", name: "bank_transfer_receipt", strict: true, schema: SCHEMA } },
    }),
  });
  try {
    let r = await ask(true);
    if (r.status === 400) r = await ask(false);
    if (!r.ok) { console.error("openai status", r.status); if (r.status === 401) throw new Fail("receipts_unavailable", 503); if (r.status === 429) throw new Fail("receipts_busy", 503); return null; }
    const j = await r.json();
    if (j.status !== "completed") { console.error("openai incomplete", j.status, j.incomplete_details?.reason); return null; }
    for (const item of j.output ?? []) for (const c of item.content ?? []) if (c.type === "output_text") return c.text as string;
    return null;
  } catch (e) {
    if (e instanceof Fail) throw e;
    console.error("openai error", e instanceof Error ? e.name : "error");
    // La demora es del servicio de lectura, no de la imagen del comprador.
    if (e instanceof Error && e.name === "AbortError") throw new Fail("receipts_slow", 503);
    return null;
  } finally { clearTimeout(timer); }
}

async function handle(body: Record<string, unknown>, req: Request) {
  switch (body.action) {
    case "link": {
      const { m, l, methods, needsShipping, product } = await loadLink(body.merchant, body.link);
      const { data: ic } = await db.from("platform_icons").select("key, icon_path");
      const icons: Record<string, string | null> = {};
      for (const r of ic ?? []) icons[r.key] = publicUrl("entity-icons", r.icon_path);
      return {
        icons,
        merchant: { name: m.trade_name, logo: publicUrl("logos", m.logo_path) },
        link: { title: l.title, amount: l.amount, currency: l.currency, choice: !!l.choice, amount_usd: l.amount_usd },
        methods, expiry_min: m.order_expiry_min, needs_shipping: needsShipping,
        // El enlace que entrega cada variante no sale hasta que el pago esté verificado.
        product: product && (product.variants.length || product.ask_quantity)
          ? { ...product, variants: product.variants.map(({ url: _url, ...v }) => v) } : null,
      };
    }
    case "open": {
      const { m, l, methods, needsShipping, product } = await loadLink(body.merchant, body.link);
      const method = body.method;
      if ((method !== "transfer" && method !== "binance") || !methods.includes(method as string)) throw new Fail("method_unavailable");
      const email = typeof body.email === "string" ? body.email.trim() : "";
      if (!EMAIL.test(email)) throw new Fail("invalid_email");
      const shipping = needsShipping ? shippingData(body.shipping) : null;
      const cur = l.choice ? (method === "binance" ? "USD" : "PYG") : l.currency;
      let amount = (l.choice && method === "binance" ? l.amount_usd : l.amount) as number | null;
      const variant = product?.variants.length ? product.variants.find((v) => v.id === body.variant) : undefined;
      if (product?.variants.length && !variant) throw new Fail("invalid_variant");
      // Una variante con precio propio solo se cobra en las monedas que tenga cargadas.
      if (variant && (variant.price != null || variant.price_usd != null)) {
        const own = cur === "USD" ? variant.price_usd : variant.price;
        if (own == null) throw new Fail("method_unavailable");
        amount = Number(own);
      }
      const qty = product?.ask_quantity && amount != null ? Number(body.qty ?? 1) : 1;
      if (!Number.isInteger(qty) || qty < 1 || qty > 20) throw new Fail("invalid_quantity");
      if (product && qty > (variant ? variant.available! : product.available)) throw new Fail("not_enough_stock", 409);
      if (amount != null) amount = Math.round(Number(amount) * qty * 100) / 100;
      if (amount == null) {
        amount = Number(body.amount);
        if (cur === "USD") {
          if (!Number.isFinite(amount) || amount < 1 || amount > 100_000 || Math.round(amount * 100) !== amount * 100) throw new Fail("invalid_amount");
        } else if (!Number.isFinite(amount) || amount < 1000 || amount > 500_000_000 || !Number.isInteger(amount)) throw new Fail("invalid_amount");
      }
      // Freno básico contra creación masiva de órdenes.
      const since = new Date(Date.now() - 10 * 60_000).toISOString();
      const { count } = await db.from("orders").select("id", { count: "exact", head: true }).eq("merchant_id", m.id).eq("status", "pending").gte("created_at", since);
      if ((count ?? 0) >= 100) throw new Fail("too_many_requests", 429);
      const { data, error } = await db.rpc("engine_create_order", {
        p_merchant: m.id, p_method: method, p_amount: amount, p_currency: cur, p_link: l.id,
        p_product_name: variant ? `${l.title} · ${variant.name}` : l.title, p_customer_email: email, p_qty: qty,
      });
      if (error) throw new Fail(/quota_exceeded|method_unavailable|merchant_inactive/.exec(error.message)?.[0] ?? "order_failed");
      if (shipping) await db.from("orders").update({ shipping }).eq("public_token", data.token);
      if (variant) {
        const { data: po } = await db.from("orders").select("delivery").eq("public_token", data.token).maybeSingle();
        if (po?.delivery) await db.from("orders").update({ delivery: { ...po.delivery, variant: variant.name, variant_id: variant.id, ...(po.delivery.type === "link" ? { url: variant.url } : {}) } }).eq("public_token", data.token);
      }
      return await view(data.token).then((v) => ({ token: data.token, order: v }));
    }
    case "view":
      return { order: await view(token(body)) };
    case "plan_options": {
      await callerMerchant(req);
      const { methods } = await loadPlatform();
      return { methods };
    }
    case "plan_open": {
      const { m, email } = await callerMerchant(req);
      if (!["pending_review", "paused", "active"].includes(m.account_status)) throw new Fail("account_not_ready", 403);
      const method = body.method;
      if (method !== "transfer" && method !== "binance") throw new Fail("method_unavailable");
      if (typeof body.plan !== "string" || !/^[0-9a-f-]{36}$/.test(body.plan)) throw new Fail("plan_not_found", 404);
      const { p, methods } = await loadPlatform();
      if (!methods.includes(method)) throw new Fail("method_unavailable");
      const { data: pl } = await db.from("plans").select("id, name, price_pyg, price_usd, active").eq("id", body.plan).maybeSingle();
      if (!pl || !pl.active) throw new Fail("plan_not_found", 404);
      // Con un cambio de plan ya pagado, los meses que se sumen son de ese plan.
      const { data: nx } = await db.from("merchants").select("next_plan_id, next_plan_from").eq("id", m.id).maybeSingle();
      if (nx?.next_plan_from && new Date(nx.next_plan_from) > new Date() && nx.next_plan_id !== pl.id) throw new Fail("plan_change_locked", 409);
      const cur = method === "binance" ? "USD" : "PYG";
      const amount = method === "binance" ? pl.price_usd : pl.price_pyg;
      if (amount == null || Number(amount) <= 0) throw new Fail("method_unavailable");
      // Si ya hay una orden vigente para este mismo plan y método, se sigue con esa.
      const { data: open } = await db.from("orders").select("public_token").eq("payer_merchant_id", m.id).eq("plan_id", pl.id)
        .eq("method", method).eq("status", "pending").gt("expires_at", new Date().toISOString()).order("created_at", { ascending: false }).limit(1).maybeSingle();
      if (open) return { token: open.public_token };
      const { data, error } = await db.rpc("engine_create_order", {
        p_merchant: p.id, p_method: method, p_amount: amount, p_currency: cur,
        p_product_name: `Plan ${pl.name} · 1 mes`, p_customer_email: email, p_customer_name: m.trade_name ?? "",
      });
      if (error) throw new Fail("order_failed");
      await db.from("orders").update({ plan_id: pl.id, payer_merchant_id: m.id }).eq("id", data.id);
      return { token: data.token };
    }
    case "credits_open": {
      const { m, email } = await callerMerchant(req);
      if (m.account_status !== "active") throw new Fail("account_not_ready", 403);
      const method = body.method;
      if (method !== "transfer" && method !== "binance") throw new Fail("method_unavailable");
      const { p, methods } = await loadPlatform();
      if (!methods.includes(method)) throw new Fail("method_unavailable");
      const { data: cs } = await db.from("credit_settings").select("price_pyg, price_usd, min_qty").maybeSingle();
      if (!cs) throw new Fail("plans_unavailable", 503);
      const qty = Number(body.qty);
      if (!Number.isInteger(qty) || qty < cs.min_qty || qty > 100_000) throw new Fail("invalid_quantity");
      const cur = method === "binance" ? "USD" : "PYG";
      const amount = method === "binance" ? Math.round(qty * Number(cs.price_usd ?? 0) * 100) / 100 : qty * cs.price_pyg;
      if (!(amount > 0)) throw new Fail("method_unavailable");
      const { data: open } = await db.from("orders").select("public_token").eq("payer_merchant_id", m.id).eq("credit_qty", qty)
        .eq("method", method).eq("amount", amount).eq("status", "pending").gt("expires_at", new Date().toISOString()).order("created_at", { ascending: false }).limit(1).maybeSingle();
      if (open) return { token: open.public_token };
      const { data, error } = await db.rpc("engine_create_order", {
        p_merchant: p.id, p_method: method, p_amount: amount, p_currency: cur,
        p_product_name: `Créditos · ${qty} verificaciones`, p_customer_email: email, p_customer_name: m.trade_name ?? "",
      });
      if (error) throw new Fail("order_failed");
      const upd = await db.from("orders").update({ credit_qty: qty, payer_merchant_id: m.id }).eq("id", data.id);
      if (upd.error) throw new Fail("order_failed");
      return { token: data.token };
    }
    case "receipt": {
      const t = token(body);
      if (typeof body.entity !== "string" || !/^[0-9a-f-]{36}$/.test(body.entity)) throw new Fail("invalid_entity");
      const apiKey = Deno.env.get("OPENAI_API_KEY");
      if (!apiKey) throw new Fail("receipts_unavailable", 503);
      const bytes = decodeJpeg(body.image);
      const { data: o } = await db.from("orders").select("id, merchant_id, amount, status, method, expires_at").eq("public_token", t).maybeSingle();
      if (!o) throw new Fail("order_not_found", 404);
      if (o.method !== "transfer" || o.status !== "pending" || new Date(o.expires_at) < new Date()) throw new Fail("order_closed");
      const { data: ent } = await db.from("bank_entities").select("id, payer_id_kind").eq("id", body.entity).eq("active", true).maybeSingle();
      if (!ent) throw new Fail("invalid_entity");
      let payer: { phone: string; name: string } | undefined;
      if (ent.payer_id_kind === "phone_last4") {
        const phone = phoneNumber(body.phone);
        const name = typeof body.name === "string" ? body.name.replace(/\s+/g, " ").trim() : "";
        if (!phone) throw new Fail("invalid_phone");
        if (name.length > 80 || words(name).length < 2) throw new Fail("invalid_payer_name");
        payer = { phone, name };
      }
      const { data: acct } = await db.from("bank_accounts").select("holder, number").eq("merchant_id", o.merchant_id).eq("bank", "Solar Banco").eq("active", true).order("created_at").limit(1).maybeSingle();
      if (!acct) throw new Fail("method_unavailable");
      // Tope de lecturas por orden (cada una cuesta). El incremento es atómico.
      const { data: att } = await db.rpc("engine_receipt_attempt", { p_token: t });
      if (att !== true) throw new Fail("too_many_attempts", 429);
      const text = await readWithModel(apiKey, bytes);
      const x = text ? parseExtraction(text) : null;
      if (!x) throw new Fail("receipt_unreadable");
      const v = judge(x, { amount: Number(o.amount), holder: acct.holder, number: acct.number }, payer);
      if (!v.ok) throw new Fail("receipt_" + v.reason, 422);
      const path = `${o.merchant_id}/${o.id}.jpg`;
      const up = await db.storage.from("receipts").upload(path, bytes, { contentType: "image/jpeg", upsert: true });
      if (up.error) throw new Fail("server_error", 500);
      // Se guarda la lectura sin el identificador completo de cuentas.
      const keep = Object.fromEntries(Object.entries(x).filter(([k]) => !k.includes("identifier") && !k.includes("account")).map(([k, f]) => [k, f.value]));
      await db.from("orders").update({ receipt_path: path, receipt_data: { ...keep, dest_account: v.destAccount } }).eq("id", o.id);
      const { error } = await db.rpc("engine_set_payer", { p_token: t, p_entity: ent.id, p_identifier: v.identifier, p_name: v.payerName });
      if (error) throw new Fail(/invalid_identifier|invalid_entity|order_not_found/.exec(error.message)?.[0] ?? "order_failed");
      return { order: await view(t) };
    }
    case "binance": {
      const t = token(body);
      const txId = typeof body.txid === "string" ? body.txid.trim() : "";
      if (!TX_ID.test(txId)) throw new Fail("binance_invalid_id");
      const att = await db.rpc("engine_binance_attempt", { p_token: t });
      const a = att.data as { error?: string; order_id?: string; merchant_id?: string; amount?: number; created_at?: string } | null;
      if (!a) throw new Fail("order_failed");
      if (a.error) throw new Fail(a.error, a.error === "too_many_attempts" ? 429 : 400);
      const { data: raw } = await db.rpc("read_merchant_credential", { p_merchant: a.merchant_id, p_kind: "binance" });
      let creds: { apiKey: string; apiSecret: string } | null = null;
      try { creds = raw ? JSON.parse(raw as string) : null; } catch { creds = null; }
      if (!creds?.apiKey || !creds?.apiSecret) throw new Fail("binance_unavailable", 503);
      const since = new Date(a.created_at!).getTime() - 5 * 60_000;
      const got = await fetchTransactions(creds.apiKey, creds.apiSecret, since);
      if (!got.ok) throw new Fail(got.reason === "busy" ? "binance_busy" : "binance_unavailable", 503);
      const v = matchTransaction(got.rows, txId, { amount: Number(a.amount), createdAt: a.created_at! });
      if (!v.ok) throw new Fail("binance_" + v.reason, 422);
      const { error } = await db.rpc("engine_binance_approve", { p_token: t, p_tx_id: v.txId, p_tx_time: v.time.toISOString(), p_amount: v.amount, p_currency: v.currency, p_payer: v.payer });
      if (error) throw new Fail(/binance_used|order_closed|order_not_found/.exec(error.message)?.[0] ?? "order_failed");
      // El comerciante ve el Order ID tal como lo cargó el cliente; la unicidad se controla con el ID interno de la operación.
      await db.from("orders").update({ reference: txId }).eq("public_token", t);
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
    if (raw.length > 3_000_000) throw new Fail("bad_request");
    const body = JSON.parse(raw);
    if (body && body.action !== "receipt" && raw.length > 4000) throw new Fail("bad_request");
    if (!body || typeof body !== "object") throw new Fail("bad_request");
    // Binance rechaza (HTTP 451) las IP de varias regiones. La consulta se ejecuta siempre en São Paulo.
    if (body.action === "binance" && Deno.env.get("SB_REGION") !== BINANCE_REGION && req.headers.get("x-relayed") !== "1") {
      const r = await fetch(`${url}/functions/v1/checkout`, {
        method: "POST",
        headers: { "Content-Type": "application/json", "x-region": BINANCE_REGION, "x-relayed": "1", Authorization: `Bearer ${Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")}` },
        body: raw,
      });
      return new Response(await r.text(), { status: r.status, headers });
    }
    return new Response(JSON.stringify(await handle(body, req)), { status: 200, headers });
  } catch (e) {
    if (e instanceof Fail) return new Response(JSON.stringify({ error: e.code }), { status: e.status, headers });
    console.error("checkout", e instanceof Error ? e.message : "error");
    return new Response(JSON.stringify({ error: "server_error" }), { status: 500, headers });
  }
});
