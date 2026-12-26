// API pública para tiendas online. Autenticación con la clave secreta del comercio (Authorization: Bearer pn_sec_…).
// Base pública: https://paynext.com.py/api/v1   (netlify/edge-functions/paynext-api.js reenvía a esta función)
import { createClient } from "npm:@supabase/supabase-js@2";

const db = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, { auth: { persistSession: false } });
const CHECKOUT = Deno.env.get("CHECKOUT_BASE") ?? "https://paynext.com.py/panel/checkout/";
// Huella SHA-256 del API_PROXY_SECRET que tiene Netlify. La clave en sí no está en el código.
const PROXY_HASH = "6299f51f3b2945cf2e9b3b1da6882de5cf86c24761be7af836469ab3fa1ec431";

class ApiError extends Error {
  constructor(public status: number, public type: string, message: string, public param?: string) { super(message); }
}

const json = (status: number, body: unknown, extra: Record<string, string> = {}) =>
  new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json", "Cache-Control": "no-store", ...extra } });

const KEY = /^pn_sec_[a-f0-9]{64}$/;
const EMAIL = /^[^\s@]{1,64}@[^\s@]{1,190}\.[^\s@]{2,}$/;
const ORDER_ID = /^ord_(\d{1,12})$/;

async function sha256Hex(s: string): Promise<string> {
  const d = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(s));
  return Array.from(new Uint8Array(d)).map((b) => b.toString(16).padStart(2, "0")).join("");
}

/** Cuenta de la clave y comercio al que apunta la petición (store: null = el primero, undefined = todos). */
type Commerce = { store: string | null; code: string };
type Ctx = { id: string; keyStore: string | null; store: string | null | undefined; multi: boolean; commerces: Commerce[] };
// deno-lint-ignore no-explicit-any
const mine = (q: any, c: Ctx) => !c.multi || c.store === undefined ? q : c.store ? q.eq("store_id", c.store) : q.is("store_id", null);
const commerceId = (c: Ctx, store: string | null | undefined) => c.commerces.find((x) => x.store === (store ?? null))?.code || null;

/** Comercios de la cuenta. Vacío mientras la base no tenga los ID. */
async function commercesOf(merchantId: string): Promise<Commerce[]> {
  const main = await db.from("merchants").select("commerce_code").eq("id", merchantId).single();
  if (main.error?.code === "42703") return [];
  const rest = await db.from("stores").select("id, commerce_code").eq("merchant_id", merchantId);
  if (main.error || rest.error) throw new ApiError(500, "server_error", "Error interno. Intentá de nuevo.");
  return [{ store: null, code: String(main.data.commerce_code) }, ...(rest.data ?? []).map((s) => ({ store: s.id as string, code: String(s.commerce_code) }))];
}

/** Fija el comercio de la petición según su commerce_id. */
function useCommerce(c: Ctx, asked: unknown, required: boolean) {
  if (!c.commerces.length) return;
  c.multi = true;
  const code = asked == null || asked === "" ? "" : String(asked);
  if (code) {
    const found = c.commerces.find((x) => x.code === code);
    if (!found) throw new ApiError(404, "not_found", "No hay un comercio con ese commerce_id en tu cuenta.", "commerce_id");
    if (c.keyStore && found.store !== c.keyStore) throw new ApiError(403, "commerce_mismatch", "Esa clave es de otro comercio.", "commerce_id");
    c.store = found.store;
  } else if (c.keyStore) c.store = c.keyStore;
  else if (c.commerces.length === 1) c.store = null;
  else if (required) throw new ApiError(400, "invalid_request", "Falta commerce_id: tu cuenta tiene varios comercios.", "commerce_id");
  else c.store = undefined;
}

async function authenticate(req: Request): Promise<Ctx> {
  const m = /^Bearer\s+(\S+)$/i.exec(req.headers.get("authorization") ?? "");
  if (!m || !KEY.test(m[1])) throw new ApiError(401, "unauthorized", "Clave ausente o inválida.");
  const { data } = await db.rpc("engine_api_auth", { p_hash: "\\x" + await sha256Hex(m[1]) });
  if (!data) throw new ApiError(401, "unauthorized", "Clave ausente, revocada o inválida.");
  if (data.limited) throw new ApiError(429, "rate_limited", "Demasiadas solicitudes. Límite: 60 por minuto.");
  if (!data.active) throw new ApiError(403, "merchant_inactive", "El comercio no puede operar en este momento.");
  await checkIp(req, data.merchant_id as string);
  const id = data.merchant_id as string, keyStore = (data.store_id ?? null) as string | null;
  // La base informa el comercio de la clave solo cuando ya admite varios.
  return { id, keyStore, store: keyStore, multi: "store_id" in data, commerces: await commercesOf(id) };
}

// Misma dirección escrita de distintas formas (IPv6) se compara igual.
function canonicalIp(ip: string): string {
  const s = ip.trim().toLowerCase();
  if (!s.includes(":")) return s;
  try { return new URL(`http://[${s}]`).hostname.slice(1, -1); } catch { return s; }
}

// cf-connecting-ip la fija la red de Supabase. Por paynext.com.py es la IP de Netlify: ahí vale la que
// envía el reenvío, y solo si trae el secreto de Netlify (el cliente no puede falsearla).
async function clientIp(req: Request): Promise<string> {
  const token = req.headers.get("x-paynext-proxy");
  const proxied = !!token && await sha256Hex(token) === PROXY_HASH;
  return canonicalIp(req.headers.get(proxied ? "x-paynext-client-ip" : "cf-connecting-ip") ?? "");
}

/** Lista de IP permitidas del panel. Vacía = cualquiera. */
async function checkIp(req: Request, merchantId: string) {
  const { data, error } = await db.from("merchants").select("ip_allowlist").eq("id", merchantId).single();
  if (error) throw new ApiError(500, "server_error", "Error interno. Intentá de nuevo.");
  const list = (data.ip_allowlist ?? []) as string[];
  if (!list.length) return;
  const ip = await clientIp(req);
  if (!ip || !list.some((x) => canonicalIp(x) === ip)) {
    throw new ApiError(403, "ip_not_allowed", ip ? `La IP ${ip} no está en la lista de IP permitidas.` : "No pudimos comprobar tu IP. Vaciá la lista de IP permitidas o contactanos.");
  }
}

const COLS = "id, number, status, amount, currency, method, merchant_reference, reference, customer_name, customer_email, return_url, expires_at, created_at, verified_at, public_token, product_id, product_name, qty, delivery, shipping, products!product_id(*), store_id";

// deno-lint-ignore no-explicit-any
function shape(o: any, ctx: Ctx) {
  const out: Record<string, unknown> = {
    id: "ord_" + o.number, status: o.status, amount: Number(o.amount), currency: o.currency, method: o.method,
    reference: o.merchant_reference || null,
    commerce_id: commerceId(ctx, o.store_id),
    customer: { name: o.customer_name || null, email: o.customer_email || null },
    created_at: o.created_at, expires_at: o.expires_at,
  };
  if (o.product_id) out.product = { id: productId(o.products), name: o.product_name, variant_id: o.delivery?.variant_id ?? null, quantity: o.qty };
  if (o.shipping) out.shipping = o.shipping;
  // Lo entregado solo se informa con el pago verificado.
  const d = o.delivery;
  if (o.status === "verified" && d && d.type !== "redirect") {
    out.delivery = {
      type: d.type,
      ...(d.type === "license" ? { licenses: d.license ? String(d.license).split("\n") : [], pending: !!d.pending } : {}),
      ...(d.type === "link" ? { url: d.url ?? null } : {}),
      ...(d.type === "digital" ? { content: d.text ?? null } : {}),
    };
  }
  if (o.status === "pending") out.checkout_url = CHECKOUT + "?t=" + o.public_token;
  if (o.status === "verified" || o.status === "review") {
    out.payment = { method: o.method, bank_reference: o.reference || null, verified_at: o.verified_at };
  }
  return out;
}

function validReturnUrl(v: unknown): string | null {
  if (v == null || v === "") return null;
  if (typeof v !== "string" || v.length > 500) throw new ApiError(400, "invalid_request", "return_url no es válida.", "return_url");
  let u: URL;
  try { u = new URL(v); } catch { throw new ApiError(400, "invalid_request", "return_url no es una URL válida.", "return_url"); }
  const local = u.hostname === "localhost" || u.hostname === "127.0.0.1";
  if (u.protocol !== "https:" && !(u.protocol === "http:" && local)) throw new ApiError(400, "invalid_request", "return_url debe usar https.", "return_url");
  if (u.username || u.password) throw new ApiError(400, "invalid_request", "return_url no puede incluir credenciales.", "return_url");
  return u.toString();
}

// ID numérico corto que ve el comercio (products.code).
const productId = (p: { code?: number } | null | undefined) => p?.code != null ? String(p.code) : null;
const PRODUCT_ID = /^\d{6,9}$/;
const PRODUCT_COLS = "*";
const MAX_QTY = 20;

type Variant = { id: string; name: string; price?: number | null; price_usd?: number | null; url?: string };
// deno-lint-ignore no-explicit-any
type Product = any;

const variantsOf = (p: Product): Variant[] => Array.isArray(p.variants) ? p.variants : [];

/** Precio unitario en la moneda pedida, o null si el producto no lo tiene. */
function unitPrice(p: Product, v: Variant | undefined, currency: "PYG" | "USD"): number | null {
  if (v) {
    const own = currency === "USD" ? v.price_usd : v.price;
    return own == null ? null : Number(own);
  }
  return p.currency === currency ? Number(p.price) : null;
}

/** Licencias libres por variante ("" = sin variantes). La base devuelve hasta 1.000 filas por consulta. */
async function freeLicenses(ids: string[]): Promise<Record<string, number>> {
  const free: Record<string, number> = {};
  if (!ids.length) return free;
  for (let from = 0; from < 20_000; from += 1000) {
    const { data, error } = await db.from("product_licenses").select("*").in("product_id", ids).is("order_id", null).order("id").range(from, from + 999);
    if (error) throw new ApiError(500, "server_error", "Error interno. Intentá de nuevo.");
    for (const k of data ?? []) {
      const key = k.product_id + ":" + (k.variant ?? "");
      free[key] = (free[key] ?? 0) + 1;
    }
    if ((data ?? []).length < 1000) break;
  }
  return free;
}

async function shapeProducts(rows: Product[]) {
  const free = await freeLicenses(rows.filter((p) => p.delivery_type === "license").map((p) => p.id));
  return rows.map((p) => {
    // null = sin control de stock.
    const left = (v: string) => p.delivery_type === "license" ? free[p.id + ":" + v] ?? 0 : p.stock ?? null;
    const variants = variantsOf(p);
    return {
      id: productId(p), name: p.name, description: p.description || null, type: p.delivery_type ?? "none",
      price_pyg: variants.length ? null : unitPrice(p, undefined, "PYG"),
      price_usd: variants.length ? null : unitPrice(p, undefined, "USD"),
      available: variants.length ? null : left(""),
      variants: variants.map((v) => ({ id: v.id, name: v.name, price_pyg: unitPrice(p, v, "PYG"), price_usd: unitPrice(p, v, "USD"), available: left(v.id) })),
    };
  });
}

async function findProduct(ctx: Ctx, id: unknown): Promise<Product> {
  const code = typeof id === "number" || typeof id === "string" ? String(id) : "";
  if (!PRODUCT_ID.test(code)) throw new ApiError(404, "not_found", "El producto no existe.", "product_id");
  const { data } = await mine(db.from("products").select(PRODUCT_COLS).eq("merchant_id", ctx.id).eq("code", Number(code)).eq("active", true), ctx).maybeSingle();
  if (!data) throw new ApiError(404, "not_found", "El producto no existe o está pausado.", "product_id");
  return data;
}

function shippingData(v: unknown) {
  const o = (v && typeof v === "object" && !Array.isArray(v) ? v : {}) as Record<string, unknown>;
  const clean = (x: unknown) => typeof x === "string" ? x.replace(/\s+/g, " ").trim() : "";
  const s = { name: clean(o.name), phone: clean(o.phone), address: clean(o.address), city: clean(o.city) };
  if (s.name.length < 3 || s.name.length > 80 || !/^[+\d ()-]{6,30}$/.test(s.phone) || s.address.length < 5 || s.address.length > 200 || s.city.length < 2 || s.city.length > 60) {
    throw new ApiError(400, "invalid_request", "Un producto físico necesita shipping con name, phone, address y city.", "shipping");
  }
  return s;
}

/** Lo que aporta una orden de producto: precio calculado acá, nombre y entrega. */
async function productOrder(ctx: Ctx, body: Record<string, unknown>, asked: unknown) {
  if (body.amount !== undefined) throw new ApiError(400, "invalid_request", "Con product_id no envíes amount: el precio lo calcula Paynext.", "amount");
  const p = await findProduct(ctx, body.product_id);
  const variants = variantsOf(p);
  let v: Variant | undefined;
  if (variants.length) {
    v = variants.find((x) => x.id === String(body.variant_id));
    if (!v) throw new ApiError(400, "invalid_request", "Este producto necesita un variant_id válido.", "variant_id");
  } else if (body.variant_id != null && body.variant_id !== "") {
    throw new ApiError(400, "invalid_request", "Este producto no tiene variantes.", "variant_id");
  }
  const qty = body.quantity === undefined ? 1 : body.quantity;
  if (typeof qty !== "number" || !Number.isInteger(qty) || qty < 1 || qty > MAX_QTY) throw new ApiError(400, "invalid_request", `quantity es un entero de 1 a ${MAX_QTY}.`, "quantity");
  if (p.delivery_type === "link" && qty !== 1) throw new ApiError(400, "invalid_request", "Un producto que entrega un enlace se compra de a uno.", "quantity");

  const currency = asked ?? (unitPrice(p, v, "PYG") != null ? "PYG" : "USD");
  if (currency !== "PYG" && currency !== "USD") throw new ApiError(400, "invalid_request", "currency debe ser PYG o USD.", "currency");
  const unit = unitPrice(p, v, currency);
  if (unit == null) throw new ApiError(400, "method_unavailable", `Ese producto no tiene precio en ${currency}.`, "currency");

  if (p.delivery_type === "license") {
    const { count } = await db.from("product_licenses").select("id", { count: "exact", head: true }).eq("product_id", p.id).eq("variant", v?.id ?? "").is("order_id", null);
    if ((count ?? 0) < qty) throw new ApiError(409, "out_of_stock", "No hay licencias suficientes.", "quantity");
  } else if (p.stock != null && p.stock < qty) {
    throw new ApiError(409, "out_of_stock", "No hay stock suficiente.", "quantity");
  }

  const type = p.delivery_type ?? "none";
  const delivery = type === "none" ? null : {
    type, name: p.name,
    ...(type === "link" ? { url: v ? v.url : p.delivery_url } : {}),
    ...(type === "digital" && p.delivery_text ? { text: p.delivery_text } : {}),
    ...(v ? { variant: v.name, variant_id: v.id } : {}),
  };
  return {
    id: p.id as string, qty, currency: currency as "PYG" | "USD", amount: Math.round(unit * qty * 100) / 100,
    name: v ? `${p.name} · ${v.name}` : p.name as string, delivery,
    shipping: type === "physical" ? shippingData(body.shipping) : null,
  };
}

async function createOrder(ctx: Ctx, body: Record<string, unknown>) {
  const merchantId = ctx.id;
  const want = body.method;
  if (want !== undefined && want !== "transfer" && want !== "binance") throw new ApiError(400, "invalid_request", "method debe ser transfer o binance.", "method");
  // Si la tienda manda el método elegido por el comprador, la moneda se puede omitir.
  const asked = body.currency ?? (want === "transfer" ? "PYG" : want === "binance" ? "USD" : undefined);
  if (body.product_id === undefined && (body.variant_id !== undefined || body.quantity !== undefined)) {
    throw new ApiError(400, "invalid_request", "variant_id y quantity se usan junto con product_id.", "product_id");
  }
  const item = body.product_id === undefined ? null : await productOrder(ctx, body, asked);
  const currency = item ? item.currency : asked;
  if (currency !== "PYG" && currency !== "USD") throw new ApiError(400, "invalid_request", "currency debe ser PYG o USD.", "currency");
  const amount = item ? item.amount : typeof body.amount === "string" && /^\d+(\.\d{1,2})?$/.test(body.amount) ? Number(body.amount) : body.amount;
  if (typeof amount !== "number" || !Number.isFinite(amount)) throw new ApiError(400, "invalid_request", "amount debe ser un número.", "amount");
  if (currency === "PYG" && (!Number.isInteger(amount) || amount < 1000 || amount > 500_000_000)) throw new ApiError(400, "invalid_request", "En guaraníes el monto es entero, entre 1.000 y 500.000.000.", "amount");
  if (currency === "USD" && (amount < 1 || amount > 100_000 || Math.round(amount * 100) !== amount * 100)) throw new ApiError(400, "invalid_request", "En dólares el monto va de 1 a 100.000, con hasta dos decimales.", "amount");
  const method = currency === "PYG" ? "transfer" : "binance";
  if (want !== undefined && want !== method) throw new ApiError(400, "invalid_request", want === "binance" ? "Binance Pay cobra en USD." : "La transferencia cobra en PYG.", "currency");
  if (body.methods !== undefined) {
    if (!Array.isArray(body.methods) || !body.methods.every((m) => m === "transfer" || m === "binance")) throw new ApiError(400, "invalid_request", "methods solo admite transfer y binance.", "methods");
    if (!body.methods.includes(method)) throw new ApiError(400, "invalid_request", `Con ${currency} el método es ${method}; no está en methods.`, "methods");
  }
  const reference = body.reference == null ? "" : body.reference;
  if (typeof reference !== "string" || reference.length > 64 || /[\u0000-\u001f]/.test(reference)) throw new ApiError(400, "invalid_request", "reference debe ser texto de hasta 64 caracteres.", "reference");
  const cust = (body.customer ?? {}) as Record<string, unknown>;
  if (typeof cust !== "object" || Array.isArray(cust)) throw new ApiError(400, "invalid_request", "customer debe ser un objeto.", "customer");
  const cname = cust.name == null ? "" : cust.name, cemail = cust.email == null ? "" : cust.email;
  if (typeof cname !== "string" || cname.length > 80) throw new ApiError(400, "invalid_request", "customer.name es inválido.", "customer.name");
  if (typeof cemail !== "string" || (cemail && !EMAIL.test(cemail))) throw new ApiError(400, "invalid_request", "customer.email es inválido.", "customer.email");
  let expiresIn: number | null = null;
  if (body.expires_in !== undefined) {
    expiresIn = Number(body.expires_in);
    if (!Number.isInteger(expiresIn) || expiresIn < 5 || expiresIn > 1440) throw new ApiError(400, "invalid_request", "expires_in va de 5 a 1440 minutos.", "expires_in");
  }
  const returnUrl = validReturnUrl(body.return_url);

  const { data: m } = await db.from("merchants").select("accepts_binance").eq("id", merchantId).maybeSingle();
  if (method === "binance") {
    const { data: bn } = await db.from("binance_accounts").select("id").eq("merchant_id", merchantId).maybeSingle();
    const { data: cred } = await db.from("merchant_credentials").select("status").eq("merchant_id", merchantId).eq("kind", "binance").maybeSingle();
    if (!m?.accepts_binance || !bn || !cred || cred.status === "failed") throw new ApiError(400, "method_unavailable", "Tu comercio no tiene Binance Pay habilitado.", "currency");
  }
  if (reference) {
    const { data: dup } = await db.from("orders").select("number").eq("merchant_id", merchantId).eq("merchant_reference", reference).eq("status", "pending").gt("expires_at", new Date().toISOString()).maybeSingle();
    if (dup) throw new ApiError(409, "reference_in_use", `Ya existe una orden abierta con esa reference: ord_${dup.number}.`, "reference");
  }

  const { data: created, error } = await db.rpc("engine_create_order", {
    p_merchant: merchantId, p_method: method, p_amount: amount, p_currency: currency,
    p_product_name: item ? item.name : reference ? `Pedido ${reference}` : "Pago", p_customer_name: cname, p_customer_email: cemail,
    ...(item ? { p_product: item.id, p_qty: item.qty } : {}),
    ...(ctx.store ? { p_store: ctx.store } : {}),
  });
  if (error) {
    const code = /quota_exceeded|method_unavailable|merchant_inactive/.exec(error.message)?.[0];
    if (code === "quota_exceeded") throw new ApiError(403, "quota_exceeded", "Alcanzaste el límite de verificaciones de tu plan este mes.");
    if (code === "method_unavailable") throw new ApiError(400, "method_unavailable", "Tu comercio no puede cobrar con ese método.", "currency");
    if (code === "merchant_inactive") throw new ApiError(403, "merchant_inactive", "El comercio no puede operar en este momento.");
    console.error("api create", error.message);
    throw new ApiError(500, "server_error", "No pudimos crear la orden.");
  }
  const patch: Record<string, unknown> = { origin: "api", return_url: returnUrl, merchant_reference: reference };
  if (item?.delivery) patch.delivery = item.delivery;
  if (item?.shipping) patch.shipping = item.shipping;
  if (expiresIn) patch.expires_at = new Date(Date.now() + expiresIn * 60_000).toISOString();
  const { error: upErr } = await db.from("orders").update(patch).eq("id", created.id);
  if (upErr) {
    await db.from("orders").update({ status: "expired" }).eq("id", created.id);
    if (upErr.code === "23505") throw new ApiError(409, "reference_in_use", "Ya existe una orden abierta con esa reference.", "reference");
    console.error("api patch", upErr.message);
    throw new ApiError(500, "server_error", "No pudimos crear la orden.");
  }
  const { data: o } = await db.from("orders").select(COLS).eq("id", created.id).single();
  return shape(o, ctx);
}

async function handle(req: Request): Promise<Response> {
  const url = new URL(req.url);
  const path = url.pathname.replace(/^\/(functions\/v1\/)?api/, "").replace(/\/+$/, "");
  const ctx = await authenticate(req);

  const asked = url.searchParams.get("commerce_id");

  if (path === "/v1/products" && req.method === "GET") {
    useCommerce(ctx, asked, true);
    const { data, error } = await mine(db.from("products").select(PRODUCT_COLS).eq("merchant_id", ctx.id).eq("active", true), ctx).order("created_at", { ascending: false }).limit(200);
    if (error) throw new ApiError(500, "server_error", "Error interno. Intentá de nuevo.");
    return json(200, { data: await shapeProducts(data ?? []) });
  }
  const prod = /^\/v1\/products\/([^/]+)$/.exec(path);
  if (prod && req.method === "GET") {
    useCommerce(ctx, asked, false);
    return json(200, (await shapeProducts([await findProduct(ctx, prod[1])]))[0]);
  }
  if (path === "/v1/orders" && req.method === "POST") {
    const raw = await req.text();
    if (raw.length > 8000) throw new ApiError(400, "invalid_request", "El cuerpo es demasiado grande.");
    let body: unknown;
    try { body = JSON.parse(raw); } catch { throw new ApiError(400, "invalid_request", "El cuerpo debe ser JSON válido."); }
    if (!body || typeof body !== "object" || Array.isArray(body)) throw new ApiError(400, "invalid_request", "El cuerpo debe ser un objeto JSON.");
    const order = body as Record<string, unknown>;
    useCommerce(ctx, order.commerce_id ?? asked, true);
    return json(201, await createOrder(ctx, order));
  }
  if (path === "/v1/orders" && req.method === "GET") {
    useCommerce(ctx, asked, false);
    const limit = Math.max(1, Math.min(100, Number(url.searchParams.get("limit")) || 20));
    let q = mine(db.from("orders").select(COLS).eq("merchant_id", ctx.id), ctx).order("created_at", { ascending: false }).limit(limit);
    const st = url.searchParams.get("status");
    if (st && ["pending", "review", "verified", "rejected", "expired"].includes(st)) q = q.eq("status", st);
    const ref = url.searchParams.get("reference");
    if (ref) q = q.eq("merchant_reference", ref.slice(0, 64));
    const { data } = await q;
    return json(200, { data: (data ?? []).map((o) => shape(o, ctx)) });
  }
  const one = /^\/v1\/orders\/([^/]+)$/.exec(path);
  if (one && req.method === "GET") {
    const id = ORDER_ID.exec(one[1]);
    if (!id) throw new ApiError(404, "not_found", "La orden no existe.");
    useCommerce(ctx, asked, false);
    const { data: o } = await mine(db.from("orders").select(COLS).eq("merchant_id", ctx.id).eq("number", Number(id[1])), ctx).maybeSingle();
    if (!o) throw new ApiError(404, "not_found", "La orden no existe.");
    return json(200, shape(o, ctx));
  }
  if (path.startsWith("/v1/")) throw new ApiError(path.startsWith("/v1/orders") ? 405 : 404, "not_found", "Ruta o método no disponible.");
  throw new ApiError(404, "not_found", "Ruta no encontrada.");
}

Deno.serve(async (req) => {
  try {
    return await handle(req);
  } catch (e) {
    if (e instanceof ApiError) {
      return json(e.status, { error: { type: e.type, message: e.message, ...(e.param ? { param: e.param } : {}) } }, e.status === 429 ? { "Retry-After": "30" } : {});
    }
    console.error("api", e instanceof Error ? e.message : "error");
    return json(500, { error: { type: "server_error", message: "Error interno. Intentá de nuevo." } });
  }
});
