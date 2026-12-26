/*
 * Paynext — capa de datos del panel.
 * Carga la cuenta autenticada desde Supabase y la expone como window.PN_DATA
 * con la estructura que consume panel.js. Las escrituras pasan por window.PN_API.
 */
(function () {
  "use strict";

  const db = window.PN_DB;
  const TZ = -3 * 3600000;
  const DAY = 86400000;
  const HISTORY_DAYS = 90;

  const NOTIF_ROWS = [
    { id: "verified", label: "Pago verificado", detail: "Cada orden confirmada en tu cuenta bancaria o Binance Pay" },
    { id: "review", label: "Pago en revisión", detail: "El monto o la referencia no coinciden exactamente" },
    { id: "rejected", label: "Pago rechazado", detail: "Comprobante duplicado o inexistente" },
    { id: "webhook", label: "Fallas de webhook", detail: "Tres intentos de entrega sin respuesta 2xx" },
    { id: "mailbox", label: "Conexión de correo o Binance", detail: "Pérdida de acceso a la bandeja o a la API de lectura" },
    { id: "summary", label: "Resumen diario", detail: "Cobros, órdenes y comisiones del día anterior" }
  ];
  const NOTIF_CHANNELS = ["email", "telegram", "panel"];
  const NOTIF_DEFAULT = {
    verified: { email: false, telegram: false, panel: true },
    review: { email: true, telegram: false, panel: true },
    rejected: { email: true, telegram: false, panel: true },
    webhook: { email: true, telegram: false, panel: true },
    mailbox: { email: true, telegram: false, panel: true },
    summary: { email: false, telegram: false, panel: false }
  };
  const WEBHOOK_EVENTS = [
    { id: "order.created", label: "Orden creada" },
    { id: "order.paid", label: "Pago detectado" },
    { id: "order.verified", label: "Pago verificado" },
    { id: "order.review", label: "Pago en revisión" },
    { id: "order.rejected", label: "Pago rechazado" },
    { id: "order.expired", label: "Orden vencida" },
    { id: "link.disabled", label: "Link de pago desactivado" }
  ];

  function fail(error) {
    if (!error) return;
    const e = new Error(error.message || "Error de conexión");
    e.code = error.code;
    throw e;
  }
  async function ok(query) {
    const r = await query;
    fail(r.error);
    return r.data;
  }
  function initials(name) {
    return String(name || "").trim().split(/\s+/).slice(0, 2).map(function (w) { return w.charAt(0); }).join("").toUpperCase() || "P";
  }
  function localDate(iso) { return new Date(new Date(iso).getTime() + TZ).toISOString().slice(0, 10); }

  /* ---------- Transformaciones fila → modelo del panel ---------- */
  function mapMerchant(m) {
    return {
      id: m.id, slug: m.slug, publicKey: m.public_key, commerceId: m.commerce_code || null, merchantId: m.commerce_code ? "ID " + m.commerce_code : "mch_" + m.id.replace(/-/g, "").slice(0, 10),
      tradeName: m.trade_name, legalName: m.legal_name, ruc: m.ruc, category: m.category, city: m.city, address: m.address,
      email: m.email, phone: m.phone, website: m.website, whatsapp: m.whatsapp || "", defaultCurrency: m.default_currency, status: m.status,
      createdAt: m.created_at,
      accountStatus: m.account_status, onboardingStep: m.onboarding_step, planId: m.plan_id, credits: m.credits || 0, nextPlanId: m.next_plan_id || null, nextPlanFrom: m.next_plan_from || null,
      // Solo existe cuando la base ya permite configurar todos los comercios igual.
      primaryActive: m.primary_active,
      acceptsTransfer: m.accepts_transfer, acceptsBinance: m.accepts_binance, mailbox: m.mailbox_address || "",
      logoPath: m.logo_path, logoUrl: m.logo_path ? window.PN_CONFIG.supabaseUrl + "/storage/v1/object/public/logos/" + m.logo_path : null,
      activationRequestedAt: m.activation_requested_at, planExpiresAt: m.plan_expires_at
    };
  }
  function logoUrl(path) { return path ? window.PN_CONFIG.supabaseUrl + "/storage/v1/object/public/logos/" + path : null; }
  function mapStore(s) {
    return { id: s.id, commerceId: s.commerce_code || null, name: s.name, website: s.website || "", whatsapp: s.whatsapp || "", logoPath: s.logo_path, logoUrl: logoUrl(s.logo_path), category: s.category, active: s.active, createdAt: s.created_at,
      webhook: { url: s.webhook_url || "", secret: s.webhook_url ? s.webhook_secret : null, events: s.webhook_events, active: s.webhook_active, saved: !!s.webhook_url } };
  }
  function mapDebt(d) {
    return { id: d.id, storeId: d.store_id || null, email: d.email, amount: Number(d.amount), amountUsd: d.amount_usd == null ? null : Number(d.amount_usd), note: d.note || "", createdAt: d.created_at, paidAt: d.paid_at, orderId: d.orders ? "ORD-" + d.orders.number : null, paidAmount: d.paid_amount == null ? null : Number(d.paid_amount), paidCurrency: d.paid_currency };
  }
  function mapKey(k) { return { hint: k.hint, createdAt: k.created_at, lastUsed: k.last_used_at || null }; }
  function mapOrder(o) {
    const verifySeconds = o.status === "verified" && o.verified_at && o.detected_at
      ? Math.max(1, Math.round((new Date(o.verified_at) - new Date(o.detected_at)) / 1000)) : null;
    return {
      id: "ORD-" + o.number, uuid: o.id, storeId: o.store_id || null, createdAt: o.created_at, customer: o.customer_name, email: o.customer_email,
      product: o.product_name, productId: o.product_id, qty: o.qty, amount: Number(o.amount), currency: o.currency,
      method: o.method, status: o.status, reference: o.reference, merchantRef: o.merchant_reference || "", fromBank: o.from_bank, verifySeconds: verifySeconds,
      link: o.link_id, detectedAt: o.detected_at, verifiedAt: o.verified_at, expiresAt: o.expires_at,
      reviewReason: o.review_reason, rejectReason: o.reject_reason, receiptPath: o.receipt_path || null, debtAmount: o.debt_amount == null ? null : Number(o.debt_amount), delivery: o.delivery || null, shipping: o.shipping || null, origin: o.origin || "link", fee: o.fee == null ? null : Number(o.fee)
    };
  }
  function mapProduct(p, sold) {
    return { id: p.id, storeId: p.store_id || null, code: p.code || null, name: p.name, sku: p.sku || "", price: Number(p.price), currency: p.currency, stock: p.stock, active: p.active, description: p.description, sold: sold || 0, deliveryType: p.delivery_type || "none", deliveryUrl: p.delivery_url || "", deliveryText: p.delivery_text || "", variants: p.variants || [], askQuantity: !!p.ask_quantity, licenses: [], used: 0 };
  }
  function mapLink(l, uses) {
    return { id: l.id, storeId: l.store_id || null, title: l.title, slug: l.slug, amount: l.amount == null ? null : Number(l.amount), currency: l.currency, methods: l.methods, choice: !!l.choice, amountUsd: l.amount_usd == null ? null : Number(l.amount_usd), uses: uses || 0, limit: l.usage_limit, expires: l.expires_on, active: l.active, created: l.created_at, delivery: l.delivery || "none", productId: l.product_id || null, redirectUrl: l.redirect_url || "" };
  }
  function credMap(rows) {
    const o = {};
    (rows || []).forEach(function (r) { o[r.kind] = { hint: r.hint, status: r.status, detail: r.status_detail, checkedAt: r.checked_at }; });
    return o;
  }
  function mapPlan(p) { return { id: p.id, maxStores: p.max_stores || null, name: p.name, price: p.price_pyg, priceUsd: p.price_usd == null ? null : Number(p.price_usd), included: p.included_verifications, includedBinance: p.included_binance, storageMb: p.storage_mb, description: p.description, active: p.active, sort: p.sort }; }
  function mapEntity(e) { return { id: e.id, name: e.name, emailName: e.email_name, idKind: e.payer_id_kind, iconPath: e.icon_path, iconUrl: e.icon_path ? window.PN_CONFIG.supabaseUrl + "/storage/v1/object/public/entity-icons/" + e.icon_path : null, active: e.active, sort: e.sort }; }
  function buildDaily(orders, today) {
    const map = {};
    for (let d = HISTORY_DAYS - 1; d >= 0; d--) {
      const key = new Date(today.getTime() - d * DAY + TZ).toISOString().slice(0, 10);
      map[key] = { date: key, transfer: { count: 0, pyg: 0, failed: 0 }, binance: { count: 0, usd: 0, failed: 0 }, created: 0 };
    }
    orders.forEach(function (o) {
      const day = map[localDate(o.createdAt)];
      if (!day) return;
      day.created += 1;
      const slot = o.method === "binance" ? day.binance : day.transfer;
      if (o.status === "verified") {
        slot.count += 1;
        if (o.method === "binance") slot.usd += o.amount; else slot.pyg += o.amount;
      } else if (o.status === "rejected") slot.failed += 1;
    });
    return Object.keys(map).sort().map(function (k) { return map[k]; });
  }

  /* ---------- Carga ---------- */
  // La huella de la clave no se puede leer: hay que pedir las columnas una por una.
  async function apiKeyRows(mid) {
    const q = function (cols) { return db.from("api_keys").select(cols).eq("merchant_id", mid).order("created_at", { ascending: false }); };
    const r = await q("id, hint, created_at, last_used_at, store_id");
    // Sin varios comercios en la base todavía no existe store_id.
    return r.error && r.error.code === "42703" ? q("id, hint, created_at, last_used_at") : r;
  }
  async function load() {
    const sess = (await db.auth.getSession()).data.session;
    if (!sess) return null;
    const user = sess.user;
    const since = new Date(Date.now() - HISTORY_DAYS * DAY).toISOString();

    const profile = await ok(db.from("profiles").select("*").eq("id", user.id).single());
    const merchantRow = await ok(db.from("merchants").select("*").eq("owner_id", user.id).single());
    const mid = merchantRow.id;
    const res = await Promise.all([
      db.from("bank_accounts").select("*").eq("merchant_id", mid).order("created_at"),
      db.from("binance_accounts").select("*").eq("merchant_id", mid).maybeSingle(),
      db.from("products").select("*").eq("merchant_id", mid).order("created_at", { ascending: false }),
      db.from("payment_links").select("*").eq("merchant_id", mid).order("created_at", { ascending: false }),
      db.from("orders").select("*").eq("merchant_id", mid).gte("created_at", since).order("created_at", { ascending: false }).limit(2000),
      apiKeyRows(mid),
      db.from("webhook_endpoints").select("*").eq("merchant_id", mid).maybeSingle(),
      db.from("webhook_deliveries").select("*, orders(*)").eq("merchant_id", mid).order("created_at", { ascending: false }).limit(25),
      db.from("plans").select("*").order("sort").order("price_pyg"),
      db.from("bank_entities").select("*").order("sort").order("name"),
      db.from("merchant_credentials").select("kind, hint, status, status_detail, checked_at").eq("merchant_id", mid),
      db.from("stores").select("*").eq("merchant_id", mid).order("created_at").order("id"),
      db.from("debts").select("*, orders(number)").eq("merchant_id", mid).order("created_at", { ascending: false }).limit(500)
    ]);
    res.slice(0, 10).forEach(function (r) { fail(r.error); });
    const bank = res[0].data, binance = res[1].data, products = res[2].data, links = res[3].data;
    const orders = res[4].data.map(mapOrder);
    // Un juego de claves por comercio: "" es el primero.
    const keys = {};
    res[5].data.forEach(function (k) { const id = k.store_id || ""; if (!keys[id]) keys[id] = mapKey(k); });
    const key = keys[""] || null, hook = res[6].data, deliveries = res[7].data;
    const plans = res[8].data.map(mapPlan), entities = res[9].data.map(mapEntity);

    // Licencias cargadas: disponibles (con su código) y cuántas ya se entregaron.
    const lic = await db.from("product_licenses").select("*").eq("merchant_id", mid).order("created_at").limit(5000);
    const freeBy = {}, usedBy = {};
    (lic.data || []).forEach(function (k) {
      if (k.order_id) usedBy[k.product_id] = (usedBy[k.product_id] || 0) + 1;
      else (freeBy[k.product_id] = freeBy[k.product_id] || []).push({ id: k.id, code: k.code, variant: k.variant || "" });
    });

    const soldBy = {}, usesBy = {};
    orders.forEach(function (o) {
      if (o.productId && o.status === "verified") soldBy[o.productId] = (soldBy[o.productId] || 0) + o.qty;
      if (o.link && o.status === "verified") usesBy[o.link] = (usesBy[o.link] || 0) + 1;
    });

    const stored = profile.notif_prefs || {};
    const prefs = {};
    NOTIF_ROWS.forEach(function (r) { prefs[r.id] = Object.assign({}, NOTIF_DEFAULT[r.id], stored[r.id] || {}); });

    const today = new Date();
    const email = user.email || "";
    return {
      today: today.toISOString(),
      payBase: merchantRow.slug + "/",
      linkUrl: function (slug) {
        // El checkout vive junto al panel, tanto en el dominio propio como en las vistas de Netlify.
        return location.origin + location.pathname.split("/panel/")[0] + "/panel/checkout/?m=" + merchantRow.slug + "&l=" + slug;
      },
      merchant: mapMerchant(merchantRow),
      user: { id: user.id, name: profile.full_name || email.split("@")[0], initials: initials(profile.full_name || email), email: email, phone: profile.phone || merchantRow.phone || "", role: "Titular", isAdmin: !!profile.is_admin, provider: (user.app_metadata && user.app_metadata.provider) || "email" },
      channels: {
        bank: bank.map(function (a) { return { id: a.id, bank: a.bank, holder: a.holder, number: a.number, document: a.document || "", currency: a.currency, type: a.account_type, status: a.active ? "active" : "off" }; }),
        mailbox: { address: merchantRow.mailbox_address || "" },
        binance: binance ? { id: binance.id, payId: binance.pay_id, nickname: binance.nickname } : null
      },
      plans: plans,
      entities: entities,
      // Comercios además del primero. Si la base todavía no los admite, queda nulo y no se muestran.
      stores: res[11].error ? null : res[11].data.map(mapStore),
      // Si la base todavía no tiene deudas, queda nulo.
      debts: res[12].error ? null : res[12].data.map(mapDebt),
      platform: !!merchantRow.is_platform,
      credentials: credMap(res[10].error ? [] : res[10].data),
      products: products.map(function (p) { return Object.assign(mapProduct(p, soldBy[p.id]), { licenses: freeBy[p.id] || [], used: usedBy[p.id] || 0 }); }),
      orders: orders,
      daily: buildDaily(orders, today),
      links: links.map(function (l) { return mapLink(l, usesBy[l.id]); }),
      apiKeys: {
        publishable: merchantRow.public_key,
        secret: null,
        hint: key ? key.hint : null,
        createdAt: key ? key.createdAt : null,
        lastUsed: key ? key.lastUsed : null,
        byStore: keys,
        allowlist: merchantRow.ip_allowlist || [],
        requests24h: 0,
        errors24h: 0
      },
      webhook: hook ? { url: hook.url, secret: hook.secret, events: hook.events, active: hook.active, saved: true } : { url: "", secret: null, events: ["order.verified", "order.rejected", "order.expired"], active: true, saved: false },
      webhookEvents: WEBHOOK_EVENTS,
      deliveries: deliveries.map(function (d) {
        return { id: d.id, storeId: (d.orders && d.orders.store_id) || null, event: d.event, order: d.orders ? "ORD-" + d.orders.number : "—", at: d.created_at, code: d.status_code || 0, ms: d.duration_ms || 0, attempts: d.attempts };
      }),
      notifications: { rows: NOTIF_ROWS, channels: NOTIF_CHANNELS, prefs: prefs, telegram: profile.notif_telegram, email: profile.notif_email || email },
      settings: {
        timezone: merchantRow.timezone, language: merchantRow.language, orderExpiry: merchantRow.order_expiry_min,
        tolerancePYG: merchantRow.tolerance_pyg, toleranceUSD: Number(merchantRow.tolerance_usd),
        autoReview: merchantRow.auto_review, requireName: merchantRow.require_name, receiptEmail: merchantRow.receipt_email
      }
    };
  }

  /* ---------- Escrituras ---------- */
  function mid() { return window.PN_DATA.merchant.id; }
  const api = {
    async merchant(patch) {
      const row = {};
      const map = { tradeName: "trade_name", legalName: "legal_name", ruc: "ruc", category: "category", city: "city", address: "address", email: "email", phone: "phone", website: "website", defaultCurrency: "default_currency", status: "status", logoPath: "logo_path", primaryActive: "primary_active" };
      Object.keys(patch).forEach(function (k) { row[map[k]] = patch[k]; });
      await ok(db.from("merchants").update(row).eq("id", mid()));
    },
    async settings(s, defaultCurrency) {
      await ok(db.from("merchants").update({
        order_expiry_min: s.orderExpiry, tolerance_pyg: s.tolerancePYG, tolerance_usd: s.toleranceUSD,
        require_name: s.requireName, auto_review: s.autoReview, receipt_email: s.receiptEmail,
        timezone: s.timezone, language: s.language, default_currency: defaultCurrency
      }).eq("id", mid()));
    },
    /* Claves cifradas: viajan a una función segura y nunca vuelven al navegador */
    async saveCredential(kind, payload) {
      const r = await db.functions.invoke("save-credential", { body: Object.assign({ kind: kind }, payload) });
      if (r.error) {
        let msg = "";
        try { msg = (await r.error.context.json()).error || ""; } catch (e) { /* sin cuerpo */ }
        const e = new Error(msg || "No pudimos guardar la clave. Intentá de nuevo.");
        e.userMessage = !!msg;
        throw e;
      }
      return { hint: r.data.hint, status: r.data.status, detail: r.data.detail || "" };
    },
    /* Pago del plan: la función verifica la sesión y crea la orden contra el comercio de la plataforma */
    // Devuelve null mientras la cuenta no tenga créditos habilitados en la base.
    async creditPrice() {
      const r = await db.from("credit_settings").select("price_pyg, price_usd, min_qty").maybeSingle();
      return r.error || !r.data ? null : { pyg: r.data.price_pyg, usd: r.data.price_usd == null ? null : Number(r.data.price_usd), min: r.data.min_qty };
    },
    async saveCreditPrice(c) { await ok(db.from("credit_settings").update({ price_pyg: c.pyg, price_usd: c.usd, min_qty: c.min }).eq("id", true).select().single()); },
    async refunds() {
      const r = await db.from("refunds").select("*").eq("merchant_id", mid()).order("created_at", { ascending: false }).limit(20);
      return r.error ? null : r.data;
    },
    async refundQuote(credits, plan, method) { return ok(db.rpc("refund_quote", { p_credits: credits, p_plan: plan, p_method: method })); },
    async requestRefund(credits, plan, method, total) {
      const r = await db.rpc("request_refund", { p_credits: credits, p_plan: plan, p_method: method, p_expected: total });
      if (!r.error) return r.data;
      const MSG = { refund_changed: "El monto cambió con tu último consumo. Revisalo y confirmá de nuevo.", refund_empty: "No hay un monto para reembolsar.", refund_method: "Ese medio ya no está disponible en tu cuenta.", refund_unavailable: "Tu cuenta no puede pedir un reembolso en este momento." };
      const e = new Error(MSG[r.error.message] || "No pudimos registrar el pedido. Intentá de nuevo."); e.userMessage = true; throw e;
    },
    async adminRefunds() { return ok(db.from("refunds").select("*").order("created_at", { ascending: false }).limit(200)); },
    async adminMarkRefund(id) { await ok(db.rpc("refund_mark_paid", { p_id: id })); },
    async adminUsers() { return ok(db.rpc("admin_users")); },
    async planUsage() { return ok(db.rpc("plan_usage")); },
    async schedulePlan(planId) { await ok(db.rpc("schedule_plan_change", { p_plan: planId })); },
    async planCall(body) {
      const sess = (await db.auth.getSession()).data.session;
      if (!sess) throw new Error("Tu sesión venció. Ingresá de nuevo.");
      let r;
      try {
        r = await fetch(window.PN_CONFIG.supabaseUrl + "/functions/v1/checkout", {
          method: "POST",
          headers: { "Content-Type": "application/json", apikey: window.PN_CONFIG.supabaseKey, Authorization: "Bearer " + sess.access_token },
          body: JSON.stringify(body)
        });
      } catch (x) { throw new Error("No pudimos conectarnos. Revisá tu conexión e intentá de nuevo."); }
      const j = await r.json().catch(function () { return {}; });
      if (!r.ok) {
        const MSG = { plans_unavailable: "El pago de planes no está disponible en este momento. Escribinos y lo resolvemos.", method_unavailable: "Ese medio de pago no está disponible para este plan.", plan_not_found: "Ese plan ya no está disponible.", account_not_ready: "Terminá de cargar los datos de tu cuenta antes de pagar.", invalid_quantity: "Revisá la cantidad de créditos.", plan_change_locked: "Ya pagaste el cambio de plan. Los próximos meses se pagan con el plan nuevo." };
        const e = new Error(MSG[j.error] || "No pudimos preparar el pago. Intentá de nuevo."); e.userMessage = true; throw e;
      }
      return j;
    },
    async removeCredential(kind) {
      const r = await db.functions.invoke("save-credential", { body: { kind: kind, action: "delete" } });
      if (r.error) throw new Error("No pudimos quitar la clave.");
    },
    async mailbox(address) { await ok(db.from("merchants").update({ mailbox_address: address }).eq("id", mid())); },
    async addBank(a) {
      const r = await ok(db.from("bank_accounts").insert({ merchant_id: mid(), bank: a.bank, holder: a.holder, account_type: a.type, currency: a.currency, number: a.number, document: a.document || "" }).select().single());
      await ok(db.from("merchants").update({ accepts_transfer: true }).eq("id", mid()));
      return { id: r.id, bank: r.bank, holder: r.holder, number: r.number, document: r.document || "", currency: r.currency, type: r.account_type, status: "active" };
    },
    async removeBank(id) {
      await ok(db.from("bank_accounts").delete().eq("id", id));
      const left = await ok(db.from("bank_accounts").select("id").eq("merchant_id", mid()));
      if (!(left || []).length) await ok(db.from("merchants").update({ accepts_transfer: false }).eq("id", mid()));
    },
    async binance(payId, nickname) {
      const r = await ok(db.from("binance_accounts").upsert({ merchant_id: mid(), pay_id: payId, nickname: nickname }, { onConflict: "merchant_id" }).select().single());
      await ok(db.from("merchants").update({ accepts_binance: true }).eq("id", mid()));
      return { id: r.id, payId: r.pay_id, nickname: r.nickname };
    },
    async removeBinance() {
      await ok(db.from("binance_accounts").delete().eq("merchant_id", mid()));
      await ok(db.from("merchants").update({ accepts_binance: false }).eq("id", mid()));
    },
    async saveProduct(p) {
      const row = { merchant_id: mid(), name: p.name, sku: p.sku || null, price: p.price, currency: p.currency, stock: p.stock, active: p.active, description: p.description || "" };
      if (p.deliveryType && p.deliveryType !== "none") Object.assign(row, { delivery_type: p.deliveryType, delivery_url: p.deliveryType === "link" ? p.deliveryUrl : null, delivery_text: p.deliveryType === "digital" ? p.deliveryText : null });
      if ((p.variants || []).length || p.askQuantity || p.hadOptions) Object.assign(row, { variants: p.variants || [], ask_quantity: !!p.askQuantity });
      if (!p.id && p.storeId) row.store_id = p.storeId;
      const q = p.id ? db.from("products").update(row).eq("id", p.id) : db.from("products").insert(row);
      const r = await ok(q.select().single());
      // Los links que venden este producto cobran su precio actual (los de monto libre quedan igual).
      if (p.id && !(p.variants || []).length) {
        const sync = function (change, column, value) {
          return ok(db.from("payment_links").update(change).eq("product_id", r.id).eq("delivery", "product").eq(column, value).not("amount", "is", null));
        };
        if (p.currency === "PYG") await sync({ amount: p.price }, "currency", "PYG");
        else {
          await sync({ amount: p.price }, "currency", "USD");
          await sync({ amount_usd: p.price }, "choice", true);
        }
      }
      let licenses = p.licenses || [];
      if (p.codes) {
        // Se quitan las que el comerciante borró (solo si siguen libres) y se agregan las nuevas.
        const key = function (k) { return k.variant + "\n" + k.code; };
        const want = p.codes.map(key), have = licenses.map(key);
        const gone = licenses.filter(function (k) { return want.indexOf(key(k)) < 0; }).map(function (k) { return k.id; });
        const add = p.codes.filter(function (k) { return have.indexOf(key(k)) < 0; });
        const byVariant = add.some(function (k) { return k.variant; });
        for (let i = 0; i < gone.length; i += 100) await ok(db.from("product_licenses").delete().in("id", gone.slice(i, i + 100)).is("order_id", null));
        if (add.length) await ok(db.from("product_licenses").upsert(add.map(function (k) {
          const row = { merchant_id: mid(), product_id: r.id, code: k.code };
          if (byVariant) row.variant = k.variant;
          return row;
        }), { onConflict: "product_id,code", ignoreDuplicates: true }));
        const free = await ok(db.from("product_licenses").select("*").eq("product_id", r.id).is("order_id", null).order("created_at"));
        licenses = free.map(function (k) { return { id: k.id, code: k.code, variant: k.variant || "" }; });
      }
      return Object.assign(mapProduct(r, p.sold), { licenses: licenses, used: p.used || 0 });
    },
    async toggleProduct(id, active) { await ok(db.from("products").update({ active: active }).eq("id", id)); },
    async addLink(l) {
      const row = { merchant_id: mid(), title: l.title, slug: l.slug, amount: l.amount, amount_usd: l.amountUsd || null, choice: !!l.choice, currency: l.currency, methods: l.methods, usage_limit: l.limit, expires_on: l.expires };
      if (l.storeId) row.store_id = l.storeId;
      if (l.delivery !== "none") Object.assign(row, { delivery: l.delivery, product_id: l.productId || null, redirect_url: l.redirectUrl || null });
      const r = await ok(db.from("payment_links").insert(row).select().single());
      return mapLink(r, 0);
    },
    async deleteLink(id) { await ok(db.from("payment_links").delete().eq("id", id)); },
    async receiptUrl(path) {
      const r = await db.storage.from("receipts").createSignedUrl(path, 120);
      if (r.error || !r.data) throw r.error || new Error("receipt");
      return r.data.signedUrl;
    },
    async platformIcons() {
      const rows = await ok(db.from("platform_icons").select("key, icon_path"));
      const o = {};
      rows.forEach(function (r) { o[r.key] = r.icon_path ? { path: r.icon_path, url: window.PN_CONFIG.supabaseUrl + "/storage/v1/object/public/entity-icons/" + r.icon_path } : null; });
      return o;
    },
    async savePlatformIcon(key, path) { await ok(db.from("platform_icons").upsert({ key: key, icon_path: path, updated_at: new Date().toISOString() })); },
    async toggleLink(id, active) { await ok(db.from("payment_links").update({ active: active }).eq("id", id)); },
    async resolveOrder(uuid, decision) { await ok(db.rpc("resolve_order", { p_order: uuid, p_decision: decision })); },
    async rotateKey(storeId) {
      return ok(storeId ? db.rpc("rotate_api_key", { p_store: storeId }) : db.rpc("rotate_api_key"));
    },
    async allowlist(list) { await ok(db.from("merchants").update({ ip_allowlist: list }).eq("id", mid())); },
    async webhook(w, storeId) {
      if (storeId) {
        const s = await ok(db.from("stores").update({ webhook_url: w.url, webhook_events: w.events, webhook_active: w.active }).eq("id", storeId).select().single());
        return mapStore(s).webhook;
      }
      const row = { merchant_id: mid(), url: w.url, events: w.events, active: w.active, updated_at: new Date().toISOString() };
      const r = await ok(db.from("webhook_endpoints").upsert(row, { onConflict: "merchant_id" }).select().single());
      return { url: r.url, secret: r.secret, events: r.events, active: r.active, saved: true };
    },
    async profile(p) {
      const uid = window.PN_DATA.user.id;
      await ok(db.from("profiles").update({ full_name: p.name, phone: p.phone }).eq("id", uid));
    },
    async notifications(n) {
      const uid = window.PN_DATA.user.id;
      await ok(db.from("profiles").update({ notif_prefs: n.prefs, notif_email: n.email, notif_telegram: n.telegram }).eq("id", uid));
    },
    async notificationPrefs() {
      const r = await ok(db.from("notification_prefs").select("telegram_chat_id, types, verified_at").eq("user_id", window.PN_DATA.user.id).maybeSingle());
      return r ? { chat: r.telegram_chat_id, types: r.types || [], verified: !!r.verified_at } : null;
    },
    async saveNotificationPrefs(chat, types) { await ok(db.rpc("save_notification_prefs", { p_chat_id: chat, p_types: types })); },
    async notificationTest() { await ok(db.rpc("send_notification_test")); },
    async email(newEmail) { await ok(db.auth.updateUser({ email: newEmail })); },
    async password(current, next) {
      const email = window.PN_DATA.user.email;
      const chk = await db.auth.signInWithPassword({ email: email, password: current });
      if (chk.error) { const e = new Error("La contraseña actual no es correcta."); e.code = "bad_current"; throw e; }
      await ok(db.auth.updateUser({ password: next }));
    },
    async signOut(scope) { await db.auth.signOut({ scope: scope || "local" }); },
    async sessions() {
      await window.PN_SESSION_READY;
      return ok(db.rpc("my_sessions"));
    },
    async revokeSession(id) { await ok(db.rpc("revoke_session", { p_id: id })); },
    async orders() {
      const since = new Date(Date.now() - HISTORY_DAYS * DAY).toISOString();
      const rows = await ok(db.from("orders").select("*").eq("merchant_id", mid()).gte("created_at", since).order("created_at", { ascending: false }).limit(2000));
      return rows.map(mapOrder);
    },
    buildDaily: buildDaily,

    /* Alta y estado de cuenta */
    async onboarding(patch) {
      const map = { onboardingStep: "onboarding_step", planId: "plan_id", acceptsTransfer: "accepts_transfer", acceptsBinance: "accepts_binance", tradeName: "trade_name", legalName: "legal_name", ruc: "ruc", category: "category", city: "city", phone: "phone", website: "website", mailbox: "mailbox_address", logoPath: "logo_path" };
      const row = {};
      Object.keys(patch).forEach(function (k) { row[map[k]] = patch[k]; });
      await ok(db.from("merchants").update(row).eq("id", mid()));
      if (patch.phone) {
        const uid = (await db.auth.getUser()).data.user.id;
        await db.from("profiles").update({ phone: patch.phone }).eq("id", uid);
      }
    },
    async uploadLogo(file) {
      const ext = file.type === "image/png" ? "png" : file.type === "image/webp" ? "webp" : "jpg";
      const path = mid() + "/logo-" + Date.now() + "." + ext;
      await ok(db.storage.from("logos").upload(path, file, { contentType: file.type, upsert: false }));
      return path;
    },
    async addStore(s) {
      const row = { merchant_id: mid(), name: s.name, website: s.website, logo_path: s.logoPath || null };
      if (s.category) row.category = s.category;
      return mapStore(await ok(db.from("stores").insert(row).select().single()));
    },
    async saveStore(id, s) {
      const row = { name: s.name, website: s.website, active: s.active };
      if (s.logoPath) row.logo_path = s.logoPath;
      if (s.category) row.category = s.category;
      return mapStore(await ok(db.from("stores").update(row).eq("id", id).select().single()));
    },
    async saveWhatsapp(storeId, phone) {
      const q = storeId ? db.from("stores").update({ whatsapp: phone }).eq("id", storeId) : db.from("merchants").update({ whatsapp: phone }).eq("id", mid());
      await ok(q.select("id").single());
    },
    async addDebt(d) {
      return mapDebt(await ok(db.from("debts").insert({ merchant_id: mid(), store_id: d.storeId, email: d.email, amount: d.amount, amount_usd: d.amountUsd, note: d.note }).select("*, orders(number)").single()));
    },
    async saveDebt(id, d) {
      return mapDebt(await ok(db.from("debts").update({ amount: d.amount, amount_usd: d.amountUsd, note: d.note }).eq("id", id).select("*, orders(number)").single()));
    },
    async deleteDebt(id) { await ok(db.from("debts").delete().eq("id", id).select("id").single()); },
    async deleteStore(id) { await ok(db.from("stores").delete().eq("id", id)); },
    async submitActivation() { await ok(db.rpc("submit_for_activation")); },

    /* Administración */
    async adminMerchants() {
      const res = await Promise.all([
        db.from("merchants").select("*, bank_accounts(bank, holder, account_type, currency, number, document, active), binance_accounts(pay_id, nickname), merchant_credentials(kind, status, status_detail, checked_at)").order("created_at", { ascending: false }),
        db.from("profiles").select("id, full_name, notif_email, phone, is_admin")
      ]);
      fail(res[0].error); fail(res[1].error);
      const owners = {};
      res[1].data.forEach(function (p) { owners[p.id] = p; });
      return res[0].data.map(function (m) {
        // binance_accounts llega como objeto (un Pay ID por comercio), no como lista.
        const o = owners[m.owner_id] || {};
        return Object.assign(mapMerchant(m), { exempt: !!(m.is_platform || o.is_admin), ownerName: o.full_name || "", ownerEmail: o.notif_email || "", ownerPhone: o.phone || "", banks: m.bank_accounts || [], binance: [].concat(m.binance_accounts || [])[0] || null, credentials: m.merchant_credentials || [] });
      });
    },
    async notifications() {
      const r = await db.from("app_notifications").select("id, kind, body, created_at, read_at").order("created_at", { ascending: false }).limit(30);
      if (r.error) throw r.error;
      return r.data;
    },
    async markNotificationsRead(ids) { await db.rpc("mark_notifications_read", { p_ids: ids || null }); },
    // Órdenes y cuentas de un comercio, para que administración las vea como las ve su dueño.
    async adminMerchantActivity(id) {
      const since = new Date(Date.now() - HISTORY_DAYS * DAY).toISOString();
      const res = await Promise.all([
        db.from("merchants").select("trade_name").eq("id", id).single(),
        db.from("orders").select("*").eq("merchant_id", id).gte("created_at", since).order("created_at", { ascending: false }).limit(2000),
        db.from("bank_accounts").select("*").eq("merchant_id", id).order("created_at"),
        db.from("binance_accounts").select("*").eq("merchant_id", id).maybeSingle(),
        db.from("stores").select("*").eq("merchant_id", id).order("created_at")
      ]);
      res.forEach(function (r) { fail(r.error); });
      const bn = res[3].data;
      return {
        tradeName: res[0].data.trade_name,
        orders: res[1].data.map(mapOrder),
        channels: { bank: res[2].data.map(function (a) { return { bank: a.bank, number: a.number, currency: a.currency }; }), binance: bn ? { payId: bn.pay_id } : null },
        stores: res[4].data.map(mapStore)
      };
    },
    async adminSetStatus(id, status) { await ok(db.rpc("admin_set_account_status", { p_merchant: id, p_status: status })); },
    async savePlan(p) {
      const row = { name: p.name, price_pyg: p.price, price_usd: p.priceUsd || null, included_verifications: p.included, included_binance: p.includedBinance, storage_mb: p.storageMb, description: p.description || "", active: p.active, sort: p.sort || 0 };
      if (p.maxStores) row.max_stores = p.maxStores;
      const q = p.id ? db.from("plans").update(row).eq("id", p.id) : db.from("plans").insert(row);
      return mapPlan(await ok(q.select().single()));
    },
    async deletePlan(id) { await ok(db.from("plans").delete().eq("id", id)); },
    async saveEntity(e) {
      const row = { name: e.name, email_name: e.emailName, payer_id_kind: e.idKind, icon_path: e.iconPath || null, active: e.active, sort: e.sort || 0 };
      const q = e.id ? db.from("bank_entities").update(row).eq("id", e.id) : db.from("bank_entities").insert(row);
      return mapEntity(await ok(q.select().single()));
    },
    async uploadEntityIcon(file) {
      const ext = file.type === "image/png" ? "png" : file.type === "image/webp" ? "webp" : "jpg";
      const path = "icon-" + Date.now() + "-" + Math.random().toString(36).slice(2, 8) + "." + ext;
      await ok(db.storage.from("entity-icons").upload(path, file, { contentType: file.type, upsert: false }));
      return path;
    },
    async deleteEntity(id) { await ok(db.from("bank_entities").delete().eq("id", id)); }
  };

  window.PN_API = api;
  window.PN_LOAD = load;
})();
