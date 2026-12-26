/* Paynext — asistente de alta del comercio. Se muestra hasta que la cuenta queda activa. */
(function () {
  "use strict";

  const db = window.PN_DB, api = window.PN_API;
  const boot = document.querySelector("[data-boot]"), root = document.querySelector("[data-alta]");
  const view = document.querySelector("[data-view]"), stepsEl = document.querySelector("[data-steps]");
  const LOGIN = "../acceso/#ingresar", PANEL = "../";
  const $ = function (s, r) { return (r || document).querySelector(s); };
  const $$ = function (s, r) { return Array.prototype.slice.call((r || document).querySelectorAll(s)); };
  function esc(v) { return String(v == null ? "" : v).replace(/[&<>"']/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]; }); }
  const nf0 = new Intl.NumberFormat("es-PY", { maximumFractionDigits: 0 });

  let D = null, step = 1;

  /* ---------- Avisos y validación ---------- */
  function toast(msg, isErr) {
    const el = document.createElement("div");
    el.className = "toast" + (isErr ? " is-error" : "");
    el.textContent = msg;
    $("[data-toasts]").appendChild(el);
    setTimeout(function () { el.remove(); }, 3600);
  }
  function friendly(e) {
    const m = (e && e.message) || "";
    if (e && e.code === "23505") return "Ya existe un registro con ese dato.";
    if (e && e.userMessage) return m;
    if (/Cargá|Elegí|enviada|Conectá/.test(m)) return m;
    if (/fetch|network/i.test(m)) return "Sin conexión. Revisá tu internet e intentá de nuevo.";
    return "No pudimos guardar los cambios. Intentá de nuevo.";
  }
  const RULES = {
    required: function (v) { return v.trim() !== "" || "Completá este campo."; },
    email: function (v) { return /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(v.trim()) || "Ingresá un correo válido."; },
    ruc: function (v) { return !v.trim() || /^\d{5,8}(-\d)?$/.test(v.trim()) || "Ingresá un RUC como 80012345-6 o tu cédula sin puntos."; },
    phone: function (v) { return !v.trim() || /^\+?[\d\s]{8,16}$/.test(v) || "Usá el formato +595 981 000 000."; },
    url: function (v) { return !v.trim() || /^https?:\/\/[^\s.]+\.[^\s]{2,}$/.test(v.trim()) || "Ingresá una dirección web completa."; },
    ci: function (v) { return /^\d{5,10}$/.test(v.replace(/[\s.-]/g, "")) || "Ingresá tu cédula, entre 5 y 10 dígitos."; },
    account: function (v) { return /^\d{6,20}$/.test(v.replace(/[\s-]/g, "")) || "Entre 6 y 20 dígitos."; },
    apppass: function (v) { return /^[a-zA-Z]{16}$/.test(v.replace(/\s+/g, "")) || "Son 16 letras, sin números."; },
    payid: function (v) { return /^\d{6,20}$/.test(v.trim()) || "El Pay ID tiene solo números."; }
  };
  function field(o) {
    const id = "f-" + o.name;
    let c;
    if (o.type === "select") {
      c = '<select class="select" id="' + id + '" name="' + o.name + '">' + o.options.map(function (op) { return '<option' + (op === o.value ? " selected" : "") + ">" + esc(op) + "</option>"; }).join("") + "</select>";
    } else {
      c = '<input class="input" id="' + id + '" name="' + o.name + '" type="' + (o.type || "text") + '" value="' + esc(o.value) + '"' + (o.rules ? ' data-rules="' + o.rules + '"' : "") + (o.attrs || "") + ">";
    }
    return '<div class="field' + (o.full ? " full" : "") + '"><label for="' + id + '">' + o.label + "</label>" + c + (o.hint ? '<span class="hint">' + o.hint + "</span>" : "") + '<span class="err" role="alert"></span></div>';
  }
  function check(input) {
    const f = input.closest(".field"), rules = (input.dataset.rules || "").split(/\s+/).filter(Boolean);
    let msg = true;
    for (let i = 0; i < rules.length && msg === true; i++) msg = RULES[rules[i]](input.value);
    f.classList.toggle("is-invalid", msg !== true);
    $(".err", f).textContent = msg === true ? "" : msg;
    if (msg === true) input.removeAttribute("aria-invalid"); else input.setAttribute("aria-invalid", "true");
    return msg === true;
  }
  function validate(form) {
    let first = null;
    $$("[data-rules]", form).forEach(function (i) { if (!check(i) && !first) first = i; });
    if (first) { first.focus(); return false; }
    return true;
  }
  function wire(form) {
    $$("[data-rules]", form).forEach(function (i) {
      i.addEventListener("blur", function () { if (i.value) check(i); });
      i.addEventListener("input", function () { if (i.closest(".field").classList.contains("is-invalid")) check(i); });
    });
  }
  async function run(btn, fn) {
    const label = btn.textContent;
    btn.disabled = true; btn.setAttribute("aria-busy", "true");
    try { await fn(); } catch (e) { toast(friendly(e), true); }
    finally { btn.disabled = false; btn.removeAttribute("aria-busy"); btn.textContent = label; }
  }

  /* ---------- Pasos ---------- */
  const ALL = [
    { key: "comercio", n: 1, title: "Tu comercio", sub: "Nombre y logo" },
    { key: "cobros", n: 2, title: "Cobros", sub: "Métodos y cuentas" },
    { key: "correo", n: 3, title: "Correo de avisos", sub: "Solar Banco" },
    { key: "plan", n: 4, title: "Plan", sub: "Elegí el tuyo" },
    { key: "enviar", n: 5, title: "Enviar", sub: "Revisión final" }
  ];
  function active() { return ALL.filter(function (s) { return s.key !== "correo" || D.merchant.acceptsTransfer; }); }
  function drawSteps() {
    const list = active();
    stepsEl.innerHTML = list.map(function (s, i) {
      const cur = s.n === step, done = s.n < step;
      const inner = '<span class="n">' + (done ? "✓" : i + 1) + "</span><span><strong>" + s.title + "</strong><small>" + s.sub + "</small></span>";
      return '<li class="' + (cur ? "is-on" : done ? "is-done" : "") + '"' + (cur ? ' aria-current="step"' : "") + ">" + (done ? '<button type="button" data-go="' + s.n + '">' + inner + "</button>" : inner) + "</li>";
    }).join("");
    const tut = document.querySelector("[data-tutorial]");
    if (tut) tut.hidden = step >= 5;
    $$("[data-go]", stepsEl).forEach(function (b) { b.addEventListener("click", function () { go(+b.dataset.go); }); });
  }
  (function () {
    const tut = document.querySelector("[data-tutorial]");
    if (tut) tut.addEventListener("click", function () {
      const u = window.PN_CONFIG && window.PN_CONFIG.tutorialUrl;
      if (u) window.open(u, "_blank", "noopener");
    });
  })();
  function next(from) { const list = active(); const i = list.findIndex(function (s) { return s.n === from; }); return list[Math.min(i + 1, list.length - 1)].n; }
  function prev(from) { const list = active(); const i = list.findIndex(function (s) { return s.n === from; }); return list[Math.max(i - 1, 0)].n; }
  async function advance(from) {
    const to = next(from);
    if (to > D.merchant.onboardingStep) { await api.onboarding({ onboardingStep: to }); D.merchant.onboardingStep = to; }
    go(to);
  }
  function go(n) {
    step = n;
    drawSteps();
    const k = ALL.find(function (s) { return s.n === n; }).key;
    views[k]();
    window.scrollTo(0, 0);
    const h = $("h1", view); if (h) h.setAttribute("tabindex", "-1");
  }
  function actions(backTo, label) {
    return '<div class="alta-actions">' + (backTo ? '<button class="btn btn-ghost btn-sm" type="button" data-back>Volver</button>' : "<span></span>") + '<button class="btn btn-primary" type="submit">' + (label || "Continuar") + "</button></div>";
  }
  function bindBack() { const b = $("[data-back]", view); if (b) b.addEventListener("click", function () { go(prev(step)); }); }

  const views = {};

  views.comercio = function () {
    const m = D.merchant;
    view.innerHTML = "<h1>Contanos sobre tu comercio</h1><p class=\"lede\">Estos datos aparecen en tus links de pago y en el checkout de tus clientes.</p>" +
      '<form class="alta-form" novalidate data-form><div class="sheet"><div class="sheet-body" style="padding:24px">' +
      '<div class="alta-block"><div class="logo-up"><span class="prev" data-prev>' + (m.logoUrl ? '<img src="' + esc(m.logoUrl) + '" alt="">' : esc(m.initial)) + '</span><div><label class="btn btn-ghost btn-sm" for="logo" style="cursor:pointer">' + (m.logoUrl ? "Cambiar logo" : "Subir logo") + '</label><input id="logo" type="file" accept="image/png,image/jpeg,image/webp" data-logo><span class="hint" style="display:block;margin-top:6px">PNG, JPG o WebP, hasta 500 KB. Opcional.</span><span class="err" data-logo-err role="alert" style="display:block"></span></div></div></div>' +
      '<div class="form-grid" style="padding-top:22px">' +
      field({ name: "tradeName", label: "Nombre comercial", value: m.tradeName, rules: "required", hint: "Lo verán tus clientes al pagar." }) +
      field({ name: "category", label: "Rubro", type: "select", value: m.category, options: ["Electrónica y accesorios", "Indumentaria y calzado", "Alimentos y bebidas", "Servicios profesionales", "Educación", "Salud y bienestar", "Software y suscripciones", "Otro"] }) +
      field({ name: "website", label: "Sitio web", type: "url", value: m.website, rules: "url", full: true, hint: "Opcional", attrs: ' placeholder="https://"' }) +
      "</div></div></div>" +
      // Lo de la persona responsable va aparte de lo que ve el comprador.
      '<div class="sheet" style="margin-top:16px"><div class="sheet-body" style="padding:24px"><div class="alta-block"><h2>Datos del titular</h2><p>Son del responsable de la cuenta y no se muestran al pagar.</p><div class="form-grid">' +
      field({ name: "ruc", label: "RUC / CI", value: m.ruc, rules: "ruc", hint: "Si no tenés RUC, cargá tu cédula.", attrs: ' inputmode="text" autocapitalize="off" autocomplete="off" placeholder="80012345-6"' }) +
      field({ name: "legalName", label: "Razón social", value: m.legalName, hint: "Opcional" }) +
      field({ name: "city", label: "Ciudad", value: m.city }) +
      field({ name: "phone", label: "Teléfono de contacto", type: "tel", value: m.phone || D.user.phone, rules: "phone", attrs: ' placeholder="+595 981 000 000"' }) +
      "</div></div></div></div>" + actions(false) + "</form>";
    const form = $("[data-form]", view); wire(form);
    let file = null;
    $("[data-logo]", view).addEventListener("change", function (e) {
      const f = e.target.files[0], err = $("[data-logo-err]", view);
      err.textContent = ""; file = null;
      if (!f) return;
      if (!/^image\/(png|jpeg|webp)$/.test(f.type)) { err.textContent = "Usá una imagen PNG, JPG o WebP."; e.target.value = ""; return; }
      if (f.size > 512000) { err.textContent = "El archivo supera los 500 KB."; e.target.value = ""; return; }
      file = f;
      $("[data-prev]", view).innerHTML = '<img src="' + URL.createObjectURL(f) + '" alt="">';
    });
    form.addEventListener("submit", function (e) {
      e.preventDefault();
      if (!validate(form)) return;
      run($(".btn-primary", form), async function () {
        const fd = new FormData(form);
        const patch = { tradeName: fd.get("tradeName").trim(), legalName: fd.get("legalName").trim(), ruc: fd.get("ruc").trim(), category: fd.get("category"), city: fd.get("city").trim(), phone: fd.get("phone").trim(), website: fd.get("website").trim() };
        if (file) { patch.logoPath = await api.uploadLogo(file); }
        await api.onboarding(patch);
        Object.assign(D.merchant, patch);
        if (patch.logoPath) D.merchant.logoUrl = window.PN_CONFIG.supabaseUrl + "/storage/v1/object/public/logos/" + patch.logoPath;
        D.merchant.initial = (patch.tradeName.charAt(0) || "P").toUpperCase();
        await advance(1);
      });
    });
  };

  views.cobros = function () {
    const m = D.merchant, bank = D.channels.bank[0] || null, bn = D.channels.binance;
    view.innerHTML = '<div class="alta-must" role="note"><strong>Necesitás una cuenta en Solar Banco</strong><span>Paynext solo recibe transferencias en Solar Banco. Sin una cuenta en Solar Banco no podés usar el servicio.</span></div>' + "<h1>¿Cómo vas a cobrar?</h1><p class=\"lede\">Elegí los métodos que vas a ofrecer y dónde recibís el dinero. Paynext nunca retiene fondos: el pago llega directo a tu cuenta.</p>" +
      '<form class="alta-form" novalidate data-form><div class="sheet"><div class="sheet-body" style="padding:24px">' +
      '<div class="alta-block"><div class="method-pick">' +
      '<label><input type="checkbox" name="transfer"' + (m.acceptsTransfer ? " checked" : "") + '><span><strong>Transferencia a Solar Banco</strong><small>Tus clientes transfieren desde cualquier banco de Paraguay. Necesitás una cuenta en Solar Banco.</small></span></label>' +
      '<label><input type="checkbox" name="binance"' + (m.acceptsBinance ? " checked" : "") + '><span><strong>Binance Pay</strong><small>Cobros en USDT o USD a tu Pay ID.</small></span></label></div>' +
      '<span class="err" data-method-err role="alert"></span></div>' +
      '<div class="alta-block" data-sec="transfer"><h2>Cuenta de Solar Banco</h2><p>Solo guaraníes. El titular debe coincidir con tu razón social o tu nombre.</p><div class="form-grid">' +
      field({ name: "holder", label: "Titular", value: bank ? bank.holder : (m.legalName || m.tradeName), full: true }) +
      field({ name: "type", label: "Tipo de cuenta", type: "select", value: bank ? bank.type : "Cuenta corriente", options: ["Cuenta corriente", "Caja de ahorro"] }) +
      field({ name: "document", label: "Cédula de identidad del titular", value: bank ? bank.document : "", hint: "Tus clientes la necesitan para transferir.", attrs: ' inputmode="numeric" autocomplete="off"' }) +
      field({ name: "number", label: "Número de cuenta", value: bank ? bank.number : "", attrs: ' inputmode="numeric" autocomplete="off"' }) +
      '</div></div>' +
      '<div class="alta-block" data-sec="binance"><h2>Binance Pay</h2><p>Para confirmar tus cobros usamos una clave de solo lectura. En Binance: Perfil → Gestión de API → Crear API → habilitá únicamente «Enable Reading». No actives retiros, transferencias ni trading.</p><div class="form-grid">' +
      field({ name: "payId", label: "Pay ID", value: bn ? bn.payId : "", attrs: ' inputmode="numeric" autocomplete="off"', hint: "Lo encontrás en Binance, en Pay." }) +
      field({ name: "nickname", label: "Nombre visible", value: bn ? bn.nickname : "", hint: "Opcional" }) +
      field({ name: "apiKey", label: "API key", value: "", full: true, attrs: ' autocomplete="off" spellcheck="false"', hint: D.credentials.binance ? "Ya guardada (" + D.credentials.binance.hint + "). Dejalo vacío para conservarla." : "" }) +
      field({ name: "apiSecret", label: "API secret", type: "password", value: "", full: true, attrs: ' autocomplete="new-password" spellcheck="false"', hint: D.credentials.binance ? "Dejalo vacío para conservar el actual." : "Se guarda cifrado y no se vuelve a mostrar." }) +
      "</div></div></div></div>" + actions(true) + "</form>";
    const form = $("[data-form]", view);
    const sync = function () {
      $('[data-sec="transfer"]', view).hidden = !form.elements.transfer.checked;
      $('[data-sec="binance"]', view).hidden = !form.elements.binance.checked;
      $('[name="number"]', form).dataset.rules = form.elements.transfer.checked ? "required account" : "";
      $('[name="holder"]', form).dataset.rules = form.elements.transfer.checked ? "required" : "";
      $('[name="document"]', form).dataset.rules = form.elements.transfer.checked ? "required ci" : "";
      $('[name="payId"]', form).dataset.rules = form.elements.binance.checked ? "required payid" : "";
      const need = form.elements.binance.checked && !D.credentials.binance;
      $('[name="apiKey"]', form).dataset.rules = need ? "required" : "";
      $('[name="apiSecret"]', form).dataset.rules = need ? "required" : "";
      $("[data-method-err]", view).textContent = "";
    };
    form.elements.transfer.addEventListener("change", sync); form.elements.binance.addEventListener("change", sync);
    sync(); wire(form); bindBack();
    form.addEventListener("submit", function (e) {
      e.preventDefault();
      const t = form.elements.transfer.checked, b = form.elements.binance.checked;
      if (!t && !b) { $("[data-method-err]", view).textContent = "Elegí al menos un método de cobro."; return; }
      if (!validate(form)) return;
      run($(".btn-primary", form), async function () {
        const fd = new FormData(form);
        if (t) {
          const next = { bank: "Solar Banco", holder: fd.get("holder").trim(), number: fd.get("number").replace(/[\s-]/g, ""), document: fd.get("document").replace(/\D/g, ""), currency: "PYG", type: fd.get("type") };
          const same = bank && bank.holder === next.holder && bank.number === next.number && bank.type === next.type && bank.document === next.document;
          if (!same) {
            if (bank) await api.removeBank(bank.id);
            D.channels.bank = [await api.addBank(next)];
          }
        } else if (bank) { await api.removeBank(bank.id); D.channels.bank = []; }
        if (b) {
          D.channels.binance = await api.binance(fd.get("payId").trim(), fd.get("nickname").trim());
          const k = fd.get("apiKey").trim(), sec = fd.get("apiSecret").trim();
          if (k || sec) D.credentials.binance = await api.saveCredential("binance", { apiKey: k, apiSecret: sec });
        } else if (bn) {
          await api.removeBinance(); D.channels.binance = null;
          if (D.credentials.binance) { await api.removeCredential("binance"); delete D.credentials.binance; }
        }
        await api.onboarding({ acceptsTransfer: t, acceptsBinance: b });
        D.merchant.acceptsTransfer = t; D.merchant.acceptsBinance = b;
        await advance(2);
      });
    });
  };

  views.correo = function () {
    const m = D.merchant, cred = D.credentials.gmail;
    view.innerHTML = "<h1>Correo donde llegan los avisos</h1><p class=\"lede\">Solar Banco te envía un aviso por cada transferencia recibida. Paynext lo lee para confirmar el pago de tus clientes.</p>" +
      '<form class="alta-form" novalidate data-form><div class="sheet"><div class="sheet-body" style="padding:24px">' +
      '<div class="alta-block"><div class="form-grid">' +
      field({ name: "mailbox", label: "Cuenta de Gmail", type: "email", value: m.mailbox, rules: "required email", full: true, hint: "Debe ser la casilla registrada en Solar Banco para recibir los avisos de transferencias.", attrs: ' autocomplete="email" placeholder="pagos@gmail.com"' }) +
      field({ name: "password", label: "Contraseña de aplicación", type: "password", value: "", full: true, rules: cred ? "" : "required apppass", attrs: ' autocomplete="new-password" spellcheck="false" placeholder="xxxx xxxx xxxx xxxx"', hint: cred ? "Ya guardada. Dejalo vacío para conservarla." : "Son 16 letras que genera Google. Se guarda cifrada y no se vuelve a mostrar." }) +
      "</div></div>" +
      '<div class="alta-block"><h2>Cómo crear la contraseña de aplicación</h2><ol class="steps-help"><li>Entrá a <strong>myaccount.google.com/apppasswords</strong> con esa cuenta. Si no aparece, activá antes la verificación en dos pasos.</li><li>Escribí «Paynext» como nombre y creá la contraseña.</li><li>Copiá las 16 letras y pegalas arriba.</li></ol><p>Es una clave exclusiva para Paynext que podés revocar cuando quieras sin cambiar tu contraseña principal. Solo leemos los avisos de Solar Banco, nunca el resto de tu correo.</p></div>' +
      "</div></div>" + actions(true) + "</form>";
    const form = $("[data-form]", view); wire(form); bindBack();
    form.addEventListener("submit", function (e) {
      e.preventDefault();
      if (!validate(form)) return;
      run($(".btn-primary", form), async function () {
        const v = form.elements.mailbox.value.trim().toLowerCase(), pw = form.elements.password.value;
        if (pw || !cred || cred.hint !== v) {
          if (!pw) throw Object.assign(new Error("Ingresá la contraseña de aplicación de esa cuenta."), { userMessage: true });
          D.credentials.gmail = await api.saveCredential("gmail", { address: v, password: pw });
          D.merchant.mailbox = v; D.channels.mailbox.address = v;
        }
        await advance(3);
      });
    });
  };

  views.plan = function () {
    const plans = D.plans.filter(function (p) { return p.active; });
    const sel = D.merchant.planId;
    view.innerHTML = "<h1>Elegí tu plan</h1><p class=\"lede\">Se cobra por mes. Pagás en el último paso y tu comercio queda activo cuando se verifica el pago.</p>" +
      '<form class="alta-form" novalidate data-form><div class="sheet"><div class="sheet-body" style="padding:24px">' +
      (plans.length ? '<div class="plan-pick" role="radiogroup" aria-label="Planes">' + plans.map(function (p) {
        return '<label><input type="radio" name="plan" value="' + p.id + '"' + (p.id === sel ? " checked" : "") + '><span><span class="p-name">' + esc(p.name) + '</span><span class="p-sub">' + (p.included ? nf0.format(p.included) + " por transferencia" + (p.includedBinance ? " y " + nf0.format(p.includedBinance) + " por Binance Pay" : "") + " al mes" : "Verificaciones incluidas a convenir") + (p.storageMb ? " · " + (p.storageMb >= 1024 ? nf0.format(p.storageMb / 1024) + " GB" : p.storageMb + " MB") + " de comprobantes" : "") + (p.maxStores ? " · " + (p.maxStores === 1 ? "1 comercio" : p.maxStores + " comercios") : "") + (p.description ? " · " + esc(p.description) : "") + '</span></span><span class="p-price">Gs. ' + nf0.format(p.price) + "<small>por mes</small></span></label>";
      }).join("") + '</div><span class="err" data-plan-err role="alert"></span>'
        : '<div class="alta-block" style="border:0;padding:0"><h2>Plan a coordinar</h2><p style="margin:0">Todavía no hay planes publicados. Te contactamos para acordar el que mejor se ajuste a tu volumen de cobros.</p></div>') +
      "</div></div>" + actions(true) + "</form>";
    const form = $("[data-form]", view); bindBack();
    form.addEventListener("submit", function (e) {
      e.preventDefault();
      const v = plans.length ? (form.querySelector('input[name="plan"]:checked') || {}).value : null;
      if (plans.length && !v) { $("[data-plan-err]", view).textContent = "Elegí un plan para continuar."; return; }
      run($(".btn-primary", form), async function () {
        if (v) { await api.onboarding({ planId: v }); D.merchant.planId = v; }
        await advance(4);
      });
    });
  };

  views.enviar = function () {
    const m = D.merchant, plan = D.plans.find(function (p) { return p.id === m.planId; }), b = D.channels.bank[0], bn = D.channels.binance;
    const row = function (k, v) { return v ? "<dt>" + k + "</dt><dd>" + v + "</dd>" : ""; };
    view.innerHTML = (plan ? "<h1>Revisá tus datos</h1><p class=\"lede\">En el paso siguiente pagás el primer mes. Tu comercio queda activo apenas se verifica el pago.</p>"
      : "<h1>Revisá y enviá tu solicitud</h1><p class=\"lede\">Te contactamos por teléfono o correo para acordar el plan y activar los cobros.</p>") +
      '<form class="alta-form" novalidate data-form><div class="sheet summary"><div class="sheet-body" style="padding:24px"><dl>' +
      row("Comercio", esc(m.tradeName)) + row("RUC / CI", esc(m.ruc)) + row("Contacto", esc(m.phone)) +
      row("Transferencia", m.acceptsTransfer && b ? "Solar Banco · " + esc(b.type) + " ···· " + esc(b.number.slice(-4)) : "") +
      row("Correo de avisos", m.acceptsTransfer ? esc(m.mailbox) : "") +
      row("Binance Pay", m.acceptsBinance && bn ? "Pay ID " + esc(bn.payId) : "") +
      row("Plan", plan ? esc(plan.name) + " · Gs. " + nf0.format(plan.price) + " por mes" : "A coordinar") +
      "</dl></div></div>" + actions(true, plan ? "Continuar al pago" : "Enviar solicitud") + "</form>";
    const form = $("[data-form]", view); bindBack();
    form.addEventListener("submit", function (e) {
      e.preventDefault();
      run($(".btn-primary", form), async function () {
        await api.submitActivation();
        D.merchant.accountStatus = "pending_review";
        render();
      });
    });
  };

  /* ---------- Pago del plan (alta pendiente, plan vencido o renovación) ---------- */
  async function payView(mode) {
    stepsEl.innerHTML = "";
    document.querySelector(".alta-grid").style.gridTemplateColumns = "minmax(0, 1fr)";
    const m0 = D.merchant, locked = !!(m0.nextPlanFrom && new Date(m0.nextPlanFrom) > new Date());
    const chosenPlan = m0.nextPlanId || m0.planId;
    // Con un cambio ya pagado solo se pueden sumar meses del plan nuevo.
    const plans = D.plans.filter(function (p) { return p.active && (!locked || p.id === m0.nextPlanId); });
    const T = {
      pending: ["Pagá tu plan para activar tu cuenta", "Tus datos ya están cargados. Elegí el plan y pagá desde acá: cuando se verifique el pago, tu comercio queda activo."],
      paused: ["Tu plan venció", "Tu comercio está en pausa y no recibe cobros. Pagá un mes de plan y vuelve a funcionar apenas se verifique el pago."],
      renew: ["Pagar plan", "Se suma un mes a tu vencimiento. Si elegís otro plan, empieza cuando termine el que ya pagaste."]
    }[mode];
    // Si la pausa es por un reembolso pedido, se dice eso y en qué quedó.
    if (mode === "paused" && m0.planExpiresAt) {
      const list = await api.refunds();
      const f = (list || []).find(function (x) { return Number(x.plan_amount) > 0 && Math.abs(new Date(x.created_at) - new Date(m0.planExpiresAt)) < 60000; });
      if (f) {
        T[0] = f.status === "paid" ? "Te enviamos tu reembolso" : "Recibimos tu pedido de reembolso";
        T[1] = "Tu plan quedó dado de baja y tu comercio está en pausa. " + (f.status === "paid" ? "El dinero ya salió hacia tu cuenta." : "Te avisamos cuando enviemos el dinero.") + " Para volver a cobrar, pagá un plan.";
      }
    }
    view.innerHTML = "<h1>" + T[0] + "</h1><p class=\"lede\">" + T[1] + "</p>" +
      '<form class="alta-form" novalidate data-form><div class="sheet"><div class="sheet-body" style="padding:24px"><div class="plan-pick" role="radiogroup" aria-label="Planes">' +
      plans.map(function (p) {
        return '<label><input type="radio" name="plan" value="' + p.id + '"' + (p.id === chosenPlan ? " checked" : "") + '><span><span class="p-name">' + esc(p.name) + '</span><span class="p-sub">' + nf0.format(p.included || 0) + " por transferencia" + (p.includedBinance ? " y " + nf0.format(p.includedBinance) + " por Binance Pay" : "") + " al mes</span></span>" + '<span class="p-price">Gs. ' + nf0.format(p.price) + "<small>por mes</small></span></label>";
      }).join("") + '</div><span class="err" data-plan-err role="alert"></span>' +
      '<div class="alta-block" style="border:0;padding:20px 0 0"><h2>¿Cómo vas a pagar?</h2><div class="plan-pick" role="radiogroup" aria-label="Medio de pago" data-methods><p class="muted" style="margin:0">Cargando medios de pago…</p></div><span class="err" data-method-err role="alert"></span></div>' +
      '</div></div><div class="alta-actions"><button class="btn btn-primary" type="submit" disabled data-pay>Pagar</button>' + (mode === "renew" ? '<a class="btn btn-ghost" href="../">Volver al panel</a>' : "") + "</div></form>";
    const form = $("[data-form]", view), box = $("[data-methods]", view), btn = $("[data-pay]", view);
    let methods = [];
    const price = function () { return plans.find(function (p) { return p.id === (form.querySelector('input[name="plan"]:checked') || {}).value; }); };
    const drawMethods = function () {
      const p = price();
      const opts = methods.filter(function (m) { return m === "transfer" || (p && p.priceUsd); });
      // La lista se redibuja al cambiar de plan (cambian los precios): se respeta el medio ya elegido.
      const chosen = (form.querySelector('input[name="method"]:checked') || {}).value;
      const keep = opts.indexOf(chosen) >= 0 ? chosen : opts[0];
      box.innerHTML = opts.length ? opts.map(function (m) {
        const t = m === "transfer";
        return '<label><input type="radio" name="method" value="' + m + '"' + (m === keep ? " checked" : "") + '><span><span class="p-name">' + (t ? "Transferencia bancaria" : "Binance Pay") + '</span><span class="p-sub">' + (t ? "Desde cualquier banco de Paraguay, en guaraníes" : "En USDT") + '</span></span><span class="p-price">' + (t ? "Gs. " + nf0.format(p ? p.price : 0) : "US$ " + (p ? p.priceUsd : 0).toFixed(2).replace(".", ",")) + "</span></label>";
      }).join("") : '<p class="muted" style="margin:0">Todavía no hay un medio de pago disponible para este plan.</p>';
      btn.disabled = !opts.length || !p;
    };
    form.addEventListener("change", drawMethods);
    try { methods = (await api.planCall({ action: "plan_options" })).methods; } catch (e) { box.innerHTML = '<p class="muted" style="margin:0">' + esc(e.message) + "</p>"; return; }
    drawMethods();
    form.addEventListener("submit", function (e) {
      e.preventDefault();
      const p = price(), m = (form.querySelector('input[name="method"]:checked') || {}).value;
      if (!p) { $("[data-plan-err]", view).textContent = "Elegí un plan."; return; }
      run(btn, async function () {
        const r = await api.planCall({ action: "plan_open", plan: p.id, method: m });
        location.href = "../checkout/?t=" + r.token;
        await new Promise(function () { /* la página cambia */ });
      });
    });
  }

  /* ---------- Estados fuera del asistente ---------- */
  function stateView(kind) {
    stepsEl.innerHTML = "";
    document.querySelector(".alta-grid").style.gridTemplateColumns = "minmax(0, 1fr)";
    const OK = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 12.5l4.5 4.5L19 7.5"/></svg>', X = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18"/></svg>';
    view.innerHTML = kind === "suspended"
      ? '<div class="alta-state warn"><div class="ic">' + X + "</div><h1>Tu cuenta está suspendida</h1><p class=\"lede\">Por ahora no podés ingresar al panel ni recibir cobros. Escribinos para resolverlo.</p></div>"
      : '<div class="alta-state"><div class="ic">' + OK + "</div><h1>Recibimos tu solicitud</h1><p class=\"lede\">Estamos revisando los datos de <strong>" + esc(D.merchant.tradeName) + "</strong>. Nos ponemos en contacto para validar las conexiones y activar tu cuenta. Cuando esté lista, vas a entrar directo a tu panel.</p></div>";
  }
  function render() {
    const st = D.merchant.accountStatus;
    if (st === "active" && !D.user.isAdmin && /[?&]renovar=1/.test(location.search)) { payView("renew"); return; }
    if (st === "active" || D.user.isAdmin) { location.replace(PANEL); return; }
    if (st === "paused") { payView("paused"); return; }
    if (st === "pending_review") { if (D.plans.some(function (p) { return p.active; }) && D.merchant.planId) payView("pending"); else stateView("pending"); return; }
    if (st === "suspended") { stateView("suspended"); return; }
    const saved = D.merchant.onboardingStep;
    const first = active().find(function (s) { return s.n >= saved; }) || active()[0];
    go(first.n);
  }

  $("[data-logout]").addEventListener("click", function () { api.signOut("local").then(function () { location.replace(LOGIN); }); });

  (async function start() {
    const sess = (await db.auth.getSession()).data.session;
    if (!sess) { location.replace(LOGIN); return; }
    try { D = await window.PN_LOAD(); } catch (e) { boot.innerHTML = '<div class="boot-error"><h1>No pudimos cargar tu cuenta</h1><p>Revisá tu conexión e intentá de nuevo.</p><button class="btn btn-primary" type="button" onclick="location.reload()">Reintentar</button></div>'; return; }
    if (!D) { location.replace(LOGIN); return; }
    D.merchant.initial = (D.merchant.tradeName.trim().charAt(0) || "P").toUpperCase();
    window.PN_DATA = D;
    root.hidden = false; boot.remove();
    render();
  })();
})();
