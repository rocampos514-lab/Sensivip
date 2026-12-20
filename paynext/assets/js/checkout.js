/* Paynext — checkout del cliente. Flujo: correo → método → (banco de origen → datos y comprobante) | (Binance Pay → order ID) → verificación → pago verificado. */
(function () {
  "use strict";

  const C = window.PN_CHECKOUT;
  const O = C.order;
  const stage = document.querySelector("[data-stage]");
  const $ = function (s, r) { return (r || document).querySelector(s); };
  const $$ = function (s, r) { return Array.prototype.slice.call((r || document).querySelectorAll(s)); };
  function esc(v) { return String(v == null ? "" : v).replace(/[&<>"']/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]; }); }
  const nf0 = new Intl.NumberFormat("es-PY", { maximumFractionDigits: 0 });
  const nf2 = new Intl.NumberFormat("es-PY", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  const money = function (v, cur) { return (cur === "USD" ? "US$ " + nf2.format(v) : "Gs. " + nf0.format(v)); };
  const moneyHTML = function (v, cur) { return "<small>" + (cur === "USD" ? "US$" : "Gs.") + "</small>" + (cur === "USD" ? nf2.format(v) : nf0.format(v)); };
  const initials = function (n) { return n.replace(/^(Banco|Financiera)\s+/i, "").split(/\s+/).filter(function (w) { return w.length > 2 || /^[A-Z]/.test(w); }).slice(0, 2).map(function (w) { return w.charAt(0); }).join("").toUpperCase(); };

  const total = O.items.reduce(function (a, i) { return a + i.price * i.qty; }, 0) + (O.shipping || 0);
  const totalUSD = Math.ceil(total / O.usdRate * 100) / 100;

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

  const state = { email: "", method: null, bank: null, file: null, fileURL: null, orderId: "", opNumber: String(48213907 + Math.floor(Math.random() * 900)) };

  /* ---------- Resumen fijo ---------- */
  $("[data-merchant-initial]").textContent = C.merchant.initial;
  $("[data-merchant-name]").textContent = C.merchant.name;
  $("[data-order-ref]").textContent = "Pedido " + O.reference;
  $("[data-total]").innerHTML = moneyHTML(total, O.currency);
  $("[data-items]").innerHTML = O.items.map(function (i) {
    return "<li><span>" + esc(i.name) + (i.qty > 1 ? " × " + i.qty : "") + "<small>" + esc(i.detail || "") + '</small></span><span class="num">' + money(i.price * i.qty, O.currency) + "</span></li>";
  }).join("") + (O.shipping ? '<li><span>Envío</span><span class="num">' + money(O.shipping, O.currency) + "</span></li>" : "") +
    '<li class="total"><span>Total</span><span class="num">' + money(total, O.currency) + "</span></li>";
  if (window.matchMedia("(max-width: 900px)").matches) $(".co-items").removeAttribute("open");
  function showAlt(on) {
    const el = $("[data-total-alt]");
    el.hidden = !on;
    el.textContent = on ? "Pagás " + nf2.format(totalUSD) + " " + C.binance.asset + " · cambio Gs. " + nf0.format(O.usdRate) : "";
  }

  /* ---------- Vencimiento ---------- */
  let left = O.expiresInSeconds, timerId;
  function tick() {
    left = Math.max(0, left - 1);
    const m = Math.floor(left / 60), s = left % 60;
    $("[data-timer]").textContent = String(m).padStart(2, "0") + ":" + String(s).padStart(2, "0");
    $("[data-timer-wrap]").classList.toggle("is-low", left <= 300);
    if (left === 0) { clearInterval(timerId); expired(); }
  }
  timerId = setInterval(tick, 1000);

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

  steps.email = function () {
    showAlt(false);
    render("email",
      "<h1>¿A qué correo te enviamos el comprobante?</h1><p class=\"lede\">Lo usamos para confirmar tu pago y avisarte si falta algo.</p>" +
      '<form novalidate data-form><div class="field"><label for="email">Correo electrónico</label><input class="input" id="email" name="email" type="email" inputmode="email" autocomplete="email" placeholder="nombre@correo.com" value="' + esc(state.email) + '"><span class="err" role="alert"></span></div>' +
      '<div class="co-actions"><button class="btn btn-primary" type="submit">Continuar</button></div></form>',
      function (root) {
        const form = $("[data-form]", root), input = form.elements.email, field = input.closest(".field");
        const valid = function () {
          const v = input.value.trim();
          if (!v) return "Ingresá tu correo.";
          if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(v)) return "Revisá el correo, parece incompleto.";
          return "";
        };
        input.addEventListener("input", function () { if (field.classList.contains("is-invalid")) setErr(field, valid()); });
        form.addEventListener("submit", function (e) {
          e.preventDefault();
          const msg = valid(); setErr(field, msg);
          if (msg) { input.focus(); return; }
          state.email = input.value.trim(); steps.method();
        });
        if (!state.email) setTimeout(function () { input.focus(); }, 50);
      });
  };

  steps.method = function () {
    showAlt(state.method === "binance");
    render("method",
      back("email") + "<h1>¿Cómo querés pagar?</h1>" +
      '<div class="co-email-chip">' + esc(state.email) + '<button type="button" data-back="email">Cambiar</button></div>' +
      '<form novalidate data-form><div class="co-methods" role="radiogroup" aria-label="Método de pago">' +
      '<label class="co-method"><input type="radio" name="method" value="transfer"' + (state.method === "transfer" ? " checked" : "") + '><span class="co-method-icon">' + ICON.bank + "</span><span><strong>Transferencia bancaria</strong><small>Desde tu banco o billetera · se confirma en unos minutos</small></span>" +
      '<span class="co-method-amt">' + money(total, "PYG") + "</span></label>" +
      '<label class="co-method"><input type="radio" name="method" value="binance"' + (state.method === "binance" ? " checked" : "") + '><span class="co-method-icon binance">' + ICON.binance + "</span><span><strong>Binance Pay</strong><small>Con " + C.binance.asset + " desde tu app de Binance · se confirma en segundos</small></span>" +
      '<span class="co-method-amt">' + money(totalUSD, "USD") + "</span></label>" +
      '</div><p class="co-err" data-err role="alert">Elegí un método para continuar.</p>' +
      '<div class="co-actions"><button class="btn btn-primary" type="submit">Continuar</button></div></form>',
      function (root) {
        const form = $("[data-form]", root);
        $$('input[name="method"]', form).forEach(function (r) {
          r.addEventListener("change", function () { $("[data-err]", form).classList.remove("is-on"); showAlt(r.value === "binance"); });
        });
        form.addEventListener("submit", function (e) {
          e.preventDefault();
          const sel = $('input[name="method"]:checked', form);
          if (!sel) { $("[data-err]", form).classList.add("is-on"); return; }
          state.method = sel.value;
          if (state.method === "transfer") steps.bank(); else steps.binance();
        });
      });
  };

  steps.bank = function () {
    showAlt(false);
    render("bank",
      back("method") + "<h1>¿Desde qué banco vas a transferir?</h1><p class=\"lede\">Elegí la entidad de la cuenta desde la que vas a enviar el dinero.</p>" +
      '<form novalidate data-form><div class="co-block" style="margin-top:22px"><div class="co-bank-search">' + ICON.search + '<label class="sr-only" for="bq">Buscar banco</label><input class="input" id="bq" type="search" placeholder="Buscar banco o financiera" autocomplete="off" data-bq></div>' +
      '<div class="co-banks" role="radiogroup" aria-label="Banco de origen" data-banks></div></div>' +
      '<div class="co-note">' + ICON.info + "<span>Si transferís desde otro banco, el pago puede quedar en revisión y demorar la entrega.</span></div></form>",
      function (root) {
        const list = $("[data-banks]", root), q = $("[data-bq]", root), form = $("[data-form]", root);
        const draw = function () {
          const term = q.value.trim().toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "");
          const banks = C.originBanks.filter(function (b) { return b.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").indexOf(term) >= 0; });
          list.innerHTML = banks.length ? banks.map(function (b) {
            return '<label class="co-bank"><input type="radio" name="bank" value="' + esc(b) + '"' + (state.bank === b ? " checked" : "") + '><span class="co-bank-mono" aria-hidden="true">' + esc(initials(b)) + "</span><span>" + esc(b) + "</span></label>";
          }).join("") : '<p class="muted" style="grid-column:1/-1;padding:18px 4px;font-size:14px">No encontramos esa entidad. Probá con otro nombre.</p>';
          $$('input[name="bank"]', list).forEach(function (r) { r.addEventListener("change", function () { state.bank = r.value; setTimeout(steps.transfer, 160); }); });
        };
        q.addEventListener("input", draw);
        draw();
        form.addEventListener("submit", function (e) { e.preventDefault(); });
      });
  };

  steps.transfer = function () {
    const a = C.bankAccount;
    render("transfer",
      back("bank") + "<h1>Transferí a esta cuenta</h1><p class=\"lede\">Enviá el monto exacto y subí el comprobante para confirmar.</p>" +
      '<div class="co-block"><dl class="co-pay-data"><div class="co-pd-head"><span class="co-bank-mono">' + esc(initials(a.bank)) + "</span><div><strong>" + esc(a.bank) + "</strong><small>" + esc(a.type) + " en guaraníes</small></div></div>" +
      '<div class="co-pd-row amount"><dt>Monto exacto</dt><dd>' + money(total, "PYG") + "</dd>" + copyBtn(String(total), "Monto") + "</div>" +
      '<div class="co-pd-row"><dt>N.º de cuenta</dt><dd class="mono">' + esc(a.number) + "</dd>" + copyBtn(a.number, "Cuenta") + "</div>" +
      '<div class="co-pd-row"><dt>Titular</dt><dd>' + esc(a.holder) + "</dd>" + copyBtn(a.holder, "Titular") + "</div>" +
      '<div class="co-pd-row"><dt>RUC</dt><dd>' + esc(a.ruc) + "</dd>" + copyBtn(a.ruc, "RUC") + "</div>" +
      "</dl>" +
      '<div class="co-from"><span>Transferís desde <strong>' + esc(state.bank) + '</strong></span><button class="btn-text" type="button" data-back="bank" style="font-size:13.5px">Cambiar</button></div></div>' +
      '<form novalidate data-form><p class="co-section-label">Comprobante de la transferencia</p><div data-file-slot></div>' +
      '<p class="co-err" data-err role="alert"></p>' +
      '<div class="co-actions"><button class="btn btn-primary" type="submit">Verificar pago</button></div>' +
      '<p class="co-fine">Revisamos el comprobante contra el aviso que el banco envía al comercio.</p></form>',
      function (root) {
        bindCopy(root);
        const slot = $("[data-file-slot]", root), err = $("[data-err]", root);
        const showErr = function (m) { err.textContent = m || ""; err.classList.toggle("is-on", !!m); const d = $(".co-drop", slot); if (d) d.classList.toggle("is-invalid", !!m); };
        const drawFile = function () {
          if (!state.file) {
            slot.innerHTML = '<label class="co-drop" data-drop>' + ICON.upload + "<strong>Subí la captura o el PDF</strong><small>JPG, PNG o PDF · hasta 10 MB</small>" +
              '<input type="file" accept="image/png,image/jpeg,image/webp,image/heic,application/pdf" aria-label="Subir comprobante" data-file></label>';
            const drop = $("[data-drop]", slot), input = $("[data-file]", slot);
            input.addEventListener("change", function () { take(input.files[0]); });
            ["dragenter", "dragover"].forEach(function (ev) { drop.addEventListener(ev, function (e) { e.preventDefault(); drop.classList.add("is-over"); }); });
            ["dragleave", "drop"].forEach(function (ev) { drop.addEventListener(ev, function () { drop.classList.remove("is-over"); }); });
            drop.addEventListener("drop", function (e) { e.preventDefault(); if (e.dataTransfer.files[0]) take(e.dataTransfer.files[0]); });
          } else {
            const isImg = /^image\//.test(state.file.type);
            slot.innerHTML = '<div class="co-file"><span class="co-file-thumb"' + (isImg ? ' style="background-image:url(' + state.fileURL + ')"' : "") + ">" + (isImg ? "" : "PDF") + "</span><div><strong>" + esc(state.file.name) + "</strong><small>" + (state.file.size / 1024 < 1024 ? Math.max(1, Math.round(state.file.size / 1024)) + " KB" : (state.file.size / 1048576).toFixed(1).replace(".", ",") + " MB") + '</small></div><button class="btn-text" type="button" data-remove style="font-size:13.5px">Cambiar</button></div>';
            $("[data-remove]", slot).addEventListener("click", function () { if (state.fileURL) URL.revokeObjectURL(state.fileURL); state.file = null; state.fileURL = null; drawFile(); });
          }
        };
        const take = function (f) {
          if (!f) return;
          if (!/^(image\/(png|jpe?g|webp|heic)|application\/pdf)$/.test(f.type) && !/\.(heic|pdf|jpe?g|png|webp)$/i.test(f.name)) { showErr("Ese archivo no es una imagen ni un PDF."); return; }
          if (f.size > 10 * 1048576) { showErr("El archivo pesa más de 10 MB. Probá con una captura de pantalla."); return; }
          state.file = f; state.fileURL = /^image\//.test(f.type) ? URL.createObjectURL(f) : null;
          showErr(""); drawFile();
        };
        drawFile();
        $("[data-form]", root).addEventListener("submit", function (e) {
          e.preventDefault();
          if (!state.file) { showErr("Subí el comprobante para que podamos verificar el pago."); return; }
          steps.verify();
        });
      });
  };

  steps.binance = function () {
    showAlt(true);
    const b = C.binance;
    render("binance",
      back("method") + "<h1>Pagá con Binance Pay</h1><p class=\"lede\">Enviá el monto exacto al Pay ID del comercio y pegá el Order ID del pago.</p>" +
      '<div class="co-block"><dl class="co-pay-data"><div class="co-binance-id"><small>Pay ID de ' + esc(C.merchant.name) + '</small><span class="pid">' + esc(b.payId) + "</span>" + copyBtn(b.payId, "Pay ID") + "</div>" +
      '<div class="co-pd-row amount"><dt>Monto exacto</dt><dd>' + nf2.format(totalUSD) + " " + b.asset + "</dd>" + copyBtn(String(totalUSD), "Monto") + "</div>" +
      '<div class="co-pd-row"><dt>Destinatario</dt><dd>' + esc(b.nickname) + "</dd><span></span></div></dl>" +
      '<ol class="co-howto"><li><span>En Binance, abrí <b>Pay</b> y elegí <b>Enviar</b>.</span></li><li><span>Pegá el Pay ID y el monto exacto en ' + b.asset + ".</span></li><li><span>Al terminar, copiá el <b>Order ID</b> del detalle del pago.</span></li></ol></div>" +
      '<form novalidate data-form style="margin-top:26px"><div class="field"><label for="oid">Order ID de Binance Pay</label><input class="input mono" id="oid" name="oid" inputmode="numeric" autocomplete="off" placeholder="Ej.: 284759486668175" value="' + esc(state.orderId) + '"><span class="hint">Son entre 15 y 20 dígitos. Lo encontrás en Pay → Historial → detalle del pago.</span><span class="err" role="alert"></span></div>' +
      '<div class="co-actions"><button class="btn btn-primary" type="submit">Verificar pago</button></div></form>',
      function (root) {
        bindCopy(root);
        const form = $("[data-form]", root), input = form.elements.oid, field = input.closest(".field");
        const valid = function () {
          const v = input.value.replace(/\s/g, "");
          if (!v) return "Pegá el Order ID del pago.";
          if (!/^\d{15,20}$/.test(v)) return "El Order ID tiene entre 15 y 20 dígitos, sin letras.";
          return "";
        };
        input.addEventListener("input", function () { if (field.classList.contains("is-invalid")) setErr(field, valid()); });
        form.addEventListener("submit", function (e) {
          e.preventDefault();
          const m = valid(); setErr(field, m);
          if (m) { input.focus(); return; }
          state.orderId = input.value.replace(/\s/g, ""); steps.verify();
        });
      });
  };

  steps.verify = function () {
    const isT = state.method === "transfer";
    const now = new Date();
    const hhmm = String(now.getHours()).padStart(2, "0") + ":" + String(now.getMinutes()).padStart(2, "0");
    let preview;
    if (isT && state.fileURL) {
      preview = '<img src="' + state.fileURL + '" alt="Comprobante subido">';
    } else if (isT) {
      preview = '<div class="co-doc"><div class="d-head"><span>' + esc(initials(state.bank)) + "</span><div><b>" + esc(state.bank) + "</b><br>Comprobante de transferencia</div></div>" +
        '<div>Monto transferido</div><div class="d-amt">' + money(total, "PYG") + "</div>" +
        '<div class="d-row"><span>Destino</span><b>' + esc(C.bankAccount.bank) + " ···" + C.bankAccount.number.slice(-4) + '</b></div><div class="d-row"><span>Titular</span><b>' + esc(C.bankAccount.holder) + '</b></div><div class="d-row"><span>Operación</span><b>' + state.opNumber + '</b></div><div class="d-row"><span>Hora</span><b>' + hhmm + '</b></div><span class="d-ok">Transferencia exitosa</span></div>';
    } else {
      preview = '<div class="co-doc"><div class="d-head binance"><span>B</span><div><b>Binance Pay</b><br>Detalle del pago</div></div>' +
        '<div>Monto enviado</div><div class="d-amt">' + nf2.format(totalUSD) + " " + C.binance.asset + "</div>" +
        '<div class="d-row"><span>Para</span><b>' + esc(C.binance.nickname) + '</b></div><div class="d-row"><span>Pay ID</span><b>' + esc(C.binance.payId) + '</b></div><div class="d-row"><span>Order ID</span><b>' + esc(state.orderId.slice(0, 6) + "…" + state.orderId.slice(-4)) + '</b></div><div class="d-row"><span>Hora</span><b>' + hhmm + '</b></div><span class="d-ok">Completado</span></div>';
    }
    const checks = isT
      ? [["Subiendo comprobante", "Cifrado de punta a punta"], ["Leyendo comprobante", "Monto, destino y número de operación"], ["Verificando pago", "Aviso de " + C.bankAccount.bank + " para " + C.merchant.name], ["Confirmando con el comercio", "Orden " + O.reference]]
      : [["Recibiendo order ID", state.orderId.slice(0, 6) + "…" + state.orderId.slice(-4)], ["Consultando Binance Pay", "Pagos recibidos en el Pay ID " + C.binance.payId], ["Verificando monto", nf2.format(totalUSD) + " " + C.binance.asset], ["Confirmando con el comercio", "Orden " + O.reference]];
    render("verify",
      "<h1>Estamos verificando tu pago</h1><p class=\"lede\">No cierres esta página. Tarda menos de un minuto.</p>" +
      '<div class="co-verify"><div class="co-scan" data-scan>' + preview + '<div class="co-scan-hl" data-hl style="left:8%;right:8%;top:24%;height:12%"></div><div class="co-scan-line" aria-hidden="true"></div><div class="co-scan-corners" aria-hidden="true"><span></span><span></span><span></span><span></span></div></div>' +
      '<ol class="co-checks" data-checks>' + checks.map(function (c) { return '<li><span class="ic" aria-hidden="true"></span><span>' + c[0] + '<br><small>' + esc(c[1]) + "</small></span><small data-t></small></li>"; }).join("") + "</ol></div>",
      function (root) {
        const items = $$("[data-checks] li", root);
        const times = isT ? [900, 1700, 2100, 1200] : [700, 1500, 1400, 1100];
        let i = 0, t0 = Date.now();
        const next = function () {
          if (i > 0) { items[i - 1].classList.remove("is-run"); items[i - 1].classList.add("is-ok"); $("[data-t]", items[i - 1]).textContent = ((Date.now() - t0) / 1000).toFixed(1).replace(".", ",") + " s"; }
          if (i === 1) $("[data-hl]", root).classList.add("is-on");
          if (i === items.length) { $("[data-scan]", root).classList.add("is-done"); setTimeout(steps.done, 650); return; }
          items[i].classList.add("is-run"); t0 = Date.now();
          setTimeout(next, times[i]); i++;
        };
        next();
      });
  };

  steps.done = function () {
    clearInterval(timerId);
    const isT = state.method === "transfer";
    const now = new Date();
    const when = now.toLocaleDateString("es-PY", { day: "numeric", month: "short", year: "numeric" }) + ", " + String(now.getHours()).padStart(2, "0") + ":" + String(now.getMinutes()).padStart(2, "0");
    const rows = [
      ["Comercio", esc(C.merchant.name)],
      ["Pedido", esc(O.reference)],
      ["Método", isT ? "Transferencia bancaria" : "Binance Pay"],
      isT ? ["Desde", esc(state.bank)] : ["Order ID", '<span class="mono">' + esc(state.orderId) + "</span>"],
      isT ? ["N.º de operación", '<span class="mono">' + state.opNumber + "</span>"] : ["Pay ID", '<span class="mono">' + esc(C.binance.payId) + "</span>"],
      ["Fecha", when],
      ["Comprobante a", esc(state.email)]
    ];
    render("done",
      '<div class="co-done"><div class="co-check">' + ICON.check + "</div><h1>Pago verificado</h1><p class=\"lede\">" + esc(C.merchant.name) + " ya recibió la confirmación de tu pedido.</p>" +
      '<article class="co-ticket" aria-label="Resumen del pago"><div class="co-ticket-top"><small>Monto pagado</small><div class="amt">' + (isT ? moneyHTML(total, "PYG") : "<small>" + C.binance.asset + "</small>" + nf2.format(totalUSD)) + '</div><span class="status st-ok" style="margin-top:6px">Verificado</span></div>' +
      "<dl>" + rows.map(function (r) { return "<div><dt>" + r[0] + "</dt><dd>" + r[1] + "</dd></div>"; }).join("") + "</dl>" +
      '<div class="co-ticket-foot"><img src="../../assets/img/logo-mark.svg" alt="" width="9" height="11">Verificado por paynext · ' + esc(O.id) + "</div></article>" +
      '<div class="co-redirect"><p data-redirect-text>Redirigiendo al comercio…</p><div class="co-redirect-bar"><span data-bar></span></div><a href="' + esc(C.merchant.returnUrl) + '" data-return>Volver a ' + esc(C.merchant.name) + " ahora</a></div></div>",
      function (root) {
        const bar = $("[data-bar]", root);
        bar.style.transitionDuration = "8s";
        requestAnimationFrame(function () { requestAnimationFrame(function () { bar.style.width = "100%"; }); });
      });
  };

  function expired() {
    if (ORDER[currentStepGuess()] >= 3) return;
    progress("email");
    stage.innerHTML = '<section class="co-step"><h1>La orden venció</h1><p class="lede">Pasaron 30 minutos sin recibir el pago. Si ya transferiste, no vuelvas a pagar: el comercio puede verificarlo con tu comprobante.</p>' +
      '<div class="co-actions"><a class="btn btn-ghost" href="' + esc(C.merchant.returnUrl.replace(/\/pedido.*$/, "")) + '">Volver a ' + esc(C.merchant.name) + "</a></div></section>";
  }
  function currentStepGuess() { const on = $("[data-progress] li.is-on"); return on ? { email: "email", method: "method", pay: "transfer", verify: "verify" }[on.dataset.p] : "done"; }

  /* ---------- Volver al comercio ---------- */
  const leaveModal = $("[data-leave-modal]");
  $("[data-leave]").addEventListener("click", function () { leaveModal.hidden = false; $("[data-leave-confirm]").focus(); });
  $$("[data-leave-close]").forEach(function (b) { b.addEventListener("click", function () { leaveModal.hidden = true; $("[data-leave]").focus(); }); });
  document.addEventListener("keydown", function (e) { if (e.key === "Escape" && !leaveModal.hidden) leaveModal.hidden = true; });
  $("[data-leave-confirm]").addEventListener("click", function () {
    leaveModal.hidden = true;
    clearInterval(timerId);
    const store = C.merchant.returnUrl.replace(/\/pedido.*$/, "");
    render("cancelled",
      '<div class="co-done"><h1>Orden cancelada</h1><p class="lede">No se realizó ningún cobro. Te llevamos de vuelta a ' + esc(C.merchant.name) + ".</p>" +
      '<div class="co-redirect"><p>Redirigiendo al comercio…</p><div class="co-redirect-bar"><span data-bar></span></div><a href="' + esc(store) + '">Ir ahora</a></div></div>',
      function (root) { const bar = $("[data-bar]", root); bar.style.transitionDuration = "4s"; requestAnimationFrame(function () { requestAnimationFrame(function () { bar.style.width = "100%"; }); }); });
  });

  steps.email();
})();
