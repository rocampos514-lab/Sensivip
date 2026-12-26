/* Paynext — checkout del cliente. Flujo: correo → método → (banco de origen → datos y comprobante) | (Binance Pay → order ID) → verificación → pago verificado. */
(function () {
  "use strict";

  const CFG = window.PN_CONFIG;
  const params = new URLSearchParams(location.search);
  const MSLUG = params.get("m"), LSLUG = params.get("l"), TOKEN_Q = params.get("t");
  let PLAN = false; // pago del plan o de créditos de un comercio dentro de Paynext
  let CREDITS = 0;
  let RETURN = null; // órdenes creadas por API: URL a la que vuelve el comprador
  function returnUrl(status) {
    if (!RETURN || !O) return null;
    try {
      const u = new URL(RETURN);
      u.searchParams.set("order_id", O.order_id || "");
      u.searchParams.set("status", status);
      if (O.merchant_reference) u.searchParams.set("reference", O.merchant_reference);
      return u.toString();
    } catch (e) { return null; }
  }
  const backToShop = function (status, primary) {
    const u = returnUrl(status);
    return u ? '<div class="co-actions"><a class="btn ' + (primary === false ? "btn-ghost" : "btn-primary") + '" href="' + esc(u) + '">Regresar al comercio</a></div>' : "";
  };
  // Sin return_url, el botón lleva al sitio web cargado en el comercio.
  const shopSite = function () {
    const raw = String((O && O.merchant && O.merchant.website) || "").trim();
    if (!raw) return "";
    try {
      const u = new URL(/^https?:\/\//i.test(raw) ? raw : "https://" + raw);
      return u.hostname.indexOf(".") > 0 ? '<div class="co-actions"><a class="btn btn-primary" href="' + esc(u.toString()) + '">Regresar al comercio</a></div>' : "";
    } catch (e) { return ""; }
  };
  const stage = document.querySelector("[data-stage]");
  const $ = function (s, r) { return (r || document).querySelector(s); };
  const $$ = function (s, r) { return Array.prototype.slice.call((r || document).querySelectorAll(s)); };
  function esc(v) { return String(v == null ? "" : v).replace(/[&<>"']/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]; }); }
  const nf0 = new Intl.NumberFormat("es-PY", { maximumFractionDigits: 0 });
  const nf2 = new Intl.NumberFormat("es-PY", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  const money = function (v, cur) { return (cur === "USD" ? "US$ " + nf2.format(v) : "Gs. " + nf0.format(v)); };
  const moneyHTML = function (v, cur) { return "<small>" + (cur === "USD" ? "US$" : "Gs.") + "</small>" + (cur === "USD" ? nf2.format(v) : nf0.format(v)); };
  const initials = function (n) { return n.replace(/^(Banco|Financiera)\s+/i, "").split(/\s+/).filter(function (w) { return w.length > 2 || /^[A-Z]/.test(w); }).slice(0, 2).map(function (w) { return w.charAt(0); }).join("").toUpperCase(); };

  const ICON = {
    back: '<svg viewBox="0 0 20 20" aria-hidden="true"><path d="M12 4l-6 6 6 6"/></svg>',
    copy: '<svg viewBox="0 0 20 20" aria-hidden="true"><rect x="7" y="7" width="10" height="10" rx="2"/><path d="M13 7V5a2 2 0 00-2-2H5a2 2 0 00-2 2v6a2 2 0 002 2h2"/></svg>',
    bank: '<svg viewBox="0 0 20 20" aria-hidden="true"><path d="M2.5 8L10 3.5 17.5 8M4 8v7M8 8v7M12 8v7M16 8v7M2.5 17h15"/></svg>',
    binance: '<svg viewBox="0 0 20 20" aria-hidden="true"><path d="M10 2.5l2.5 2.5L10 7.5 7.5 5zM5 7.5L7.5 10 5 12.5 2.5 10zM15 7.5l2.5 2.5-2.5 2.5-2.5-2.5zM10 12.5l2.5 2.5-2.5 2.5L7.5 15zM10 8.2L11.8 10 10 11.8 8.2 10z"/></svg>',
    search: '<svg viewBox="0 0 20 20" aria-hidden="true"><circle cx="9" cy="9" r="5.5"/><path d="M13 13l4 4"/></svg>',
    info: '<svg viewBox="0 0 20 20" aria-hidden="true"><circle cx="10" cy="10" r="7.5"/><path d="M10 9v4.5M10 6.5v.01"/></svg>',
    upload: '<svg viewBox="0 0 20 20" aria-hidden="true"><path d="M10 13V3.5M6 7.5l4-4 4 4M3.5 13v2.5a1 1 0 001 1h11a1 1 0 001-1V13"/></svg>',
    check: '<svg viewBox="0 0 40 40" aria-hidden="true"><path d="M11 21l6 6 12-14"/></svg>',
    cross: '<svg viewBox="0 0 40 40" aria-hidden="true"><path d="M12 12l16 16M28 12L12 28"/></svg>'
  };

  const WAIT_MS = 45000;
  const SOLAR = "Solar Banco S.A.E.";
  let METHOD = "transfer", METHODS = [], CHOICE = false;
  let ICONS = {};
  let O = null, total = 0, timerId = null, left = 0, orderToken = null, pollId = null, waitId = null;
  const state = { email: "", entity: null, picked: null, thumb: null, error: "" };
  const MSG = {
    link_not_found: "Este link de pago no existe o ya no está disponible.",
    link_full: "Este link alcanzó su límite de pagos.",
    link_sold_out: "Este producto está agotado por el momento.",
    invalid_shipping: "Revisá los datos de entrega.",
    invalid_variant: "Elegí una opción.",
    invalid_quantity: "Revisá la cantidad.",
    not_enough_stock: "No quedan tantas unidades. Probá con una cantidad menor.",
    method_unavailable: "Este comercio no puede recibir pagos por este medio ahora.",
    merchant_inactive: "Este comercio no puede recibir pagos ahora.",
    quota_exceeded: "Este comercio no puede recibir más pagos por este mes. Avisale para que lo resuelva.",
    invalid_email: "Revisá el correo, parece incompleto.",
    invalid_amount: "Ingresá un monto válido, desde Gs. 1.000.",
    invalid_identifier: "Revisá el dato de tu cuenta.",
    invalid_phone: "Ingresá tu número de celular completo, por ejemplo 0981 123 456.",
    invalid_payer_name: "Ingresá tu nombre y apellido.",
    invalid_entity: "Elegí el banco desde el que transferís.",
    too_many_requests: "Hay muchas operaciones en curso. Probá de nuevo en unos minutos.",
    order_not_found: "No encontramos esta orden."
  };
  function api(body) {
    return fetch(CFG.supabaseUrl + "/functions/v1/checkout", {
      method: "POST",
      headers: { "Content-Type": "application/json", apikey: CFG.supabaseKey },
      body: JSON.stringify(body)
    }).then(function (r) {
      return r.json().then(function (j) { if (!r.ok) { const e = new Error(j.error || "server_error"); e.code = j.error; throw e; } return j; }, function () { throw new Error("server_error"); });
    }, function () { const e = new Error("network"); e.code = "network"; throw e; });
  }
  const errText = function (e) { return MSG[e.code] || (e.code === "network" ? "No pudimos conectarnos. Revisá tu conexión e intentá de nuevo." : "Algo salió mal de nuestro lado. Intentá de nuevo en un momento."); };

  function setOrder(o) {
    O = o; total = Number(o.amount);
    RETURN = o.origin === "api" && o.return_url ? o.return_url : null;
    $("[data-order-ref]").textContent = "Orden " + o.number;
    $("[data-total]").innerHTML = moneyHTML(total, o.currency);
    $("[data-items]").innerHTML = "<li><span>" + esc(o.product_name || "Pago") + (o.qty > 1 ? " × " + o.qty : "") + '</span><span class="num">' + money(total, o.currency) + '</span></li><li class="total"><span>Total</span><span class="num">' + money(total, o.currency) + "</span></li>";
    if (window.matchMedia("(max-width: 900px)").matches) $(".co-items").removeAttribute("open");
    left = Math.max(0, Math.round((new Date(o.expires_at) - Date.now()) / 1000));
    $("[data-timer-wrap]").hidden = false;
    clearInterval(timerId); timerId = setInterval(tick, 1000); tick(true);
  }
  function setMerchant(m) {
    $("[data-merchant-name]").textContent = m.name;
    const mark = $("[data-merchant-initial]");
    if (m.logo) { mark.textContent = ""; mark.style.backgroundImage = "url(" + m.logo + ")"; mark.style.backgroundSize = "cover"; }
    else mark.textContent = m.name.trim().charAt(0).toUpperCase();
    document.title = "Pagar a " + m.name + " · Paynext";
  }

  /* ---------- Vencimiento ---------- */
  function tick(first) {
    if (first !== true) left = Math.max(0, left - 1);
    const m = Math.floor(left / 60), s = left % 60;
    $("[data-timer]").textContent = String(m).padStart(2, "0") + ":" + String(s).padStart(2, "0");
    $("[data-timer-wrap]").classList.toggle("is-low", left <= 300);
    if (left === 0) { clearInterval(timerId); if (O && O.status === "pending") checkNow(); }
  }

  /* ---------- Utilidades de pasos ---------- */
  const ORDER = { email: 0, method: 1, bank: 2, transfer: 2, binance: 2, verify: 3, done: 4 };
  const ORDER_ONE = { email: 0, bank: 1, transfer: 1, binance: 1, verify: 2, done: 3 };
  function progress(step) {
    const n = (CHOICE ? ORDER : ORDER_ONE)[step];
    $$("[data-progress] li").forEach(function (li) { if (li.dataset.p === "method") li.hidden = !CHOICE; if (li.dataset.p === "email") li.hidden = PLAN; });
    $$("[data-progress] li:not([hidden])").forEach(function (li, i) {
      li.classList.toggle("is-done", i < n);
      li.classList.toggle("is-on", i === n);
      if (i === n) li.setAttribute("aria-current", "step"); else li.removeAttribute("aria-current");
    });
  }
  function render(step, html, mount) {
    $(".co").classList.remove("is-loading");
    progress(step);
    $(".co").classList.toggle("is-final", step === "done" || step === "cancelled" || step === "verify");
    $("[data-leave]").hidden = !(RETURN && step !== "done" && step !== "cancelled"); // «Volver al comercio» solo existe en órdenes creadas por API
    stage.innerHTML = '<section class="co-step">' + html + "</section>";
    $$("[data-back]", stage).forEach(function (b) { b.addEventListener("click", function () { steps[b.dataset.back](); }); });
    if (mount) mount(stage);
    const h = $("h1", stage);
    if (h) { h.setAttribute("tabindex", "-1"); h.focus({ preventScroll: true }); }
    if (window.scrollY > 120) window.scrollTo({ top: 0, behavior: "smooth" });
  }
  const back = function (to) { if (PLAN) return ""; return '<button class="co-back" type="button" data-back="' + to + '">' + ICON.back + "Volver</button>"; };
  function setErr(field, msg) {
    field.classList.toggle("is-invalid", !!msg);
    const e = $(".err", field); if (e) e.textContent = msg || "";
    const input = $("input", field); if (input) { if (msg) input.setAttribute("aria-invalid", "true"); else input.removeAttribute("aria-invalid"); }
  }
  function copyBtn(value, label) { return '<button class="co-copy" type="button" data-copy="' + esc(value) + '" data-label="' + esc(label) + '">' + ICON.copy + "Copiar</button>"; }
  function bindCopy(root) {
    $$("[data-copy]", root).forEach(function (b) {
      b.addEventListener("click", function () {
        const v = b.dataset.copy;
        const done = function () {
          b.classList.add("is-copied"); b.lastChild.textContent = "Copiado"; b.blur();
          setTimeout(function () { b.classList.remove("is-copied"); b.lastChild.textContent = "Copiar"; }, 1800);
        };
        if (navigator.clipboard && window.isSecureContext) navigator.clipboard.writeText(v).then(done, done);
        else { const t = document.createElement("textarea"); t.value = v; t.style.position = "fixed"; t.style.opacity = "0"; document.body.appendChild(t); t.select(); try { document.execCommand("copy"); } catch (e) { /* sin portapapeles */ } t.remove(); done(); }
      });
    });
  }

  /* ---------- Pasos ---------- */
  const steps = {};

  function fail(root, msg) {
    const err = $("[data-err]", root);
    err.textContent = msg || ""; err.classList.toggle("is-on", !!msg);
  }

  // Productos físicos: datos que el comercio necesita para entregar.
  const SHIP = [["name", "Nombre y apellido", "name", 3], ["phone", "Teléfono", "tel", 6], ["address", "Dirección", "street-address", 5], ["city", "Ciudad", "address-level2", 2]];
  /* Variantes y cantidad del producto del link. */
  const ownPrice = function (v) { return v && (v.price != null || v.price_usd != null); };
  const picked = function () { return LINK.product && LINK.product.variants.filter(function (v) { return v.id === state.variant; })[0]; };
  const unitPrice = function (cur, v) {
    if (ownPrice(v)) { const own = cur === "USD" ? v.price_usd : v.price; return own == null ? null : Number(own); }
    const base = LINK.choice ? (cur === "USD" ? LINK.amount_usd : LINK.amount) : cur === LINK.currency ? LINK.amount : null;
    return base == null ? null : Number(base);
  };
  const lineTotal = function (cur) { const u = unitPrice(cur, picked()); return u == null ? null : Math.round(u * (state.qty || 1) * 100) / 100; };
  const curs = function () { return LINK.choice ? METHODS.map(function (m) { return m === "binance" ? "USD" : "PYG"; }) : [LINK.currency]; };
  const prices = function (v) { return curs().filter(function (c) { return unitPrice(c, v) != null; }).map(function (c) { return money(unitPrice(c, v), c); }).join(" · "); };
  const sellable = function (v) { return v.available > 0 && (!ownPrice(v) || prices(v) !== ""); };
  const maxQty = function () { const v = picked(); return Math.max(1, v ? v.available : LINK.product.available); };
  function productFields() {
    const p = LINK.product;
    if (!p) return "";
    if (p.variants.length && !p.variants.some(function (v) { return v.id === state.variant && sellable(v); })) state.variant = (p.variants.filter(sellable)[0] || {}).id;
    state.qty = Math.min(state.qty || 1, maxQty());
    return '<div class="co-product"><p class="co-product-name">' + esc(p.name) + "</p>" +
      (p.variants.length ? '<div class="co-variants" role="radiogroup" aria-label="Elegí una opción">' + p.variants.map(function (v) {
        return '<label class="co-variant"><input type="radio" name="variant" value="' + esc(v.id) + '"' + (v.id === state.variant ? " checked" : "") + (sellable(v) ? "" : " disabled") + "><span>" + esc(v.name) + "</span><small>" + (v.available > 0 ? prices(v) || "No disponible" : "Agotado") + "</small></label>";
      }).join("") + "</div>" : "") +
      (p.ask_quantity ? '<div class="co-qty"><span id="qty-label">Cantidad</span><div role="group" aria-labelledby="qty-label"><button type="button" data-qty="-1" aria-label="Quitar una unidad">−</button><output data-qty-value></output><button type="button" data-qty="1" aria-label="Agregar una unidad">+</button></div></div>' : "") + "</div>";
  }
  function productSummary() {
    const out = $("[data-qty-value]", stage);
    if (out) {
      out.textContent = state.qty;
      $('[data-qty="-1"]', stage).disabled = state.qty <= 1;
      $('[data-qty="1"]', stage).disabled = state.qty >= maxQty();
    }
    const cs = curs().filter(function (c) { return lineTotal(c) != null; });
    if (!cs.length) return;
    const v = picked(), name = LINK.title + (v ? " · " + v.name : "") + (state.qty > 1 ? " × " + state.qty : "");
    $("[data-total]").innerHTML = moneyHTML(lineTotal(cs[0]), cs[0]) + (cs[1] ? ' <small class="muted">o ' + money(lineTotal(cs[1]), cs[1]) + "</small>" : "");
    $("[data-items]").innerHTML = "<li><span>" + esc(name) + '</span><span class="num">' + money(lineTotal(cs[0]), cs[0]) + "</span></li>";
  }
  function bindProduct(root) {
    if (!LINK.product) return;
    $$('input[name="variant"]', root).forEach(function (r) { r.addEventListener("change", function () { state.variant = r.value; state.qty = Math.min(state.qty || 1, maxQty()); productSummary(); }); });
    $$("[data-qty]", root).forEach(function (b) { b.addEventListener("click", function () { state.qty = Math.max(1, Math.min(maxQty(), (state.qty || 1) + Number(b.dataset.qty))); productSummary(); }); });
    productSummary();
  }

  steps.email = function () {
    render("email",
      "<h1>¿A qué correo te enviamos el comprobante?</h1><p class=\"lede\">Lo usamos para confirmar tu pago y avisarte si falta algo.</p>" +
      '<form novalidate data-form>' + (O ? "" : productFields()) + '<div class="field"><label for="email">Correo electrónico</label><input class="input" id="email" name="email" type="email" inputmode="email" autocomplete="email" placeholder="nombre@correo.com" value="' + esc(state.email) + '"><p class="err" role="alert"></p></div>' +
      (LINK.amount == null && !O ? '<div class="field" style="margin-top:14px"><label for="amount">Monto a pagar (' + (LINK.currency === "USD" ? "US$" : "Gs.") + ')</label><input class="input" id="amount" name="amount" inputmode="numeric" autocomplete="off" placeholder="50.000" value="' + esc(state.amount || "") + '"><p class="err" role="alert"></p></div>' : "") +
      (LINK.shipping && !O ? '<p class="co-section-label">Datos de entrega</p>' + SHIP.map(function (f, i) {
        return '<div class="field"' + (i ? ' style="margin-top:14px"' : "") + '><label for="s-' + f[0] + '">' + f[1] + '</label><input class="input" id="s-' + f[0] + '" name="ship_' + f[0] + '" autocomplete="' + f[2] + '"' + (f[0] === "phone" ? ' type="tel" inputmode="tel"' : "") + ' value="' + esc((state.shipping || {})[f[0]] || "") + '"><p class="err" role="alert"></p></div>';
      }).join("") : "") +
      '<p class="co-err" data-err role="alert"></p><div class="co-actions"><button class="btn btn-primary" type="submit">Continuar</button></div></form>',
      function (root) {
        const form = $("[data-form]", root), input = form.elements.email, field = input.closest(".field");
        if (!O) bindProduct(root);
        const amt = form.elements.amount, afield = amt && amt.closest(".field");
        const valid = function () {
          const v = input.value.trim();
          if (!v) return "Ingresá tu correo.";
          if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(v)) return "Revisá el correo, parece incompleto.";
          return "";
        };
        const validAmt = function () {
          if (!amt.value.trim()) return "Ingresá el monto.";
          if (LINK.currency === "USD") {
            const u = Number(amt.value.replace(",", ".").trim());
            return Number.isFinite(u) && u >= 1 && Math.round(u * 100) === u * 100 ? "" : "El monto mínimo es US$ 1,00, con hasta dos decimales.";
          }
          const n = Number(amt.value.replace(/\./g, "").replace(/\s/g, ""));
          if (!Number.isInteger(n) || n < 1000) return "El monto mínimo es Gs. 1.000.";
          return "";
        };
        input.addEventListener("input", function () { if (field.classList.contains("is-invalid")) setErr(field, valid()); });
        form.addEventListener("submit", function (e) {
          e.preventDefault();
          const msg = valid(); setErr(field, msg);
          const am = amt ? validAmt() : ""; if (amt) setErr(afield, am);
          if (msg) { input.focus(); return; }
          if (am) { amt.focus(); return; }
          if (LINK.shipping && !O) {
            const data = {}; let firstBad = null;
            SHIP.forEach(function (f) {
              const el = form.elements["ship_" + f[0]], v = el.value.replace(/\s+/g, " ").trim();
              const bad = v.length < f[3] || (f[0] === "phone" && !/^[+\d ()-]{6,30}$/.test(v));
              setErr(el.closest(".field"), bad ? "Completá este dato." : "");
              if (bad && !firstBad) firstBad = el;
              data[f[0]] = v;
            });
            if (firstBad) { firstBad.focus(); return; }
            state.shipping = data;
          }
          state.email = input.value.trim();
          if (amt) state.amount = amt.value;
          if (CHOICE) { steps.method(); return; }
          const btn = $("button[type=submit]", form); btn.disabled = true; btn.textContent = "Preparando tu pago…"; fail(root, "");
          const body = { action: "open", merchant: MSLUG, link: LSLUG, method: METHOD, email: state.email, shipping: state.shipping, variant: state.variant, qty: state.qty };
          if (amt) body.amount = LINK.currency === "USD" ? Number(amt.value.replace(",", ".").trim()) : Number(amt.value.replace(/\./g, ""));
          (orderToken ? Promise.resolve({ token: orderToken, order: O }) : api(body)).then(function (r) {
            orderToken = r.token; setOrder(r.order); if (METHOD === "binance") steps.binance(); else steps.bank();
          }, function (er) { btn.disabled = false; btn.textContent = "Continuar"; fail(root, errText(er)); });
        });
        if (!state.email) setTimeout(function () { input.focus(); }, 50);
      });
  };

  steps.bank = function () {
    render("bank",
      back(CHOICE ? "method" : "email") + "<h1>¿Desde qué banco vas a transferir?</h1><p class=\"lede\">Elegí la entidad de la cuenta desde la que vas a enviar el dinero.</p>" +
      '<form novalidate data-form><div class="co-block" style="margin-top:22px"><div class="co-bank-search">' + ICON.search + '<label class="sr-only" for="bq">Buscar banco</label><input class="input" id="bq" type="search" placeholder="Buscar banco o billetera" autocomplete="off" data-bq></div>' +
      '<div class="co-banks" role="radiogroup" aria-label="Banco de origen" data-banks></div></div></form>',
      function (root) {
        const list = $("[data-banks]", root), q = $("[data-bq]", root), form = $("[data-form]", root);
        const norm = function (s) { return s.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, ""); };
        const draw = function () {
          const term = norm(q.value.trim());
          const banks = O.entities.filter(function (b) { return norm(b.name).indexOf(term) >= 0; });
          list.innerHTML = banks.length ? banks.map(function (b) {
            const mono = b.icon ? '<span class="co-bank-mono" aria-hidden="true" style="background:url(' + esc(b.icon) + ') center/cover no-repeat;color:transparent"></span>' : '<span class="co-bank-mono" aria-hidden="true">' + esc(initials(b.name)) + "</span>";
            return '<label class="co-bank"><input type="radio" name="bank" value="' + esc(b.id) + '"' + (state.entity && state.entity.id === b.id ? " checked" : "") + ">" + mono + "<span>" + esc(b.name) + "</span></label>";
          }).join("") : '<p class="muted" style="grid-column:1/-1;padding:18px 4px;font-size:14px">No encontramos esa entidad. Probá con otro nombre.</p>';
          $$('input[name="bank"]', list).forEach(function (r) { r.addEventListener("change", function () { state.entity = O.entities.filter(function (x) { return x.id === r.value; })[0]; setTimeout(steps.transfer, 160); }); });
        };
        q.addEventListener("input", draw);
        draw();
        form.addEventListener("submit", function (e) { e.preventDefault(); });
      });
  };

  /* Reduce la captura en el navegador: ligera para subir y para guardar, y siempre JPEG. */
  function shrink(file) {
    return new Promise(function (resolve, reject) {
      const url = URL.createObjectURL(file), img = new Image();
      img.onload = function () {
        URL.revokeObjectURL(url);
        const k = Math.min(1, 1800 / Math.max(img.naturalWidth, img.naturalHeight));
        const c = document.createElement("canvas");
        c.width = Math.round(img.naturalWidth * k); c.height = Math.round(img.naturalHeight * k);
        const g = c.getContext("2d"); g.fillStyle = "#fff"; g.fillRect(0, 0, c.width, c.height); g.drawImage(img, 0, 0, c.width, c.height);
        let q = 0.85;
        (function pass() {
          c.toBlob(function (blob) {
            if (!blob) { reject(new Error("img")); return; }
            if (blob.size > 1500000 && q > 0.4) { q -= 0.15; pass(); return; }
            if (blob.size > 1900000) { reject(new Error("big")); return; }
            const r = new FileReader();
            r.onload = function () { resolve({ blob: blob, base64: String(r.result).split(",")[1] }); };
            r.onerror = function () { reject(new Error("img")); };
            r.readAsDataURL(blob);
          }, "image/jpeg", q);
        })();
      };
      img.onerror = function () { URL.revokeObjectURL(url); reject(new Error("img")); };
      img.src = url;
    });
  }

  const RECEIPT_MSG = {
    receipt_unreadable: "No pudimos leer el comprobante. Subí una captura completa y nítida, sin recortes.",
    receipt_unreadable_field: "",
    receipt_amount: "El monto del comprobante no coincide con el de la orden. Revisá que hayas transferido el monto exacto.",
    receipt_status: "El comprobante figura como rechazado o con error. Si la transferencia no se hizo, volvé a intentarla.",
    receipt_destination_bank: "El comprobante no es de una transferencia a Solar Banco.",
    receipt_destination_name: "El destinatario del comprobante no coincide con el titular de la cuenta indicada.",
    receipt_destination_account: "La cuenta destinataria del comprobante no coincide con la cuenta indicada.",
    receipt_payer_name: "No se ve tu nombre completo en el comprobante. Subí una captura donde aparezca.",
    receipt_identifier: "No se ve el número de tu cuenta de origen en el comprobante. Subí una captura donde aparezca.",
    receipts_unavailable: "La lectura de comprobantes no está disponible en este momento. Intentá de nuevo en unos minutos.",
    receipts_slow: "La lectura tardó más de lo normal. Tu imagen está bien: tocá «Verificar pago» de nuevo.",
    receipts_busy: "Hay mucha demanda ahora. Probá de nuevo en un momento.",
    too_many_attempts: "Llegaste al máximo de intentos para esta orden. Si ya transferiste, avisale al comercio.",
    order_closed: "Esta orden ya no admite comprobantes.",
    invalid_image: "No pudimos procesar esa imagen. Probá con una captura de pantalla."
  };

  steps.transfer = function () {
    const a = O.receiving, ent = state.entity, byPhone = ent.kind === "phone_last4";
    render("transfer",
      back("bank") + "<h1>Transferí a esta cuenta</h1><p class=\"lede\">Enviá el monto exacto desde " + esc(ent.name) + " y subí la captura del comprobante.</p>" +
      '<div class="co-block"><dl class="co-pay-data"><div class="co-pd-head">' + (ICONS.solar ? '<span class="co-bank-mono" aria-hidden="true" style="background:url(' + esc(ICONS.solar) + ') center/cover no-repeat;color:transparent"></span>' : '<span class="co-bank-mono">SB</span>') + "<div><strong>" + esc(SOLAR) + "</strong><small>" + esc(a.type || "Cuenta") + " en guaraníes</small></div></div>" +
      '<div class="co-pd-row amount"><dt>Monto exacto</dt><dd>' + money(total, "PYG") + "</dd>" + copyBtn(String(total), "Monto") + "</div>" +
      '<div class="co-pd-row"><dt>Entidad</dt><dd>' + esc(SOLAR) + "</dd>" + copyBtn(SOLAR, "Entidad") + "</div>" +
      '<div class="co-pd-row"><dt>N.º de cuenta</dt><dd class="num">' + esc(a.number) + "</dd>" + copyBtn(a.number, "Cuenta") + "</div>" +
      '<div class="co-pd-row"><dt>Titular</dt><dd>' + esc(a.holder) + "</dd>" + copyBtn(a.holder, "Titular") + "</div>" +
      (a.document ? '<div class="co-pd-row"><dt>Cédula</dt><dd class="num">' + esc(a.document) + "</dd>" + copyBtn(a.document, "Cédula") + "</div>" : "") +
      "</dl></div>" +
      '<form novalidate data-form>' + (byPhone ?
        '<p class="co-section-label">Datos de quien envía</p>' +
        '<div class="field"><label for="payer-phone">Número de tu ' + esc(ent.name.replace(/^Billetera /, "")) + '</label><input class="input" id="payer-phone" name="phone" type="tel" inputmode="tel" autocomplete="tel-national" placeholder="0981 123 456" value="' + esc(state.phone || "") + '"><p class="err" role="alert"></p></div>' +
        '<div class="field" style="margin-top:14px"><label for="payer-name">Nombre y apellido</label><input class="input" id="payer-name" name="payer" autocomplete="name" value="' + esc(state.payerName || "") + '"><p class="err" role="alert"></p></div>' : "") +
      '<p class="co-section-label">Comprobante de la transferencia</p><div data-file-slot></div>' +
      '<p class="co-err" data-err role="alert"></p>' +
      '<div class="co-rules"><h2>Para tener en cuenta</h2><ul>' +
      (byPhone ? "<li>El número y el nombre tienen que ser los de la billetera desde la que enviás.</li><li>El comprobante tiene que verse completo, con el monto y la fecha.</li>"
        : "<li>Se tienen que ver el nombre y el número de cuenta de quien envía y de quien recibe.</li>") +
      "<li>El monto transferido debe ser exactamente <strong>" + money(total, "PYG") + "</strong>, ni más ni menos.</li>" +
      "</ul><p>Subir comprobantes falsos o manipulados constituye fraude electrónico y será penalizado conforme a la ley.</p></div>" +
      '<div class="co-actions"><button class="btn btn-primary" type="submit">Verificar pago</button></div>' +
      '<p class="co-fine">' + (byPhone ? "Leemos el comprobante y confirmamos tu número y tu nombre" : "Leemos tu nombre, tu cuenta y el destino del comprobante y confirmamos el pago") + ' con el aviso de Solar Banco.</p></form>',
      function (root) {
        bindCopy(root);
        $$(".field input", root).forEach(function (i) { i.addEventListener("input", function () { i.closest(".field").classList.remove("is-invalid"); i.removeAttribute("aria-invalid"); }); });
        const slot = $("[data-file-slot]", root), form = $("[data-form]", root), btn = $("button[type=submit]", form);
        let picked = state.picked || null, thumb = state.thumb || null;
        const showErr = function (m) { fail(root, m); const d = $(".co-drop", slot); if (d) d.classList.toggle("is-invalid", !!m); };
        const draw = function () {
          if (!picked) {
            slot.innerHTML = '<label class="co-drop" data-drop>' + ICON.upload + "<strong>Subí la captura del comprobante</strong><small>JPG, PNG o WebP · imagen completa y nítida</small>" +
              '<input type="file" accept="image/png,image/jpeg,image/webp,image/heic" aria-label="Subir comprobante" data-file></label>';
            const drop = $("[data-drop]", slot), input = $("[data-file]", slot);
            input.addEventListener("change", function () { take(input.files[0]); });
            ["dragenter", "dragover"].forEach(function (ev) { drop.addEventListener(ev, function (e) { e.preventDefault(); drop.classList.add("is-over"); }); });
            ["dragleave", "drop"].forEach(function (ev) { drop.addEventListener(ev, function () { drop.classList.remove("is-over"); }); });
            drop.addEventListener("drop", function (e) { e.preventDefault(); if (e.dataTransfer.files[0]) take(e.dataTransfer.files[0]); });
          } else {
            slot.innerHTML = '<div class="co-file"><span class="co-file-thumb" style="background-image:url(' + thumb + ')"></span><div><strong>' + esc(picked.name) + "</strong><small>" + (picked.blob.size / 1024).toFixed(0) + ' KB</small></div><button class="btn-text" type="button" data-remove>Quitar</button></div>';
            $("[data-remove]", slot).addEventListener("click", function () { URL.revokeObjectURL(thumb); picked = null; thumb = null; state.picked = null; state.thumb = null; draw(); });
          }
        };
        const take = function (f) {
          if (!f) return;
          if (!/^image\//.test(f.type) && !/\.(heic|jpe?g|png|webp)$/i.test(f.name)) { showErr("Subí una imagen (captura de pantalla). Los PDF no se pueden leer."); return; }
          if (f.size > 15 * 1048576) { showErr("La imagen pesa demasiado. Probá con una captura de pantalla."); return; }
          showErr(""); btn.disabled = true;
          shrink(f).then(function (r) { picked = { name: f.name, blob: r.blob, base64: r.base64 }; thumb = URL.createObjectURL(r.blob); state.picked = picked; state.thumb = thumb; btn.disabled = false; draw(); },
            function () { btn.disabled = false; showErr("No pudimos abrir esa imagen. Probá con una captura de pantalla en JPG o PNG."); });
        };
        draw();
        if (state.error) { showErr(state.error); state.error = ""; }
        form.addEventListener("submit", function (e) {
          e.preventDefault();
          const extra = {};
          if (byPhone) {
            const tel = form.elements.phone, who = form.elements.payer;
            state.phone = tel.value.trim(); state.payerName = who.value.replace(/\s+/g, " ").trim();
            const check = function (input, bad, msg) {
              const box = input.closest(".field");
              box.classList.toggle("is-invalid", bad); input.setAttribute("aria-invalid", bad);
              $(".err", box).textContent = bad ? msg : "";
              return !bad;
            };
            const okTel = check(tel, !/^(0|595)?9\d{8}$/.test(state.phone.replace(/[\s().+-]/g, "")), "Ingresá tu número de celular completo, por ejemplo 0981 123 456.");
            const okName = check(who, state.payerName.split(" ").length < 2, "Ingresá tu nombre y apellido.");
            if (!okTel || !okName) { (okTel ? who : tel).focus(); return; }
            extra.phone = state.phone; extra.name = state.payerName;
          }
          if (!picked) { showErr("Subí el comprobante para que podamos verificar el pago."); return; }
          steps.verify(api(Object.assign({ action: "receipt", token: orderToken, entity: ent.id, image: picked.base64 }, extra)));
        });
      });
  };

  /* Estado de la orden: se consulta cada pocos segundos hasta que el aviso del banco llegue. */
  function checkNow() {
    return api({ action: "view", token: orderToken }).then(function (r) { O = Object.assign(O, r.order); route(); }, function () { /* se reintenta */ });
  }
  function route() {
    if (O.status === "verified" || O.debt) { stopPoll(); if (steps.finish && $("[data-checks]")) steps.finish(); else steps.done(); }
    else if (O.status === "review") { stopPoll(); steps.finish = null; steps.review(); }
    else if (O.status === "expired" || O.status === "rejected") { if (waitId) return; stopPoll(); expired(); }
  }
  function stopPoll() { clearInterval(pollId); pollId = null; clearTimeout(waitId); waitId = null; }

  /* Verificación: el comprobante se lee mientras pasa el escáner; después se espera el aviso del banco. */
  steps.verify = function (reading) {
    const rows = [
      ["Subiendo comprobante", "Cifrado de punta a punta"],
      ["Leyendo comprobante", "Monto, titular y cuentas"],
      ["Esperando el aviso del banco", money(total, O.currency) + " para " + $("[data-merchant-name]").textContent],
      ["Confirmando con el comercio", "Orden " + O.number]
    ];
    render("verify",
      "<h1>Estamos verificando tu pago</h1><p class=\"lede\">Puede tardar unos segundos. No cierres esta página.</p>" +
      '<div class="co-verify"><div class="co-scan" data-scan>' + (state.thumb ? '<img src="' + state.thumb + '" alt="Comprobante subido">' : "") +
      '<div class="co-scan-hl" data-hl style="left:8%;right:8%;top:24%;height:12%"></div><div class="co-scan-line" aria-hidden="true"></div>' +
      '<div class="co-scan-corners" aria-hidden="true"><span></span><span></span><span></span><span></span></div></div>' +
      '<ol class="co-checks" data-checks>' + rows.map(function (c) { return '<li><span class="ic" aria-hidden="true"></span><span>' + c[0] + "<br><small>" + esc(c[1]) + "</small></span><small data-t></small></li>"; }).join("") + "</ol></div>",
      function (root) {
        const items = $$("[data-checks] li", root), scan = $("[data-scan]", root);
        let t0 = Date.now();
        const mark = function (i, st) {
          items[i].classList.toggle("is-run", st === "is-run");
          items[i].classList.toggle("is-ok", st === "is-ok");
          if (st === "is-ok") { $("[data-t]", items[i]).textContent = ((Date.now() - t0) / 1000).toFixed(1).replace(".", ",") + " s"; t0 = Date.now(); }
        };
        const failBack = function (e) {
          stopPoll(); steps.finish = null;
          state.error = RECEIPT_MSG[e.code] || errText(e);
          steps.transfer();
        };
        const notFound = function () {
          stopPoll(); steps.finish = null;
          steps.notfound();
        };
        const waitBank = function () {
          mark(2, "is-run");
          steps.finish = function () {
            mark(2, "is-ok"); mark(3, "is-ok");
            scan.classList.add("is-done"); setTimeout(steps.done, 650);
          };
          stopPoll(); pollId = setInterval(checkNow, 3000); waitId = setTimeout(notFound, WAIT_MS); checkNow();
        };
        mark(0, "is-run");
        if (!reading) { mark(0, "is-ok"); mark(1, "is-ok"); $("[data-hl]", root).classList.add("is-on"); waitBank(); return; }
        setTimeout(function () { mark(0, "is-ok"); mark(1, "is-run"); }, 700);
        reading.then(function (r) {
          O = Object.assign(O, r.order);
          mark(0, "is-ok"); mark(1, "is-ok");
          $("[data-hl]", root).classList.add("is-on");
          waitBank();
        }, failBack);
      });
  };

  const BINANCE_MSG = {
    binance_invalid_id: "El Order ID no parece válido. Copialo desde el detalle de la operación en Binance.",
    binance_not_found: "No encontramos esa operación en la cuenta del comercio. Revisá el Order ID y que ya hayas enviado el pago. Si recién pagaste, esperá unos segundos y probá de nuevo.",
    binance_amount: "El monto de esa operación no coincide con el de la orden. Tiene que ser exactamente el monto indicado.",
    binance_currency: "El pago tiene que hacerse en USDT.",
    binance_direction: "Esa operación no es un pago recibido por el comercio.",
    binance_type: "Esa operación no es un pago de Binance Pay.",
    binance_time: "Esa operación es anterior a esta orden. Hacé el pago después de abrir la orden.",
    binance_used: "Esa operación ya fue usada para otro pago.",
    binance_unavailable: "Ahora no podemos consultar Binance. Probá de nuevo en un momento. Si sigue igual, avisale al comercio.",
    binance_busy: "Hay mucha demanda en Binance ahora. Probá de nuevo en unos segundos.",
    too_many_attempts: "Llegaste al máximo de intentos para esta orden. Si ya pagaste, avisale al comercio con el Order ID.",
    order_closed: "Esta orden ya no admite verificaciones."
  };

  steps.binance = function () {
    const r = O.receiving || {};
    render("binance",
      back(CHOICE ? "method" : "email") + "<h1>Pagá con Binance Pay</h1><p class=\"lede\">Enviá el monto exacto a este Pay ID y después ingresá el Order ID de la operación.</p>" +
      '<div class="co-block"><div class="co-binance-id"><small>Pay ID</small><span class="pid">' + esc(r.pay_id || "") + "</span>" + (r.nickname ? "<small>" + esc(r.nickname) + "</small>" : "") + copyBtn(r.pay_id || "", "Pay ID") + "</div>" +
      '<dl class="co-pay-data"><div class="co-pd-row amount"><dt>Monto exacto</dt><dd>' + money(total, "USD") + " <small>en USDT</small></dd>" + copyBtn(total.toFixed(2), "Monto") + "</div></dl></div>" +
      '<ol class="co-howto"><li><span>En Binance entrá a <b>Pay</b> y elegí <b>Enviar</b>.</span></li><li><span>Ingresá el Pay ID y el monto exacto en <b>USDT</b>.</span></li><li><span>Al terminar, abrí el detalle de la operación y copiá el <b>Order ID</b>.</span></li></ol>' +
      '<form novalidate data-form style="margin-top:18px"><div class="field"><label for="txid">Order ID de la operación</label><input class="input" id="txid" name="txid" autocomplete="off" autocapitalize="off" spellcheck="false" placeholder="Pegá el Order ID" value="' + esc(state.txid || "") + '"><span class="err" role="alert"></span></div>' +
      '<p class="co-err' + (state.error ? " is-on" : "") + '" data-err role="alert">' + esc(state.error || "") + '</p><div class="co-actions"><button class="btn btn-primary" type="submit">Verificar pago</button></div></form>',
      function (root) {
        bindCopy(root);
        const form = $("[data-form]", root), input = form.elements.txid, field = input.closest(".field");
        state.error = "";
        form.addEventListener("submit", function (e) {
          e.preventDefault();
          const v = input.value.trim();
          if (!/^[A-Za-z0-9_-]{6,64}$/.test(v)) { setErr(field, "Ingresá el Order ID tal como figura en Binance."); input.focus(); return; }
          setErr(field, "");
          state.txid = v;
          steps.verifyBinance(api({ action: "binance", token: orderToken, txid: v }));
        });
      });
  };

  steps.verifyBinance = function (call) {
    const rows = [["Consultando Binance Pay", "Order ID " + state.txid], ["Comprobando monto y fecha", money(total, "USD")], ["Confirmando con el comercio", "Orden " + O.number]];
    render("verify",
      "<h1>Estamos verificando tu pago</h1><p class=\"lede\">Puede tardar unos segundos. No cierres esta página.</p>" +
      '<div class="co-verify"><ol class="co-checks" data-checks>' + rows.map(function (c) { return '<li><span class="ic" aria-hidden="true"></span><span>' + esc(c[0]) + "<br><small>" + esc(c[1]) + "</small></span><small data-t></small></li>"; }).join("") + "</ol></div>",
      function (root) {
        const items = $$("[data-checks] li", root);
        let t0 = Date.now();
        const mark = function (i, st) {
          items[i].classList.toggle("is-run", st === "is-run");
          items[i].classList.toggle("is-ok", st === "is-ok");
          if (st === "is-ok") { $("[data-t]", items[i]).textContent = ((Date.now() - t0) / 1000).toFixed(1).replace(".", ",") + " s"; t0 = Date.now(); }
        };
        mark(0, "is-run");
        call.then(function (r) {
          O = Object.assign(O, r.order);
          mark(0, "is-ok"); mark(1, "is-ok"); mark(2, "is-ok");
          setTimeout(steps.done, 700);
        }, function (er) {
          state.error = BINANCE_MSG[er.code] || errText(er);
          steps.binance();
        });
      });
  };

  steps.notfound = function () {
    clearInterval(timerId);
    render("cancelled",
      '<div class="co-done"><div class="co-check bad">' + ICON.cross + "</div><h1>No encontramos tu pago</h1>" +
      '<p class="lede">No recibimos el aviso de Solar Banco por ' + money(total, O.currency) + ". Si ya transferiste, avisale a " + esc($("[data-merchant-name]").textContent) + " con tu comprobante.</p>" +
      (RETURN ? backToShop("failed") : '<div class="co-actions"><button class="btn btn-primary" type="button" data-restart>Volver al inicio</button></div>') +
      '<p class="co-fine" style="margin-top:20px">Orden ' + esc(O.number) + "</p></div>",
      function (root) {
        if (!$("[data-restart]", root)) return;
        $("[data-restart]", root).addEventListener("click", function () {
          orderToken = null; O = null; total = 0;
          state.picked = null; state.thumb = null; state.error = ""; state.entity = null;
          $("[data-timer-wrap]").hidden = true;
          if (LINK && LINK.amount != null) $("[data-total]").innerHTML = moneyHTML(LINK.amount, LINK.currency); else $("[data-total]").textContent = "";
          steps.email();
        });
      });
  };

  function methodCell(m) {
    const ic = ICONS[m], name = m === "binance" ? "Binance Pay" : "Transferencia bancaria";
    return '<span style="display:inline-flex;align-items:center;gap:7px;white-space:nowrap">' + (ic ? '<img src="' + esc(ic) + '" alt="" width="18" height="18" style="border-radius:4px;flex:none">' : "") + name + "</span>";
  }

  steps.method = function () {
    const cards = METHODS.filter(function (m) { return !LINK.product || lineTotal(m === "binance" ? "USD" : "PYG") != null; }).map(function (m) {
      const bn = m === "binance", ic = ICONS[bn ? "binance" : "transfer"];
      const mark = ic ? '<span class="co-m-ic"><img src="' + esc(ic) + '" alt=""></span>' : '<span class="co-m-ic">' + (bn ? ICON.binance : ICON.bank) + "</span>";
      const sub = bn ? "En USDT · " + money(LINK.product ? lineTotal("USD") : LINK.amount_usd, "USD") : "Desde cualquier banco de Paraguay · " + money(LINK.product ? lineTotal("PYG") : LINK.amount, "PYG");
      return '<button class="co-method" type="button" data-m="' + m + '">' + mark + "<span><strong>" + (bn ? "Binance Pay" : "Transferencia bancaria") + "</strong><small>" + sub + "</small></span></button>";
    }).join("");
    render("method", back("email") + "<h1>¿Cómo querés pagar?</h1><p class=\"lede\">Elegí cómo vas a enviar el pago.</p>" + '<div class="co-methods">' + cards + '</div><p class="co-err" data-err role="alert"></p>',
      function (root) {
        $$("[data-m]", root).forEach(function (b) {
          b.addEventListener("click", function () {
            const m = b.dataset.m, go = function () { if (METHOD === "binance") steps.binance(); else steps.bank(); };
            METHOD = m;
            if (orderToken && O && O.method === m) { go(); return; }
            $$("[data-m]", root).forEach(function (x) { x.disabled = true; });
            fail(root, "");
            api({ action: "open", merchant: MSLUG, link: LSLUG, method: m, email: state.email, shipping: state.shipping, variant: state.variant, qty: state.qty }).then(function (r) {
              orderToken = r.token; setOrder(r.order); go();
            }, function (er) { $$("[data-m]", root).forEach(function (x) { x.disabled = false; }); fail(root, errText(er)); });
          });
        });
      });
  };

  // El comprador puede volver a esta dirección para ver su compra.
  function keepAddress() {
    if (!PLAN && orderToken && window.history.replaceState) window.history.replaceState(null, "", location.pathname + "?t=" + orderToken);
  }
  function deliveryBlock() {
    const d = O.delivery;
    if (!d) return "";
    const box = function (title, body) { return '<section class="co-delivery"><h2>' + title + "</h2>" + body + "</section>"; };
    const https = /^https:\/\//.test(d.url || "");
    if (d.type === "redirect" && https) return '<div class="co-actions"><a class="btn btn-primary" href="' + esc(d.url) + '" rel="noopener">Continuar</a></div><p class="co-fine" data-redirect role="status"></p>';
    if (d.type === "link" && https) return box("Tu compra", '<div class="co-actions"><a class="btn btn-primary" href="' + esc(d.url) + '" target="_blank" rel="noopener">Abrir enlace</a></div><p class="co-secret">' + esc(d.url) + "</p>" + copyBtn(d.url, "Enlace"));
    if (d.type === "license") return d.license ? box(d.license.indexOf("\n") < 0 ? "Tu licencia" : "Tus licencias", '<p class="co-secret mono">' + esc(d.license) + "</p>" + copyBtn(d.license, "Licencia") + (d.pending ? '<p style="margin-top:12px">El comercio te va a enviar las que faltan.</p>' : "")) : box("Tu licencia", "<p>El comercio te la va a enviar" + (state.email ? " a " + esc(state.email) : "") + ". Tu pago ya está registrado.</p>");
    if (d.type === "digital" && d.text) return box("Tu compra", '<p class="co-secret">' + esc(d.text) + "</p>" + copyBtn(d.text, "Contenido"));
    if (d.type === "physical") return box("Entrega", "<p>El comercio coordina el envío" + (O.ship_to ? " a " + esc(O.ship_to) : "") + ".</p>");
    return "";
  }

  // El pago se verificó, pero cubrió lo que el comprador debía: no hay entrega.
  steps.debt = function () {
    clearInterval(timerId);
    keepAddress();
    const shop = $("[data-merchant-name]").textContent, owed = Number(O.debt.amount), extra = total - owed;
    const phone = String(O.debt.whatsapp || "").replace(/\D/g, "");
    const text = encodeURIComponent("Hola, pagué la orden " + O.number + " y se aplicó a mi deuda.");
    render("done",
      '<div class="co-done"><h1>Tenés una deuda con ' + esc(shop) + '</h1><p class="lede">Debías <strong>' + money(owed, O.currency) + "</strong>. Tu pago de " + money(total, O.currency) + " se aplicó a esa deuda, por eso este pedido no se entrega.</p>" +
      (extra > 0 ? '<p class="lede">Pagaste ' + money(extra, O.currency) + " de más. Escribile a " + esc(shop) + " para que te lo devuelva.</p>" : "") +
      (phone ? '<div class="co-actions"><a class="btn btn-primary" href="https://wa.me/' + phone + "?text=" + text + '" target="_blank" rel="noopener">Escribir por WhatsApp</a></div><p class="co-fine">+' + phone + "</p>" : '<p class="lede">Comunicate con ' + esc(shop) + " para cualquier consulta.</p>") +
      backToShop("rejected", !phone) + '<p class="co-fine" style="margin-top:20px">Orden ' + esc(O.number) + "</p></div>");
  };

  steps.done = function () {
    if (O.debt) { steps.debt(); return; }
    clearInterval(timerId);
    keepAddress();
    const now = new Date();
    const when = now.toLocaleDateString("es-PY", { day: "numeric", month: "short", year: "numeric" }) + ", " + String(now.getHours()).padStart(2, "0") + ":" + String(now.getMinutes()).padStart(2, "0");
    const rows = [
      ["Comercio", esc($("[data-merchant-name]").textContent)],
      ["Orden", esc(O.number)],
      ["Método", methodCell(O.method === "binance" ? "binance" : "transfer")],
      METHOD === "binance" ? ["Referencia", esc(state.txid || "")] : ["Desde", esc(state.entity ? state.entity.name : "")],
      ["Fecha", when],
      state.email ? ["Comprobante a", esc(state.email)] : null
    ].filter(Boolean);
    render("done",
      '<div class="co-done"><div class="co-check">' + ICON.check + "</div><h1>Pago verificado</h1><p class=\"lede\">" + (CREDITS ? "Los créditos ya están en tu cuenta." : PLAN ? "Tu plan ya está activo. Podés volver al panel." : esc($("[data-merchant-name]").textContent) + " ya recibió la confirmación de tu pago.") + "</p>" +
      deliveryBlock() +
      '<article class="co-ticket" aria-label="Resumen del pago"><div class="co-ticket-top"><small>Monto pagado</small><div class="amt">' + moneyHTML(total, O.currency) + '</div><span class="status st-ok" style="margin-top:6px">Verificado</span></div>' +
      "<dl>" + rows.map(function (r) { return "<div><dt>" + r[0] + "</dt><dd>" + r[1] + "</dd></div>"; }).join("") + "</dl>" +
      '<div class="co-ticket-foot"><img src="../../assets/img/logo-mark.svg" alt="" width="9" height="11">Verificado por paynext · Orden ' + esc(O.number) + "</div></article>" +
      (PLAN ? '<div class="co-actions"><a class="btn btn-primary" href="../">Ir a mi panel</a></div>' : RETURN ? backToShop("verified") : shopSite() || (O.delivery ? "" : '<p class="co-fine" style="margin-top:20px">Ya podés cerrar esta página.</p>')) + "</div>",
      function (root) {
        bindCopy(root);
        const note = $("[data-redirect]", root);
        if (!note) return;
        let n = 5;
        const step = function () {
          if (!note.isConnected) return;
          if (n === 0) { location.assign(O.delivery.url); return; }
          note.textContent = "Te redirigimos en " + n + " s"; n -= 1; setTimeout(step, 1000);
        };
        step();
      });
  };

  steps.review = function () {
    clearInterval(timerId);
    keepAddress();
    render("done",
      '<div class="co-done"><h1>Tu pago está en revisión</h1><p class="lede">Recibimos tu transferencia, pero algún dato no coincidió del todo. ' + esc($("[data-merchant-name]").textContent) + " la revisa manualmente" + (state.email ? " y te avisa a " + esc(state.email) : "") + ". No hace falta que vuelvas a pagar." + (O.delivery_type ? " Guardá la dirección de esta página: cuando se apruebe, tu compra aparece acá." : "") + "</p>" +
      backToShop("review") + '<p class="co-fine" style="margin-top:20px">Orden ' + esc(O.number) + " · " + money(total, O.currency) + "</p></div>");
  };

  function expired() {
    clearInterval(timerId);
    render("cancelled",
      '<div class="co-done"><h1>La orden venció</h1><p class="lede">Pasó el tiempo para completar el pago y no recibimos tu transferencia. Si ya transferiste, no vuelvas a pagar: avisale al comercio con tu comprobante.</p>' + backToShop("expired") + (PLAN ? '<div class="co-actions"><a class="btn btn-primary" href="../">Volver al panel</a></div>' : "") + "</div>");
  }

  /* ---------- Volver al comercio ---------- */
  const leaveModal = $("[data-leave-modal]");
  $("[data-leave]").addEventListener("click", function () { leaveModal.hidden = false; $("[data-leave-confirm]").focus(); });
  $$("[data-leave-close]").forEach(function (b) { b.addEventListener("click", function () { leaveModal.hidden = true; $("[data-leave]").focus(); }); });
  document.addEventListener("keydown", function (e) { if (e.key === "Escape" && !leaveModal.hidden) leaveModal.hidden = true; });
  $("[data-leave-confirm]").addEventListener("click", function () {
    leaveModal.hidden = true;
    clearInterval(timerId); stopPoll();
    const done = function () {
      const u = returnUrl("cancelled");
      if (u) { location.href = u; return; }
      render("cancelled", '<div class="co-done"><h1>Orden cancelada</h1><p class="lede">No se realizó ningún cobro. Ya podés cerrar esta página.</p></div>');
    };
    if (orderToken) api({ action: "cancel", token: orderToken }).then(done, done); else done();
  });

  /* ---------- Arranque ---------- */
  let LINK = null;
  function fatal(msg) {
    $(".co").classList.remove("is-loading");
    $("[data-timer-wrap]").hidden = true;
    $("[data-leave]").hidden = true;
    $("[data-progress]").hidden = true;
    stage.innerHTML = '<section class="co-step"><h1>No se puede pagar acá</h1><p class="lede">' + esc(msg) + "</p></section>";
  }
  $("[data-timer-wrap]").hidden = true;
  $("[data-total]").textContent = "";
  if (TOKEN_Q) {
    if (!/^[a-f0-9]{32,80}$/.test(TOKEN_Q)) { fatal(MSG.order_not_found); return; }
    api({ action: "view", token: TOKEN_Q }).then(function (r) {
      const o = r.order;
      ICONS = o.icons || {}; PLAN = !!o.plan; CREDITS = o.credits || 0; METHOD = o.method === "binance" ? "binance" : "transfer"; METHODS = [METHOD]; CHOICE = false;
      LINK = { title: o.product_name, currency: o.currency };
      setMerchant(o.merchant); orderToken = TOKEN_Q; setOrder(o);
      if (o.status === "pending") { if (METHOD === "binance") steps.binance(); else steps.bank(); } else route();
    }, function (e) { fatal(errText(e)); });
    return;
  }
  // Un link puede ser de otro comercio de la misma cuenta: el comprador ve su nombre y su logo.
  function linkStore() {
    return fetch(CFG.supabaseUrl + "/rest/v1/rpc/link_store", { method: "POST", headers: { "Content-Type": "application/json", apikey: CFG.supabaseKey }, body: JSON.stringify({ p_merchant: MSLUG, p_link: LSLUG }) })
      .then(function (r) { return r.ok ? r.json() : null; })
      .then(function (s) { return s ? { name: s.name, logo: s.logo_path ? CFG.supabaseUrl + "/storage/v1/object/public/logos/" + s.logo_path : null } : null; })
      .catch(function () { return null; });
  }
  if (!MSLUG || !LSLUG) { fatal(MSG.link_not_found); return; }
  api({ action: "link", merchant: MSLUG, link: LSLUG }).then(function (r) {
    if (!r.methods.length) { setMerchant(r.merchant); fatal(MSG.method_unavailable); return; }
    LINK = r.link; LINK.shipping = !!r.needs_shipping; LINK.product = r.product || null; ICONS = r.icons || {}; METHODS = r.methods; METHOD = r.methods[0]; CHOICE = !!r.link.choice && r.methods.length > 1; setMerchant(r.merchant);
    linkStore().then(function (st) { if (st) setMerchant(st); });
    $("[data-order-ref]").textContent = r.link.title;
    if (r.link.amount != null && !CHOICE) { $("[data-total]").innerHTML = moneyHTML(r.link.amount, r.link.currency); $("[data-items]").innerHTML = "<li><span>" + esc(r.link.title) + '</span><span class="num">' + money(r.link.amount, r.link.currency) + "</span></li>"; }
    steps.email();
  }, function (e) { fatal(errText(e)); });
})();
