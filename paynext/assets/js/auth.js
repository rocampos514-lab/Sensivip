/* Paynext — acceso. Vistas por hash: #ingresar, #registro, #recuperar. */
(function () {
  "use strict";

  const PANEL_URL = "../";
  const db = window.PN_DB;
  const panelAbs = function () { return new URL(PANEL_URL, location.href).href; };
  function authError(e) {
    const m = ((e && e.message) || "").toLowerCase(), c = (e && (e.code || e.error_code)) || "";
    if (c === "over_email_send_rate_limit" || c === "over_request_rate_limit" || m.indexOf("rate limit") >= 0) return "Hiciste demasiados intentos. Esperá unos minutos y probá de nuevo.";
    if (m.indexOf("invalid login") >= 0) return "Correo o contraseña incorrectos.";
    if (c === "otp_expired" || m.indexOf("expired") >= 0 || m.indexOf("invalid") >= 0 && m.indexOf("token") >= 0) return "El código es incorrecto o venció. Pedí uno nuevo.";
    if (c === "weak_password") return "La contraseña es demasiado débil. Probá con una más larga.";
    if (c === "same_password") return "Elegí una contraseña distinta a la anterior.";
    if (m.indexOf("fetch") >= 0 || m.indexOf("network") >= 0) return "Sin conexión. Revisá tu internet e intentá de nuevo.";
    return "No pudimos completar la acción. Intentá de nuevo.";
  }
  function showFormError(form, msg) {
    let el = form.querySelector("[data-form-error]");
    if (!el) { el = document.createElement("p"); el.className = "au-otp-err"; el.setAttribute("data-form-error", ""); el.setAttribute("role", "alert"); form.querySelector(".au-submit").before(el); }
    el.textContent = msg; el.classList.toggle("is-on", !!msg);
  }
  async function withBusy(btn, label, fn) {
    const old = btn.textContent;
    btn.disabled = true; btn.setAttribute("aria-busy", "true"); btn.textContent = label;
    try { return await fn(); }
    finally { btn.disabled = false; btn.removeAttribute("aria-busy"); btn.textContent = old; }
  }
  const view = document.querySelector("[data-view]");
  const $ = function (s, r) { return (r || document).querySelector(s); };
  const $$ = function (s, r) { return Array.prototype.slice.call((r || document).querySelectorAll(s)); };
  function esc(v) { return String(v == null ? "" : v).replace(/[&<>"']/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]; }); }

  const GOOGLE = '<svg viewBox="0 0 18 18" aria-hidden="true"><path fill="#4285F4" d="M17.64 9.2c0-.64-.06-1.25-.16-1.84H9v3.48h4.84a4.14 4.14 0 01-1.8 2.72v2.26h2.92c1.7-1.57 2.68-3.88 2.68-6.62z"/><path fill="#34A853" d="M9 18c2.43 0 4.47-.8 5.96-2.18l-2.92-2.26c-.8.54-1.84.86-3.04.86-2.34 0-4.32-1.58-5.03-3.7H.96v2.33A9 9 0 009 18z"/><path fill="#FBBC05" d="M3.97 10.72A5.4 5.4 0 013.68 9c0-.6.1-1.18.29-1.72V4.95H.96A9 9 0 000 9c0 1.45.35 2.83.96 4.05l3.01-2.33z"/><path fill="#EA4335" d="M9 3.58c1.32 0 2.5.45 3.44 1.35l2.58-2.58A9 9 0 009 0 9 9 0 00.96 4.95l3.01 2.33C4.68 5.16 6.66 3.58 9 3.58z"/></svg>';
  const BACK = '<svg viewBox="0 0 20 20" aria-hidden="true"><path d="M12 4l-6 6 6 6"/></svg>';
  const MAIL = '<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="3" y="5.5" width="18" height="13" rx="2.5"/><path d="M3.5 7l8.5 6 8.5-6"/></svg>';
  const OK = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 12.5l4.5 4.5L19 7.5"/></svg>';
  const KEY = '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="8" cy="15" r="4"/><path d="M11 12l8-8M16 7l2 2M14 9l1.5 1.5"/></svg>';

  /* ---------- Avisos ---------- */
  function toast(msg, isErr) {
    const el = document.createElement("div");
    el.className = "toast" + (isErr ? " is-error" : "");
    el.textContent = msg;
    $("[data-toasts]").appendChild(el);
    setTimeout(function () { el.remove(); }, 3200);
  }

  /* ---------- Campos ---------- */
  function field(o) {
    const id = "f-" + o.name;
    const input = '<input class="input" id="' + id + '" name="' + o.name + '" type="' + (o.type || "text") + '"' + (o.auto ? ' autocomplete="' + o.auto + '"' : "") + (o.mode ? ' inputmode="' + o.mode + '"' : "") + (o.placeholder ? ' placeholder="' + esc(o.placeholder) + '"' : "") + ' value="' + esc(o.value || "") + '">';
    const label = o.extra ? '<div class="au-label-row"><label for="' + id + '">' + o.label + "</label>" + o.extra + "</div>" : '<label for="' + id + '">' + o.label + "</label>";
    const ctrl = o.type === "password" ? '<div class="au-pass">' + input + '<button type="button" data-toggle-pass aria-label="Mostrar contraseña">Mostrar</button></div>' : input;
    return '<div class="field">' + label + ctrl + (o.after || "") + (o.hint ? '<span class="hint">' + o.hint + "</span>" : "") + '<span class="err" role="alert"></span></div>';
  }
  const RULES = {
    name: function (v) { return v.trim().length >= 3 || "Ingresá tu nombre y apellido."; },
    store: function (v) { return v.trim().length >= 2 || "Ingresá el nombre de tu comercio."; },
    email: function (v) { return (v.trim() && /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(v.trim())) || (v.trim() ? "Revisá el correo, parece incompleto." : "Ingresá tu correo."); },
    password: function (v) { return v.length > 0 || "Ingresá tu contraseña."; },
    newpass: function (v) { return v.length >= 10 || "Usá al menos 10 caracteres."; }
  };
  function check(input, rule, form) {
    const f = input.closest(".field");
    let r = rule === "match" ? (input.value === form.elements.password.value && input.value !== "" ? true : "Las contraseñas no coinciden.") : RULES[rule](input.value);
    const ok = r === true;
    f.classList.toggle("is-invalid", !ok);
    $(".err", f).textContent = ok ? "" : r;
    if (ok) input.removeAttribute("aria-invalid"); else input.setAttribute("aria-invalid", "true");
    return ok;
  }
  function bind(form, rules, onOk) {
    Object.keys(rules).forEach(function (name) {
      const input = form.elements[name];
      input.addEventListener("blur", function () { if (input.value) check(input, rules[name], form); });
      input.addEventListener("input", function () { if (input.closest(".field").classList.contains("is-invalid")) check(input, rules[name], form); });
    });
    form.addEventListener("submit", function (e) {
      e.preventDefault();
      let first = null;
      Object.keys(rules).forEach(function (name) { if (!check(form.elements[name], rules[name], form) && !first) first = form.elements[name]; });
      const extra = form.querySelector("[data-required-check]");
      if (extra && !extra.checked) { const err = $("[data-terms-err]", form); err.classList.add("is-on"); first = first || extra; }
      if (first) { first.focus(); return; }
      onOk(form);
    });
    $$("[data-toggle-pass]", form).forEach(function (b) {
      b.addEventListener("click", function () {
        const i = b.previousElementSibling, show = i.type === "password";
        i.type = show ? "text" : "password";
        b.textContent = show ? "Ocultar" : "Mostrar";
        b.setAttribute("aria-label", show ? "Ocultar contraseña" : "Mostrar contraseña");
      });
    });
  }
  function strength(input, meter, label) {
    input.addEventListener("input", function () {
      const v = input.value; let s = 0;
      if (v.length >= 10) s++;
      if (/[a-z]/.test(v) && /[A-Z]/.test(v)) s++;
      if (/\d/.test(v)) s++;
      if (/[^A-Za-z0-9]/.test(v) && v.length >= 12) s++;
      meter.dataset.level = v ? s : 0;
      label.textContent = v ? ["Muy débil", "Débil", "Aceptable", "Buena", "Fuerte"][s] : "Mínimo 10 caracteres. Combiná letras, números y símbolos.";
    });
  }
  const STRENGTH = '<div class="strength" data-strength data-level="0" aria-hidden="true" style="margin-top:4px"><span></span><span></span><span></span><span></span></div>';

  function render(html, mount) {
    view.innerHTML = '<section class="au-view">' + html + "</section>";
    if (mount) mount(view);
    const first = view.querySelector(".otp-first, input:not([type=checkbox])");
    if (first && window.matchMedia("(min-width: 961px)").matches) first.focus();
  }

  /* ---------- Código OTP ---------- */
  function otp(root, onComplete) {
    const wrap = $(".au-otp", root), inputs = $$("input", wrap), err = $(".au-otp-err", root);
    const value = function () { return inputs.map(function (i) { return i.value; }).join(""); };
    const clearErr = function () { wrap.classList.remove("is-invalid"); err.classList.remove("is-on"); };
    const fill = function (start, digits) {
      digits.split("").forEach(function (d, k) { if (inputs[start + k]) { inputs[start + k].value = d; inputs[start + k].classList.add("is-filled"); } });
      const nextEmpty = inputs.find(function (i) { return !i.value; });
      (nextEmpty || inputs[inputs.length - 1]).focus();
      if (value().length === 6) onComplete(value(), api);
    };
    inputs.forEach(function (input, i) {
      input.addEventListener("input", function () {
        clearErr();
        const d = input.value.replace(/\D/g, "");
        if (d.length > 1) { input.value = ""; fill(i, d.slice(0, 6 - i)); return; }
        input.value = d; input.classList.toggle("is-filled", !!d);
        if (d && inputs[i + 1]) inputs[i + 1].focus();
        if (value().length === 6) onComplete(value(), api);
      });
      input.addEventListener("keydown", function (e) {
        if (e.key === "Backspace" && !input.value && inputs[i - 1]) { inputs[i - 1].value = ""; inputs[i - 1].classList.remove("is-filled"); inputs[i - 1].focus(); e.preventDefault(); }
        if (e.key === "ArrowLeft" && inputs[i - 1]) inputs[i - 1].focus();
        if (e.key === "ArrowRight" && inputs[i + 1]) inputs[i + 1].focus();
      });
      input.addEventListener("paste", function (e) {
        const d = (e.clipboardData || window.clipboardData).getData("text").replace(/\D/g, "");
        if (d) { e.preventDefault(); clearErr(); fill(i, d.slice(0, 6 - i)); }
      });
      input.addEventListener("focus", function () { input.select(); });
    });
    const api = {
      value: value,
      error: function (msg) { wrap.classList.add("is-invalid"); err.textContent = msg; err.classList.add("is-on"); inputs.forEach(function (i) { i.value = ""; i.classList.remove("is-filled"); }); inputs[0].focus(); },
      ok: function () { wrap.classList.add("is-ok"); inputs.forEach(function (i) { i.disabled = true; }); }
    };
    // Reenvío con espera
    const resend = $("[data-resend]", root), cd = $("[data-countdown]", root);
    let left = 45, t;
    const tick = function () {
      if (!document.body.contains(resend)) { clearInterval(t); return; }
      left--; cd.textContent = "Reenviar en 0:" + String(Math.max(left, 0)).padStart(2, "0");
      if (left <= 0) { clearInterval(t); cd.hidden = true; resend.hidden = false; }
    };
    t = setInterval(tick, 1000);
    resend.addEventListener("click", async function () {
      resend.disabled = true;
      const err = await root.__resend();
      resend.disabled = false;
      if (err) { toast(err, true); return; }
      toast("Te enviamos un código nuevo"); left = 45; resend.hidden = true; cd.hidden = false; cd.textContent = "Reenviar en 0:45"; clearInterval(t); t = setInterval(tick, 1000);
    });
    return api;
  }
  function otpBlock(btnLabel) {
    return '<form novalidate data-otp-form><div class="au-otp" role="group" aria-label="Código de 6 dígitos">' +
      [0, 1, 2, 3, 4, 5].map(function (i) { return '<input' + (i === 0 ? ' class="otp-first"' : "") + ' inputmode="numeric" autocomplete="' + (i === 0 ? "one-time-code" : "off") + '" maxlength="6" aria-label="Dígito ' + (i + 1) + '">'; }).join("") +
      '</div><p class="au-otp-err" role="alert"></p>' +
      '<div class="au-otp-meta"><span>¿No te llegó? Revisá spam.</span><span data-countdown>Reenviar en 0:45</span><button class="au-link" type="button" data-resend hidden>Reenviar código</button></div>' +
      '<button class="btn btn-primary au-submit" type="submit">' + btnLabel + "</button></form>";
  }
  // verify(code) → mensaje de error o null; resend() → mensaje de error o null.
  function bindOtp(root, verify, resend, onValid) {
    const form = $("[data-otp-form]", root), btn = $(".au-submit", form);
    root.__resend = resend;
    let working = false;
    const submit = async function (code, api) {
      if (working) return;
      if (code.length < 6) { api.error("Completá los 6 dígitos del código."); return; }
      working = true;
      const err = await withBusy(btn, "Verificando", function () { return verify(code); });
      working = false;
      if (err) { api.error(err); return; }
      api.ok(); setTimeout(onValid, 350);
    };
    const api = otp(root, submit);
    form.addEventListener("submit", function (e) { e.preventDefault(); submit(api.value(), api); });
  }
  function maskEmail(e) { const p = e.split("@"); return p[0].slice(0, 2) + "•".repeat(Math.max(1, p[0].length - 2)) + "@" + p[1]; }

  /* ---------- Vistas ---------- */
  const views = {};

  views.ingresar = function () {
    document.title = "Ingresar · Paynext";
    render(
      "<h1>Ingresá a tu panel</h1><p class=\"lede\">Seguí tus cobros, órdenes y verificaciones.</p>" +
      '<div style="margin-top:24px"><button class="au-google" type="button" data-google>' + GOOGLE + "Continuar con Google</button></div>" +
      '<div class="au-or">o con tu correo</div>' +
      '<form novalidate data-form>' +
      field({ name: "email", label: "Correo", type: "email", auto: "email", mode: "email", placeholder: "nombre@comercio.com" }) +
      field({ name: "password", label: "Contraseña", type: "password", auto: "current-password", extra: '<a href="#recuperar">¿La olvidaste?</a>' }) +
      '<button class="btn btn-primary au-submit" type="submit">Ingresar</button></form>' +
      '<p class="au-switch">¿Todavía no tenés cuenta? <a class="au-link" href="#registro">Creá una</a></p>',
      function (root) {
        bind($("[data-form]", root), { email: "email", password: "password" }, async function (form) {
          showFormError(form, "");
          const email = form.elements.email.value.trim();
          const r = await withBusy($(".au-submit", form), "Ingresando", function () { return db.auth.signInWithPassword({ email: email, password: form.elements.password.value }); });
          if (r.error) {
            if ((r.error.code || "") === "email_not_confirmed") { await db.auth.resend({ type: "signup", email: email }); views.confirmar({ email: email, name: "" }); return; }
            showFormError(form, authError(r.error)); return;
          }
          location.href = PANEL_URL;
        });
        bindGoogle(root);
      });
  };

  views.registro = function () {
    document.title = "Crear cuenta · Paynext";
    render(
      "<h1>Creá la cuenta de tu comercio</h1><p class=\"lede\">Sin costo de alta. Pagás un plan mensual según cuánto cobrás.</p>" +
      '<div style="margin-top:24px"><button class="au-google" type="button" data-google>' + GOOGLE + "Registrarme con Google</button></div>" +
      '<div class="au-or">o con tu correo</div>' +
      '<form novalidate data-form>' +
      field({ name: "name", label: "Nombre y apellido", auto: "name" }) +
      field({ name: "store", label: "Nombre del comercio", auto: "organization", hint: "Lo verán tus clientes al pagar." }) +
      field({ name: "email", label: "Correo", type: "email", auto: "email", mode: "email", placeholder: "nombre@comercio.com" }) +
      field({ name: "password", label: "Contraseña", type: "password", auto: "new-password", after: STRENGTH, hint: '<span data-strength-label>Mínimo 10 caracteres. Combiná letras, números y símbolos.</span>' }) +
      '<div><label class="check au-terms"><input type="checkbox" name="terms" data-required-check><span>Acepto los <a href="../../terminos/" target="_blank" rel="noopener">términos del servicio</a> y la <a href="../../privacidad/" target="_blank" rel="noopener">política de privacidad</a>.</span></label><p class="au-otp-err" data-terms-err role="alert" style="margin-top:6px">Necesitamos que aceptes los términos para crear la cuenta.</p></div>' +
      '<button class="btn btn-primary au-submit" type="submit">Crear cuenta</button></form>' +
      '<p class="au-switch">¿Ya tenés cuenta? <a class="au-link" href="#ingresar">Ingresá</a></p>',
      function (root) {
        const form = $("[data-form]", root);
        const pass = form.elements.password;
        strength(pass, $("[data-strength]", root), $("[data-strength-label]", root));
        form.elements.terms.addEventListener("change", function () { $("[data-terms-err]", form).classList.remove("is-on"); });
        bind(form, { name: "name", store: "store", email: "email", password: "newpass" }, async function () {
          showFormError(form, "");
          const data = { name: form.elements.name.value.trim(), email: form.elements.email.value.trim() };
          const r = await withBusy($(".au-submit", form), "Creando cuenta", function () {
            return db.auth.signUp({ email: data.email, password: form.elements.password.value, options: { emailRedirectTo: panelAbs(), data: { full_name: data.name, store_name: form.elements.store.value.trim() } } });
          });
          if (r.error) { showFormError(form, authError(r.error)); return; }
          if (r.data.user && r.data.user.identities && r.data.user.identities.length === 0) { showFormError(form, "Ya existe una cuenta con ese correo. Ingresá o recuperá tu contraseña."); return; }
          if (r.data.session) { location.href = PANEL_URL + "#/comercio"; return; }
          views.confirmar(data);
        });
        bindGoogle(root);
      });
  };

  views.confirmar = function (data) {
    render(
      '<div class="au-mail-ic">' + MAIL + "</div><h1>Confirmá tu correo</h1>" +
      '<p class="lede">Escribí el código de 6 dígitos que enviamos a <strong>' + esc(maskEmail(data.email)) + "</strong>. Vence en 10 minutos.</p>" +
      otpBlock("Confirmar correo") +
      '<p class="au-switch"><button class="au-link" type="button" data-change>Usar otro correo</button></p>',
      function (root) {
        $("[data-change]", root).addEventListener("click", views.registro);
        bindOtp(root, async function (code) {
          const r = await db.auth.verifyOtp({ email: data.email, token: code, type: "signup" });
          return r.error ? authError(r.error) : null;
        }, async function () {
          const r = await db.auth.resend({ type: "signup", email: data.email });
          return r.error ? authError(r.error) : null;
        }, function () {
          render(
            '<div class="au-mail-ic ok">' + OK + "</div><h1>Tu cuenta está lista</h1>" +
            '<p class="lede">' + (data.name ? "Hola, " + esc(data.name.split(" ")[0]) + ". " : "") + "Ya podés conectar tu cuenta bancaria y tu Binance Pay para empezar a cobrar.</p>" +
            '<a class="btn btn-primary au-submit" style="margin-top:24px" href="' + PANEL_URL + '#/comercio">Configurar mi comercio</a>' +
            '<p class="au-switch"><a class="au-link" href="' + PANEL_URL + '">Ir al panel</a></p>');
        });
      });
  };

  views.recuperar = function () {
    document.title = "Recuperar contraseña · Paynext";
    const steps = function (n) { return '<div class="au-steps" aria-hidden="true">' + [1, 2, 3].map(function (i) { return '<span class="' + (i <= n ? "is-on" : "") + '"></span>'; }).join("") + "</div>"; };
    const step1 = function (email) {
      render(steps(1) + '<button class="au-back" type="button" data-to-login>' + BACK + "Volver a ingresar</button>" +
        '<div class="au-mail-ic">' + KEY + "</div><h1>Recuperá tu contraseña</h1><p class=\"lede\">Te enviamos un código al correo de tu cuenta.</p>" +
        '<form novalidate data-form>' + field({ name: "email", label: "Correo", type: "email", auto: "email", mode: "email", placeholder: "nombre@comercio.com", value: email }) +
        '<button class="btn btn-primary au-submit" type="submit">Enviar código</button></form>',
        function (root) {
          $("[data-to-login]", root).addEventListener("click", function () { location.hash = "#ingresar"; });
          const form = $("[data-form]", root);
          bind(form, { email: "email" }, async function () {
            showFormError(form, "");
            const e = form.elements.email.value.trim();
            const r = await withBusy($(".au-submit", form), "Enviando", function () { return db.auth.resetPasswordForEmail(e); });
            if (r.error) { showFormError(form, authError(r.error)); return; }
            step2(e);
          });
        });
    };
    const step2 = function (email) {
      render(steps(2) + '<button class="au-back" type="button" data-prev>' + BACK + "Cambiar correo</button>" +
        '<div class="au-mail-ic">' + MAIL + "</div><h1>Revisá tu correo</h1>" +
        '<p class="lede">Si <strong>' + esc(maskEmail(email)) + "</strong> tiene una cuenta, te llegó un código de 6 dígitos.</p>" + otpBlock("Continuar"),
        function (root) {
          $("[data-prev]", root).addEventListener("click", function () { step1(email); });
          bindOtp(root, async function (code) {
            const r = await db.auth.verifyOtp({ email: email, token: code, type: "recovery" });
            return r.error ? authError(r.error) : null;
          }, async function () {
            const r = await db.auth.resetPasswordForEmail(email);
            return r.error ? authError(r.error) : null;
          }, step3);
        });
    };
    const step3 = function () {
      render(steps(3) + "<h1>Creá una contraseña nueva</h1><p class=\"lede\">Cerramos las sesiones abiertas en otros equipos.</p>" +
        '<form novalidate data-form>' +
        field({ name: "password", label: "Contraseña nueva", type: "password", auto: "new-password", after: STRENGTH, hint: '<span data-strength-label>Mínimo 10 caracteres. Combiná letras, números y símbolos.</span>' }) +
        field({ name: "confirm", label: "Repetir contraseña", type: "password", auto: "new-password" }) +
        '<button class="btn btn-primary au-submit" type="submit">Guardar contraseña</button></form>',
        function (root) {
          const form = $("[data-form]", root);
          strength(form.elements.password, $("[data-strength]", root), $("[data-strength-label]", root));
          bind(form, { password: "newpass", confirm: "match" }, async function () {
            showFormError(form, "");
            const r = await withBusy($(".au-submit", form), "Guardando", function () { return db.auth.updateUser({ password: form.elements.password.value }); });
            if (r.error) { showFormError(form, authError(r.error)); return; }
            await db.auth.signOut({ scope: "others" });
            render('<div class="au-mail-ic ok">' + OK + "</div><h1>Contraseña actualizada</h1><p class=\"lede\">Ya ingresaste con tu contraseña nueva.</p>" +
              '<a class="btn btn-primary au-submit" style="margin-top:24px" href="' + PANEL_URL + '">Ir al panel</a>');
          });
        });
    };
    step1("");
  };

  function bindGoogle(root) {
    const g = $("[data-google]", root);
    g.addEventListener("click", function () {
      const label = g.lastChild.textContent;
      g.setAttribute("aria-busy", "true"); g.disabled = true; g.lastChild.textContent = "Conectando con Google…";
      db.auth.signInWithOAuth({ provider: "google", options: { redirectTo: panelAbs() } }).then(function (r) {
        if (r.error) { g.removeAttribute("aria-busy"); g.disabled = false; g.lastChild.textContent = label; toast("No pudimos conectar con Google. Probá con tu correo.", true); }
      });
    });
  }

  /* ---------- Enrutado ---------- */
  function route() {
    const name = location.hash.replace(/^#\/?/, "");
    (views[name] && name !== "confirmar" ? views[name] : views.ingresar)();
  }
  window.addEventListener("hashchange", route);
  // Quien ya tiene sesión va directo al panel, salvo mientras recupera su contraseña.
  db.auth.getSession().then(function (r) {
    const name = location.hash.replace(/^#\/?/, "");
    if (r.data.session && name !== "recuperar") { location.replace(PANEL_URL); return; }
    route();
  });
})();
