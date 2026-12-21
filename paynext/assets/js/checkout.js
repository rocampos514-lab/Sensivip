/* Paynext — checkout del cliente. Flujo: correo → método → (banco de origen → datos y comprobante) | (Binance Pay → order ID) → verificación → pago verificado. */
(function () {
  "use strict";

  const CFG = window.PN_CONFIG;
  const params = new URLSearchParams(location.search);
  const MSLUG = params.get("m"), LSLUG = params.get("l");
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
    check: '<svg viewBox="0 0 40 40" aria-hidden="true"><path d="M11 21l6 6 12-14"/></svg>'
  };

  let O = null, total = 0, timerId = null, left = 0, orderToken = null, pollId = null;
  const state = { email: "", entity: null, identifier: "", name: "" };
  const MSG = {
    link_not_found: "Este link de pago no existe o ya no está disponible.",
    link_full: "Este link alcanzó su límite de pagos.",
    method_unavailable: "Este comercio no puede recibir pagos por este medio ahora.",
    merchant_inactive: "Este comercio no puede recibir pagos ahora.",
    quota_exceeded: "Este comercio no puede recibir más pagos por este mes. Avisale para que lo resuelva.",
    invalid_email: "Revisá el correo, parece incompleto.",
    invalid_amount: "Ingresá un monto válido, desde Gs. 1.000.",
    invalid_identifier: "Revisá el dato de tu cuenta.",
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
    $("[data-order-ref]").textContent = "Orden " + o.number;
    $("[data-total]").innerHTML = moneyHTML(total, o.currency);
    $("[data-items]").innerHTML = "<li><span>" + esc(o.product_name || "Pago") + '</span><span class="num">' + money(total, o.currency) + '</span></li><li class="total"><span>Total</span><span class="num">' + money(total, o.currency) + "</span></li>";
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
  function progress(step) {
    const n = ORDER[step];
    $$("[data-progress] li").forEach(function (li, i) {
      li.classList.toggle("is-done", i < n);
      li.classList.toggle("is-on", i === n);
      if (i === n) li.setAttribute("aria-current", "step"); else li.removeAttribute("aria-current");
    });
  }
  function render(step, html, mount) {
    progress(step);
    $(".co").classList.toggle("is-final", step === "done" || step === "cancelled");
    $("[data-leave]").hidden = step === "verify";
    stage.innerHTML = '<section class="co-step">' + html + "</section>";
    $$("[data-back]", stage).forEach(function (b) { b.addEventListener("click", function () { steps[b.dataset.back](); }); });
    if (mount) mount(stage);
    const h = $("h1", stage);
    if (h) { h.setAttribute("tabindex", "-1"); h.focus({ preventScroll: true }); }
    if (window.scrollY > 120) window.scrollTo({ top: 0, behavior: "smooth" });
  }
  const back = function (to) { return '<button class="co-back" type="button" data-back="' + to + '">' + ICON.back + "Volver</button>"; };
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
          b.classList.add("is-copied"); b.lastChild.textContent = "Copiado";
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

  steps.email = function () {
    render("email",
      "<h1>¿A qué correo te enviamos el comprobante?</h1><p class=\"lede\">Lo usamos para confirmar tu pago y avisarte si falta algo.</p>" +
      '<form novalidate data-form><div class="field"><label for="email">Correo electrónico</label><input class="input" id="email" name="email" type="email" inputmode="email" autocomplete="email" placeholder="nombre@correo.com" value="' + esc(state.email) + '"><p class="err" role="alert"></p></div>' +
      (LINK.amount == null && !O ? '<div class="field" style="margin-top:14px"><label for="amount">Monto a pagar (Gs.)</label><input class="input" id="amount" name="amount" inputmode="numeric" autocomplete="off" placeholder="50.000" value="' + esc(state.amount || "") + '"><p class="err" role="alert"></p></div>' : "") +
      '<p class="co-err" data-err role="alert"></p><div class="co-actions"><button class="btn btn-primary" type="submit">Continuar</button></div></form>',
      function (root) {
        const form = $("[data-form]", root), input = form.elements.email, field = input.closest(".field");
        const amt = form.elements.amount, afield = amt && amt.closest(".field");
        const valid = function () {
          const v = input.value.trim();
          if (!v) return "Ingresá tu correo.";
          if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(v)) return "Revisá el correo, parece incompleto.";
          return "";
        };
        const validAmt = function () {
          const n = Number(amt.value.replace(/\./g, "").replace(/\s/g, ""));
          if (!amt.value.trim()) return "Ingresá el monto.";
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
          state.email = input.value.trim();
          if (amt) state.amount = amt.value;
          const btn = $("button[type=submit]", form); btn.disabled = true; fail(root, "");
          const body = { action: "open", merchant: MSLUG, link: LSLUG, method: "transfer", email: state.email };
          if (amt) body.amount = Number(amt.value.replace(/\./g, ""));
          (orderToken ? Promise.resolve({ token: orderToken, order: O }) : api(body)).then(function (r) {
            orderToken = r.token; setOrder(r.order); steps.bank();
          }, function (er) { btn.disabled = false; fail(root, errText(er)); });
        });
        if (!state.email) setTimeout(function () { input.focus(); }, 50);
      });
  };

  steps.bank = function () {
    render("bank",
      back("email") + "<h1>¿Desde qué banco vas a transferir?</h1><p class=\"lede\">Elegí la entidad de la cuenta desde la que vas a enviar el dinero.</p>" +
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

  steps.transfer = function () {
    const a = O.receiving, ent = state.entity;
    const kindLabel = ent.kind === "account_full" ? "N.º de tu cuenta completo" : ent.kind === "phone_last4" ? "Últimos 4 dígitos de tu teléfono" : "Últimos 4 dígitos de tu cuenta";
    const maxLen = ent.kind === "account_full" ? 20 : 4;
    render("transfer",
      back("bank") + "<h1>Transferí a esta cuenta</h1><p class=\"lede\">Enviá el monto exacto desde " + esc(ent.name) + " y completá los datos de tu cuenta.</p>" +
      '<div class="co-block"><dl class="co-pay-data"><div class="co-pd-head"><span class="co-bank-mono">' + esc(initials(a.bank)) + "</span><div><strong>" + esc(a.bank) + "</strong><small>" + esc(a.type || "Cuenta") + " en guaraníes</small></div></div>" +
      '<div class="co-pd-row amount"><dt>Monto exacto</dt><dd>' + money(total, "PYG") + "</dd>" + copyBtn(String(total), "Monto") + "</div>" +
      '<div class="co-pd-row"><dt>N.º de cuenta</dt><dd class="mono">' + esc(a.number) + "</dd>" + copyBtn(a.number, "Cuenta") + "</div>" +
      '<div class="co-pd-row"><dt>Titular</dt><dd>' + esc(a.holder) + "</dd>" + copyBtn(a.holder, "Titular") + "</div>" +
      "</dl></div>" +
      '<form novalidate data-form><p class="co-section-label">Tu cuenta de origen</p>' +
      '<div class="field"><label for="ident">' + kindLabel + '</label><input class="input mono" id="ident" name="ident" inputmode="numeric" autocomplete="off" maxlength="' + maxLen + '" value="' + esc(state.identifier) + '"><p class="err" role="alert"></p></div>' +
      '<div class="field" style="margin-top:14px"><label for="pname">Nombre del titular de la cuenta</label><input class="input" id="pname" name="pname" autocomplete="name" value="' + esc(state.name) + '"><p class="err" role="alert"></p></div>' +
      '<p class="co-err" data-err role="alert"></p>' +
      '<div class="co-actions"><button class="btn btn-primary" type="submit">Ya transferí</button></div>' +
      '<p class="co-fine">Confirmamos el pago contra el aviso que Solar Banco envía al comercio.</p></form>',
      function (root) {
        bindCopy(root);
        const form = $("[data-form]", root), id = form.elements.ident, nm = form.elements.pname;
        const vId = function () {
          const d = id.value.replace(/\D/g, "");
          if (!d) return "Completá este dato.";
          if (ent.kind === "account_full") return d.length >= 6 && d.length <= 20 ? "" : "Ingresá el número de cuenta completo.";
          return d.length === 4 ? "" : "Ingresá exactamente 4 dígitos.";
        };
        const vNm = function () { return nm.value.trim().split(/\s+/).filter(Boolean).length >= 2 ? "" : "Ingresá nombre y apellido como figuran en tu banco."; };
        form.addEventListener("submit", function (e) {
          e.preventDefault();
          const m1 = vId(), m2 = vNm();
          setErr(id.closest(".field"), m1); setErr(nm.closest(".field"), m2);
          if (m1) { id.focus(); return; }
          if (m2) { nm.focus(); return; }
          state.identifier = id.value.replace(/\D/g, ""); state.name = nm.value.trim();
          const btn = $("button[type=submit]", form); btn.disabled = true; fail(root, "");
          api({ action: "payer", token: orderToken, entity: ent.id, identifier: state.identifier, name: state.name }).then(function (r) {
            O = Object.assign(O, r.order); steps.verify();
          }, function (er) { btn.disabled = false; fail(root, errText(er)); });
        });
      });
  };

  /* Estado de la orden: se consulta cada pocos segundos hasta que el aviso del banco llegue. */
  function checkNow() {
    return api({ action: "view", token: orderToken }).then(function (r) { O = Object.assign(O, r.order); route(); }, function () { /* se reintenta */ });
  }
  function route() {
    if (O.status === "verified") { stopPoll(); steps.done(); }
    else if (O.status === "review") { stopPoll(); steps.review(); }
    else if (O.status === "expired" || O.status === "rejected") { stopPoll(); expired(); }
  }
  function stopPoll() { clearInterval(pollId); pollId = null; }

  steps.verify = function () {
    render("verify",
      "<h1>Estamos verificando tu pago</h1><p class=\"lede\">Puede tardar unos segundos. No cierres esta página.</p>" +
      '<div class="co-verify"><ol class="co-checks">' +
      '<li class="is-ok"><span class="ic" aria-hidden="true"></span><span>Datos recibidos<br><small>Tu cuenta de origen en ' + esc(state.entity.name) + '</small></span><small></small></li>' +
      '<li class="is-run"><span class="ic" aria-hidden="true"></span><span>Esperando el aviso del banco<br><small>' + money(total, "PYG") + " para " + esc($("[data-merchant-name]").textContent) + '</small></span><small></small></li>' +
      '<li><span class="ic" aria-hidden="true"></span><span>Confirmando con el comercio<br><small>Orden ' + esc(O.number) + '</small></span><small></small></li></ol></div>',
      function () {
        stopPoll(); route();
        if (O.status === "pending") pollId = setInterval(checkNow, 3000);
      });
  };

  steps.done = function () {
    clearInterval(timerId);
    const now = new Date();
    const when = now.toLocaleDateString("es-PY", { day: "numeric", month: "short", year: "numeric" }) + ", " + String(now.getHours()).padStart(2, "0") + ":" + String(now.getMinutes()).padStart(2, "0");
    const rows = [
      ["Comercio", esc($("[data-merchant-name]").textContent)],
      ["Orden", esc(O.number)],
      ["Método", "Transferencia bancaria"],
      ["Desde", esc(state.entity ? state.entity.name : "")],
      ["Fecha", when],
      ["Comprobante a", esc(state.email)]
    ];
    render("done",
      '<div class="co-done"><div class="co-check">' + ICON.check + "</div><h1>Pago verificado</h1><p class=\"lede\">" + esc($("[data-merchant-name]").textContent) + " ya recibió la confirmación de tu pago.</p>" +
      '<article class="co-ticket" aria-label="Resumen del pago"><div class="co-ticket-top"><small>Monto pagado</small><div class="amt">' + moneyHTML(total, "PYG") + '</div><span class="status st-ok" style="margin-top:6px">Verificado</span></div>' +
      "<dl>" + rows.map(function (r) { return "<div><dt>" + r[0] + "</dt><dd>" + r[1] + "</dd></div>"; }).join("") + "</dl>" +
      '<div class="co-ticket-foot"><img src="../../assets/img/logo-mark.svg" alt="" width="9" height="11">Verificado por paynext · Orden ' + esc(O.number) + "</div></article>" +
      '<p class="co-fine" style="margin-top:20px">Ya podés cerrar esta página.</p></div>');
  };

  steps.review = function () {
    clearInterval(timerId);
    render("done",
      '<div class="co-done"><h1>Tu pago está en revisión</h1><p class="lede">Recibimos tu transferencia, pero algún dato no coincidió del todo. ' + esc($("[data-merchant-name]").textContent) + " la revisa manualmente y te avisa a " + esc(state.email) + ". No hace falta que vuelvas a pagar.</p>" +
      '<p class="co-fine" style="margin-top:20px">Orden ' + esc(O.number) + " · " + money(total, "PYG") + "</p></div>");
  };

  function expired() {
    clearInterval(timerId);
    render("cancelled",
      '<div class="co-done"><h1>La orden venció</h1><p class="lede">Pasó el tiempo para completar el pago y no recibimos tu transferencia. Si ya transferiste, no vuelvas a pagar: avisale al comercio con tu comprobante.</p></div>');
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
      render("cancelled", '<div class="co-done"><h1>Orden cancelada</h1><p class="lede">No se realizó ningún cobro. Ya podés cerrar esta página.</p></div>');
    };
    if (orderToken) api({ action: "cancel", token: orderToken }).then(done, done); else done();
  });

  /* ---------- Arranque ---------- */
  let LINK = null;
  function fatal(msg) {
    $("[data-timer-wrap]").hidden = true;
    $("[data-leave]").hidden = true;
    $("[data-progress]").hidden = true;
    stage.innerHTML = '<section class="co-step"><h1>No se puede pagar acá</h1><p class="lede">' + esc(msg) + "</p></section>";
  }
  $("[data-timer-wrap]").hidden = true;
  $("[data-total]").textContent = "";
  if (!MSLUG || !LSLUG) { fatal(MSG.link_not_found); return; }
  api({ action: "link", merchant: MSLUG, link: LSLUG }).then(function (r) {
    if (r.methods.indexOf("transfer") < 0) { setMerchant(r.merchant); fatal(MSG.method_unavailable); return; }
    LINK = r.link; setMerchant(r.merchant);
    $("[data-order-ref]").textContent = r.link.title;
    if (r.link.amount != null) { $("[data-total]").innerHTML = moneyHTML(r.link.amount, r.link.currency); $("[data-items]").innerHTML = "<li><span>" + esc(r.link.title) + '</span><span class="num">' + money(r.link.amount, r.link.currency) + "</span></li>"; }
    steps.email();
  }, function (e) { fatal(errText(e)); });
})();
