/* Paynext — panel del comercio. Enrutado por hash, sin dependencias. */
(function () {
  "use strict";

  const D = window.PN_DATA;
  const NOW = new Date(D.today);
  const view = document.querySelector("[data-view]");

  /* ================= Utilidades ================= */
  const $ = function (sel, root) { return (root || document).querySelector(sel); };
  const $$ = function (sel, root) { return Array.prototype.slice.call((root || document).querySelectorAll(sel)); };
  function esc(v) {
    return String(v == null ? "" : v).replace(/[&<>"']/g, function (c) {
      return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c];
    });
  }
  const nf0 = new Intl.NumberFormat("es-PY", { maximumFractionDigits: 0 });
  const nf2 = new Intl.NumberFormat("es-PY", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  function sym(cur) { return cur === "USD" ? "US$" : "Gs."; }
  function num(v, cur) { return cur === "USD" ? nf2.format(v) : nf0.format(v); }
  function money(v, cur) { return sym(cur) + " " + num(v, cur); }
  function moneyHTML(v, cur) { return "<small>" + sym(cur) + "</small>" + num(v, cur); }
  function compact(v) {
    if (v >= 1e9) return nf2.format(v / 1e9).replace(/,00$/, "") + " mil M";
    if (v >= 1e6) return new Intl.NumberFormat("es-PY", { maximumFractionDigits: 1 }).format(v / 1e6) + " M";
    return nf0.format(v);
  }
  const MONTHS_FULL = ["enero", "febrero", "marzo", "abril", "mayo", "junio", "julio", "agosto", "septiembre", "octubre", "noviembre", "diciembre"];
  const MONTHS = ["ene.", "feb.", "mar.", "abr.", "may.", "jun.", "jul.", "ago.", "sept.", "oct.", "nov.", "dic."];
  const DAYS = ["domingo", "lunes", "martes", "miércoles", "jueves", "viernes", "sábado"];
  // Todas las fechas se muestran en hora de Asunción (UTC−3), sin depender del equipo.
  const TZ = -3 * 3600000;
  function toLocal(v) { const d = typeof v === "string" ? new Date(v.length === 10 ? v + "T12:00:00-03:00" : v) : v; return new Date(d.getTime() + TZ); }
  const NOWL = toLocal(NOW);
  function dateShort(d) { d = toLocal(d); return d.getUTCDate() + " " + MONTHS[d.getUTCMonth()]; }
  function dateLong(d) { d = toLocal(d); return d.getUTCDate() + " " + MONTHS[d.getUTCMonth()] + " " + d.getUTCFullYear(); }
  function time(d) { d = toLocal(d); return String(d.getUTCHours()).padStart(2, "0") + ":" + String(d.getUTCMinutes()).padStart(2, "0"); }
  function sameDay(a, b) { return a.getUTCFullYear() === b.getUTCFullYear() && a.getUTCMonth() === b.getUTCMonth() && a.getUTCDate() === b.getUTCDate(); }
  function dayLabel(iso) {
    const d = toLocal(iso);
    if (sameDay(d, NOWL)) return "Hoy";
    const y = new Date(NOWL.getTime() - 86400000);
    if (sameDay(d, y)) return "Ayer";
    return DAYS[d.getUTCDay()].charAt(0).toUpperCase() + DAYS[d.getUTCDay()].slice(1) + " " + dateShort(iso);
  }
  function whenShort(iso) {
    const d = toLocal(iso);
    const t = time(iso);
    if (sameDay(d, NOWL)) return "Hoy, " + t;
    const y = new Date(NOWL.getTime() - 86400000);
    if (sameDay(d, y)) return "Ayer, " + t;
    return dateShort(iso) + ", " + t;
  }
  function secs(s) { return s < 60 ? s + " s" : Math.floor(s / 60) + " min " + String(s % 60).padStart(2, "0") + " s"; }
  function initials(name) { return name.split(/\s+/).slice(0, 2).map(function (w) { return w.charAt(0); }).join("").toUpperCase(); }
  function maskNumber(n) { return "···· " + n.slice(-4); }

  const ICON = {
    desktop: '<svg viewBox="0 0 20 20" aria-hidden="true"><rect x="2.5" y="4" width="15" height="10" rx="1.5"/><path d="M7 17h6M10 14v3"/></svg>',
    phone: '<svg viewBox="0 0 20 20" aria-hidden="true"><rect x="5.5" y="2.5" width="9" height="15" rx="2"/><path d="M9 14.8h2"/></svg>',
    copy: '<svg viewBox="0 0 20 20" aria-hidden="true"><rect x="7" y="7" width="10" height="10" rx="2"/><path d="M13 7V5a2 2 0 00-2-2H5a2 2 0 00-2 2v6a2 2 0 002 2h2"/></svg>',
    eye: '<svg viewBox="0 0 20 20" aria-hidden="true"><path d="M1.5 10S4.5 4 10 4s8.5 6 8.5 6-3 6-8.5 6S1.5 10 1.5 10z"/><circle cx="10" cy="10" r="2.5"/></svg>',
    search: '<svg viewBox="0 0 20 20" aria-hidden="true"><circle cx="9" cy="9" r="5.5"/><path d="M13 13l4 4"/></svg>',
    plus: '<svg viewBox="0 0 20 20" aria-hidden="true"><path d="M10 4v12M4 10h12"/></svg>',
    download: '<svg viewBox="0 0 20 20" aria-hidden="true"><path d="M10 3v10M6 9l4 4 4-4M4 16h12"/></svg>',
    bank: '<svg viewBox="0 0 20 20" aria-hidden="true"><path d="M2.5 8L10 3.5 17.5 8M4 8v7M8 8v7M12 8v7M16 8v7M2.5 17h15"/></svg>',
    mail: '<svg viewBox="0 0 20 20" aria-hidden="true"><rect x="2.5" y="4.5" width="15" height="11" rx="2"/><path d="M3 5.5l7 5.5 7-5.5"/></svg>',
    binance: '<svg viewBox="0 0 20 20" aria-hidden="true"><path d="M10 2.5l2.5 2.5L10 7.5 7.5 5zM5 7.5L7.5 10 5 12.5 2.5 10zM15 7.5l2.5 2.5-2.5 2.5-2.5-2.5zM10 12.5l2.5 2.5-2.5 2.5L7.5 15zM10 8.2L11.8 10 10 11.8 8.2 10z"/></svg>',
    refresh: '<svg viewBox="0 0 20 20" aria-hidden="true"><path d="M16 4v4h-4M4 16v-4h4M15.3 8A6 6 0 005 6.5M4.7 12A6 6 0 0015 13.5"/></svg>'
  };

  const STATUS = {
    verified: ["Verificada", "st-ok"],
    pending: ["Esperando pago", "st-wait"],
    review: ["En revisión", "st-review"],
    rejected: ["Rechazada", "st-bad"],
    expired: ["Vencida", "st-off"]
  };
  function statusPill(s) { return '<span class="status ' + STATUS[s][1] + '">' + STATUS[s][0] + "</span>"; }
  function methodTag(m) { return m === "binance" ? '<span class="method binance">Binance Pay</span>' : '<span class="method">Transferencia</span>'; }

  /* ================= Comercios ================= */
  // El primer comercio es la propia cuenta (storeId nulo); los demás viven en D.stores.
  const extras = function () { return D.stores || []; };
  const multi = function () { return extras().length > 0; };
  function storeLimit() {
    if (D.user.isAdmin || D.platform) return 100;
    const pl = D.plans.find(function (x) { return x.id === D.merchant.planId; });
    return (pl && pl.maxStores) || 1;
  }
  function storeName(id) {
    const s = id && extras().find(function (x) { return x.id === id; });
    return s ? s.name : D.merchant.tradeName;
  }
  // Cuenta cuyas órdenes se están mirando: la propia o, en administración, la de un comercio (solo lectura).
  let other = null;
  const src = function () { return other || D; };
  const srcMulti = function () { return (src().stores || []).length > 0; };
  const srcStoreName = function (id) {
    if (!other) return storeName(id);
    const s = id && other.stores.find(function (x) { return x.id === id; });
    return s ? s.name : other.tradeName;
  };
  function storeOptions() {
    return [["main", D.merchant.tradeName]].concat(extras().map(function (s) { return [s.id, s.name]; }));
  }
  const storeValue = function (v) { return !v || v === "main" ? null : v; };
  // Comercio elegido en el menú (null es el primero). El panel muestra solo lo suyo; el plan,
  // las cuentas de cobro y la clave de API son de toda la cuenta.
  let active = null;
  try { active = localStorage.getItem("pn_store") || null; } catch (e) { /* sin almacenamiento */ }
  function activeId() {
    if (active && !extras().some(function (s) { return s.id === active; })) active = null;
    return active;
  }
  const inStore = function (list) {
    if (!multi()) return list;
    const id = activeId();
    return list.filter(function (x) { return x.storeId === id; });
  };
  const myOrders = function () { return inStore(D.orders); };
  const myDaily = function () { return multi() ? window.PN_API.buildDaily(myOrders(), new Date(D.today)) : D.daily; };
  const viewOrders = function () { return other ? other.orders : myOrders(); };

  function renderStoreChip() {
    const box = $("[data-store-chip]"), id = activeId();
    const s = id && extras().find(function (x) { return x.id === id; });
    const name = storeName(id), logo = s ? s.logoUrl : D.merchant.logoUrl;
    const code = s ? (s.commerceId ? "ID " + s.commerceId : "") : D.merchant.merchantId;
    const several = multi();
    const mark = function (n, url) { return url ? '<img src="' + esc(url) + '" alt="">' : esc((n.charAt(0) || "P").toUpperCase()); };
    box.innerHTML = '<span class="merchant-avatar" aria-hidden="true">' + mark(name, logo) + '</span><span class="merchant-text"><strong>' + esc(name) + '</strong><small class="mono">' + esc(code) + "</small></span>" +
      (several ? '<button class="merchant-switch" type="button" data-switch aria-label="Cambiar de comercio" title="Cambiar de comercio"' + (extras().length > 1 ? ' aria-expanded="false"' : "") + '><svg viewBox="0 0 20 20" aria-hidden="true"><path d="M16 7H5l3.5-3.5M4 13h11l-3.5 3.5"/></svg></button>' : "") +
      (extras().length > 1 ? '<ul class="merchant-menu" data-store-menu hidden>' + [{ id: null, name: D.merchant.tradeName, logoUrl: D.merchant.logoUrl }].concat(extras()).map(function (c) {
        return '<li><button type="button" data-pick="' + esc(c.id || "main") + '"' + (c.id === id ? ' aria-current="true"' : "") + '><span class="merchant-avatar" aria-hidden="true">' + mark(c.name, c.logoUrl) + "</span><span>" + esc(c.name) + "</span></button></li>";
      }).join("") + "</ul>" : "");
    const btn = $("[data-switch]", box);
    if (!btn) return;
    btn.addEventListener("click", function () {
      // Con dos comercios cambia de una; con tres se elige de la lista.
      if (extras().length === 1) { switchStore(activeId() ? null : extras()[0].id); return; }
      const menu = $("[data-store-menu]", box);
      menu.hidden = !menu.hidden;
      btn.setAttribute("aria-expanded", !menu.hidden);
    });
    $$("[data-pick]", box).forEach(function (b) { b.addEventListener("click", function () { switchStore(storeValue(b.dataset.pick)); }); });
  }
  function setStore(id) {
    active = id;
    try { if (id) localStorage.setItem("pn_store", id); else localStorage.removeItem("pn_store"); } catch (e) { /* sin almacenamiento */ }
    orderTab = "all"; orderPage = 0;
    renderStoreChip(); updateBadges();
  }
  function switchStore(id) {
    setStore(id);
    closeDrawer();
    route();
    toast("Estás viendo " + storeName(id));
  }
  // Si una orden buscada o avisada es de otro comercio, se cambia a ese antes de abrirla.
  function showOrder(o) {
    if (multi() && o.storeId !== activeId()) setStore(o.storeId);
  }

  /* ================= Operaciones con el servidor ================= */
  function friendly(e, map) {
    if (e && map && map[e.code]) return map[e.code];
    if (e && (e.code === "bad_current" || e.userMessage)) return e.message;
    if (e && e.code === "23505") return "Ya existe un registro con ese dato.";
    if (e && (e.code === "42501" || /row-level security|permission denied/i.test(e.message || ""))) return "No tenés permiso para realizar esta acción.";
    if (e && /fetch|network|failed to/i.test(e.message || "")) return "Sin conexión. Revisá tu internet e intentá de nuevo.";
    return "No pudimos completar la acción. Intentá de nuevo.";
  }
  async function attempt(fn, okMsg, errMap) {
    try { const value = await fn(); if (okMsg) toast(okMsg); return { ok: true, value: value }; }
    catch (e) { toast(friendly(e, errMap), true); return { ok: false }; }
  }
  async function submitting(form, fn, okMsg, errMap) {
    const btn = form.querySelector('[type="submit"]');
    if (btn) { btn.disabled = true; btn.setAttribute("aria-busy", "true"); }
    const r = await attempt(fn, okMsg, errMap);
    if (btn) { btn.disabled = false; btn.removeAttribute("aria-busy"); }
    return r;
  }
  let lastRefresh = 0;
  async function refreshOrders(force) {
    if (!force && Date.now() - lastRefresh < 20000) return false;
    lastRefresh = Date.now();
    try {
      const list = await window.PN_API.orders();
      const sig = function (l) { return l.map(function (o) { return o.uuid + o.status; }).join("|"); };
      const changed = sig(list) !== sig(D.orders);
      if (changed) { D.orders = list; D.daily = window.PN_API.buildDaily(list, new Date()); updateBadges(); }
      return changed;
    } catch (e) { return false; }
  }

  /* ================= Avisos, drawer, modal ================= */
  const toasts = $("[data-toasts]");
  function toast(msg, isError) {
    const el = document.createElement("div");
    el.className = "toast" + (isError ? " is-error" : "");
    el.textContent = msg;
    toasts.appendChild(el);
    setTimeout(function () { el.remove(); }, 3200);
  }
  function copy(text, label) {
    const done = function () { toast((label || "Texto") + " copiado"); };
    if (navigator.clipboard && window.isSecureContext) navigator.clipboard.writeText(text).then(done, function () { fallbackCopy(text); done(); });
    else { fallbackCopy(text); done(); }
  }
  function fallbackCopy(text) {
    const ta = document.createElement("textarea");
    ta.value = text; ta.setAttribute("readonly", ""); ta.style.position = "fixed"; ta.style.opacity = "0";
    document.body.appendChild(ta); ta.select();
    try { document.execCommand("copy"); } catch (e) { /* sin portapapeles */ }
    ta.remove();
  }

  const drawer = $("[data-drawer]");
  let lastFocus = null;
  function openDrawer(title, html, onMount) {
    lastFocus = document.activeElement;
    $("[data-drawer-title]").textContent = title;
    const body = $("[data-drawer-body]");
    body.innerHTML = html;
    drawer.hidden = false;
    document.body.style.overflow = "hidden";
    if (onMount) onMount(body);
    const first = body.querySelector("input, select, textarea, button");
    (first || $("[data-drawer-close].icon-btn")).focus();
  }
  function closeDrawer() {
    drawer.hidden = true;
    document.body.style.overflow = "";
    if (lastFocus) lastFocus.focus();
  }
  $$("[data-drawer-close]").forEach(function (b) { b.addEventListener("click", closeDrawer); });

  const modal = $("[data-modal]");
  let modalAction = null;
  function confirmAction(title, text, label, action) {
    $("[data-modal-title]").textContent = title;
    $("[data-modal-text]").textContent = text;
    $("[data-modal-confirm]").textContent = label;
    modalAction = action;
    modal.hidden = false;
    $("[data-modal-confirm]").focus();
  }
  function closeModal() { modal.hidden = true; modalAction = null; }
  $$("[data-modal-close]").forEach(function (b) { b.addEventListener("click", closeModal); });
  $("[data-modal-confirm]").addEventListener("click", function () { const a = modalAction; closeModal(); if (a) a(); });

  document.addEventListener("keydown", function (e) {
    if (e.key === "Escape") {
      if (!$("[data-share]").hidden) $("[data-share]").hidden = true;
      else if (!modal.hidden) closeModal();
      else if (!drawer.hidden) closeDrawer();
      else closeSide();
    }
    if (e.key === "/" && !/INPUT|TEXTAREA|SELECT/.test(document.activeElement.tagName)) {
      e.preventDefault(); $("#q").focus();
    }
  });

  /* ================= Validación ================= */
  const RULES = {
    required: function (v) { return v.trim() !== "" || "Completá este campo."; },
    email: function (v) { return !v || /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(v) || "Ingresá un correo válido."; },
    phone: function (v) { return !v || /^\+?[\d\s]{8,16}$/.test(v) || "Usá el formato +595 981 000 000."; },
    ruc: function (v) { return /^\d{5,8}(-\d)?$/.test(v.trim()) || "Ingresá un RUC como 80012345-6 o tu cédula sin puntos."; },
    url: function (v) { return !v || /^https?:\/\/[^\s.]+\.[^\s]{2,}$/.test(v) || "Ingresá una dirección web completa."; },
    https: function (v) { return /^https:\/\/[^\s.]+\.[^\s]{2,}$/.test(v.trim()) || "La URL debe empezar con https://"; },
    positive: function (v) { return v === "" || (Number(v.replace(",", ".")) > 0) || "Ingresá un monto mayor a cero."; },
    integer: function (v) { return v === "" || /^\d+$/.test(v) || "Usá solo números enteros."; },
    apppass: function (v) { return /^[a-zA-Z]{16}$/.test(v.replace(/\s+/g, "")) || "Son 16 letras, sin números."; },
    ci: function (v) { return /^\d{5,10}$/.test(v.replace(/[\s.-]/g, "")) || "Ingresá tu cédula, entre 5 y 10 dígitos."; },
    account: function (v) { return /^\d{6,20}$/.test(v.replace(/[\s-]/g, "")) || "Entre 6 y 20 dígitos."; },
    slug: function (v) { return /^[a-z0-9]+(-[a-z0-9]+)*$/.test(v) || "Solo minúsculas, números y guiones."; },
    ipv4: function (v) { return /^((25[0-5]|2[0-4]\d|1\d\d|[1-9]?\d)\.){3}(25[0-5]|2[0-4]\d|1\d\d|[1-9]?\d)$/.test(v.trim()) || "Ingresá una IPv4 válida."; },
    ip: function (v) {
      const s = v.trim();
      if (RULES.ipv4(s) === true) return true;
      try { if (s.indexOf(":") >= 0 && /^[0-9a-f:.]+$/i.test(s)) { new URL("http://[" + s + "]"); return true; } } catch (e) { /* no es IPv6 */ }
      return "Ingresá una dirección IP válida.";
    },
    telegram: function (v) { return !v || /^@[A-Za-z0-9_]{5,32}$/.test(v) || "Usuario de Telegram, por ejemplo @comercio_py."; },
    minutes: function (v) { const n = Number(v); return (/^\d+$/.test(v) && n >= 5 && n <= 1440) || "Entre 5 y 1440 minutos."; },
    password: function (v) { return v.length >= 10 || "Mínimo 10 caracteres."; },
    rucopt: function (v) { return !v.trim() || /^\d{5,8}(-\d)?$/.test(v.trim()) || "Ingresá un RUC como 80012345-6 o tu cédula sin puntos."; },
    payid: function (v) { return /^\d{6,20}$/.test(v.trim()) || "El Pay ID tiene solo números (entre 6 y 20)."; },
    usdtol: function (v) { return /^\d+([.,]\d{1,2})?$/.test(v) || "Usá hasta dos decimales, por ejemplo 0,01."; },
    sku: function (v) { return !v || /^[A-Z0-9-]{3,20}$/.test(v) || "Mayúsculas, números y guiones."; }
  };
  function checkField(input) {
    const field = input.closest(".field");
    if (!field) return true;
    const rules = (input.dataset.rules || "").split(/\s+/).filter(Boolean);
    let msg = true;
    for (let i = 0; i < rules.length && msg === true; i++) {
      const r = rules[i];
      if (r.indexOf("match:") === 0) {
        const other = input.form.elements[r.slice(6)];
        msg = input.value === other.value || "Las contraseñas no coinciden.";
      } else if (RULES[r]) msg = RULES[r](input.value);
    }
    const err = field.querySelector(".err");
    if (msg === true) {
      field.classList.remove("is-invalid");
      if (input.value && rules.length) field.classList.add("is-valid");
      input.removeAttribute("aria-invalid");
      return true;
    }
    field.classList.add("is-invalid");
    field.classList.remove("is-valid");
    input.setAttribute("aria-invalid", "true");
    if (err) err.textContent = msg;
    return false;
  }
  function bindForm(form, onValid) {
    $$("[data-rules]", form).forEach(function (input) {
      const ev = input.tagName === "SELECT" ? "change" : "blur";
      input.addEventListener(ev, function () { checkField(input); });
      input.addEventListener("input", function () { if (input.closest(".field").classList.contains("is-invalid")) checkField(input); });
    });
    form.addEventListener("submit", function (e) {
      e.preventDefault();
      let ok = true, first = null;
      $$("[data-rules]", form).forEach(function (input) { if (!checkField(input)) { ok = false; first = first || input; } });
      if (form.dataset.group) {
        const boxes = $$('input[name="' + form.dataset.group + '"]', form);
        const groupField = boxes[0].closest(".field");
        const any = boxes.some(function (b) { return b.checked; });
        groupField.classList.toggle("is-invalid", !any);
        if (!any) { ok = false; first = first || boxes[0]; }
      }
      if (!ok) { first.focus(); toast("Revisá los campos marcados", true); return; }
      onValid(new FormData(form), form);
    });
  }
  function field(o) {
    const id = "f-" + o.name;
    const attrs = (o.rules ? ' data-rules="' + o.rules + '"' : "") + (o.attrs || "") + (o.required ? " required" : "");
    let control;
    if (o.type === "select") {
      control = '<select class="select" id="' + id + '" name="' + o.name + '"' + attrs + ">" + o.options.map(function (op) {
        const v = Array.isArray(op) ? op[0] : op, l = Array.isArray(op) ? op[1] : op;
        return '<option value="' + esc(v) + '"' + (String(v) === String(o.value) ? " selected" : "") + ">" + esc(l) + "</option>";
      }).join("") + "</select>";
    } else if (o.type === "textarea") {
      control = '<textarea class="textarea" id="' + id + '" name="' + o.name + '"' + attrs + (o.placeholder ? ' placeholder="' + esc(o.placeholder) + '"' : "") + ">" + esc(o.value || "") + "</textarea>";
    } else {
      control = '<input class="input" id="' + id + '" name="' + o.name + '" type="' + (o.type || "text") + '" value="' + esc(o.value == null ? "" : o.value) + '"' + attrs + (o.placeholder ? ' placeholder="' + esc(o.placeholder) + '"' : "") + ">";
    }
    if (o.addon) control = '<div class="input-group"><span class="addon">' + o.addon + "</span>" + control + "</div>";
    return '<div class="field' + (o.full ? " full" : "") + '"><label for="' + id + '">' + o.label + "</label>" + control +
      (o.hint ? '<span class="hint">' + o.hint + "</span>" : "") + '<span class="err" role="alert"></span></div>';
  }

  /* ================= Gráfico de barras ================= */
  function barChart(host, opts) {
    // opts: { data: [{label, values:[...], tip}], colors:[...], height, format }
    const W = host.clientWidth || 640, H = opts.height || 240;
    const pad = { t: 10, r: 4, b: 26, l: 44 };
    const iw = W - pad.l - pad.r, ih = H - pad.t - pad.b;
    const totals = opts.data.map(function (d) { return d.values.reduce(function (a, b) { return a + b; }, 0); });
    if (!totals.some(Boolean)) { host.innerHTML = '<div class="chart-empty">' + esc(opts.empty || "Sin movimientos en este período.") + "</div>"; return; }
    const rawMax = Math.max.apply(null, totals) || 1;
    const step = opts.integer ? Math.max(1, Math.ceil(niceStep(rawMax / 4))) : niceStep(rawMax / 4);
    const max = Math.ceil(rawMax / step) * step;
    const n = opts.data.length;
    const slot = iw / n;
    const bw = Math.max(2, Math.min(28, slot * 0.62));
    let svg = '<svg class="chart" viewBox="0 0 ' + W + " " + H + '" role="img" aria-label="' + esc(opts.label) + '"><g class="grid">';
    for (let v = 0; v <= max; v += step) {
      const y = pad.t + ih - (v / max) * ih;
      svg += '<line x1="' + pad.l + '" x2="' + (W - pad.r) + '" y1="' + y + '" y2="' + y + '"/>';
    }
    svg += '</g><g class="axis">';
    for (let v = 0; v <= max; v += step) {
      const y = pad.t + ih - (v / max) * ih;
      svg += '<text x="' + (pad.l - 8) + '" y="' + (y + 4) + '" text-anchor="end">' + (opts.format ? opts.format(v) : nf0.format(v)) + "</text>";
    }
    const every = Math.ceil(n / Math.max(4, Math.floor(iw / 64)));
    opts.data.forEach(function (d, i) {
      if (i % every === 0 || i === n - 1) {
        if (i !== n - 1 && n - 1 - i < every) return;
        svg += '<text x="' + (pad.l + slot * i + slot / 2) + '" y="' + (H - 6) + '" text-anchor="middle">' + esc(d.label) + "</text>";
      }
    });
    svg += "</g><g>";
    opts.data.forEach(function (d, i) {
      const x = pad.l + slot * i + (slot - bw) / 2;
      let y0 = pad.t + ih;
      svg += '<g class="bar" data-i="' + i + '">';
      d.values.forEach(function (v, k) {
        if (!v) return;
        const h = (v / max) * ih;
        const isTop = d.values.slice(k + 1).every(function (x) { return !x; });
        const gap = k > 0 ? 2 : 0;
        const r = isTop ? Math.min(4, bw / 2) : 0;
        const top = y0 - h + gap;
        const hh = Math.max(0, h - gap);
        svg += '<path fill="' + opts.colors[k] + '" d="' + roundTop(x, top, bw, hh, r) + '"/>';
        y0 -= h;
      });
      svg += "</g>";
      svg += '<rect class="hit" data-i="' + i + '" x="' + (pad.l + slot * i) + '" y="' + pad.t + '" width="' + slot + '" height="' + ih + '"/>';
    });
    svg += "</g></svg>";
    host.innerHTML = svg + '<div class="chart-tip" role="status"></div>';
    const tip = host.querySelector(".chart-tip");
    const chart = host.querySelector(".chart");
    function show(i, evX) {
      chart.classList.add("is-hovering");
      $$(".bar", chart).forEach(function (b) { b.classList.toggle("is-active", +b.dataset.i === i); });
      tip.innerHTML = opts.data[i].tip;
      const scale = host.clientWidth / W;
      const cx = (pad.l + slot * i + slot / 2) * scale + (host.querySelector(".chart").getBoundingClientRect().left - host.getBoundingClientRect().left);
      const half = 90;
      tip.style.left = Math.min(Math.max(cx, half), host.clientWidth - half) + "px";
      const topY = pad.t + ih - (totals[i] / max) * ih;
      tip.style.top = Math.max(topY * scale, 40) + 8 + "px";
      tip.classList.add("is-on");
    }
    function hide() { chart.classList.remove("is-hovering"); tip.classList.remove("is-on"); }
    $$(".hit", chart).forEach(function (r) {
      r.addEventListener("mouseenter", function () { show(+r.dataset.i); });
      r.addEventListener("click", function () { show(+r.dataset.i); });
    });
    chart.addEventListener("mouseleave", hide);
  }
  function roundTop(x, y, w, h, r) {
    if (h <= 0) return "";
    r = Math.min(r, h);
    return "M" + x + " " + (y + h) + "V" + (y + r) + "Q" + x + " " + y + " " + (x + r) + " " + y + "H" + (x + w - r) + "Q" + (x + w) + " " + y + " " + (x + w) + " " + (y + r) + "V" + (y + h) + "Z";
  }
  function niceStep(raw) {
    const p = Math.pow(10, Math.floor(Math.log10(raw || 1)));
    const f = raw / p;
    return (f <= 1 ? 1 : f <= 2 ? 2 : f <= 2.5 ? 2.5 : f <= 5 ? 5 : 10) * p;
  }
  const chartHosts = [];
  let resizeT;
  window.addEventListener("resize", function () {
    clearTimeout(resizeT);
    resizeT = setTimeout(function () { chartHosts.forEach(function (c) { if (document.body.contains(c.host)) barChart(c.host, c.opts); }); }, 120);
  });
  function mountChart(host, opts) { chartHosts.push({ host: host, opts: opts }); barChart(host, opts); }

  /* ================= Cálculos ================= */
  function rangeDays(n) { return myDaily().slice(-n); }
  function sumDays(days) {
    return days.reduce(function (a, d) {
      a.tCount += d.transfer.count; a.bCount += d.binance.count; a.pyg += d.transfer.pyg; a.usd += d.binance.usd;
      a.created += d.created; a.failed += d.transfer.failed + d.binance.failed; return a;
    }, { tCount: 0, bCount: 0, pyg: 0, usd: 0, created: 0, failed: 0 });
  }
  function monthToDate(offsetMonths) {
    const ref = new Date(Date.UTC(NOWL.getUTCFullYear(), NOWL.getUTCMonth() - offsetMonths, 1));
    const lastDay = NOWL.getUTCDate();
    return myDaily().filter(function (d) {
      const dt = toLocal(d.date);
      return dt.getUTCFullYear() === ref.getUTCFullYear() && dt.getUTCMonth() === ref.getUTCMonth() && dt.getUTCDate() <= lastDay;
    });
  }
  function delta(cur, prev) {
    if (!prev) return "";
    const p = (cur - prev) / prev * 100;
    const cls = p >= 0 ? "up" : "down";
    return '<span class="delta ' + cls + '">' + (p >= 0 ? "+" : "−") + Math.abs(p).toFixed(1).replace(".", ",") + " %</span>";
  }
  function avgVerify(method) {
    const list = myOrders().filter(function (o) { return o.verifySeconds && (!method || o.method === method); });
    if (!list.length) return 0;
    return Math.round(list.reduce(function (a, o) { return a + o.verifySeconds; }, 0) / list.length);
  }
  function pendingCount() { return myOrders().filter(function (o) { return o.status === "pending" || o.status === "review"; }).length; }
  function updateBadges() { $("[data-pending-count]").textContent = pendingCount() || ""; }

  /* ================= Vistas ================= */
  const views = {};

  /* ---------- Dashboard ---------- */
  views.dashboard = function () {
    const cur = sumDays(monthToDate(0));
    const prev = sumDays(monthToDate(1));
    const mi = NOWL.getUTCMonth();
    const monthName = MONTHS_FULL[mi], prevName = MONTHS_FULL[(mi + 11) % 12];
    const hour = NOWL.getUTCHours();
    const hello = hour < 12 ? "Buenos días" : hour < 19 ? "Buenas tardes" : "Buenas noches";
    const waiting = pendingCount();
    const last30 = rangeDays(30);
    const total = cur.tCount + cur.bCount;
    const pct = function (n) { return total ? n / total * 100 : 0; };
    const rate = cur.created ? total / cur.created * 100 : 0;
    const review = myOrders().filter(function (o) { return o.status === "review"; });
    const avg = avgVerify();
    const avgBits = [];
    if (avgVerify("binance")) avgBits.push("Binance Pay " + secs(avgVerify("binance")));
    if (avgVerify("transfer")) avgBits.push("Transferencia " + secs(avgVerify("transfer")));
    const vs = function (c, p) { return p ? delta(c, p) + " frente a " + prevName : "Sin cobros en " + prevName; };
    const hook = activeWebhook().saved ? inStore(D.deliveries).filter(function (d) { return d.code < 200 || d.code >= 300; }).length : null;

    view.innerHTML =
      '<div class="page-head"><div><h1>' + hello + ", " + esc(D.user.name.split(" ")[0]) + "</h1>" +
      "<p>" + DAYS[NOWL.getUTCDay()].replace(/^./, function (c) { return c.toUpperCase(); }) + " " + NOWL.getUTCDate() + " de " + monthName +
      (waiting ? " · " + waiting + (waiting === 1 ? " orden necesita" : " órdenes necesitan") + " atención" : "") + "</p></div>" +
      '<div class="page-actions"><a class="btn btn-ghost btn-sm" href="#/ordenes">Ver órdenes</a></div></div>' +

      (D.merchant.status === "paused" ? '<section class="sheet" style="border-color:#F1D9B0;background:#FFFCF6"><div class="sheet-head" style="border:0"><div><h2>Comercio pausado</h2><p class="muted" style="font-size:13.5px;margin-top:2px">Tus links de pago no aceptan órdenes nuevas.</p></div><button class="btn btn-ghost btn-sm" type="button" data-resume>Reactivar</button></div></section>' : "") +

      '<section class="sheet"><dl class="kpis">' +
      kpi("Cobrado en guaraníes", moneyHTML(cur.pyg, "PYG"), vs(cur.pyg, prev.pyg)) +
      kpi("Cobrado en dólares", moneyHTML(cur.usd, "USD"), vs(cur.usd, prev.usd)) +
      kpi("Pagos verificados", nf0.format(total), cur.created ? nf0.format(Math.round(rate)) + " % de las órdenes creadas" : "Sin órdenes en " + monthName) +
      kpi("Verificación promedio", avg ? secs(avg) : "—", avgBits.length ? avgBits.join(" · ") : "Aún sin pagos verificados") +
      "</dl></section>" +

      (review.length ? '<section class="sheet" style="margin-top:20px;border-color:#F1D9B0;background:#FFFCF6"><div class="sheet-head" style="border:0">' +
        "<div><h2>" + review.length + (review.length === 1 ? " pago en revisión" : " pagos en revisión") + '</h2><p class="muted" style="font-size:13.5px;margin-top:2px">' +
        esc(review[0].id) + " · " + esc(review[0].reviewReason || "el pago no coincide exactamente con la orden") + ". Revisalo antes de entregar el pedido.</p></div>" +
        '<button class="btn btn-ghost btn-sm" type="button" data-open-order="' + esc(review[0].id) + '">Revisar</button></div></section>' : "") +

      '<section class="sheet"><div class="sheet-head"><h2>Pagos verificados<span class="sub">Últimos 30 días</span></h2>' +
      '<div class="legend"><span><i class="sw-transfer"></i>Transferencia</span><span><i class="sw-binance"></i>Binance Pay</span></div></div>' +
      '<div class="chart-wrap" data-chart-main></div></section>' +

      '<div class="split"><section class="sheet"><div class="sheet-head"><h2>Últimas órdenes</h2><a class="btn-text" href="#/ordenes">Ver todas</a></div>' +
      '<div class="table-scroll"><table class="table stack"><thead><tr><th>Orden</th><th>Cliente</th><th>Método</th><th class="r">Monto</th><th>Estado</th></tr></thead><tbody>' +
      (myOrders().length ? myOrders().slice(0, 7).map(function (o) {
        return '<tr class="is-link" data-open-order="' + o.id + '" tabindex="0"><td><div class="cell-2"><strong>' + o.id + "</strong><small>" + whenShort(o.createdAt) + "</small></div></td>" +
          '<td data-m="hide">' + esc(o.customer || "—") + '</td><td data-m="hide">' + methodTag(o.method) + '</td><td class="amount" data-m="end">' + moneyHTML(o.amount, o.currency) + "</td><td>" + statusPill(o.status) + "</td></tr>";
      }).join("") : '<tr><td colspan="5"><div class="empty-block"><strong>Todavía no hay órdenes</strong><p>Cada pago que inicie un cliente desde un link o por la API aparece acá con su estado.</p><a class="btn btn-primary btn-sm" href="#/links?nuevo=1">Crear un link de pago</a></div></td></tr>') +
      "</tbody></table></div></section>" +

      '<div><section class="sheet"><div class="sheet-head"><h2>Por método<span class="sub">' + monthName.charAt(0).toUpperCase() + monthName.slice(1) + '</span></h2></div><div class="sheet-body">' +
      '<div class="split-bar" role="img" aria-label="Transferencia ' + Math.round(pct(cur.tCount)) + " %, Binance Pay " + Math.round(pct(cur.bCount)) + ' %">' +
      '<span class="sw-transfer" style="width:' + pct(cur.tCount) + '%"></span><span class="sw-binance" style="width:' + pct(cur.bCount) + '%"></span></div>' +
      '<ul class="method-list"><li><i class="sw-transfer"></i><span class="m-name">Transferencia bancaria</span><span class="m-val">' + money(cur.pyg, "PYG") + '</span><span class="m-sub">' + nf0.format(cur.tCount) + " pagos · " + Math.round(pct(cur.tCount)) + " %</span></li>" +
      '<li><i class="sw-binance"></i><span class="m-name">Binance Pay</span><span class="m-val">' + money(cur.usd, "USD") + '</span><span class="m-sub">' + nf0.format(cur.bCount) + " pagos · " + Math.round(pct(cur.bCount)) + " %</span></li></ul>" +
      "</div></section>" +
      '<section class="sheet"><div class="sheet-head"><h2>Canales de cobro</h2><a class="btn-text" href="#/comercio">Gestionar</a></div><ul class="channel-list">' +
      '<li><div><div class="ch-name">Cuentas bancarias</div><div class="ch-meta">' + (D.channels.bank.length ? D.channels.bank.length + (D.channels.bank.length === 1 ? " cuenta registrada" : " cuentas registradas") : "Ninguna cuenta registrada") + '</div></div>' + chPill(D.channels.bank.length > 0) + "</li>" +
      '<li><div><div class="ch-name">Correo bancario</div><div class="ch-meta">' + (D.channels.mailbox.address ? esc(D.channels.mailbox.address) : "Sin correo configurado") + '</div></div>' + chPill(!!D.channels.mailbox.address) + "</li>" +
      '<li><div><div class="ch-name">Binance Pay</div><div class="ch-meta">' + (D.channels.binance ? "Pay ID " + esc(D.channels.binance.payId) : "Sin Pay ID configurado") + '</div></div>' + chPill(!!D.channels.binance) + "</li>" +
      '<li><div><div class="ch-name">Webhook</div><div class="ch-meta">' + (hook === null ? "Sin URL de destino" : hook ? hook + " entregas con error recientes" : "Sin errores de entrega") + '</div></div>' + (hook === null ? chPill(false) : hook ? '<span class="status st-review">Con errores</span>' : chPill(true)) + "</li>" +
      "</ul></section></div></div>";

    const resume = $("[data-resume]");
    if (resume) resume.addEventListener("click", async function () {
      const r = await attempt(function () { return window.PN_API.merchant({ status: "active" }); }, "Comercio reactivado");
      if (r.ok) { D.merchant.status = "active"; views.dashboard(); }
    });
    mountChart($("[data-chart-main]"), {
      label: "Pagos verificados por día, últimos 30 días",
      colors: ["#024BE5", "#D97A06"], integer: true,
      empty: "Todavía no hay pagos verificados en los últimos 30 días.",
      data: last30.map(function (d) {
        return {
          label: dateShort(d.date),
          values: [d.transfer.count, d.binance.count],
          tip: "<strong>" + dayLabel(d.date + "T12:00:00-03:00") + '</strong><div class="row"><span>Transferencia</span><span>' + d.transfer.count + '</span></div><div class="row"><span>Binance Pay</span><span>' + d.binance.count + '</span></div><div class="row"><span>Total</span><span>' + (d.transfer.count + d.binance.count) + "</span></div>"
        };
      })
    });
  };
  function chPill(on) { return on ? '<span class="status st-ok">Configurado</span>' : '<span class="status st-off">Sin configurar</span>'; }
  function kpi(label, value, foot) {
    return '<div class="kpi"><dt>' + label + "</dt><dd>" + value + '</dd><div class="kpi-foot">' + foot + "</div></div>";
  }

  /* ---------- Estadísticas ---------- */
  let statsRange = 30;
  views.estadisticas = function () {
    const days = rangeDays(statsRange);
    const prevDays = myDaily().slice(-statsRange * 2, -statsRange);
    const s = sumDays(days), p = sumDays(prevDays);
    const verified = s.tCount + s.bCount;
    const from = days[0].date;
    const inRange = myOrders().filter(function (o) { return toLocal(o.createdAt).toISOString().slice(0, 10) >= from; });
    const detected = inRange.filter(function (o) { return o.status === "verified" || o.status === "review" || o.status === "rejected"; }).length;
    const expired = inRange.filter(function (o) { return o.status === "expired"; }).length;
    const conv = s.created ? verified / s.created * 100 : 0;
    const pConv = p.created ? (p.tCount + p.bCount) / p.created * 100 : 0;

    const buckets = [["Menos de 10 s", 0, 10], ["10 a 30 s", 10, 30], ["30 s a 1 min", 30, 60], ["1 a 2 min", 60, 120], ["Más de 2 min", 120, 1e9]];
    const vs = inRange.filter(function (o) { return o.verifySeconds; });
    const bucketCounts = buckets.map(function (b) { return vs.filter(function (o) { return o.verifySeconds >= b[1] && o.verifySeconds < b[2]; }).length; });
    const bMax = Math.max.apply(null, bucketCounts);

    const byProduct = {};
    inRange.forEach(function (o) {
      if (o.status !== "verified") return;
      const key = o.productId || o.product || "—";
      const r = byProduct[key] || (byProduct[key] = { name: o.product || "Pago sin producto", units: 0, rev: { PYG: 0, USD: 0 } });
      r.units += o.qty; r.rev[o.currency] += o.amount;
    });
    const top = Object.keys(byProduct).map(function (k) { return byProduct[k]; }).sort(function (a, b) {
      return (b.rev.PYG + b.rev.USD * 7350) - (a.rev.PYG + a.rev.USD * 7350);
    }).slice(0, 6);

    view.innerHTML =
      '<div class="page-head"><div><h1>Estadísticas</h1><p>' + dateLong(days[0].date) + " – " + dateLong(days[days.length - 1].date) + "</p></div>" +
      '<div class="page-actions"><div class="seg" role="group" aria-label="Período">' +
      [7, 30, 90].map(function (n) { return '<button type="button" data-range="' + n + '" aria-pressed="' + (n === statsRange) + '">' + n + " días</button>"; }).join("") +
      "</div></div></div>" +

      '<section class="sheet"><dl class="kpis">' +
      kpi("Órdenes creadas", nf0.format(s.created), p.created ? delta(s.created, p.created) + " período anterior" : "Sin órdenes en el período anterior") +
      kpi("Pagos verificados", nf0.format(verified), (p.tCount + p.bCount) ? delta(verified, p.tCount + p.bCount) + " período anterior" : "Sin pagos en el período anterior") +
      kpi("Conversión", s.created ? nf2.format(conv).replace(/,?0+$/, "") + " %" : "—", s.created && p.created ? (conv >= pConv ? '<span class="delta up">+' : '<span class="delta down">−') + Math.abs(conv - pConv).toFixed(1).replace(".", ",") + " pts</span> período anterior" : "Órdenes verificadas sobre creadas") +
      kpi("Rechazados", nf0.format(s.failed), "Comprobantes duplicados o montos distintos") +
      "</dl></section>" +

      '<div class="split even"><section class="sheet"><div class="sheet-head"><h2>Transferencia bancaria<span class="sub">Gs. por día</span></h2><span class="muted num" style="font-size:14px">' + money(s.pyg, "PYG") + "</span></div>" +
      '<div class="chart-wrap" data-chart-pyg></div></section>' +
      '<section class="sheet"><div class="sheet-head"><h2>Binance Pay<span class="sub">US$ por día</span></h2><span class="muted num" style="font-size:14px">' + money(s.usd, "USD") + "</span></div>" +
      '<div class="chart-wrap" data-chart-usd></div></section></div>' +

      '<div class="split even"><section class="sheet"><div class="sheet-head"><h2>Del pedido al cobro</h2></div><div class="sheet-body">' +
      funnelRow("Órdenes creadas", s.created, s.created) +
      funnelRow("Pago detectado", detected, s.created) +
      funnelRow("Pago verificado", verified, s.created) +
      '<p class="muted" style="font-size:13px;margin-top:14px">' + nf0.format(expired) + (expired === 1 ? " orden venció" : " órdenes vencieron") + " sin recibir pago.</p></div></section>" +
      '<section class="sheet"><div class="sheet-head"><h2>Tiempo de verificación</h2><span class="muted" style="font-size:13px">' + vs.length + (vs.length === 1 ? " orden" : " órdenes") + "</span></div><div class=\"sheet-body\">" +
      (vs.length ? buckets.map(function (b, i) { return funnelRow(b[0], bucketCounts[i], bMax, true); }).join("") : '<div class="chart-empty">Aún no hay pagos verificados en este período.</div>') +
      "</div></section></div>" +

      '<section class="sheet"><div class="sheet-head"><h2>Productos más vendidos</h2><a class="btn-text" href="#/productos">Ver catálogo</a></div>' +
      '<div class="table-scroll"><table class="table stack"><thead><tr><th>Producto</th><th class="r">Unidades</th><th class="r">Ingresos</th></tr></thead><tbody>' +
      (top.length ? top.map(function (t) {
        const rev = [];
        if (t.rev.PYG) rev.push(moneyHTML(t.rev.PYG, "PYG"));
        if (t.rev.USD) rev.push(moneyHTML(t.rev.USD, "USD"));
        return '<tr><td data-m="full"><div class="prod-name"><span class="prod-thumb">' + esc(initials(t.name)) + "</span><div class=\"cell-2\"><strong>" + esc(t.name) + "</strong></div></div></td>" +
          '<td class="r num">' + t.units + ' u.</td><td class="amount" data-m="end">' + rev.join(" + ") + "</td></tr>";
      }).join("") : '<tr><td colspan="3"><div class="empty-block"><strong>Sin ventas en este período</strong><p>Los productos con pagos verificados se ordenan acá por ingresos.</p></div></td></tr>') +
      "</tbody></table></div></section>";

    $$("[data-range]").forEach(function (b) {
      b.addEventListener("click", function () { statsRange = +b.dataset.range; views.estadisticas(); });
    });
    const fmtLabel = function (d) { return statsRange <= 7 ? DAYS[toLocal(d.date).getUTCDay()].slice(0, 3) + " " + toLocal(d.date).getUTCDate() : dateShort(d.date); };
    mountChart($("[data-chart-pyg]"), {
      label: "Monto cobrado por transferencia por día", colors: ["#024BE5"], height: 210, format: compact, empty: "Sin cobros por transferencia en este período.",
      data: days.map(function (d) { return { label: fmtLabel(d), values: [d.transfer.pyg], tip: "<strong>" + dateLong(d.date) + '</strong><div class="row"><span>' + d.transfer.count + ' pagos</span><span>' + money(d.transfer.pyg, "PYG") + "</span></div>" }; })
    });
    mountChart($("[data-chart-usd]"), {
      label: "Monto cobrado por Binance Pay por día", colors: ["#D97A06"], height: 210, empty: "Sin cobros por Binance Pay en este período.",
      data: days.map(function (d) { return { label: fmtLabel(d), values: [d.binance.usd], tip: "<strong>" + dateLong(d.date) + '</strong><div class="row"><span>' + d.binance.count + ' pagos</span><span>' + money(d.binance.usd, "USD") + "</span></div>" }; })
    });
  };
  function funnelRow(label, value, max, plain) {
    const pct = max ? value / max * 100 : 0;
    return '<div style="margin-bottom:14px"><div style="display:flex;justify-content:space-between;font-size:14px;margin-bottom:6px"><span>' + label + '</span><span class="num"><strong style="font-weight:600">' + nf0.format(value) + "</strong>" +
      (plain ? "" : ' <span class="muted">· ' + pct.toFixed(1).replace(".", ",") + " %</span>") + "</span></div>" +
      '<div style="height:8px;border-radius:4px;background:var(--line-soft)"><div style="height:100%;width:' + pct + '%;background:var(--blue);border-radius:4px"></div></div></div>';
  }

  /* ---------- Mi comercio ---------- */
  const CATEGORIES = ["Electrónica y accesorios", "Indumentaria y calzado", "Alimentos y bebidas", "Servicios profesionales", "Educación", "Salud y bienestar", "Software y suscripciones", "Otro"];
  // La base ya permite rubro y pausa por comercio.
  function sameSettings() { return D.merchant.primaryActive !== undefined; }
  views.comercio = function () {
    view.innerHTML =
      '<div class="page-head"><div><h1>Mi comercio</h1><p>Lo que ven tus clientes al pagar y las cuentas donde recibís el dinero.</p></div></div>' +

      storesSection() +

      '<section class="sheet"><div class="sheet-head"><h2>Cuentas de cobro</h2><button class="btn btn-ghost btn-sm" type="button" data-add-account>' + ICON.plus + "Agregar cuenta bancaria</button></div>" +
      '<ul class="acct-list" data-accounts></ul></section>';

    renderAccounts();
    bindStores();
    renderStoreChip();
    $("[data-add-account]").addEventListener("click", openAccountForm);
  };

  function storesSection() {
    const limit = storeLimit(), total = extras().length + 1, m = D.merchant;
    const paused = m.status === "paused";
    const row = function (name, website, logo, status, id, code) {
      return '<li><span class="acct-icon store-mark" aria-hidden="true">' + (logo ? '<img src="' + esc(logo) + '" alt="">' : esc(initials(name))) + '</span><div><div class="a-title">' + esc(name) + '</div><div class="a-sub">' + (code ? "ID " + esc(code) + " · " : "") + (website ? esc(website.replace(/^https?:\/\//, "")) : "Sin sitio web") + "</div></div>" +
        '<div class="a-end">' + status + '<button class="btn-text" type="button" data-edit-store="' + id + '">Editar</button></div></li>';
    };
    const pill = function (ok, label) { return '<span class="status ' + (ok ? "st-ok" : "st-off") + '">' + (label || (ok ? "Activo" : "Pausado")) + "</span>"; };
    const several = !!D.stores && (limit > 1 || multi());
    return '<section class="sheet"><div class="sheet-head"><h2>' + (several ? "Comercios" : "Comercio") + (several && limit < 100 ? '<span class="sub">' + total + " de " + limit + " de tu plan</span>" : "") + "</h2>" +
      (several && total < limit ? '<button class="btn btn-ghost btn-sm" type="button" data-add-store>' + ICON.plus + "Agregar comercio</button>" : "") + '</div><ul class="acct-list">' +
      row(m.tradeName, m.website, m.logoUrl, pill(!paused && m.primaryActive !== false), "main", m.commerceId) +
      extras().map(function (s, i) {
        return row(s.name, s.website, s.logoUrl, i + 2 > limit ? pill(false, "Fuera de tu plan") : pill(s.active && !paused), s.id, s.commerceId);
      }).join("") + "</ul>" +
      (several ? '<p class="store-note">Todos cobran en las mismas cuentas y comparten las verificaciones y el espacio de tu plan.</p>' : "") + "</section>";
  }
  function bindStores() {
    const add = $("[data-add-store]");
    if (add) add.addEventListener("click", function () { storeForm(null); });
    $$("[data-edit-store]").forEach(function (b) {
      b.addEventListener("click", function () {
        const m = D.merchant;
        storeForm(b.dataset.editStore === "main"
          ? { main: true, commerceId: m.commerceId, name: m.tradeName, website: m.website, category: m.category, logoPath: m.logoPath, active: m.primaryActive !== false }
          : extras().find(function (s) { return s.id === b.dataset.editStore; }));
      });
    });
  }
  // El mismo formulario para todos los comercios; el primero no se puede eliminar.
  function storeForm(s) {
    const main = !!(s && s.main);
    openDrawer(s ? "Editar comercio" : "Nuevo comercio",
      '<form novalidate data-store-form><div class="form-grid">' +
      (s && s.commerceId ? '<div class="full id-line"><span>ID de comercio</span><code>' + esc(s.commerceId) + "</code>" + copyId(s.commerceId) + "</div>" : "") +
      field({ name: "name", label: "Nombre comercial", value: s ? s.name : "", rules: "required", full: true, attrs: ' maxlength="60" autocomplete="off"', hint: "Lo ven tus clientes al pagar." }) +
      (main || sameSettings() ? field({ name: "category", label: "Rubro", type: "select", full: true, value: (s && s.category) || "Otro", options: CATEGORIES }) : "") +
      field({ name: "site", label: "Sitio web", type: "url", value: s ? s.website : "", rules: "url", full: true, placeholder: "https://", hint: "Opcional" }) +
      '<div class="field full"><label for="f-slogo">Logo</label><input class="input file" id="f-slogo" name="logo" type="file" accept="image/png,image/jpeg,image/webp"><span class="hint">' + (s && s.logoPath ? "Elegí otro para reemplazar el actual." : "Opcional. PNG, JPG o WebP de hasta 500 KB.") + '</span><span class="err" role="alert"></span></div>' +
      (s && sameSettings() ? '<label class="check full"><input type="checkbox" name="active"' + (s.active ? " checked" : "") + "><span>Cobros activos<small>Si lo pausás, sus links y su API rechazan órdenes nuevas.</small></span></label>" : "") +
      '</div><div class="form-actions">' + (s && !main ? '<button class="btn-text danger" type="button" data-delete-store style="margin-right:auto">Eliminar comercio</button>' : "") +
      '<button class="btn btn-ghost btn-sm" type="button" data-drawer-cancel>Cancelar</button><button class="btn btn-primary btn-sm" type="submit">' + (s ? "Guardar" : "Crear comercio") + "</button></div></form>",
      function (body) {
        $("[data-drawer-cancel]", body).addEventListener("click", closeDrawer);
        $$("[data-copy-id]", body).forEach(function (b) { b.addEventListener("click", function () { copy(b.dataset.copyId, "ID"); }); });
        const del = $("[data-delete-store]", body);
        if (del) del.addEventListener("click", function () {
          confirmAction("Eliminar comercio", "«" + s.name + "» se elimina junto con su clave de API y su webhook.", "Eliminar", async function () {
            const r = await attempt(function () { return window.PN_API.deleteStore(s.id); }, "Comercio eliminado", { "23503": "Tiene productos, links u órdenes. Pausalo en lugar de eliminarlo." });
            if (!r.ok) return;
            D.stores = extras().filter(function (x) { return x.id !== s.id; });
            updateBadges(); closeDrawer(); views.comercio();
          });
        });
        bindForm($("[data-store-form]", body), async function (fd, form) {
          const name = fd.get("name").trim(), file = fd.get("logo");
          if (name.length < 2) { toast("Escribí el nombre del comercio", true); return; }
          if (file && file.size && (file.size > 512000 || !/^image\/(png|jpeg|webp)$/.test(file.type))) { toast("El logo debe ser PNG, JPG o WebP de hasta 500 KB", true); return; }
          const draft = { name: name, website: fd.get("site").trim(), category: fd.get("category") || undefined, active: s && sameSettings() ? !!fd.get("active") : true };
          const r = await submitting(form, async function () {
            if (file && file.size) draft.logoPath = await window.PN_API.uploadLogo(file);
            if (!main) return s ? window.PN_API.saveStore(s.id, draft) : window.PN_API.addStore(draft);
            const patch = { tradeName: draft.name, website: draft.website, category: draft.category };
            if (draft.logoPath) patch.logoPath = draft.logoPath;
            if (sameSettings()) patch.primaryActive = draft.active;
            await window.PN_API.merchant(patch);
            return patch;
          }, s ? "Comercio actualizado" : "Comercio creado", { "P0001": "Tu plan no permite más comercios." });
          if (!r.ok) return;
          if (main) {
            const m = D.merchant;
            Object.assign(m, r.value);
            if (r.value.logoPath) m.logoUrl = window.PN_CONFIG.supabaseUrl + "/storage/v1/object/public/logos/" + r.value.logoPath;
            m.initial = (m.tradeName.charAt(0) || "P").toUpperCase();
            bindText();
          } else if (s) Object.assign(s, r.value);
          else D.stores = extras().concat(r.value);
          closeDrawer(); views.comercio();
        });
      });
  }

  function credChip(c, needsKey) {
    if (!c) return needsKey ? '<span class="status st-review">Falta la clave</span>' : '<span class="status st-review">Falta la contraseña</span>';
    return c.status === "verified" ? '<span class="status st-ok">Verificado</span>' : '<span class="status st-review" title="' + esc(c.detail) + '">Por verificar</span>';
  }
  function renderAccounts() {
    const c = D.channels;
    $("[data-accounts]").innerHTML =
      (c.bank.length ? c.bank.map(function (a) {
        return '<li><span class="acct-icon">' + ICON.bank + '</span><div><div class="a-title">' + esc(a.bank) + " · " + (a.currency === "USD" ? "Dólares" : "Guaraníes") + '</div><div class="a-sub">' + esc(a.type) + " " + maskNumber(a.number) + " · " + esc(a.holder) + "</div></div>" +
          '<div class="a-end"><span class="status st-ok">Activa</span><button class="btn-text danger" type="button" data-remove-acct="' + a.id + '">Quitar</button></div></li>';
      }).join("") : '<li><span class="acct-icon">' + ICON.bank + '</span><div><div class="a-title">Cuenta bancaria</div><div class="a-sub">Agregá la cuenta donde querés recibir las transferencias.</div></div></li>') +
      '<li><span class="acct-icon mail">' + ICON.mail + '</span><div><div class="a-title">Correo de avisos bancarios</div><div class="a-sub">' + (c.mailbox.address ? esc(c.mailbox.address) : "Sin correo configurado") + "</div></div>" +
      '<div class="a-end">' + (c.mailbox.address ? credChip(D.credentials.gmail) : "") + '<button class="btn-text" type="button" data-edit-mailbox>' + (c.mailbox.address ? "Cambiar" : "Configurar") + "</button></div></li>" +
      '<li><span class="acct-icon binance">' + ICON.binance + '</span><div><div class="a-title">Binance Pay</div><div class="a-sub">' + (c.binance ? "Pay ID " + esc(c.binance.payId) + (c.binance.nickname ? " · " + esc(c.binance.nickname) : "") : "Sin Pay ID configurado") + "</div></div>" +
      '<div class="a-end">' + (c.binance ? credChip(D.credentials.binance, true) : "") + '<button class="btn-text" type="button" data-edit-binance>' + (c.binance ? "Cambiar" : "Configurar") + "</button>" + (c.binance ? '<button class="btn-text danger" type="button" data-remove-binance>Quitar</button>' : "") + "</div></li>";
    $$("[data-remove-acct]").forEach(function (b) {
      b.addEventListener("click", function () {
        const acc = c.bank.find(function (a) { return a.id === b.dataset.removeAcct; });
        confirmAction("Quitar cuenta", "Las órdenes nuevas dejarán de mostrar " + acc.bank + " " + maskNumber(acc.number) + ". Las órdenes abiertas se siguen verificando.", "Quitar cuenta", async function () {
          const r = await attempt(function () { return window.PN_API.removeBank(acc.id); }, "Cuenta quitada");
          if (r.ok) {
            c.bank = c.bank.filter(function (a) { return a !== acc; });
            if (!c.bank.length) D.merchant.acceptsTransfer = false;
            renderAccounts();
          }
        });
      });
    });
    $("[data-edit-mailbox]").addEventListener("click", openMailboxForm);
    $("[data-edit-binance]").addEventListener("click", openBinanceForm);
    const rb = $("[data-remove-binance]");
    if (rb) rb.addEventListener("click", function () {
      confirmAction("Quitar Binance Pay", "Tus órdenes nuevas dejarán de ofrecer Binance Pay como método.", "Quitar", async function () {
        const r = await attempt(async function () { await window.PN_API.removeBinance(); if (D.credentials.binance) await window.PN_API.removeCredential("binance"); }, "Binance Pay quitado");
        if (r.ok) { c.binance = null; D.merchant.acceptsBinance = false; delete D.credentials.binance; renderAccounts(); }
      });
    });
  }
  function openMailboxForm() {
    openDrawer("Correo de avisos bancarios",
      '<form novalidate data-mb-form><div class="form-grid">' +
      field({ name: "address", label: "Correo que recibe los avisos del banco", type: "email", full: true, rules: "required email", value: D.channels.mailbox.address, hint: "Es la casilla donde tu banco te notifica cada transferencia recibida." }) +
      field({ name: "password", label: "Contraseña de aplicación de Google", type: "password", full: true, rules: D.credentials.gmail ? "" : "required apppass", attrs: ' autocomplete="new-password" spellcheck="false" placeholder="xxxx xxxx xxxx xxxx"', hint: D.credentials.gmail ? "Dejalo vacío para conservar la actual." : "16 letras que genera Google en myaccount.google.com/apppasswords. Se guarda cifrada." }) +
      '</div><div class="form-actions"><button class="btn btn-ghost btn-sm" type="button" data-drawer-cancel>Cancelar</button><button class="btn btn-primary btn-sm" type="submit">Guardar</button></div></form>',
      function (body) {
        $("[data-drawer-cancel]", body).addEventListener("click", closeDrawer);
        bindForm($("[data-mb-form]", body), async function (fd, form) {
          const address = fd.get("address").trim().toLowerCase(), pw = fd.get("password");
          const cred = D.credentials.gmail;
          if (!pw && (!cred || cred.hint !== address)) { toast("Ingresá la contraseña de aplicación de esa cuenta.", true); return; }
          const r = pw || !cred ? await submitting(form, function () { return window.PN_API.saveCredential("gmail", { address: address, password: pw }); }, "Correo conectado") : { ok: true, value: cred };
          if (r.ok) { D.credentials.gmail = r.value; D.channels.mailbox.address = address; closeDrawer(); renderAccounts(); }
        });
      });
  }
  function openBinanceForm() {
    const b = D.channels.binance;
    openDrawer("Binance Pay",
      '<form novalidate data-bn-form><div class="form-grid">' +
      field({ name: "payId", label: "Pay ID", full: true, rules: "required payid", value: b ? b.payId : "", attrs: ' inputmode="numeric" autocomplete="off"', hint: "Lo encontrás en Binance, en Pay, dentro de tu perfil." }) +
      field({ name: "nickname", label: "Nombre visible", full: true, value: b ? b.nickname : "", hint: "Opcional" }) +
      field({ name: "apiKey", label: "API key", full: true, rules: D.credentials.binance ? "" : "required", attrs: ' autocomplete="off" spellcheck="false"', hint: D.credentials.binance ? "Ya guardada (" + esc(D.credentials.binance.hint) + "). Vacío para conservarla." : "Clave de solo lectura: habilitá únicamente «Enable Reading»." }) +
      field({ name: "apiSecret", label: "API secret", type: "password", full: true, rules: D.credentials.binance ? "" : "required", attrs: ' autocomplete="new-password" spellcheck="false"', hint: D.credentials.binance ? "Vacío para conservar el actual." : "Se guarda cifrado y no se vuelve a mostrar." }) +
      '</div><div class="form-actions"><button class="btn btn-ghost btn-sm" type="button" data-drawer-cancel>Cancelar</button><button class="btn btn-primary btn-sm" type="submit">Guardar</button></div></form>',
      function (body) {
        $("[data-drawer-cancel]", body).addEventListener("click", closeDrawer);
        bindForm($("[data-bn-form]", body), async function (fd, form) {
          const k = fd.get("apiKey").trim(), sec = fd.get("apiSecret").trim();
          const r = await submitting(form, async function () {
            const acct = await window.PN_API.binance(fd.get("payId").trim(), fd.get("nickname").trim());
            if (k || sec) D.credentials.binance = await window.PN_API.saveCredential("binance", { apiKey: k, apiSecret: sec });
            return acct;
          }, "Binance Pay guardado");
          if (r.ok) { D.channels.binance = r.value; D.merchant.acceptsBinance = true; closeDrawer(); renderAccounts(); }
        });
      });
  }
  function openAccountForm() {
    openDrawer("Agregar cuenta bancaria",
      '<form novalidate data-acct-form><div class="form-grid">' +
      '<div class="field full"><span class="label">Banco</span><p style="margin:2px 0 0;font-size:14.5px"><strong style="font-weight:500">Solar Banco</strong> · solo guaraníes</p><span class="hint">Es el banco donde Paynext lee los avisos de transferencia recibida.</span></div>' +
      field({ name: "holder", label: "Titular", value: D.merchant.legalName || D.merchant.tradeName, rules: "required", full: true, hint: "Debe coincidir con la razón social o el RUC del comercio." }) +
      field({ name: "type", label: "Tipo de cuenta", type: "select", options: ["Cuenta corriente", "Caja de ahorro"] }) +
      field({ name: "document", label: "Cédula de identidad del titular", rules: "required ci", full: true, hint: "Tus clientes la necesitan para transferir.", attrs: ' inputmode="numeric" autocomplete="off"' }) +
      field({ name: "number", label: "Número de cuenta", rules: "required account", full: true, attrs: ' inputmode="numeric" autocomplete="off"' }) +
      '</div><div class="form-actions"><button class="btn btn-ghost btn-sm" type="button" data-drawer-cancel>Cancelar</button><button class="btn btn-primary btn-sm" type="submit">Agregar cuenta</button></div></form>',
      function (body) {
        $("[data-drawer-cancel]", body).addEventListener("click", closeDrawer);
        bindForm($("[data-acct-form]", body), async function (fd, form) {
          const acc = { bank: "Solar Banco", holder: fd.get("holder").trim(), number: fd.get("number").replace(/[\s-]/g, ""), document: fd.get("document").replace(/\D/g, ""), currency: "PYG", type: fd.get("type") };
          const r = await submitting(form, function () { return window.PN_API.addBank(acc); }, "Cuenta agregada");
          if (r.ok) { D.channels.bank.push(r.value); D.merchant.acceptsTransfer = true; closeDrawer(); renderAccounts(); }
        });
      });
  }

  /* ---------- Mis productos ---------- */
  views.productos = function () {
    const mine = inStore(D.products), none = !mine.length;
    view.innerHTML =
      '<div class="page-head"><div><h1>Mis productos</h1><p>' + (none ? "Tu catálogo está vacío" : mine.length + (mine.length === 1 ? " producto" : " productos") + " · " + mine.filter(function (p) { return p.active; }).length + " a la venta") + "</p></div>" +
      '<div class="page-actions"><button class="btn btn-primary btn-sm" type="button" data-new-product>' + ICON.plus + "Nuevo producto</button></div></div>" +
      '<section class="sheet">' + (none ? "" : '<div class="toolbar"><div class="field-inline">' + ICON.search + '<label class="sr-only" for="p-q">Buscar producto</label><input id="p-q" type="search" placeholder="Nombre o SKU" data-p-q></div>' +
      '<div class="field-inline"><label class="sr-only" for="p-f">Estado</label><select id="p-f" data-p-f><option value="">Todos</option><option value="on">A la venta</option><option value="off">Pausados</option><option value="low">Stock bajo</option></select></div></div>') +
      '<div class="table-scroll"><table class="table stack"><thead><tr><th>Producto</th><th class="r">Precio</th><th class="r">Stock</th><th class="r">Vendidos</th><th>A la venta</th><th></th></tr></thead><tbody data-p-rows></tbody></table></div></section>';
    const draw = function () {
      const q = none ? "" : $("[data-p-q]").value.trim().toLowerCase(), f = none ? "" : $("[data-p-f]").value;
      const list = inStore(D.products).filter(function (p) {
        if (q && (p.name + " " + p.sku).toLowerCase().indexOf(q) < 0) return false;
        if (f === "on" && !p.active) return false;
        if (f === "off" && p.active) return false;
        if (f === "low" && (p.stock == null || p.stock > 10)) return false;
        return true;
      });
      $("[data-p-rows]").innerHTML = list.length ? list.map(function (p) {
        const n = p.deliveryType === "license" ? p.licenses.length : p.stock;
        const st = n == null ? '<span class="muted">Sin control</span>' : n === 0 ? '<span class="stock-out">Sin stock</span>' : n <= 10 ? '<span class="stock-low">' + n + " u.</span>" : n + " u.";
        return '<tr><td data-m="full"><div class="prod-name"><span class="prod-thumb">' + esc(initials(p.name)) + '</span><div class="cell-2"><strong>' + esc(p.name) + "</strong>" + (p.sku ? '<small class="mono">' + esc(p.sku) + "</small>" : "") + "</div></div></td>" +
          '<td class="amount">' + (p.variants.length ? '<span class="muted" style="font-weight:400;font-size:12.5px">Desde </span>' : "") + moneyHTML(p.price, p.currency) + '</td><td class="r num" data-m="end">' + st + '</td><td class="r num" data-m="hide">' + p.sold + "</td>" +
          '<td><label class="switch"><input type="checkbox" data-toggle-product="' + p.id + '"' + (p.active ? " checked" : "") + ' aria-label="' + esc(p.name) + ' a la venta"><span></span></label></td>' +
          '<td class="r" data-m="end"><button class="btn-text" type="button" data-edit-product="' + p.id + '">Editar</button></td></tr>';
      }).join("") : none
        ? '<tr><td colspan="6"><div class="empty-block"><strong>Todavía no cargaste productos</strong><p>Un producto guarda el nombre y el precio para usarlos en tus links de pago.</p><button class="btn btn-primary btn-sm" type="button" data-new-product>Crear el primero</button></div></td></tr>'
        : '<tr><td colspan="6"><div class="empty"><strong>Sin resultados</strong>Probá con otro nombre o SKU.</div></td></tr>';
      $$("[data-toggle-product]").forEach(function (i) {
        i.addEventListener("change", async function () {
          const p = D.products.find(function (x) { return x.id === i.dataset.toggleProduct; });
          const r = await attempt(function () { return window.PN_API.toggleProduct(p.id, i.checked); }, p.name + (i.checked ? " ahora está a la venta" : " quedó pausado"));
          if (r.ok) p.active = i.checked; else i.checked = p.active;
        });
      });
      $$("[data-edit-product]").forEach(function (b) { b.addEventListener("click", function () { productForm(D.products.find(function (x) { return x.id === b.dataset.editProduct; })); }); });
      $$("[data-new-product]", $("[data-p-rows]")).forEach(function (b) { b.addEventListener("click", function () { productForm(null); }); });
    };
    if (!none) { $("[data-p-q]").addEventListener("input", draw); $("[data-p-f]").addEventListener("change", draw); }
    $("[data-new-product]").addEventListener("click", function () { productForm(null); });
    draw();
  };
  // Solo se piden precios en las monedas de los métodos que el comercio tiene configurados.
  // Sin ninguno configurado se muestran las dos, para no dejar los formularios vacíos.
  function offers(cur) {
    const m = D.merchant;
    if (!m.acceptsTransfer && !m.acceptsBinance) return true;
    return cur === "USD" ? m.acceptsBinance : m.acceptsTransfer;
  }
  function defaultCurrency() {
    return offers(D.merchant.defaultCurrency) ? D.merchant.defaultCurrency : offers("PYG") ? "PYG" : "USD";
  }
  function currencyAddon(selected, keep) {
    const list = ["PYG", "USD"].filter(function (c) { return offers(c) || c === keep; });
    const label = function (c) { return c === "USD" ? "US$" : "Gs."; };
    if (list.length === 1) return '<span class="addon">' + label(list[0]) + '</span><input type="hidden" name="currency" value="' + list[0] + '">';
    return '<select class="select addon-select" name="currency" aria-label="Moneda">' + list.map(function (c) { return '<option value="' + c + '"' + (c === selected ? " selected" : "") + ">" + label(c) + "</option>"; }).join("") + "</select>";
  }
  function productForm(p) {
    const isNew = !p;
    const base = p || { name: "", sku: "", price: "", currency: defaultCurrency(), stock: null, active: true, sold: 0, description: "", deliveryType: "none", deliveryUrl: "", deliveryText: "", variants: [], askQuantity: false, licenses: [], used: 0 };
    const codesOf = function (variant) { return base.licenses.filter(function (k) { return k.variant === variant; }).map(function (k) { return k.code; }).join("\n"); };
    let seq = 0;
    const money2 = function (v) { return v == null ? "" : String(v).replace(".", ","); };
    // Una tarjeta por variante; según el tipo de entrega se muestran su enlace o sus licencias.
    const variantRow = function (v, codes) {
      const n = ++seq, f = "v" + n;
      const price = function (cur, key, label) {
        return '<div class="field"' + (offers(cur) ? "" : " hidden") + '><label for="' + f + key + '">' + label + '</label><input class="input" id="' + f + key + '" data-k="' + key + '" inputmode="decimal" data-rules="positive" placeholder="0" value="' + esc(money2(v[key])) + '"><span class="err" role="alert"></span></div>';
      };
      return '<fieldset class="variant" data-variant="' + esc(v.id) + '">' +
        '<div class="field full"><label for="' + f + 'name">Nombre de la variante</label><input class="input" id="' + f + 'name" data-k="name" data-rules="required" maxlength="60" value="' + esc(v.name || "") + '"><span class="err" role="alert"></span></div>' +
        price("PYG", "price", "Precio en Gs.") + price("USD", "price_usd", "Precio en US$") +
        '<div class="field full" data-v="link"><label for="' + f + 'url">Enlace que recibe el comprador</label><input class="input" id="' + f + 'url" data-k="url" type="url" placeholder="https://" value="' + esc(v.url || "") + '"><span class="err" role="alert"></span></div>' +
        '<div class="field full" data-v="license"><label for="' + f + 'codes">Licencias de esta variante</label><textarea class="textarea mono" id="' + f + 'codes" data-k="codes" rows="4" spellcheck="false" autocapitalize="off" placeholder="Una por línea">' + esc(codes) + '</textarea><span class="err" role="alert"></span></div>' +
        (base.variants.some(function (x) { return x.id === v.id; }) ? idLine("variant_id", v.id) : "") +
        '<button class="btn-text danger" type="button" data-del-variant>Quitar variante</button></fieldset>';
    };
    const idLine = function (label, value) {
      return '<div class="full id-line"><span>' + label + '</span><code>' + esc(value) + '</code><button class="copy-btn" type="button" data-copy-id="' + esc(value) + '" aria-label="Copiar ' + label + '">' + ICON.copy + "</button></div>";
    };
    // ID de 6 dígitos, sin repetir dentro del producto.
    const newVariant = function () {
      const used = $$("[data-variant]", document).map(function (row) { return row.dataset.variant; });
      let id;
      do { id = String(100000 + crypto.getRandomValues(new Uint32Array(1))[0] % 900000); } while (used.indexOf(id) >= 0);
      return { id: id, name: "" };
    };
    openDrawer(isNew ? "Nuevo producto" : "Editar producto",
      '<form novalidate data-prod-form><div class="form-grid">' +
      (isNew || !p.code ? "" : idLine("product_id", p.code)) +
      (!multi() ? "" : isNew
        ? field({ name: "store", label: "Comercio", type: "select", full: true, rules: "required", value: activeId() || "main", options: storeOptions() })
        : '<div class="field full"><span class="label">Comercio</span><p class="fixed-value">' + esc(storeName(p.storeId)) + "</p></div>") +
      field({ name: "name", label: "Nombre", value: base.name, rules: "required", full: true }) +
      field({ name: "sku", label: "SKU", value: base.sku, rules: "sku", hint: "Opcional", attrs: ' style="text-transform:uppercase"' }) +
      field({ name: "stock", label: "Stock", value: base.stock == null ? "" : base.stock, rules: "integer", attrs: ' inputmode="numeric"', hint: "Vacío si no controlás stock" }) +
      '<div class="field full" data-main-price><label for="f-price">Precio</label><div class="input-group">' + currencyAddon(base.currency, isNew ? null : base.currency) +
      '<input class="input" id="f-price" name="price" inputmode="decimal" value="' + esc(String(base.price).replace(".", ",")) + '" data-rules="required positive"></div><span class="err" role="alert"></span></div>' +
      field({ name: "description", label: "Descripción", type: "textarea", full: true, value: base.description || "", hint: "Se muestra en el link de pago." }) +
      field({ name: "deliveryType", label: "Qué se entrega", type: "select", full: true, rules: "required", value: base.deliveryType === "none" ? "" : base.deliveryType, options: [["", "Elegí una opción"], ["link", "Enlace"], ["license", "Licencias"], ["digital", "Otro producto digital"], ["physical", "Producto físico"]] }) +
      '<div class="field full" data-d="link" hidden><label for="f-deliveryUrl">Enlace que recibe el comprador</label><input class="input" id="f-deliveryUrl" name="deliveryUrl" type="url" placeholder="https://" value="' + esc(base.deliveryUrl) + '"><span class="hint">Se muestra solo después de verificar el pago.</span><span class="err" role="alert"></span></div>' +
      '<div class="field full" data-d="license" hidden><label for="f-codes">Licencias disponibles</label><textarea class="textarea mono" id="f-codes" name="codes" rows="6" spellcheck="false" autocapitalize="off" placeholder="Una por línea">' + esc(codesOf("")) + '</textarea><span class="hint">Una por línea. Cada comprador recibe una distinta' + (base.used ? " · ya se entregaron " + base.used : "") + '.</span><span class="err" role="alert"></span></div>' +
      '<div class="field full" data-d="digital" hidden><label for="f-deliveryText">Contenido que recibe el comprador</label><textarea class="textarea" id="f-deliveryText" name="deliveryText" rows="5" maxlength="4000" placeholder="Instrucciones, datos de acceso o enlaces de descarga">' + esc(base.deliveryText) + '</textarea><span class="hint">Se muestra solo después de verificar el pago.</span><span class="err" role="alert"></span></div>' +
      '<p class="muted full" data-d="physical" hidden style="margin:0;font-size:13.5px">Antes de pagar, el comprador carga su nombre, teléfono y dirección. Los ves en el detalle de la orden.</p>' +
      '<label class="check full"><input type="checkbox" name="hasVariants"' + (base.variants.length ? " checked" : "") + "><span>El producto tiene variantes<small>Duración, talle, color… El comprador elige una antes de pagar.</small></span></label>" +
      '<div class="full" data-variants hidden><div data-variant-list>' + base.variants.map(function (v) { return variantRow(v, codesOf(v.id)); }).join("") + '</div><button class="btn btn-ghost btn-sm" type="button" data-add-variant>' + ICON.plus + "Agregar variante</button></div>" +
      '<label class="check full" data-qty-check><input type="checkbox" name="askQuantity"' + (base.askQuantity ? " checked" : "") + "><span>Ofrecer selector de cantidad<small>El comprador elige cuántas unidades paga.</small></span></label>" +
      '<label class="check full"><input type="checkbox" name="active"' + (base.active ? " checked" : "") + "><span>A la venta<small>Si lo pausás, sus links de pago dejan de aceptar órdenes.</small></span></label>" +
      '</div><div class="form-actions"><button class="btn btn-ghost btn-sm" type="button" data-drawer-cancel>Cancelar</button><button class="btn btn-primary btn-sm" type="submit">' + (isNew ? "Crear producto" : "Guardar") + "</button></div></form>",
      function (body) {
        $("[data-drawer-cancel]", body).addEventListener("click", closeDrawer);
        body.addEventListener("click", function (e) {
          const b = e.target.closest("[data-copy-id]");
          if (b && body.contains(b)) { e.stopImmediatePropagation(); copy(b.dataset.copyId, "ID"); }
        });
        const sku = body.querySelector('[name="sku"]');
        sku.addEventListener("input", function () { sku.value = sku.value.toUpperCase(); });
        const kind = body.querySelector('[name="deliveryType"]');
        const has = body.querySelector('[name="hasVariants"]'), list = $("[data-variant-list]", body);
        const RULE = { link: ["deliveryUrl", "https"], license: ["codes", "required"], digital: ["deliveryText", "required"] };
        const showKind = function () {
          const on = has.checked;
          // Con variantes, el enlace y las licencias se cargan dentro de cada una.
          $$("[data-d]", body).forEach(function (el) { el.hidden = el.dataset.d !== kind.value || (on && (kind.value === "link" || kind.value === "license")); });
          Object.keys(RULE).forEach(function (k) {
            const input = body.querySelector('[name="' + RULE[k][0] + '"]');
            input.dataset.rules = k === kind.value && !on && !(k === "license" && base.used) ? RULE[k][1] : "";
            if (k !== kind.value || on) input.closest(".field").classList.remove("is-invalid");
          });
          // Con variantes, el precio se carga en cada una.
          const main = body.querySelector('[name="price"]');
          main.dataset.rules = on ? "" : "required positive";
          $("[data-main-price]", body).hidden = on;
          if (on) $("[data-main-price]", body).classList.remove("is-invalid");
          $("[data-variants]", body).hidden = !on;
          $$("[data-variant]", list).forEach(function (row) {
            $$("[data-v]", row).forEach(function (el) { el.hidden = el.dataset.v !== kind.value; });
            row.querySelector('[data-k="name"]').dataset.rules = on ? "required" : "";
            row.querySelector('[data-k="url"]').dataset.rules = on && kind.value === "link" ? "https" : "";
            $$('[data-k^="price"]', row).forEach(function (i) { i.dataset.rules = on ? "positive" : ""; });
          });
          $("[data-qty-check]", body).hidden = kind.value === "link";
          // Con licencias, el stock es la cantidad de códigos disponibles.
          body.querySelector('[name="stock"]').closest(".field").hidden = kind.value === "license";
        };
        const addVariant = function (codes) { list.insertAdjacentHTML("beforeend", variantRow(newVariant(), codes || "")); showKind(); };
        kind.addEventListener("change", showKind);
        has.addEventListener("change", function () {
          // Las licencias ya cargadas pasan a la primera variante para no perderlas.
          if (has.checked && !list.children.length) addVariant(body.querySelector('[name="codes"]').value);
          showKind();
        });
        $("[data-add-variant]", body).addEventListener("click", function () { addVariant(); list.lastElementChild.querySelector('[data-k="name"]').focus(); });
        list.addEventListener("click", function (e) { const b = e.target.closest("[data-del-variant]"); if (b) b.closest("[data-variant]").remove(); });
        list.addEventListener("input", function (e) { const f = e.target.closest(".field"); if (f) f.classList.remove("is-invalid"); });
        showKind();
        bindForm($("[data-prod-form]", body), async function (fd, form) {
          const price = Number(String(fd.get("price")).replace(/\./g, "").replace(",", "."));
          const draft = { id: isNew ? null : p.id, storeId: isNew ? storeValue(fd.get("store")) : p.storeId, sold: base.sold, name: fd.get("name").trim(), sku: fd.get("sku").trim(), price: price, currency: fd.get("currency"), stock: fd.get("stock") === "" ? null : Number(fd.get("stock")), active: !!fd.get("active"), description: fd.get("description").trim(),
            deliveryType: fd.get("deliveryType"), deliveryUrl: String(fd.get("deliveryUrl") || "").trim(), deliveryText: String(fd.get("deliveryText") || "").trim(), licenses: base.licenses, used: base.used };
          const lines = function (t) { return String(t || "").split("\n").map(function (c) { return c.trim().slice(0, 500); }).filter(function (c, i, all) { return c && all.indexOf(c) === i; }); };
          const rows = fd.get("hasVariants") ? $$("[data-variant]", form) : [];
          if (fd.get("hasVariants") && !rows.length) { toast("Agregá al menos una variante", true); return; }
          const val = function (row, k) { return row.querySelector('[data-k="' + k + '"]').value.trim(); };
          draft.variants = rows.map(function (row) {
            const v = { id: row.dataset.variant, name: val(row, "name"), price: null, price_usd: null };
            if (val(row, "price")) v.price = Math.round(Number(val(row, "price").replace(/\./g, "").replace(",", ".")));
            if (val(row, "price_usd")) v.price_usd = Math.round(Number(val(row, "price_usd").replace(",", ".")) * 100) / 100;
            if (draft.deliveryType === "link") v.url = val(row, "url");
            return v;
          });
          const names = draft.variants.map(function (v) { return v.name.toLowerCase(); });
          if (names.some(function (n, i) { return names.indexOf(n) !== i; })) { toast("Hay dos variantes con el mismo nombre", true); return; }
          if (draft.variants.length) {
            const bare = draft.variants.filter(function (v) { return !(v.price > 0) && !(v.price_usd > 0); })[0];
            if (bare) { toast("Cargá el precio de la variante " + bare.name, true); return; }
            // El producto guarda como precio de referencia el menor de sus variantes.
            draft.currency = draft.variants.some(function (v) { return v.price > 0; }) ? "PYG" : "USD";
            draft.price = productPrice(draft, draft.currency);
          }
          draft.askQuantity = draft.deliveryType !== "link" && !!fd.get("askQuantity");
          draft.hadOptions = base.variants.length > 0 || base.askQuantity;
          if (draft.deliveryType === "license") {
            draft.stock = null;
            draft.codes = [];
            const seen = [];
            let repeated = false;
            const push = function (variant, text) { lines(text).forEach(function (c) { if (seen.indexOf(c) >= 0) repeated = true; else { seen.push(c); draft.codes.push({ variant: variant, code: c }); } }); };
            if (rows.length) rows.forEach(function (row) { push(row.dataset.variant, val(row, "codes")); });
            else push("", fd.get("codes"));
            if (repeated) { toast("Hay una licencia repetida en dos variantes", true); return; }
          }
          const r = await submitting(form, function () { return window.PN_API.saveProduct(draft); }, isNew ? "Producto creado" : "Producto actualizado", { "23505": "Ya tenés un producto con ese SKU." });
          if (!r.ok) return;
          if (isNew) { D.products.unshift(r.value); if (multi() && r.value.storeId !== activeId()) setStore(r.value.storeId); } else Object.assign(p, r.value);
          closeDrawer(); views.productos();
        });
      });
  }

  /* ---------- Precios según producto ---------- */
  const variantKey = function (cur) { return cur === "USD" ? "price_usd" : "price"; };
  /* Precio que aporta el producto en una moneda (el menor entre sus variantes), o null si no lo tiene. */
  function productPrice(p, cur) {
    if (!p.variants.length) return p.currency === cur ? p.price : null;
    const all = p.variants.map(function (v) { return v[variantKey(cur)]; }).filter(function (n) { return n != null; }).map(Number);
    return all.length ? Math.min.apply(null, all) : null;
  }
  function productLabel(p) {
    const cur = productPrice(p, "PYG") != null ? "PYG" : "USD", n = productPrice(p, cur);
    return (p.variants.length ? "desde " : "") + money(n != null ? n : p.price, n != null ? cur : p.currency);
  }
  /* Importes vigentes de un link: si entrega un producto, manda el precio del producto. */
  function linkPrices(l) {
    const p = l.delivery === "product" && D.products.find(function (x) { return x.id === l.productId; });
    let amount = l.amount, usd = l.amountUsd;
    if (p && amount != null) {
      const main = productPrice(p, l.choice ? "PYG" : l.currency);
      if (main != null) amount = main;
      if (l.choice && productPrice(p, "USD") != null) usd = productPrice(p, "USD");
    }
    return { amount: amount, usd: usd, from: !!(p && p.variants.length) };
  }

  /* ---------- Links de pago ---------- */
  const DELIVERY = { none: "Sin entrega", link: "Enlace", license: "Licencias", digital: "Producto digital", physical: "Producto físico" };
  const deliveryName = function (t) { return DELIVERY[t] || DELIVERY.none; };
  function linkDelivery(l) {
    if (l.delivery === "url") return "Redirige a " + l.redirectUrl.replace(/^https:\/\//, "");
    if (l.delivery !== "product") return "Sin producto";
    const p = D.products.find(function (x) { return x.id === l.productId; });
    return p ? p.name + " · " + deliveryName(p.deliveryType) : "Producto eliminado: el link no acepta pagos";
  }

  /* Ventana con el link recién creado: detalles, dirección y botón para copiar. */
  const share = $("[data-share]");
  let shareUrl = "";
  function openShare(l) {
    shareUrl = D.linkUrl(l.slug);
    const v = linkPrices(l);
    const amount = v.amount == null ? "Lo define el cliente" : (v.from ? "Desde " : "") + (l.choice ? money(v.amount, "PYG") + " · " + money(v.usd, "USD") : money(v.amount, l.currency));
    const rows = [["Concepto", l.title], ["Monto", amount], ["Cobra con", l.choice ? "Transferencia o Binance" : l.methods[0] === "binance" ? "Binance" : "Transferencia"], ["Entrega", linkDelivery(l)]];
    if (multi()) rows.unshift(["Comercio", storeName(l.storeId)]);
    if (l.limit) rows.push(["Límite", l.limit + (l.limit === 1 ? " pago" : " pagos")]);
    if (l.expires) rows.push(["Vence", dateShort(l.expires + "T12:00:00")]);
    $("[data-share-list]", share).innerHTML = rows.map(function (r) { return "<dt>" + r[0] + "</dt><dd>" + esc(r[1]) + "</dd>"; }).join("");
    $("[data-share-url]", share).textContent = shareUrl;
    share.hidden = false;
    $("[data-share-copy]", share).focus();
  }
  $$("[data-share-close]").forEach(function (b) { b.addEventListener("click", function () { share.hidden = true; }); });
  $("[data-share-copy]", share).addEventListener("click", function () { copy(shareUrl, "Link"); });

  views.links = function (params) {
    const open = params.get("nuevo") === "1";
    view.innerHTML =
      '<div class="page-head"><div><h1>Links de pago</h1><p>Compartilos por WhatsApp, redes o correo. Cada pago crea una orden y se verifica solo.</p></div>' +
      '<div class="page-actions"><button class="btn btn-primary btn-sm" type="button" data-toggle-create aria-expanded="' + open + '">' + ICON.plus + "Crear link</button></div></div>" +
      '<section class="sheet" data-create' + (open ? "" : " hidden") + '><div class="link-create"><form novalidate data-link-form>' +
      '<div class="form-grid">' +
      (multi() ? field({ name: "store", label: "Comercio", type: "select", full: true, rules: "required", value: activeId() || "main", options: storeOptions() }) : "") +
      field({ name: "title", label: "Concepto", rules: "required", full: true, placeholder: "Ej.: Parlante Ñandutí · color arena" }) +
      '<div class="field" data-amount-kind><span class="label">Monto</span><div class="seg" role="group" aria-label="Tipo de monto"><button type="button" data-amount-mode="fixed" aria-pressed="true">Fijo</button><button type="button" data-amount-mode="open" aria-pressed="false">Lo define el cliente</button></div></div>' +
      '<div class="field" data-amount-field><label for="f-lamount">Importe</label><div class="input-group"><select class="select addon-select" name="currency" aria-label="Moneda"><option value="PYG">Gs.</option><option value="USD">US$</option></select><input class="input" id="f-lamount" name="amount" inputmode="decimal" data-rules="required positive" placeholder="0"></div><span class="err" role="alert"></span></div>' +
      '<div class="field full"><span class="label">Cobrar con</span><div class="seg" role="group" aria-label="Método de pago">' +
      '<button type="button" data-pay-mode="transfer" aria-pressed="true"' + (D.merchant.acceptsTransfer ? "" : " disabled") + '>Transferencia</button>' +
      '<button type="button" data-pay-mode="binance" aria-pressed="false"' + (D.merchant.acceptsBinance ? "" : " disabled") + '>Binance</button>' +
      '<button type="button" data-pay-mode="choice" aria-pressed="false"' + (D.merchant.acceptsTransfer && D.merchant.acceptsBinance ? "" : " disabled") + '>Ambos</button></div>' +
      '<p class="hint" data-pay-hint style="margin:6px 0 0;font-size:12.5px;color:var(--ink-3)"></p></div>' +
      '<div class="field" data-usd-field hidden><label for="f-lusd">Importe en US$ (Binance Pay)</label><div class="input-group"><span class="addon">US$</span><input class="input" id="f-lusd" name="amountUsd" inputmode="decimal" placeholder="0,00"></div><span class="err" role="alert"></span></div>' +
      field({ name: "delivery", label: "Qué entrega al pagar", type: "select", full: true, value: "none", options: [["none", "Sin producto (solo cobra)"], ["product", "Elegir de mis productos"], ["url", "Enlace"]] }) +
      '<div class="field full" data-delivery-product hidden><label for="f-productId">Producto</label><select class="select" id="f-productId" name="productId"><option value="">Elegí un producto</option>' +
      (multi() ? "" : D.products.filter(function (p) { return p.active; }).map(productOption).join("")) + "</select>" +
      (D.products.some(function (p) { return p.active; }) ? "" : '<span class="hint">No tenés productos a la venta. <a href="#/productos">Cargá el primero</a>.</span>') + '<span class="hint" data-product-price></span><span class="err" role="alert"></span></div>' +
      '<div class="field full" data-delivery-url hidden><label for="f-redirectUrl">Enlace de destino</label><input class="input" id="f-redirectUrl" name="redirectUrl" type="url" placeholder="https://" autocomplete="off"><span class="hint">Tu cliente va a esta dirección cuando su pago queda verificado.</span><span class="err" role="alert"></span></div>' +
      field({ name: "slug", label: "Dirección del link", rules: "required slug", full: true, addon: esc(D.payBase), attrs: ' autocomplete="off"' }) +
      field({ name: "limit", label: "Límite de pagos", rules: "integer", hint: "Opcional", attrs: ' inputmode="numeric"' }) +
      field({ name: "expires", label: "Vence el", type: "date", hint: "Opcional", attrs: ' min="' + NOWL.toISOString().slice(0, 10) + '"' }) +
      '</div><div style="display:flex;justify-content:flex-end;gap:10px;margin-top:20px"><button class="btn btn-ghost btn-sm" type="button" data-cancel-create>Cancelar</button><button class="btn btn-primary btn-sm" type="submit">Crear link</button></div></form>' +
      '<aside class="link-preview" aria-label="Así lo verá tu cliente"><div class="pay-card"><div class="pc-merchant"><span data-pv-initial>' + esc(D.merchant.initial) + "</span><b data-pv-store>" + esc(D.merchant.tradeName) + '</b></div><h3 data-pv-title>Concepto del pago</h3><div class="pc-amount" data-pv-amount>Gs. 0</div>' +
      '<div class="pc-methods" data-pv-methods></div><div class="pc-foot"><img src="../assets/img/logo-mark.svg" alt="">Verificado por Paynext</div></div></aside></div></section>' +

      '<section class="sheet"><div class="table-scroll"><table class="table stack"><thead><tr><th>Link</th><th class="r">Monto</th><th>Métodos</th><th>Pagos</th><th>Vence</th><th>Activo</th><th></th></tr></thead><tbody data-link-rows></tbody></table></div></section>';

    drawLinks();
    const form = $("[data-link-form]"), createBox = $("[data-create]"), toggle = $("[data-toggle-create]");
    let mode = "fixed", slugTouched = false, pay = D.merchant.acceptsTransfer ? "transfer" : "binance";
    const HINTS = { transfer: "El cliente transfiere en guaraníes a tu cuenta de Solar Banco.", binance: "El cliente paga en dólares (USDT) a tu Pay ID.", choice: "El cliente elige cómo pagar. Cargá el importe en las dos monedas." };
    const chosen = function () {
      return form.elements.delivery.value === "product" ? D.products.find(function (x) { return x.id === form.elements.productId.value; }) || null : null;
    };
    // Con variantes solo se puede cobrar en las monedas que tengan precio cargado en el producto.
    const canPay = function (m, p) {
      const own = function (cur) { return !p || !p.variants.length || productPrice(p, cur) != null; };
      if (m === "transfer") return D.merchant.acceptsTransfer && own("PYG");
      if (m === "binance") return D.merchant.acceptsBinance && own("USD");
      return canPay("transfer", p) && canPay("binance", p);
    };
    const show = function (field, input, on, rules) {
      field.hidden = !on;
      input.dataset.rules = on ? rules : "";
      if (!on) { input.value = ""; field.classList.remove("is-invalid", "is-valid"); }
    };
    // Solo se piden los importes que el producto elegido no trae.
    const applyPay = function () {
      const p = chosen();
      if (!canPay(pay, p)) pay = ["transfer", "binance"].filter(function (m) { return canPay(m, p); })[0] || pay;
      $$("[data-pay-mode]").forEach(function (x) {
        x.setAttribute("aria-pressed", x.dataset.payMode === pay);
        x.disabled = !canPay(x.dataset.payMode, p);
        // Los métodos sin configurar no se ofrecen.
        const m = x.dataset.payMode;
        x.hidden = m === "transfer" ? !offers("PYG") : m === "binance" ? !offers("USD") : !(offers("PYG") && offers("USD"));
      });
      if (p || pay === "choice") mode = "fixed";
      $("[data-amount-kind]").hidden = !!p;
      $$("[data-amount-mode]").forEach(function (x) { x.setAttribute("aria-pressed", x.dataset.amountMode === mode); });
      $('[data-amount-mode="open"]').disabled = pay === "choice";
      const cur = form.elements.currency;
      cur.value = pay === "binance" ? "USD" : "PYG";
      cur.disabled = true;
      const needMain = !p || productPrice(p, cur.value) == null;
      const needUsd = pay === "choice" && (!p || productPrice(p, "USD") == null);
      const amt = form.elements.amount;
      show($("[data-amount-field]"), amt, needMain, mode === "open" ? "" : "required positive");
      amt.disabled = mode === "open";
      if (mode === "open") { amt.value = ""; amt.closest(".field").classList.remove("is-invalid"); }
      show($("[data-usd-field]"), form.elements.amountUsd, needUsd, "required positive");
      $("[data-pay-hint]").textContent = pay === "choice" && !p ? HINTS.choice : pay === "choice" ? "El cliente elige cómo pagar." : HINTS[pay];
      let note = "";
      if (p && p.variants.length) note = "El cliente paga el precio de la variante que elija.";
      else if (p && !needMain) note = "Se cobra el precio del producto: " + money(p.price, p.currency) + ".";
      else if (p && pay === "choice") note = "Se cobra el precio del producto: " + money(p.price, p.currency) + ". Cargá el importe en la otra moneda.";
      else if (p) note = "El producto tiene precio en " + (p.currency === "USD" ? "dólares" : "guaraníes") + ". Cargá el importe para este método.";
      $("[data-product-price]").textContent = note;
      preview();
    };
    const applyDelivery = function () {
      const d = form.elements.delivery.value;
      show($("[data-delivery-product]"), form.elements.productId, d === "product", "required");
      show($("[data-delivery-url]"), form.elements.redirectUrl, d === "url", "https");
      applyPay();
    };
    const amounts = function () {
      const p = chosen(), cur = form.elements.currency.value;
      const own = function (c) { return p ? productPrice(p, c) : null; };
      const main = own(cur), usd = own("USD");
      return {
        amount: mode === "open" ? null : main != null ? main : Number(String(form.elements.amount.value).replace(/\./g, "").replace(",", ".")),
        usd: pay !== "choice" ? null : usd != null ? usd : Number(String(form.elements.amountUsd.value).replace(",", "."))
      };
    };
    const setOpen = function (v) { createBox.hidden = !v; toggle.setAttribute("aria-expanded", v); if (v) form.elements.title.focus(); };
    toggle.addEventListener("click", function () { setOpen(createBox.hidden); });
    $("[data-cancel-create]").addEventListener("click", function () { form.reset(); if (multi()) applyStore(); applyDelivery(); setOpen(false); history.replaceState(null, "", "#/links"); });
    $$("[data-pay-mode]").forEach(function (b) { b.addEventListener("click", function () { pay = b.dataset.payMode; applyPay(); }); });
    $$("[data-amount-mode]").forEach(function (b) {
      b.addEventListener("click", function () {
        mode = b.dataset.amountMode;
        applyPay();
      });
    });
    // Cada comercio ofrece sus propios productos.
    const applyStore = function () {
      const picked = form.elements.store.value, id = storeValue(picked), name = storeName(id);
      const list = picked ? D.products.filter(function (p) { return p.active && p.storeId === id; }) : [];
      form.elements.productId.innerHTML = '<option value="">' + (!picked ? "Elegí primero el comercio" : list.length ? "Elegí un producto" : "Este comercio no tiene productos a la venta") + "</option>" + list.map(productOption).join("");
      $("[data-pv-store]").textContent = name;
      $("[data-pv-initial]").textContent = (name.trim().charAt(0) || "P").toUpperCase();
      applyPay();
    };
    if (multi()) form.elements.store.addEventListener("change", applyStore);
    const slugify = function (s) { return s.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 40); };
    form.elements.title.addEventListener("input", function () { if (!slugTouched) form.elements.slug.value = slugify(form.elements.title.value); preview(); });
    form.elements.slug.addEventListener("input", function () { slugTouched = true; });
    form.addEventListener("input", preview);
    form.addEventListener("change", preview);
    function preview() {
      $("[data-pv-title]").textContent = form.elements.title.value.trim() || "Concepto del pago";
      const cur = form.elements.currency.value;
      const v = amounts(), n = function (x) { return x > 0 ? x : 0; };
      const p = chosen(), from = p && p.variants.length ? "Desde " : "";
      $("[data-pv-amount]").textContent = mode === "open" ? "Monto a elección" : from + (pay === "choice" ? money(n(v.amount), "PYG") + " · " + money(n(v.usd), "USD") : money(n(v.amount), cur));
      const ms = pay === "choice" ? ["transfer", "binance"] : [pay];
      $("[data-pv-methods]").innerHTML = ms.map(function (m) { return "<div>" + methodTag(m) + "</div>"; }).join("") || '<div class="muted">Elegí un método</div>';
    }
    form.elements.delivery.addEventListener("change", applyDelivery);
    // Al elegir un producto se completa el concepto; el precio sale del producto.
    form.elements.productId.addEventListener("change", function () {
      const p = chosen();
      if (p) {
        form.elements.title.value = p.name;
        if (!slugTouched) form.elements.slug.value = slugify(p.name);
      }
      applyPay();
    });
    applyDelivery();
    if (multi()) applyStore();
    const dupSlug = function () {
      const f = form.elements.slug.closest(".field");
      f.classList.add("is-invalid"); f.querySelector(".err").textContent = "Ya tenés un link con esa dirección.";
      form.elements.slug.focus();
    };
    bindForm(form, async function (fd) {
      const slug = fd.get("slug");
      if (D.links.some(function (l) { return l.slug === slug; })) { dupSlug(); return; }
      const p = chosen();
      if (p && (!canPay(pay, p) || p.variants.some(function (v) { return v.price == null && v.price_usd == null; }))) {
        const box = form.elements.productId.closest(".field");
        box.classList.add("is-invalid"); box.querySelector(".err").textContent = "Editá el producto y cargá el precio de cada variante.";
        return;
      }
      const v = amounts();
      const link = {
        storeId: storeValue(fd.get("store")),
        title: fd.get("title").trim(), slug: slug,
        amount: v.amount, amountUsd: v.usd, choice: pay === "choice",
        currency: pay === "binance" ? "USD" : "PYG", methods: pay === "choice" ? ["transfer", "binance"] : [pay],
        limit: fd.get("limit") ? Number(fd.get("limit")) : null, expires: fd.get("expires") || null,
        delivery: fd.get("delivery"), productId: fd.get("productId") || null, redirectUrl: String(fd.get("redirectUrl") || "").trim()
      };
      const r = await submitting(form, function () { return window.PN_API.addLink(link); }, null, { "23505": "Ya tenés un link con esa dirección." });
      if (!r.ok) return;
      D.links.unshift(r.value);
      const elsewhere = multi() && r.value.storeId !== activeId();
      form.reset(); slugTouched = false; if (multi()) applyStore(); applyDelivery(); setOpen(false); history.replaceState(null, "", "#/links");
      // El link nuevo se muestra en su comercio.
      if (elsewhere) { setStore(r.value.storeId); route(); } else drawLinks();
      openShare(r.value);
    });
  };
  function productOption(p) { return '<option value="' + esc(p.id) + '">' + esc(p.name + " · " + productLabel(p) + " · " + deliveryName(p.deliveryType)) + "</option>"; }
  function amountCell(l) {
    const v = linkPrices(l);
    if (v.amount == null) return '<span class="muted" style="font-weight:400">A elección</span>';
    const from = v.from ? '<span class="muted" style="font-weight:400;font-size:12.5px">Desde </span>' : "";
    return from + (l.choice ? moneyHTML(v.amount, "PYG") + '<br><span class="muted" style="font-weight:400;font-size:12.5px">' + money(v.usd, "USD") + "</span>" : moneyHTML(v.amount, l.currency));
  }
  function drawLinks() {
    $("[data-link-rows]").innerHTML = inStore(D.links).length ? inStore(D.links).map(function (l) {
      const url = D.linkUrl(l.slug).replace(/^https?:\/\//, "");
      const expired = l.expires && new Date(l.expires + "T23:59:59-03:00") < NOW;
      const full = l.limit && l.uses >= l.limit;
      const usage = l.limit ? '<div class="usage"><span class="num">' + l.uses + " / " + l.limit + '</span><span class="usage-bar"><span style="width:' + Math.min(100, l.uses / l.limit * 100) + '%"></span></span></div>' : '<span class="num">' + l.uses + "</span>";
      return '<tr><td data-m="full"><div class="cell-2"><strong>' + esc(l.title) + '</strong>' + (l.delivery !== "none" ? "<small>" + esc(linkDelivery(l)) + "</small>" : "") + '<span class="link-url">' + esc(url) +
        '<button class="copy-btn" type="button" data-copy="' + esc(D.linkUrl(l.slug)) + '" aria-label="Copiar link">' + ICON.copy + "</button></span></div></td>" +
        '<td class="amount">' + amountCell(l) + "</td>" +
        '<td data-m="hide">' + l.methods.map(function (m) { return m === "binance" ? '<span class="method binance">Binance</span>' : '<span class="method">Transf.</span>'; }).join(" &nbsp;") + "</td>" +
        '<td data-m="end">' + usage + '</td><td data-m="hide">' + (l.expires ? (expired ? '<span class="status st-off">Venció ' + dateShort(l.expires) + "</span>" : dateLong(l.expires)) : '<span class="muted">Sin vencimiento</span>') + "</td>" +
        '<td data-m="end">' + (full ? '<span class="status st-off">Completo</span>' : '<label class="switch"><input type="checkbox" data-toggle-link="' + l.id + '"' + (l.active && !expired ? " checked" : "") + (expired ? " disabled" : "") + ' aria-label="Link activo"><span></span></label>') + '</td><td data-m="end"><button class="btn-text danger" type="button" data-del-link="' + l.id + '">Eliminar</button></td></tr>';
    }).join("") : '<tr><td colspan="7"><div class="empty-block"><strong>Todavía no creaste links de pago</strong><p>Un link te permite cobrar sin programar nada: lo compartís y cada pago se verifica solo.</p><button class="btn btn-primary btn-sm" type="button" data-empty-create>Crear link</button></div></td></tr>';
    const ec = $("[data-empty-create]");
    if (ec) ec.addEventListener("click", function () { $("[data-toggle-create]").click(); });
    $$("[data-copy]", view).forEach(function (b) { b.addEventListener("click", function () { copy(b.dataset.copy, "Link"); }); });
    $$("[data-del-link]").forEach(function (b) {
      b.addEventListener("click", function () {
        const l = D.links.find(function (x) { return x.id === b.dataset.delLink; });
        confirmAction("Eliminar link", "«" + l.title + "» se elimina para siempre y su dirección deja de funcionar. Las órdenes ya creadas se conservan. Si solo querés pausarlo, desactivalo.", "Eliminar", async function () {
          const r = await attempt(function () { return window.PN_API.deleteLink(l.id); }, "Link eliminado");
          if (r.ok) { D.links = D.links.filter(function (x) { return x !== l; }); drawLinks(); }
        });
      });
    });
    $$("[data-toggle-link]").forEach(function (i) {
      i.addEventListener("change", async function () {
        const l = D.links.find(function (x) { return x.id === i.dataset.toggleLink; });
        const r = await attempt(function () { return window.PN_API.toggleLink(l.id, i.checked); }, i.checked ? "Link activado" : "Link desactivado");
        if (r.ok) l.active = i.checked; else i.checked = l.active;
      });
    });
  }

  /* ---------- Movimientos ---------- */
  views.movimientos = function () {
    view.innerHTML =
      '<div class="page-head"><div><h1>Movimientos</h1><p>Pagos verificados que ingresaron a tus cuentas y la comisión de cada verificación.</p></div>' +
      '<div class="page-actions"><button class="btn btn-ghost btn-sm" type="button" data-export>' + ICON.download + "Exportar CSV</button></div></div>" +
      '<section class="sheet ledger-sheet"><dl class="ledger-sum" data-sum></dl>' +
      '<div class="toolbar"><div class="field-inline">' + ICON.search + '<label class="sr-only" for="m-q">Buscar</label><input id="m-q" type="search" placeholder="Orden, cliente o referencia" data-m-q></div>' +
      '<div class="field-inline"><label class="sr-only" for="m-m">Método</label><select id="m-m" data-m-m><option value="">Todos los métodos</option><option value="transfer">Transferencia</option><option value="binance">Binance Pay</option></select></div>' +
      '<div class="field-inline"><label class="sr-only" for="m-c">Moneda</label><select id="m-c" data-m-c><option value="">Gs. y US$</option><option value="PYG">Solo Gs.</option><option value="USD">Solo US$</option></select></div></div>' +
      '<div class="table-scroll"><table class="table stack"><thead><tr><th>Hora</th><th>Concepto</th><th>Destino</th><th>Referencia</th><th class="r">Monto</th><th class="r">Comisión</th></tr></thead><tbody data-m-rows></tbody></table></div>' +
      '<div class="table-foot" data-m-foot></div></section>';
    let rows = [];
    const anyVerified = viewOrders().some(function (o) { return o.status === "verified" || o.debtAmount != null; });
    const dest = function (o) {
      if (o.method === "binance") return src().channels.binance ? "Binance Pay · " + src().channels.binance.payId.slice(-4) : "Binance Pay";
      const acc = src().channels.bank.find(function (a) { return a.currency === o.currency; }) || src().channels.bank[0];
      return acc ? acc.bank + " " + maskNumber(acc.number) : "Cuenta bancaria";
    };
    const draw = function () {
      const q = $("[data-m-q]").value.trim().toLowerCase(), m = $("[data-m-m]").value, c = $("[data-m-c]").value;
      rows = viewOrders().filter(function (o) {
        // Un cobro de deuda sale como orden rechazada, pero el dinero sí entró.
        if (o.status !== "verified" && o.debtAmount == null) return false;
        if (m && o.method !== m) return false;
        if (c && o.currency !== c) return false;
        if (q && (o.id + " " + o.customer + " " + o.reference).toLowerCase().indexOf(q) < 0) return false;
        return true;
      });
      const tot = { PYG: 0, USD: 0, fPYG: 0, fUSD: 0 };
      rows.forEach(function (o) { tot[o.currency] += o.amount; tot["f" + o.currency] += o.fee || 0; });
      $("[data-sum]").innerHTML =
        "<div><dt>Recibido en guaraníes</dt><dd>" + moneyHTML(tot.PYG, "PYG") + "</dd></div>" +
        "<div><dt>Recibido en dólares</dt><dd>" + moneyHTML(tot.USD, "USD") + "</dd></div>" +
        "<div><dt>Comisiones por verificación</dt><dd>" + moneyHTML(tot.fPYG, "PYG") + ' <small style="margin-left:6px">+ US$</small>' + num(tot.fUSD, "USD") + "</dd></div>";
      let lastDay = "", html = "";
      rows.forEach(function (o) {
        const day = dayLabel(o.createdAt);
        if (day !== lastDay) { html += '<tr class="day-row"><td colspan="6">' + day + "</td></tr>"; lastDay = day; }
        html += '<tr class="is-link" data-open-order="' + o.id + '" tabindex="0"><td class="num" data-m="hide">' + time(o.createdAt) + "</td>" +
          '<td><div class="cell-2"><strong>' + esc(o.customer || o.id) + "</strong><small>" + o.id + (o.debtAmount != null ? " · Cobro de deuda" : o.product ? " · " + esc(o.product) : "") + "</small></div></td>" +
          '<td data-m="hide">' + methodTag(o.method) + '<div class="muted" style="font-size:12.5px">' + esc(dest(o)) + "</div></td>" +
          '<td data-m="hide"><span class="code-pill">' + esc(o.reference || "—") + "</span></td>" +
          '<td class="amount credit" data-m="end">+' + moneyHTML(o.amount, o.currency) + "</td>" +
          '<td class="r num debit" data-m="hide">' + (o.fee == null ? "—" : "−" + money(o.fee, o.currency)) + "</td></tr>";
      });
      $("[data-m-rows]").innerHTML = html || (anyVerified
        ? '<tr><td colspan="6"><div class="empty"><strong>Sin movimientos</strong>No hay pagos verificados con esos filtros.</div></td></tr>'
        : '<tr><td colspan="6"><div class="empty-block"><strong>Todavía no hay movimientos</strong><p>Cuando se verifique el primer pago, aparece acá con su monto, referencia y destino.</p></div></td></tr>');
      $("[data-m-foot]").innerHTML = "<span>" + rows.length + (rows.length === 1 ? " movimiento" : " movimientos") + "</span><span>El dinero llega directo a " + (other ? "las cuentas del comercio" : "tus cuentas") + ". Paynext no retiene fondos.</span>";
    };
    ["[data-m-q]", "[data-m-m]", "[data-m-c]"].forEach(function (s) { $(s).addEventListener(s === "[data-m-q]" ? "input" : "change", draw); });
    $("[data-export]").addEventListener("click", function () {
      if (!rows.length) { toast("No hay movimientos para exportar", true); return; }
      const head = ["fecha", "orden", "cliente", "producto", "metodo", "referencia", "moneda", "monto", "comision"];
      const lines = [head.join(";")].concat(rows.map(function (o) {
        return [o.createdAt, o.id, o.customer, o.product, o.method, o.reference, o.currency, o.amount, o.fee == null ? "" : o.fee].map(function (v) { return '"' + String(v).replace(/"/g, '""') + '"'; }).join(";");
      }));
      const blob = new Blob(["\ufeff" + lines.join("\n")], { type: "text/csv;charset=utf-8" });
      const a = document.createElement("a");
      a.href = URL.createObjectURL(blob); a.download = "paynext-movimientos-" + NOWL.toISOString().slice(0, 10) + ".csv";
      document.body.appendChild(a); a.click(); a.remove();
      setTimeout(function () { URL.revokeObjectURL(a.href); }, 1000);
      toast(rows.length + " movimientos exportados");
    });
    draw();
  };

  /* ---------- Deudas ---------- */
  // Un número paraguayo escrito como 0981… se guarda con el código de país, listo para wa.me.
  function waNumber(v) {
    let d = String(v || "").replace(/\D/g, "");
    if (d.indexOf("00") === 0) d = d.slice(2);
    if (d.charAt(0) === "0") d = "595" + d.slice(1);
    else if (d.length === 9 && d.charAt(0) === "9") d = "595" + d;
    return d.length >= 8 && d.length <= 15 ? d : "";
  }
  views.deudas = function () {
    const head = '<div class="page-head"><div><h1>Deudas</h1><p>' + (multi() ? "Lo que les deben a " + esc(storeName(activeId())) + ". " : "") + "Se cobra solo cuando el cliente vuelve a pagar.</p></div></div>";
    if (!D.debts) {
      view.innerHTML = head + '<section class="sheet"><div class="empty-block"><strong>No pudimos cargar las deudas</strong><p>Recargá la página en unos segundos.</p></div></section>';
      return;
    }
    const id = activeId(), commerce = id ? extras().find(function (s) { return s.id === id; }) : D.merchant;
    const mine = function () { return inStore(D.debts); };
    const usd = D.merchant.acceptsBinance;
    let editing = null;
    view.innerHTML = head +
      '<section class="sheet"><div class="sheet-head"><h2>Cómo funciona</h2></div><ol class="debt-rules">' +
      "<li><strong>Anotás la deuda</strong> con el correo que el cliente usa para comprar.</li>" +
      "<li><strong>Si paga menos que la deuda</strong>, la orden se aprueba como siempre y la deuda sigue pendiente.</li>" +
      "<li><strong>Si paga lo mismo o más</strong>, ese dinero cubre la deuda. No entregues el pedido: tu tienda recibe el pago como rechazado.</li>" +
      "<li><strong>Recién con el pago verificado</strong> el cliente ve cuánto debía y tu WhatsApp. Si pagó de más, le devolvés la diferencia.</li>" +
      "</ol></section>" +

      '<section class="sheet"><div class="sheet-head"><h2>WhatsApp para el cliente</h2></div><form novalidate data-wa-form><div class="sheet-body"><div class="form-grid">' +
      field({ name: "whatsapp", label: "Número", type: "tel", value: commerce.whatsapp ? "+" + commerce.whatsapp : "", full: true, placeholder: "0981 123 456", attrs: ' inputmode="tel" autocomplete="off"', hint: "Es el contacto que ve el cliente con deuda." }) +
      '</div></div><div class="form-actions"><button class="btn btn-primary btn-sm" type="submit">Guardar número</button></div></form></section>' +

      '<section class="sheet" data-debt-sheet><div class="sheet-head"><h2 data-debt-title>Anotar una deuda</h2></div><form novalidate data-debt-form><div class="sheet-body"><div class="form-grid">' +
      field({ name: "email", label: "Correo del cliente", type: "email", rules: "required email", full: true, attrs: ' autocomplete="off" autocapitalize="off"' }) +
      field({ name: "amount", label: "Cuánto debe", rules: "required integer positive", addon: "Gs.", attrs: ' inputmode="numeric"' }) +
      (usd ? field({ name: "amountUsd", label: "Monto en US$", rules: "positive", addon: "US$", attrs: ' inputmode="decimal"', hint: "Opcional. Sin esto, los pagos por Binance Pay se aprueban normal." }) : "") +
      field({ name: "note", label: "Nota interna", full: true, attrs: ' maxlength="200" autocomplete="off"', hint: "Opcional. El cliente no la ve." }) +
      '</div></div><div class="form-actions"><button class="btn btn-ghost btn-sm" type="button" data-debt-cancel hidden>Cancelar</button><button class="btn btn-primary btn-sm" type="submit" data-debt-save>Anotar deuda</button></div></form></section>' +

      '<section class="sheet"><div class="table-scroll"><table class="table stack"><thead><tr><th>Cliente</th><th class="r">Deuda</th><th>Estado</th><th></th></tr></thead><tbody data-debt-rows></tbody></table></div></section>';

    const form = $("[data-debt-form]"), el = form.elements;
    const reset = function () {
      editing = null; form.reset(); el.email.readOnly = false;
      $$(".field", form).forEach(function (f) { f.classList.remove("is-invalid", "is-valid"); });
      $("[data-debt-title]").textContent = "Anotar una deuda"; $("[data-debt-save]").textContent = "Anotar deuda"; $("[data-debt-cancel]").hidden = true;
    };
    const draw = function () {
      const list = mine().slice().sort(function (a, b) { return (a.paidAt ? 1 : 0) - (b.paidAt ? 1 : 0); });
      $("[data-debt-rows]").innerHTML = list.length ? list.map(function (d) {
        const extra = d.paidAt && d.paidCurrency && d.paidAmount != null ? d.paidAmount - (d.paidCurrency === "USD" ? d.amountUsd : d.amount) : 0;
        return '<tr><td><div class="cell-2"><strong>' + esc(d.email) + "</strong><small>" + esc(d.note || "Anotada el " + dateShort(d.createdAt)) + "</small></div></td>" +
          '<td class="amount" data-m="end">' + moneyHTML(d.amount, "PYG") + (d.amountUsd ? '<div class="muted" style="font-size:12.5px">' + money(d.amountUsd, "USD") + "</div>" : "") + "</td>" +
          "<td>" + (d.paidAt ? '<span class="status st-ok">Cobrada</span><div class="muted" style="font-size:12.5px;margin-top:3px">' + (d.orderId ? '<button class="btn-text" type="button" data-open-order="' + d.orderId + '">' + d.orderId + "</button> · " : "") + dateShort(d.paidAt) + (extra > 0 ? "<br>Pagó " + money(extra, d.paidCurrency) + " de más" : "") + "</div>" : '<span class="status st-wait">Pendiente</span>') + "</td>" +
          '<td class="r" data-m="end">' + (d.paidAt ? "" : '<button class="btn-text" type="button" data-debt-edit="' + d.id + '">Editar</button> <button class="btn-text danger" type="button" data-debt-del="' + d.id + '">Eliminar</button>') + "</td></tr>";
      }).join("") : '<tr><td colspan="4"><div class="empty"><strong>Nadie te debe</strong>Las deudas que anotes aparecen acá.</div></td></tr>';
      $$("[data-debt-edit]").forEach(function (b) {
        b.addEventListener("click", function () {
          const d = D.debts.find(function (x) { return x.id === b.dataset.debtEdit; });
          reset(); editing = d;
          el.email.value = d.email; el.email.readOnly = true; el.amount.value = d.amount; el.note.value = d.note;
          if (el.amountUsd) el.amountUsd.value = d.amountUsd == null ? "" : String(d.amountUsd).replace(".", ",");
          $("[data-debt-title]").textContent = "Editar deuda"; $("[data-debt-save]").textContent = "Guardar cambios"; $("[data-debt-cancel]").hidden = false;
          $("[data-debt-sheet]").scrollIntoView({ behavior: "smooth", block: "start" }); el.amount.focus({ preventScroll: true });
        });
      });
      $$("[data-debt-del]").forEach(function (b) {
        b.addEventListener("click", function () {
          const d = D.debts.find(function (x) { return x.id === b.dataset.debtDel; });
          confirmAction("Eliminar deuda", d.email + " deja de figurar como deudor y sus próximos pagos se aprueban normal.", "Eliminar", async function () {
            const r = await attempt(function () { return window.PN_API.deleteDebt(d.id); }, "Deuda eliminada", { "PGRST116": "Esa deuda ya se cobró. Recargá la página." });
            if (!r.ok) return;
            D.debts = D.debts.filter(function (x) { return x.id !== d.id; });
            if (editing === d) reset();
            draw();
          });
        });
      });
    };
    $("[data-debt-cancel]").addEventListener("click", reset);
    const waForm = $("[data-wa-form]");
    bindForm(waForm, async function (fd) {
      const phone = waNumber(fd.get("whatsapp"));
      if (!phone) { toast("Ingresá el número completo, por ejemplo 0981 123 456", true); return; }
      const r = await submitting(waForm, function () { return window.PN_API.saveWhatsapp(id, phone); }, "Número guardado");
      if (!r.ok) return;
      commerce.whatsapp = phone; waForm.elements.whatsapp.value = "+" + phone;
    });
    bindForm(form, async function (fd) {
      if (!commerce.whatsapp) { toast("Primero guardá tu número de WhatsApp", true); waForm.elements.whatsapp.focus(); return; }
      const usdText = String(fd.get("amountUsd") || "").replace(",", ".").trim();
      const draft = { storeId: id, email: fd.get("email").trim().toLowerCase(), amount: Number(fd.get("amount")), amountUsd: usdText ? Number(usdText) : (usd ? null : editing ? editing.amountUsd : null), note: fd.get("note").trim() };
      const old = editing;
      const r = await submitting(form, function () { return old ? window.PN_API.saveDebt(old.id, draft) : window.PN_API.addDebt(draft); }, old ? "Deuda actualizada" : "Deuda anotada",
        { "23505": "Ese correo ya tiene una deuda pendiente. Editala desde la lista.", "PGRST116": "Esa deuda ya se cobró. Recargá la página." });
      if (!r.ok) return;
      if (old) D.debts = D.debts.map(function (x) { return x.id === old.id ? r.value : x; }); else D.debts.unshift(r.value);
      reset(); draw();
    });
    draw();
  };

  /* ---------- Órdenes ---------- */
  let orderTab = "all", orderPage = 0;
  views.ordenes = function (params) {
    const q0 = params.get("q") || "";
    const tabs = [["all", "Todas"], ["pending", "Esperando pago"], ["review", "En revisión"], ["verified", "Verificadas"], ["rejected", "Rechazadas"], ["expired", "Vencidas"]];
    view.innerHTML =
      '<div class="page-head"><div><h1>Órdenes</h1><p>Cada orden se cierra sola cuando el pago coincide en monto y referencia.</p></div></div>' +
      '<section class="sheet"><div class="tabs" role="tablist" aria-label="Estado de la orden">' +
      tabs.map(function (t) {
        const c = t[0] === "all" ? viewOrders().length : viewOrders().filter(function (o) { return o.status === t[0]; }).length;
        return '<button role="tab" type="button" data-tab="' + t[0] + '" aria-selected="' + (orderTab === t[0]) + '">' + t[1] + '<span class="count">' + c + "</span></button>";
      }).join("") + "</div>" +
      '<div class="toolbar"><div class="field-inline">' + ICON.search + '<label class="sr-only" for="o-q">Buscar orden</label><input id="o-q" type="search" placeholder="Orden, cliente o referencia" value="' + esc(q0) + '" data-o-q></div>' +
      '<div class="field-inline"><label class="sr-only" for="o-m">Método</label><select id="o-m" data-o-m><option value="">Todos los métodos</option><option value="transfer">Transferencia</option><option value="binance">Binance Pay</option></select></div></div>' +
      '<div class="table-scroll"><table class="table stack"><thead><tr><th>Orden</th><th>Cliente</th><th>Producto</th><th>Método</th><th class="r">Monto</th><th>Estado</th></tr></thead><tbody data-o-rows></tbody></table></div>' +
      '<div class="table-foot"><span data-o-count></span><div class="pager"><button class="btn btn-ghost btn-xs" type="button" data-prev>Anterior</button><button class="btn btn-ghost btn-xs" type="button" data-next>Siguiente</button></div></div></section>';
    const PER = 12;
    const draw = function () {
      const q = $("[data-o-q]").value.trim().toLowerCase(), m = $("[data-o-m]").value;
      const list = viewOrders().filter(function (o) {
        if (orderTab !== "all" && o.status !== orderTab) return false;
        if (m && o.method !== m) return false;
        if (q && (o.id + " " + o.customer + " " + o.reference + " " + (o.merchantRef || "") + " " + o.email).toLowerCase().indexOf(q) < 0) return false;
        return true;
      });
      const pages = Math.max(1, Math.ceil(list.length / PER));
      orderPage = Math.min(orderPage, pages - 1);
      const slice = list.slice(orderPage * PER, orderPage * PER + PER);
      $("[data-o-rows]").innerHTML = slice.length ? slice.map(function (o) {
        return '<tr class="is-link" data-open-order="' + o.id + '" tabindex="0"><td><div class="cell-2"><strong>' + o.id + "</strong><small>" + whenShort(o.createdAt) + "</small>" + (other && srcMulti() ? "<small>" + esc(srcStoreName(o.storeId)) + "</small>" : "") + "</div></td>" +
          '<td data-m="hide"><div class="cell-2"><span>' + esc(o.customer) + "</span><small>" + esc(o.email) + "</small></div></td>" +
          '<td data-m="hide">' + esc(o.product) + (o.qty > 1 ? ' <span class="muted">× ' + o.qty + "</span>" : "") + "</td>" +
          '<td data-m="hide">' + methodTag(o.method) + (o.reference ? '<div class="muted" style="font-size:12.5px;margin-top:3px">' + (o.method === "binance" ? "Order ID " : "Op. ") + '<span class="code-pill">' + esc(o.reference) + "</span></div>" : "") + '</td><td class="amount" data-m="end">' + moneyHTML(o.amount, o.currency) + "</td><td>" + statusPill(o.status) + "</td></tr>";
      }).join("") : (viewOrders().length ? '<tr><td colspan="6"><div class="empty"><strong>No hay órdenes</strong>Cambiá el filtro o la búsqueda.</div></td></tr>' : '<tr><td colspan="6"><div class="empty-block"><strong>Todavía no hay órdenes</strong><p>Las órdenes que se creen desde tus links de pago o por la API se listan acá con su estado.</p>' + (other ? "" : '<a class="btn btn-primary btn-sm" href="#/links?nuevo=1">Crear un link de pago</a>') + '</div></td></tr>');
      $("[data-o-count]").textContent = list.length ? (orderPage * PER + 1) + "–" + Math.min(list.length, orderPage * PER + PER) + " de " + list.length + " órdenes" : "0 órdenes";
      $("[data-prev]").disabled = orderPage === 0;
      $("[data-next]").disabled = orderPage >= pages - 1;
    };
    $$("[data-tab]").forEach(function (b) {
      b.addEventListener("click", function () {
        orderTab = b.dataset.tab; orderPage = 0;
        $$("[data-tab]").forEach(function (x) { x.setAttribute("aria-selected", x === b); });
        draw();
      });
    });
    $("[data-o-q]").addEventListener("input", function () { orderPage = 0; draw(); });
    $("[data-o-m]").addEventListener("change", function () { orderPage = 0; draw(); });
    $("[data-prev]").addEventListener("click", function () { orderPage--; draw(); });
    $("[data-next]").addEventListener("click", function () { orderPage++; draw(); });
    draw();
  };

  function deliverySection(o) {
    const d = o.delivery, s = o.shipping;
    if (!d) return "";
    let rows = "<dt>Tipo</dt><dd>" + (d.type === "redirect" ? "Redirección a un enlace" : deliveryName(d.type)) + "</dd>";
    if (d.variant) rows += "<dt>Variante</dt><dd>" + esc(d.variant) + "</dd>";
    if (s) rows += "<dt>Recibe</dt><dd>" + esc(s.name) + '<br><span class="muted">' + esc(s.phone) + "</span></dd><dt>Dirección</dt><dd>" + esc(s.address) + ", " + esc(s.city) + "</dd>";
    if (d.license) rows += '<dt>Licencia</dt><dd><span class="code-pill" style="white-space:pre-wrap">' + esc(d.license) + "</span></dd>";
    if (d.pending) rows += "<dt>Pendiente</dt><dd>No alcanzaron las licencias disponibles. Enviale al cliente las que faltan.</dd>";
    return '<div class="drawer-section"><h3>Entrega</h3><dl class="kv">' + rows + "</dl></div>";
  }

  function openOrder(id) {
    const o = src().orders.find(function (x) { return x.id === id; });
    if (!o) return;
    const created = new Date(o.createdAt);
    let tl = '<li class="done">Orden creada' + (o.origin === "api" ? " por API" : " desde un enlace de pago") + "<small>" + whenShort(o.createdAt) + "</small></li>";
    if (o.status === "pending" && o.expiresAt) tl += "<li>Esperando el pago del cliente<small>Vence a las " + time(o.expiresAt) + "</small></li>";
    if (o.status === "pending" && !o.expiresAt) tl += "<li>Esperando el pago del cliente</li>";
    if (o.status === "expired") tl += '<li class="fail">Orden vencida sin pago' + (o.expiresAt ? "<small>" + whenShort(o.expiresAt) + "</small>" : "") + "</li>";
    if (o.detectedAt) tl += '<li class="done">' + (o.method === "binance" ? "Pago detectado en Binance Pay" : "Aviso de transferencia recibido" + (o.fromBank ? " de " + esc(o.fromBank) : "")) + "<small>" + whenShort(o.detectedAt) + "</small></li>";
    if (o.status === "verified") tl += '<li class="done">Pago verificado' + (o.verifiedAt ? "<small>" + whenShort(o.verifiedAt) + (o.verifySeconds ? " · " + secs(o.verifySeconds) : "") + "</small>" : "") + "</li>";
    if (o.status === "review") tl += '<li class="warn">' + esc(o.reviewReason || "El pago no coincide exactamente con la orden") + "<small>" + (other ? "Pendiente de aprobación del comercio" : "Requiere tu aprobación") + "</small></li>";
    if (o.status === "rejected") tl += '<li class="fail">' + esc(o.rejectReason || "Pago rechazado") + "</li>";

    openDrawer(o.id,
      '<div class="drawer-section"><div style="display:flex;justify-content:space-between;align-items:center;gap:12px"><div class="detail-amount">' + moneyHTML(o.amount, o.currency) + "</div>" + statusPill(o.status) + "</div>" +
      (o.product ? '<p class="muted" style="margin-top:4px">' + esc(o.product) + (o.qty > 1 ? " × " + o.qty : "") + "</p>" : "") + "</div>" +
      '<div class="drawer-section"><h3>Detalle</h3><dl class="kv">' +
      (srcMulti() ? "<dt>Comercio</dt><dd>" + esc(srcStoreName(o.storeId)) + "</dd>" : "") +
      "<dt>Cliente</dt><dd>" + esc(o.customer || "—") + (o.email ? '<br><span class="muted">' + esc(o.email) + "</span>" : "") + "</dd>" +
      "<dt>Método</dt><dd>" + methodTag(o.method) + "</dd>" +
      (o.reference ? "<dt>" + (o.method === "binance" ? "Order ID Binance" : "N.º de operación") + '</dt><dd><span class="code-pill">' + esc(o.reference) + "</span></dd>" : "") +
      (o.merchantRef ? '<dt>' + (other ? "Referencia del comercio" : "Tu referencia") + '</dt><dd><span class="code-pill">' + esc(o.merchantRef) + "</span></dd>" : "") +
      (o.fromBank ? "<dt>Banco de origen</dt><dd>" + esc(o.fromBank) + "</dd>" : "") +
      "<dt>Creada</dt><dd>" + dateLong(created) + ", " + time(created) + "</dd>" +
      (o.status === "verified" && o.fee != null ? "<dt>Comisión</dt><dd>" + money(o.fee, o.currency) + "</dd>" : "") +
      "</dl></div>" +
      deliverySection(o) +
      (o.receiptPath ? '<div class="drawer-section"><h3>Comprobante del cliente</h3><button class="btn btn-ghost btn-sm" type="button" data-receipt>Abrir comprobante</button><p class="muted" style="margin-top:8px;font-size:12.5px">Se conserva 30 días desde que se subió.</p></div>' : "") +
      '<div class="drawer-section"><h3>Historial</h3><ol class="timeline">' + tl + "</ol></div>" +
      (o.status === "review" && !other ? '<div class="form-actions"><button class="btn btn-ghost btn-sm" type="button" data-reject>Rechazar</button><button class="btn btn-primary btn-sm" type="button" data-approve>Aprobar pago</button></div>' : ""),
      function (body) {
        const approve = $("[data-approve]", body), reject = $("[data-reject]", body), rcp = $("[data-receipt]", body);
        if (rcp) rcp.addEventListener("click", async function () {
          const win = window.open("", "_blank");
          rcp.disabled = true;
          try {
            const u = await window.PN_API.receiptUrl(o.receiptPath);
            if (win) win.location.href = u; else window.location.href = u;
          } catch (e) { if (win) win.close(); toast("No pudimos abrir el comprobante. Puede haber vencido.", true); }
          rcp.disabled = false;
        });
        const decide = async function (decision, okMsg) {
          const r = await attempt(function () { return window.PN_API.resolveOrder(o.uuid, decision); }, okMsg);
          if (!r.ok) return;
          await refreshOrders(true);
          // Si el pago aprobado cubrió una deuda, la orden queda rechazada: no hay que entregar nada.
          const now = D.orders.find(function (x) { return x.uuid === o.uuid; });
          if (decision === "approve" && now && now.debtAmount != null) toast("El pago cubrió una deuda. No entregues el pedido.");
          closeDrawer(); route();
        };
        if (approve) approve.addEventListener("click", function () { approve.disabled = true; decide("approve", o.id + " aprobada"); });
        if (reject) reject.addEventListener("click", function () {
          confirmAction("Rechazar pago", "La orden " + o.id + " quedará rechazada y se notificará a tu sistema por webhook. Si el cliente ya transfirió, deberás devolverle el dinero desde tu banco.", "Rechazar pago", function () { decide("reject", o.id + " rechazada"); });
        });
      });
  }
  view.addEventListener("click", function (e) {
    const row = e.target.closest("[data-open-order]");
    if (row && !e.target.closest("a, button:not([data-open-order]), input, label")) openOrder(row.dataset.openOrder);
  });
  view.addEventListener("keydown", function (e) {
    const row = e.target.closest("tr[data-open-order]");
    if (row && (e.key === "Enter" || e.key === " ")) { e.preventDefault(); openOrder(row.dataset.openOrder); }
  });

  /* ---------- API key ---------- */
  function copyId(id) { return '<button class="copy-btn" type="button" data-copy-id="' + esc(id) + '" aria-label="Copiar ID de comercio">' + ICON.copy + "</button>"; }
  function commerceIds() {
    const id = activeId(), c = id ? extras().find(function (x) { return x.id === id; }) : D.merchant;
    if (!c.commerceId) return "";
    return '<section class="sheet"><div class="sheet-head"><h2>ID de comercio<span class="sub">commerce_id en cada petición</span></h2></div>' +
      '<div class="key-row"><div><h3>' + esc(storeName(id)) + "</h3>" + (multi() ? "<p>La clave secreta es la misma para todos tus comercios.</p>" : "") + '</div><div class="key-box"><code>' + esc(c.commerceId) + "</code>" + copyId(c.commerceId) + "</div><span></span></div></section>";
  }
  views.api = function () {
    const k = D.apiKeys;
    view.innerHTML =
      '<div class="page-head"><div><h1>API key</h1><p>Usá la clave secreta solo desde tu servidor. Nunca la incluyas en una app o en el navegador.</p></div>' +
      '<div class="page-actions"><a class="btn btn-ghost btn-sm" href="../docs/">Ver documentación</a></div></div>' +
      '<section class="sheet"><dl class="api-meta"><div><dt>Clave secreta</dt><dd>' + (k.hint ? "Activa" : "Sin generar") + "</dd></div><div><dt>Creada</dt><dd>" + (k.createdAt ? dateLong(k.createdAt) : "—") + "</dd></div><div><dt>Último uso</dt><dd>" + (k.lastUsed ? whenShort(k.lastUsed) : "Sin uso") + "</dd></div></dl></section>" +
      '<section class="sheet"><div class="sheet-head"><h2>Claves de producción</h2></div>' +
      '<div class="key-row"><div><h3>Clave pública</h3><p>Identifica tu comercio en el checkout.</p></div><div class="key-box"><code data-pk>' + esc(k.publishable) + '</code><button class="copy-btn" type="button" data-copy-key="pk" aria-label="Copiar clave pública">' + ICON.copy + "</button></div><span></span></div>" +
      '<div class="key-row"><div><h3>Clave secreta</h3><p data-sk-note></p></div><div class="key-box"><code data-sk></code><button class="copy-btn" type="button" data-copy-key="sk" aria-label="Copiar clave secreta" hidden>' + ICON.copy + '</button></div>' +
      '<button class="btn btn-ghost btn-sm" type="button" data-roll>' + ICON.refresh + '<span data-roll-label></span></button></div></section>' +
      commerceIds() +
      '<section class="sheet"><div class="sheet-head"><h2>IP permitidas</h2><span class="muted" style="font-size:13px">Si la lista está vacía se aceptan solicitudes desde cualquier IP.</span></div><ul class="ip-list" data-ips></ul>' +
      '<form class="ip-add" novalidate data-ip-form>' + field({ name: "ip", label: '<span class="sr-only">Nueva IP</span>', rules: "required ip", placeholder: "Ej.: 181.124.32.18" }).replace('<div class="field">', '<div class="field" style="flex:1">') +
      '<button class="btn btn-ghost btn-sm" type="submit" style="height:42px;align-self:flex-end">Agregar</button></form></section>';
    const drawKey = function () {
      $("[data-sk]").textContent = k.secret || k.hint || "Todavía no generaste una clave";
      $("[data-sk-note]").textContent = k.secret ? "Copiala ahora: por seguridad no vuelve a mostrarse." : k.hint ? "Crea órdenes y consulta pagos. Solo guardamos su huella." : "Generá una clave para crear órdenes desde tu servidor.";
      $("[data-copy-key='sk']").hidden = !k.secret;
      $("[data-roll-label]").textContent = k.hint ? "Regenerar" : "Generar clave";
    };
    drawKey();
    $$("[data-copy-id]", view).forEach(function (b) { b.addEventListener("click", function () { copy(b.dataset.copyId, "ID"); }); });
    $$("[data-copy-key]").forEach(function (b) { b.addEventListener("click", function () { copy(b.dataset.copyKey === "pk" ? k.publishable : k.secret, b.dataset.copyKey === "pk" ? "Clave pública" : "Clave secreta"); }); });
    const roll = async function () {
      const r = await attempt(function () { return window.PN_API.rotateKey(); });
      if (!r.ok) return;
      k.secret = r.value; k.hint = r.value.slice(0, 11) + "…" + r.value.slice(-4); k.createdAt = new Date().toISOString(); k.lastUsed = null;
      views.api(); toast("Clave secreta generada. Copiala ahora.");
    };
    $("[data-roll]").addEventListener("click", function () {
      if (!k.hint) { roll(); return; }
      confirmAction("Regenerar clave secreta", "La clave actual dejará de funcionar de inmediato. Actualizá tu servidor con la nueva clave para no interrumpir los cobros.", "Regenerar clave", roll);
    });
    const drawIps = function () {
      $("[data-ips]").innerHTML = k.allowlist.length ? k.allowlist.map(function (ip) { return "<li><span>" + esc(ip) + '</span><button class="btn-text danger" type="button" data-rm-ip="' + esc(ip) + '">Quitar</button></li>'; }).join("") : '<li class="muted" style="font-family:var(--font)">Sin restricciones de IP</li>';
      $$("[data-rm-ip]").forEach(function (b) {
        b.addEventListener("click", async function () {
          const next = k.allowlist.filter(function (x) { return x !== b.dataset.rmIp; });
          const r = await attempt(function () { return window.PN_API.allowlist(next); }, "IP quitada");
          if (r.ok) { k.allowlist = next; drawIps(); }
        });
      });
    };
    drawIps();
    bindForm($("[data-ip-form]"), async function (fd, form) {
      const ip = fd.get("ip").trim();
      if (k.allowlist.indexOf(ip) >= 0) { toast("Esa IP ya está en la lista", true); return; }
      const next = k.allowlist.concat(ip);
      const r = await submitting(form, function () { return window.PN_API.allowlist(next); }, "IP agregada");
      if (!r.ok) return;
      k.allowlist = next; form.reset(); form.querySelector(".field").classList.remove("is-valid"); drawIps();
    });
  };

  /* ---------- Webhook ---------- */
  function activeWebhook() {
    const id = activeId(), s = id && extras().find(function (x) { return x.id === id; });
    return s ? s.webhook : D.webhook;
  }
  views.webhook = function () {
    const store = activeId() && extras().find(function (s) { return s.id === activeId(); });
    const w = activeWebhook();
    const deliveries = inStore(D.deliveries);
    view.innerHTML =
      '<div class="page-head"><div><h1>Webhook</h1><p>' + (multi() ? "Avisos de las órdenes de " + esc(storeName(activeId())) + "." : "Recibí en tu servidor cada cambio de estado de tus órdenes.") + "</p></div></div>" +
      '<section class="sheet"><form novalidate data-wh-form data-group="events"><div class="sheet-body"><div class="form-grid">' +
      field({ name: "url", label: "URL de destino", type: "url", value: w.url, rules: "https", full: true, placeholder: "https://", hint: "Debe responder 2xx en menos de 10 segundos." }) +
      '<div class="field full"><label for="f-whsecret">Secreto de firma</label><div class="input-group"><input class="input has-btn mono" id="f-whsecret" readonly value=""><button class="addon-btn" type="button" data-wh-reveal>Mostrar</button><button class="addon-btn" type="button" data-wh-copy>Copiar</button></div><span class="hint">Usalo para validar el encabezado Paynext-Signature.</span></div>' +
      '<div class="field full"><span class="label">Eventos</span><div class="event-grid" style="margin-top:4px">' +
      D.webhookEvents.map(function (e) { return '<label class="check"><input type="checkbox" name="events" value="' + e.id + '"' + (w.events.indexOf(e.id) >= 0 ? " checked" : "") + "><span>" + e.label + "<code>" + e.id + "</code></span></label>"; }).join("") +
      '</div><span class="err" role="alert">Elegí al menos un evento.</span></div>' +
      '<label class="check full"><input type="checkbox" name="active"' + (w.active ? " checked" : "") + "><span>Envíos activos<small>Si lo desactivás, no enviamos eventos a tu servidor.</small></span></label>" +
      '</div></div><div class="form-actions"><button class="btn btn-primary btn-sm" type="submit">Guardar</button></div></form></section>' +
      '<section class="sheet"><div class="sheet-head"><h2>Entregas recientes</h2><span class="muted" style="font-size:13px" data-wh-rate></span></div>' +
      '<div class="table-scroll"><table class="table stack"><thead><tr><th>Evento</th><th>Orden</th><th>Fecha</th><th>Respuesta</th><th class="r">Duración</th><th class="r">Intentos</th></tr></thead><tbody data-wh-rows></tbody></table></div></section>';
    let shown = false;
    const secretInput = $("#f-whsecret");
    const mask = function () {
      secretInput.value = !w.secret ? "Se genera al guardar la URL" : shown ? w.secret : w.secret.slice(0, 6) + "•".repeat(18);
      $("[data-wh-reveal]").textContent = shown ? "Ocultar" : "Mostrar";
      $("[data-wh-reveal]").disabled = $("[data-wh-copy]").disabled = !w.secret;
    };
    mask();
    $("[data-wh-reveal]").addEventListener("click", function () { shown = !shown; mask(); });
    $("[data-wh-copy]").addEventListener("click", function () { copy(w.secret, "Secreto"); });
    const ok = deliveries.filter(function (d) { return d.code >= 200 && d.code < 300 && d.attempts === 1; }).length;
    $("[data-wh-rate]").textContent = deliveries.length ? Math.round(ok / deliveries.length * 100) + " % entregados al primer intento" : "";
    $("[data-wh-rows]").innerHTML = deliveries.length ? deliveries.map(function (d) {
      const good = d.code >= 200 && d.code < 300;
      return '<tr><td data-m="full"><span class="mono">' + esc(d.event) + '</span></td><td data-m="hide">' + esc(d.order) + "</td><td>" + whenShort(d.at) + "</td>" +
        '<td data-m="end"><span class="code-pill ' + (good ? "ok" : "bad") + '">' + (d.code || "—") + (d.code === 408 ? " Timeout" : "") + '</span></td><td class="r num" data-m="hide">' + (d.ms >= 10000 ? "10 s" : d.ms + " ms") + '</td><td class="r num" data-m="hide">' + d.attempts + "</td></tr>";
    }).join("") : '<tr><td colspan="6"><div class="empty-block"><strong>Sin entregas todavía</strong><p>Cuando una orden cambie de estado y tu webhook esté activo, cada envío queda registrado acá.</p></div></td></tr>';
    bindForm($("[data-wh-form]"), async function (fd, form) {
      const next = { url: fd.get("url").trim(), events: fd.getAll("events"), active: !!fd.get("active") };
      const r = await submitting(form, function () { return window.PN_API.webhook(next, store ? store.id : null); }, "Webhook guardado");
      if (r.ok) { Object.assign(w, r.value); mask(); }
    });
  };

  /* ---------- Notificaciones ---------- */
  views.notificaciones = function () {
    const TYPES = [
      ["payment_verified", "Pago verificado", "Cada vez que una orden se cierra como pagada."],
      ["payment_review", "Pago en revisión", "Cuando un pago no coincide del todo y necesita tu decisión."],
      ["payment_rejected", "Pago rechazado", "Cuando un pago en revisión se rechaza."],
      ["account_approved", "Cuenta activada", "Cuando se aprueba tu cuenta para empezar a cobrar."],
      ["plan_status", "Tu plan", "Cuando se recibe el pago del plan, cuando está por vencer y cuando vence."]
    ];
    const ADMIN_TYPES = [
      ["admin_new_merchant", "Nuevo registro", "Cada vez que alguien crea una cuenta en Paynext."],
      ["admin_activation_request", "Solicitud de activación", "Cuando un comercio carga sus credenciales y elige plan. Se activa solo al pagar."],
      ["admin_plan_paid", "Plan pagado", "Cada vez que un comercio paga o renueva su plan."],
      ["admin_plan_expiry", "Planes vencidos", "Cuando un comercio queda en pausa y cuando pasan 3 días sin renovar."]
    ];
    const bot = (window.PN_CONFIG && window.PN_CONFIG.telegramBot) || "";
    view.innerHTML = '<div class="page-head"><div><h1>Notificaciones</h1><p>Recibí los avisos de tu cuenta en un chat de Telegram.</p></div></div>' +
      '<div data-notif-body><section class="sheet"><div class="sheet-body"><p class="muted">Cargando…</p></div></section></div>';
    const draw = function (cur) {
      const chosen = cur ? cur.types : [];
      const connected = cur && cur.chat && cur.verified;
      const group = function (title, list) {
        return '<section class="sheet"><div class="sheet-head"><h2>' + title + '</h2></div><div class="sheet-body"><div class="notif-list">' + list.map(function (t) {
          return '<label class="notif-row"><span><strong>' + t[1] + "</strong><small>" + t[2] + '</small></span><span class="switch"><input type="checkbox" name="types" value="' + t[0] + '"' + (chosen.indexOf(t[0]) >= 0 ? " checked" : "") + ' aria-label="' + t[1] + '"><span></span></span></label>';
        }).join("") + "</div></div></section>";
      };
      $("[data-notif-body]").innerHTML = '<form novalidate data-notif-form>' +
        '<section class="sheet"><div class="sheet-head"><h2>Conectar Telegram</h2>' +
        (cur && cur.chat ? '<span class="status ' + (connected ? "st-ok" : "st-off") + '">' + (connected ? "Conectado" : "Esperando confirmación") + "</span>" : "") + "</div>" +
        '<div class="sheet-body"><ol class="steps-help"><li>Abrí Telegram y escribile <strong>/start</strong> al bot' + (bot ? " <strong>@" + esc(bot) + "</strong>" : " de Paynext") + ". Te responde con tu chat ID.</li><li>Pegá ese número acá y guardá. Te mandamos un mensaje de confirmación.</li></ol>" +
        '<div class="form-grid">' + field({ name: "chat", label: "Chat ID de Telegram", value: cur && cur.chat ? cur.chat : "", attrs: ' inputmode="numeric" autocomplete="off"', full: true, hint: "Solo números. Dejalo vacío para dejar de recibir avisos." }) + "</div>" +
        (cur && cur.chat ? '<p style="margin-top:12px"><button class="btn-text" type="button" data-test>Enviar mensaje de prueba</button></p>' : "") + "</div></section>" +
        group("Avisos de tu cuenta", TYPES) + (D.user.isAdmin ? group("Avisos de administrador", ADMIN_TYPES) : "") +
        '<div class="form-actions"><button class="btn btn-primary btn-sm" type="submit">Guardar</button></div></form>';
      const test = $("[data-test]");
      if (test) test.addEventListener("click", async function () {
        const r = await attempt(function () { return window.PN_API.notificationTest(); }, "Mensaje de prueba enviado");
        if (r.ok) setTimeout(load, 8000);
      });
      bindForm($("[data-notif-form]"), async function (fd, form) {
        const types = fd.getAll("types");
        const chat = String(fd.get("chat") || "").trim();
        const r = await submitting(form, function () { return window.PN_API.saveNotificationPrefs(chat, types); }, chat ? "Preferencias guardadas" : "Avisos desactivados");
        if (r.ok) { load(); if (chat && (!cur || cur.chat !== chat)) setTimeout(load, 8000); }
      });
    };
    const load = function () { window.PN_API.notificationPrefs().then(draw, function () { draw(null); }); };
    load();
  };

  /* ---------- Mi cuenta ---------- */
  function deviceOf(ua) {
    const os = /iPhone/.test(ua) ? "iPhone" : /iPad/.test(ua) ? "iPad" : /Android/.test(ua) ? "Android" :
      /Windows/.test(ua) ? "Windows" : /CrOS/.test(ua) ? "ChromeOS" : /Mac OS X|Macintosh/.test(ua) ? "Mac" : /Linux/.test(ua) ? "Linux" : "";
    const browser = /Edg(e|A|iOS)?\//.test(ua) ? "Edge" : /OPR\/|OPT\//.test(ua) ? "Opera" : /SamsungBrowser/.test(ua) ? "Samsung Internet" :
      /Firefox|FxiOS/.test(ua) ? "Firefox" : /Chrome|CriOS/.test(ua) ? "Chrome" : /Safari/.test(ua) ? "Safari" : "";
    return {
      name: browser && os ? browser + " en " + os : browser || os || "Dispositivo no identificado",
      mobile: /iPhone|iPad|Android|Mobile/.test(ua)
    };
  }
  function sessionWhen(iso) {
    const d = new Date(iso), z = "America/Asuncion";
    return d.toLocaleDateString("es-PY", { day: "numeric", month: "short", year: "numeric", timeZone: z }) + ", " +
      d.toLocaleTimeString("es-PY", { hour: "2-digit", minute: "2-digit", hour12: false, timeZone: z });
  }
  function renderSessions() {
    const list = $("[data-sessions]");
    window.PN_API.sessions().then(function (rows) {
      list.innerHTML = rows.map(function (s) {
        const d = deviceOf(s.user_agent || "");
        const place = s.country || "Ubicación no disponible";
        return '<li><span class="s-icon">' + (d.mobile ? ICON.phone : ICON.desktop) + '</span><div class="s-main">' +
          "<strong>" + esc(d.name) + "</strong>" + (s.is_current ? '<span class="s-current">Actual</span>' : "") +
          "<small>" + esc(place) + (s.ip ? ' · IP <span class="mono">' + esc(s.ip) + "</span>" : "") + "</small>" +
          "<small>Inicio: " + esc(sessionWhen(s.created_at)) + "</small>" +
          (s.is_current ? "" : "<small>Última actividad: " + esc(sessionWhen(s.seen_at)) + "</small>") + "</div>" +
          (s.is_current ? "" : '<button class="btn btn-ghost btn-sm" type="button" data-revoke="' + esc(s.id) + '" data-name="' + esc(d.name) + '">Cerrar</button>') + "</li>";
      }).join("");
      $$("[data-revoke]", list).forEach(function (b) {
        b.addEventListener("click", function () {
          confirmAction("Cerrar sesión", "Se va a cerrar la sesión de " + b.dataset.name + ". Para volver a entrar desde ese equipo habrá que ingresar de nuevo.", "Cerrar sesión", async function () {
            try { await window.PN_API.revokeSession(b.dataset.revoke); toast("Sesión cerrada"); }
            catch (e) { toast("No pudimos cerrar la sesión. Intentá de nuevo.", true); }
            if (document.body.contains(list)) renderSessions();
          });
        });
      });
    }, function () {
      list.innerHTML = '<li class="s-note">No pudimos cargar tus sesiones. Actualizá la página para intentar de nuevo.</li>';
    });
  }

  // Datos de la persona o empresa responsable de la cuenta; son comunes a todos sus comercios.
  function holderCard() {
    const m = D.merchant;
    return '<section class="sheet"><div class="sheet-head"><h2>Datos del titular<span class="sub">No se muestran al pagar</span></h2></div><form novalidate data-holder-form><div class="sheet-body"><div class="form-grid">' +
      field({ name: "ruc", label: "RUC / CI", value: m.ruc, rules: "rucopt", attrs: ' inputmode="text" autocapitalize="off" autocomplete="off" placeholder="80012345-6"' }) +
      field({ name: "legalName", label: "Razón social", value: m.legalName }) +
      field({ name: "contact", label: "Correo de contacto", type: "email", value: m.email, rules: "required email" }) +
      field({ name: "city", label: "Ciudad", value: m.city }) +
      field({ name: "address", label: "Dirección", value: m.address, full: true }) +
      '</div></div><div class="form-actions"><button class="btn btn-primary btn-sm" type="submit">Guardar</button></div></form></section>';
  }

  /* ---------- Uso del plan ---------- */
  const planById = function (id) { return D.plans.find(function (x) { return x.id === id; }) || null; };
  function whenLong(iso) {
    const d = new Date(iso);
    return d.toLocaleDateString("es-PY", { day: "numeric", month: "long", year: "numeric", timeZone: "America/Asuncion" }) + ", " + d.toLocaleTimeString("es-PY", { hour: "2-digit", minute: "2-digit", hour12: false, timeZone: "America/Asuncion" });
  }
  const dayMonth = function (iso) { return new Date(iso).toLocaleDateString("es-PY", { day: "numeric", month: "long", timeZone: "America/Asuncion" }); };
  const bytes = function (n) {
    const one = new Intl.NumberFormat("es-PY", { maximumFractionDigits: 1 });
    return n >= 1073741824 ? one.format(n / 1073741824) + " GB" : n >= 1048576 ? one.format(n / 1048576) + " MB" : n > 0 ? nf0.format(Math.max(1, Math.round(n / 1024))) + " KB" : "0 MB";
  };
  const planPrice = function (p) { return money(p.price, "PYG") + " al mes" + (p.priceUsd ? " · " + money(p.priceUsd, "USD") + " con Binance Pay" : ""); };
  // Una fila de consumo: nombre, "usado de tope" y barra. Sin tope solo se muestra lo usado.
  function gauge(label, used, limit, usedText, limitText, note, calm) {
    const pct = limit ? Math.min(100, used / limit * 100) : 0, state = !limit || calm ? "" : used >= limit ? " is-full" : pct >= 80 ? " is-high" : "";
    return '<li class="gauge' + state + '"><div class="gauge-head"><span>' + label + "</span><p><strong>" + usedText + "</strong> " + (limit ? "de " + limitText : "sin límite") + "</p></div>" +
      (limit ? '<div class="gauge-track" role="meter" aria-label="' + label + '" aria-valuemin="0" aria-valuemax="' + limit + '" aria-valuenow="' + Math.min(used, limit) + '"><span style="width:' + (used > 0 ? Math.max(1.5, pct) : 0) + '%"></span></div>' : "") +
      (note ? '<p class="gauge-note">' + note + "</p>" : "") + "</li>";
  }

  function creditDrawer(c) {
    openDrawer("Comprar créditos", '<form novalidate data-credit-form><div class="form-grid">' +
      field({ name: "qty", label: "Cantidad de verificaciones", value: c.min, rules: "required integer", full: true, attrs: ' inputmode="numeric"', hint: "Desde " + nf0.format(c.min) + ". " + money(c.pyg, "PYG") + " cada una." }) +
      '<div class="field full"><label for="f-method">Medio de pago</label><select class="input" id="f-method" name="method" disabled><option>Cargando…</option></select></div></div>' +
      '<p class="credit-total">Total<strong data-total></strong></p><div class="form-actions"><button class="btn btn-primary" type="submit" disabled>Continuar al pago</button></div></form>', function (body) {
      const form = $("[data-credit-form]", body), qty = form.elements.qty, sel = form.elements.method, btn = $('[type="submit"]', form);
      const count = function () { const n = Number(qty.value); return Number.isInteger(n) && n >= c.min && n <= 100000 ? n : 0; };
      const total = function () {
        const n = count();
        $("[data-total]", form).textContent = !n ? "—" : sel.value === "binance" ? money(Math.round(n * c.usd * 100) / 100, "USD") : money(n * c.pyg, "PYG");
      };
      form.addEventListener("input", total);
      sel.addEventListener("change", total);
      total();
      window.PN_API.planCall({ action: "plan_options" }).then(function (r) {
        const list = r.methods.filter(function (x) { return x === "transfer" || c.usd; });
        if (!list.length) { sel.innerHTML = "<option>Sin medios disponibles</option>"; return; }
        sel.innerHTML = list.map(function (x) { return '<option value="' + x + '">' + (x === "transfer" ? "Transferencia bancaria" : "Binance Pay") + "</option>"; }).join("");
        sel.disabled = false; btn.disabled = false; total();
      }).catch(function (e) { toast(e.message, true); });
      bindForm(form, async function () {
        if (!count()) { toast("Ingresá una cantidad desde " + nf0.format(c.min) + ".", true); return; }
        await submitting(form, async function () {
          const r = await window.PN_API.planCall({ action: "credits_open", qty: count(), method: sel.value });
          location.href = "checkout/?t=" + r.token;
          await new Promise(function () { /* la página cambia */ });
        });
      });
    });
  }

  const refundStatus = function (f) { return f.status === "paid" ? '<span class="status st-ok">Enviado</span>' : '<span class="status st-wait">En proceso</span>'; };
  const refundDetail = function (f) {
    const parts = [];
    if (Number(f.plan_amount) > 0) parts.push("Plan " + esc(f.plan_name));
    if (f.credits > 0) parts.push(nf0.format(f.credits) + " créditos");
    return parts.join(" y ");
  };
  const refundDest = function (f) {
    const d = f.destination || {};
    return f.method === "binance" ? "Binance Pay " + esc(d.pay_id) : "Solar Banco " + esc(d.number);
  };

  function refundDrawer(hasPlan) {
    const m = D.merchant;
    openDrawer("Solicitar reembolso", '<form novalidate data-refund-form><p class="muted plan-intro">Elegí qué querés que te devolvamos. El monto que pidas se descuenta de tu cuenta al confirmar.</p>' +
      (hasPlan ? '<label class="check refund-plan"><input type="checkbox" name="plan"><span>Mi plan<small>Se da de baja y tus cobros quedan en pausa.</small></span></label>' : "") +
      '<div class="form-grid">' +
      (m.credits > 0 ? field({ name: "credits", label: "Créditos a reembolsar", value: hasPlan ? 0 : m.credits, full: true, attrs: ' inputmode="numeric"', hint: "Tenés " + nf0.format(m.credits) + " disponibles." }) : "") +
      '<div class="field full"><label for="f-rmethod">Dónde querés recibirlo</label><select class="input" id="f-rmethod" name="method" disabled><option>Cargando…</option></select></div></div>' +
      '<dl class="plan-facts refund-lines" data-lines></dl><p class="credit-total">Te devolvemos<strong data-total>—</strong></p>' +
      '<p class="plan-fine">Calculado según las <a href="../terminos/#reembolsos" target="_blank" rel="noopener">condiciones de reembolso</a>.</p>' +
      '<div class="form-actions"><button class="btn btn-primary" type="submit" disabled>Solicitar reembolso</button></div></form>', function (body) {
      const form = $("[data-refund-form]", body), sel = form.elements.method, btn = $('[type="submit"]', form);
      const creditsInput = form.elements.credits, planBox = form.elements.plan;
      let quote = null, seq = 0, timer = null;
      const wanted = function () {
        const n = creditsInput ? Number(creditsInput.value || 0) : 0;
        return { credits: Number.isInteger(n) && n > 0 ? Math.min(n, m.credits) : 0, plan: !!(planBox && planBox.checked) };
      };
      const line = function (k, v) { return "<div><dt>" + k + "</dt><dd>" + v + "</dd></div>"; };
      const load = async function () {
        const mine = ++seq, w = wanted();
        btn.disabled = true;
        let q;
        try { q = await window.PN_API.refundQuote(w.credits, w.plan, sel.disabled ? null : sel.value); }
        catch (e) { if (mine === seq) toast("No pudimos calcular el reembolso. Intentá de nuevo.", true); return; }
        if (mine !== seq) return;
        quote = q;
        if (!q.methods.length) { sel.innerHTML = "<option>Sin medios de cobro activos</option>"; $("[data-lines]", form).innerHTML = ""; $("[data-total]", form).textContent = "—"; return; }
        sel.innerHTML = q.methods.map(function (x) { return '<option value="' + x.id + '"' + (x.id === q.method ? " selected" : "") + ">" + esc(x.label) + "</option>"; }).join("");
        sel.disabled = false;
        let lines = "";
        if (w.plan) {
          lines += q.plan ? line("Plan " + esc(q.plan.name) + ", usado " + String(q.plan.used_pct).replace(".", ",") + " %" + (q.plan.months_ahead ? " del mes en curso, más " + q.plan.months_ahead + (q.plan.months_ahead === 1 ? " mes sin empezar" : " meses sin empezar") : ""), money(q.plan.amount, q.currency))
            : line("Plan", "Nada para devolver");
        }
        if (w.credits) lines += line(nf0.format(q.credits) + " créditos", money(q.credits_amount, q.currency));
        $("[data-lines]", form).innerHTML = lines;
        $("[data-total]", form).textContent = Number(q.total) > 0 ? money(q.total, q.currency) : "—";
        btn.disabled = !(Number(q.total) > 0);
      };
      if (planBox) planBox.addEventListener("change", load);
      sel.addEventListener("change", load);
      if (creditsInput) creditsInput.addEventListener("input", function () { btn.disabled = true; clearTimeout(timer); timer = setTimeout(load, 350); });
      load();
      form.addEventListener("submit", function (e) {
        e.preventDefault();
        if (!quote || btn.disabled) return;
        const w = wanted(), q = quote, dest = sel.options[sel.selectedIndex].textContent;
        confirmAction("Confirmar reembolso", "Vas a pedir " + money(q.total, q.currency) + " a " + dest + "." + (w.plan && q.plan ? " Tu plan se da de baja ahora y tu comercio queda en pausa." : ""), "Confirmar", async function () {
          btn.disabled = true;
          const r = await attempt(function () { return window.PN_API.requestRefund(w.credits, w.plan, sel.value, q.total); }, "Pedido enviado");
          if (!r.ok) { load(); return; }
          if (r.value.plan) { location.reload(); return; }
          m.credits -= q.credits;
          closeDrawer(); views.uso();
        });
      });
    });
  }

  views.uso = async function () {
    const m = D.merchant, exempt = D.user.isAdmin || D.platform;
    const pl = exempt ? null : planById(m.planId);
    const head = '<div class="page-head"><div><h1>Uso</h1></div></div>';
    view.innerHTML = head + '<section class="sheet"><div class="sheet-body"><p class="muted">Cargando tu consumo…</p></div></section>';
    let u, credit = null, refunds = null;
    try { const r = await Promise.all([window.PN_API.planUsage(), pl ? window.PN_API.creditPrice() : null, exempt ? null : window.PN_API.refunds()]); u = r[0]; credit = r[1]; refunds = r[2]; }
    catch (e) {
      if (currentName === "uso") view.innerHTML = head + '<section class="sheet"><div class="sheet-body"><p class="muted">No pudimos cargar tu consumo. Actualizá la página en unos minutos.</p></div></section>';
      return;
    }
    if (currentName !== "uso") return;

    const expires = pl ? m.planExpiresAt : null;
    const locked = !!(m.nextPlanFrom && new Date(m.nextPlanFrom) > new Date());
    const next = pl && m.nextPlanId ? planById(m.nextPlanId) : null;
    const stores = 1 + ((D.stores || []).length), maxStores = pl ? pl.maxStores : 0;
    const full = function (used, lim, what) { return lim == null || !pl || used < lim ? "" : m.credits > 0 ? "Los cobros " + what + " siguen con tus créditos." : "Los nuevos cobros " + what + " se rechazan hasta el " + dayMonth(u.period_to) + (credit ? " o hasta que compres créditos." : "."); };
    const gauges = '<ul class="gauges">' +
      gauge("Verificaciones por transferencia", u.transfer, pl && pl.included, nf0.format(u.transfer), pl && nf0.format(pl.included), full(u.transfer, pl && pl.included, "por transferencia"), m.credits > 0) +
      gauge("Verificaciones de Binance Pay", u.binance, pl && pl.includedBinance, nf0.format(u.binance), pl && nf0.format(pl.includedBinance), full(u.binance, pl && pl.includedBinance, "con Binance Pay"), m.credits > 0) +
      gauge("Comercios", stores, maxStores, nf0.format(stores), nf0.format(maxStores), "", true) +
      gauge("Comprobantes guardados", u.storage_bytes, pl && pl.storageMb ? pl.storageMb * 1048576 : 0, bytes(u.storage_bytes), pl && bytes((pl.storageMb || 0) * 1048576), "") +
      "</ul>";

    if (!pl) {
      view.innerHTML = head + '<section class="sheet"><div class="sheet-head"><h2>Consumo del mes<span class="sub">Tu cuenta no tiene tope de plan</span></h2></div><div class="sheet-body">' + gauges + "</div></section>";
      return;
    }
    const renews = expires && new Date(u.period_to) < new Date(expires) ? "El cupo se renueva el " + dayMonth(u.period_to) + "." : "El cupo de este mes corre hasta el " + dayMonth(u.period_to) + ".";
    const row = function (dt, dd) { return "<div><dt>" + dt + "</dt><dd>" + dd + "</dd></div>"; };
    const change = !next ? "" :
      '<div class="plan-change"><div><h3>' + (locked ? "Plan " + esc(next.name) + " desde el " + dayMonth(m.nextPlanFrom) : "Cambio al plan " + esc(next.name)) + "</h3><p>" +
      (locked ? "Ya está pagado. Hasta ese día seguís con " + esc(pl.name) + "." : "Se cobra con tu próximo pago y empieza cuando termine lo que ya pagaste de " + esc(pl.name) + ".") +
      (maxStores && next.maxStores < stores ? " Permite " + next.maxStores + (next.maxStores === 1 ? " comercio" : " comercios") + ": los más nuevos dejarán de cobrar." : "") +
      "</p></div>" + (locked ? "" : '<button class="btn btn-text" type="button" data-cancel-change>Cancelar cambio</button>') + "</div>";
    const pay = next || pl;

    const creditBox = !credit ? "" : '<section class="sheet"><div class="credit-band"><div><h2>Créditos</h2><p>Se usan cuando se completa el cupo del mes. No vencen.</p></div>' +
      '<p class="credit-balance"><strong>' + nf0.format(m.credits) + "</strong> disponibles</p>" +
      '<button class="btn btn-ghost" type="button" data-buy-credits>Comprar créditos</button></div></section>';

    // refunds es null mientras la base no tenga los reembolsos habilitados.
    const refundBox = !refunds ? "" : '<section class="sheet"><div class="sheet-head"><h2>Reembolsos</h2><button class="btn btn-ghost btn-sm" type="button" data-refund>Solicitar reembolso</button></div>' +
      (refunds.length ? '<ul class="refund-list">' + refunds.map(function (f) {
        return "<li><div><strong>" + money(f.amount, f.currency) + "</strong><small>" + refundDetail(f) + " · " + refundDest(f) + " · " + dateLong(f.created_at) + "</small></div>" + refundStatus(f) + "</li>";
      }).join("") + "</ul>" : '<div class="sheet-body"><p class="muted refund-none">Podés pedir la devolución de tu plan, descontando lo que ya usaste, y de los créditos sin usar.</p></div>') + "</section>";

    view.innerHTML = head + '<div class="split">' +
      '<div><section class="sheet"><div class="sheet-head"><h2>Consumo<span class="sub">' + renews + '</span></h2></div><div class="sheet-body">' + gauges + "</div></section>" + creditBox + "</div>" +
      '<section class="sheet plan-sheet"><div class="sheet-head"><h2>Plan ' + esc(pl.name) + '</h2></div><div class="sheet-body">' +
      '<p class="plan-price">' + moneyHTML(pl.price, "PYG") + "<span>al mes</span></p>" +
      '<dl class="plan-facts">' +
      (expires ? row("Vence", whenLong(expires)) : "") +
      (pl.priceUsd ? row("Con Binance Pay", money(pl.priceUsd, "USD")) : "") +
      row("Transferencias", nf0.format(pl.included) + " por mes") +
      row("Binance Pay", nf0.format(pl.includedBinance) + " por mes") +
      row("Comercios", nf0.format(pl.maxStores)) +
      row("Comprobantes", bytes((pl.storageMb || 0) * 1048576) + ", por 30 días") +
      "</dl>" + change +
      '<div class="plan-actions"><a class="btn btn-primary" href="alta/?renovar=1">Pagar plan</a><button class="btn btn-ghost" type="button" data-change-plan' + (locked ? " disabled" : "") + ">Cambiar plan</button></div>" +
      '<p class="plan-fine">Pagar suma un mes de ' + esc(pay.name) + " después de tu vencimiento.</p>" +
      "</div></section></div>" + refundBox;

    const ask = $("[data-refund]", view);
    if (ask) ask.addEventListener("click", function () { refundDrawer(!!(expires && new Date(expires) > new Date())); });
    const apply = async function (planId, msg) {
      const r = await attempt(function () { return window.PN_API.schedulePlan(planId); }, msg, { P0001: "No pudimos cambiar el plan. Actualizá la página e intentá de nuevo." });
      if (r.ok) { m.nextPlanId = planId === m.planId ? null : planId; m.nextPlanFrom = null; views.uso(); }
      return r.ok;
    };
    const buy = $("[data-buy-credits]", view);
    if (buy) buy.addEventListener("click", function () { creditDrawer(credit); });
    const cancel = $("[data-cancel-change]", view);
    if (cancel) cancel.addEventListener("click", function () { apply(m.planId, "Seguís con el plan " + pl.name); });
    $("[data-change-plan]", view).addEventListener("click", function () {
      const others = D.plans.filter(function (p) { return p.active && p.id !== pl.id; });
      openDrawer("Cambiar plan", '<form novalidate data-plan-form><p class="muted plan-intro">El plan nuevo empieza cuando vence el que ya pagaste' + (expires ? ", el " + whenLong(expires) : "") + ".</p>" +
        '<div class="plan-options" role="radiogroup" aria-label="Plan nuevo">' + others.map(function (p) {
          return '<label class="plan-option"><input type="radio" name="plan" value="' + p.id + '"' + (p.id === m.nextPlanId ? " checked" : "") + "><span><strong>" + esc(p.name) + "</strong><em>" + planPrice(p) + "</em><small>" +
            nf0.format(p.included) + " transferencias y " + nf0.format(p.includedBinance) + " Binance Pay por mes. " + nf0.format(p.maxStores) + (p.maxStores === 1 ? " comercio." : " comercios.") +
            (p.maxStores < stores ? " Tenés " + stores + ": los más nuevos dejarán de cobrar." : "") + "</small></span></label>";
        }).join("") + '</div><span class="err" data-plan-err role="alert"></span><div class="form-actions"><button class="btn btn-primary" type="submit">Confirmar cambio</button></div></form>', function (body) {
        const form = $("[data-plan-form]", body);
        form.addEventListener("submit", async function (e) {
          e.preventDefault();
          const picked = form.querySelector('input[name="plan"]:checked');
          if (!picked) { $("[data-plan-err]", form).textContent = "Elegí un plan."; return; }
          const btn = form.querySelector('[type="submit"]'); btn.disabled = true;
          if (await apply(picked.value, "Cambio de plan guardado")) closeDrawer(); else btn.disabled = false;
        });
      });
    });
  };

  views.cuenta = function () {
    const u = D.user;
    const viaGoogle = u.provider && u.provider !== "email";
    view.innerHTML =
      '<div class="page-head"><div><h1>Mi cuenta</h1></div></div>' +
      '<section class="sheet"><div class="profile-band"><span class="user-avatar">' + esc(u.initials) + '</span><div><h2 data-user-name>' + esc(u.name) + "</h2><p>" + esc(u.role) + " de " + esc(D.merchant.tradeName) + " · " + esc(u.email) + "</p></div></div></section>" +
      '<div class="split even"><section class="sheet"><div class="sheet-head"><h2>Datos personales</h2></div><form novalidate data-profile-form><div class="sheet-body"><div class="form-grid">' +
      field({ name: "name", label: "Nombre y apellido", value: u.name, rules: "required", full: true }) +
      field({ name: "email", label: "Correo", type: "email", value: u.email, rules: "required email", full: true, hint: "Si lo cambiás, te enviamos un enlace para confirmarlo." }) +
      field({ name: "phone", label: "Celular", type: "tel", value: u.phone, rules: "phone", full: true }) +
      '</div></div><div class="form-actions"><button class="btn btn-primary btn-sm" type="submit">Guardar</button></div></form></section>' +
      (viaGoogle
        ? '<section class="sheet"><div class="sheet-head"><h2>Contraseña</h2></div><div class="sheet-body"><p class="muted" style="font-size:14px;line-height:1.5">Ingresás con tu cuenta de Google. La contraseña se gestiona desde Google.</p></div></section>'
        : '<section class="sheet"><div class="sheet-head"><h2>Contraseña</h2></div><form novalidate data-pass-form><div class="sheet-body"><div class="form-grid">' +
          field({ name: "current", label: "Contraseña actual", type: "password", rules: "required", full: true, attrs: ' autocomplete="current-password"' }) +
          '<div class="field full"><label for="f-newpass">Nueva contraseña</label><input class="input" id="f-newpass" name="newpass" type="password" data-rules="required password" autocomplete="new-password"><div class="strength" data-strength data-level="0" aria-hidden="true"><span></span><span></span><span></span><span></span></div><span class="hint" data-strength-label>Mínimo 10 caracteres. Combiná letras, números y símbolos.</span><span class="err" role="alert"></span></div>' +
          field({ name: "confirm", label: "Repetir nueva contraseña", type: "password", rules: "required match:newpass", full: true, attrs: ' autocomplete="new-password"' }) +
          '</div></div><div class="form-actions"><button class="btn btn-primary btn-sm" type="submit">Cambiar contraseña</button></div></form></section>') +
      "</div>" +
      holderCard() +
      '<section class="sheet"><div class="sheet-head"><h2>Sesiones activas</h2><button class="btn btn-ghost btn-sm" type="button" data-signout-all>Cerrar todas las sesiones</button></div>' +
      '<ul class="session-list" data-sessions aria-live="polite"><li class="s-note">Cargando sesiones…</li></ul></section>';

    bindForm($("[data-profile-form]"), async function (fd, form) {
      const name = fd.get("name").trim(), email = fd.get("email").trim(), phone = fd.get("phone").trim();
      const r = await submitting(form, async function () {
        await window.PN_API.profile({ name: name, phone: phone });
        // El contacto de la cuenta es el mismo celular.
        if (phone && phone !== D.merchant.phone) { await window.PN_API.merchant({ phone: phone }); D.merchant.phone = phone; }
        if (email.toLowerCase() !== u.email.toLowerCase()) { await window.PN_API.email(email); return "email"; }
      }, null);
      if (!r.ok) return;
      u.name = name; u.phone = phone; u.initials = initials(name); $("[data-user-name]").textContent = name; bindText();
      toast(r.value === "email" ? "Te enviamos un enlace para confirmar el nuevo correo" : "Datos guardados");
    });
    bindForm($("[data-holder-form]"), async function (fd, form) {
      const patch = { ruc: fd.get("ruc").trim(), legalName: fd.get("legalName").trim(), city: fd.get("city").trim(), address: fd.get("address").trim(), email: fd.get("contact").trim() };
      const r = await submitting(form, function () { return window.PN_API.merchant(patch); }, "Datos del titular guardados");
      if (r.ok) Object.assign(D.merchant, patch);
    });
    const np = $("#f-newpass");
    if (np) {
      np.addEventListener("input", function () {
        const v = np.value;
        let s = 0;
        if (v.length >= 10) s++;
        if (/[a-z]/.test(v) && /[A-Z]/.test(v)) s++;
        if (/\d/.test(v)) s++;
        if (/[^A-Za-z0-9]/.test(v) && v.length >= 12) s++;
        if (!v) s = 0;
        $("[data-strength]").dataset.level = s;
        $("[data-strength-label]").textContent = v ? ["Muy débil", "Débil", "Aceptable", "Buena", "Fuerte"][s] : "Mínimo 10 caracteres. Combiná letras, números y símbolos.";
      });
      bindForm($("[data-pass-form]"), async function (fd, form) {
        const r = await submitting(form, function () { return window.PN_API.password(fd.get("current"), fd.get("newpass")); }, "Contraseña actualizada", { bad_current: "La contraseña actual no es correcta." });
        if (!r.ok) return;
        form.reset(); $$(".field", form).forEach(function (f) { f.classList.remove("is-valid"); });
        $("[data-strength]").dataset.level = 0;
      });
    }
    $("[data-signout-all]").addEventListener("click", function () {
      confirmAction("Cerrar todas las sesiones", "Vas a tener que ingresar de nuevo en todos tus equipos, incluido este.", "Cerrar sesiones", async function () {
        await window.PN_API.signOut("global");
      });
    });
    renderSessions();
  };

  /* ---------- Configuración ---------- */
  views.configuracion = function () {
    const all = multi() ? "todos los comercios" : "";
    const s = D.settings;
    const paused = D.merchant.status === "paused";
    const sw = function (name, on, label) { return '<label class="switch"><input type="checkbox" name="' + name + '"' + (on ? " checked" : "") + ' aria-label="' + label + '"><span></span></label>'; };
    view.innerHTML =
      '<div class="page-head"><div><h1>Configuración</h1><p>Reglas que aplican a todas las órdenes de ' + esc(D.merchant.tradeName) + ".</p></div></div>" +
      '<form novalidate data-settings-form><section class="sheet"><div class="sheet-head"><h2>Órdenes y verificación</h2></div><div class="setting-rows">' +
      '<div><div><h3>Vencimiento de la orden</h3><p>Tiempo que tiene el cliente para pagar antes de que la orden se cierre.</p></div><div class="ctrl">' + field({ name: "orderExpiry", label: '<span class="sr-only">Minutos</span>', value: s.orderExpiry, rules: "minutes", addon: "min", attrs: ' inputmode="numeric"' }) + "</div></div>" +
      '<div><div><h3>Tolerancia en guaraníes</h3><p>Diferencia aceptada entre el monto de la orden y el recibido. Si se supera, la orden pasa a revisión.</p></div><div class="ctrl">' + field({ name: "tolerancePYG", label: '<span class="sr-only">Tolerancia en guaraníes</span>', value: s.tolerancePYG, rules: "integer", addon: "Gs.", attrs: ' inputmode="numeric"' }) + "</div></div>" +
      '<div><div><h3>Tolerancia en dólares</h3><p>Útil para redondeos de Binance Pay.</p></div><div class="ctrl">' + field({ name: "toleranceUSD", label: '<span class="sr-only">Tolerancia en dólares</span>', value: String(s.toleranceUSD).replace(".", ","), addon: "US$", attrs: ' inputmode="decimal"' }) + "</div></div>" +
      '<div><div><h3>Exigir titular coincidente</h3><p>Compara el nombre del titular de la transferencia con el del cliente de la orden.</p></div><div class="ctrl">' + sw("requireName", s.requireName, "Exigir titular coincidente") + "</div></div>" +
      '<div><div><h3>Enviar a revisión en lugar de rechazar</h3><p>Los pagos con diferencias quedan en espera de tu aprobación.</p></div><div class="ctrl">' + sw("autoReview", s.autoReview, "Enviar a revisión") + "</div></div>" +
      '<div><div><h3>Comprobante al cliente</h3><p>Enviamos un correo con el detalle cuando el pago se verifica.</p></div><div class="ctrl">' + sw("receiptEmail", s.receiptEmail, "Comprobante al cliente") + "</div></div>" +
      "</div></section>" +
      '<section class="sheet"><div class="sheet-head"><h2>Región</h2></div><div class="setting-rows">' +
      '<div><div><h3>Moneda predeterminada</h3><p>Para productos y links nuevos.</p></div><div class="ctrl">' + field({ name: "currency", label: '<span class="sr-only">Moneda</span>', type: "select", value: D.merchant.defaultCurrency, options: [["PYG", "Guaraní (Gs.)"], ["USD", "Dólar (US$)"]] }) + "</div></div>" +
      '<div><div><h3>Zona horaria</h3></div><div class="ctrl">' + field({ name: "timezone", label: '<span class="sr-only">Zona horaria</span>', type: "select", value: s.timezone, options: [["America/Asuncion", "Asunción (GMT−3)"], ["America/Argentina/Buenos_Aires", "Buenos Aires (GMT−3)"], ["America/Sao_Paulo", "São Paulo (GMT−3)"], ["America/La_Paz", "La Paz (GMT−4)"]] }) + "</div></div>" +
      '<div><div><h3>Idioma</h3></div><div class="ctrl">' + field({ name: "language", label: '<span class="sr-only">Idioma</span>', type: "select", value: s.language, options: [["es-PY", "Español (Paraguay)"], ["pt-BR", "Português (Brasil)"], ["en", "English"]] }) + "</div></div>" +
      '</div><div class="form-actions"><button class="btn btn-ghost btn-sm" type="reset">Descartar</button><button class="btn btn-primary btn-sm" type="submit">Guardar configuración</button></div></section></form>' +
      '<section class="sheet danger-zone"><div class="sheet-head"><h2>' + (all ? (paused ? "Cuenta pausada" : "Pausar " + all) : paused ? "Comercio pausado" : "Pausar comercio") + '</h2></div><div class="setting-rows"><div><div><h3>' + (paused ? "Volver a aceptar órdenes" : "Dejar de aceptar órdenes") + "</h3><p>" + (paused ? "Tus links de pago están como no disponibles." : "Tus links de pago y la API rechazarán órdenes nuevas. Las abiertas se siguen verificando hasta vencer.") + '</p></div><div class="ctrl"><button class="btn btn-ghost btn-sm" type="button" data-pause' + (paused ? "" : ' style="color:var(--bad);border-color:#F0C9C5"') + ">" + (all ? (paused ? "Reactivar " + all : "Pausar " + all) : paused ? "Reactivar comercio" : "Pausar comercio") + "</button></div></div></div></section>";

    const tol = $('[name="toleranceUSD"]');
    tol.dataset.rules = "usdtol";
    bindForm($("[data-settings-form]"), async function (fd, form) {
      const next = {
        orderExpiry: Number(fd.get("orderExpiry")), tolerancePYG: Number(fd.get("tolerancePYG") || 0), toleranceUSD: Number(String(fd.get("toleranceUSD")).replace(",", ".")),
        requireName: !!fd.get("requireName"), autoReview: !!fd.get("autoReview"), receiptEmail: !!fd.get("receiptEmail"), timezone: fd.get("timezone"), language: fd.get("language")
      };
      const cur = fd.get("currency");
      const r = await submitting(form, function () { return window.PN_API.settings(next, cur); }, "Configuración guardada");
      if (r.ok) { Object.assign(s, next); D.merchant.defaultCurrency = cur; }
    });
    $("[data-pause]").addEventListener("click", function () {
      const target = paused ? "active" : "paused";
      const go = async function () {
        const r = await attempt(function () { return window.PN_API.merchant({ status: target }); }, paused ? "Comercio reactivado" : "Comercio pausado. Podés reactivarlo desde aquí.");
        if (r.ok) { D.merchant.status = target; views.configuracion(); }
      };
      if (paused) go(); else confirmAction("Pausar " + (all || D.merchant.tradeName), "Tus clientes verán el link como no disponible hasta que lo reactives.", "Pausar comercio", go);
    });
  };

  /* ---------- Administración (solo administradores) ---------- */
  const ACCT = { onboarding: ["En alta", "st-wait"], pending_review: ["Por revisar", "st-review"], active: ["Activo", "st-ok"], paused: ["En pausa", "st-wait"], suspended: ["Suspendido", "st-off"] };
  function acctPill(s) { return '<span class="status ' + ACCT[s][1] + '">' + ACCT[s][0] + "</span>"; }
  const ID_KINDS = [["account_last4", "Últimos 4 dígitos de la cuenta"], ["account_first4", "Primeros 4 dígitos de la cuenta (sin ceros)"], ["account_full", "Cuenta completa"], ["phone_last4", "Teléfono (el comprador lo escribe junto a su nombre)"]];

  function credLine(m) {
    const by = {};
    (m.credentials || []).forEach(function (c) { by[c.kind] = c.status; });
    const t = function (label, st) { return label + ": " + (st === "verified" ? "verificada" : st === "pending" ? "por verificar" : "falta"); };
    return (m.acceptsTransfer ? t("Gmail", by.gmail) : "") + (m.acceptsTransfer && m.acceptsBinance ? " · " : "") + (m.acceptsBinance ? t("Binance", by.binance) : "");
  }
  // Solo se puede activar o reactivar con el plan pagado y vigente (la cuenta de la plataforma no paga).
  function planPaid(m) { return m.exempt || (!!m.planExpiresAt && new Date(m.planExpiresAt) > new Date()); }
  function acctState(m) { return m.accountStatus === "pending_review" && !planPaid(m) ? '<span class="status st-wait">Falta el pago</span>' : acctPill(m.accountStatus); }

  views.admComercios = function () {
    view.innerHTML = '<div class="page-head"><div><h1>Comercios</h1><p>Validá las conexiones con cada comercio antes de activar sus cobros.</p></div></div>' +
      '<section class="sheet"><div class="toolbar"><div class="field-inline"><label class="sr-only" for="a-f">Estado</label><select id="a-f" data-a-f><option value="">Todos los estados</option><option value="pending_review">Pago pendiente</option><option value="onboarding">En alta</option><option value="active">Activos</option><option value="paused">En pausa</option><option value="suspended">Suspendidos</option></select></div></div>' +
      '<div class="table-scroll"><table class="table stack"><thead><tr><th>Comercio</th><th>Contacto</th><th>Cobros</th><th>Plan</th><th>Estado</th><th></th></tr></thead><tbody data-a-rows><tr><td colspan="6"><div class="empty-block"><strong>Cargando</strong></div></td></tr></tbody></table></div></section>';
    let list = [];
    const plan = function (id) { const p = D.plans.find(function (x) { return x.id === id; }); return p ? p.name : "—"; };
    const draw = function () {
      const f = $("[data-a-f]").value;
      const rows = list.filter(function (m) { return !f || m.accountStatus === f; });
      $("[data-a-rows]").innerHTML = rows.length ? rows.map(function (m) {
        const act = m.accountStatus === "pending_review" && planPaid(m) ? '<button class="btn btn-primary btn-xs" type="button" data-set="' + m.id + ':active">Activar</button>' :
          m.accountStatus === "active" ? '<button class="btn-text danger" type="button" data-set="' + m.id + ':suspended">Suspender</button>' :
          (m.accountStatus === "suspended" || m.accountStatus === "paused") && planPaid(m) ? '<button class="btn-text" type="button" data-set="' + m.id + ':active">' + (m.accountStatus === "paused" ? "Reanudar" : "Reactivar") + "</button>" : "";
        return '<tr class="is-link" data-open-m="' + m.id + '" tabindex="0"><td data-m="full"><div class="cell-2"><strong>' + esc(m.tradeName) + '</strong><small>' + (m.ruc ? "RUC/CI " + esc(m.ruc) + " · " : "") + "alta " + dateShort(m.createdAt) + "</small></div></td>" +
          '<td data-m="hide"><div class="cell-2"><span>' + esc(m.ownerName || "—") + "</span><small>" + esc(m.ownerEmail || m.email) + (m.phone || m.ownerPhone ? " · " + esc(m.phone || m.ownerPhone) : "") + "</small></div></td>" +
          '<td data-m="hide"><div class="cell-2"><span>' + (m.acceptsTransfer ? "Solar" + (m.banks[0] ? " ···· " + esc(m.banks[0].number.slice(-4)) : "") : "") + (m.acceptsTransfer && m.acceptsBinance ? " · " : "") + (m.acceptsBinance ? "Binance" + (m.binance ? " " + esc(m.binance.pay_id) : "") : "") + "</span>" + (m.acceptsTransfer && m.mailbox ? "<small>" + esc(m.mailbox) + "</small>" : "") + "<small>" + credLine(m) + "</small></div></td>" +
          '<td data-m="hide">' + esc(plan(m.planId)) + '</td><td data-m="end">' + acctState(m) + '</td><td class="r" data-m="end">' + act + "</td></tr>";
      }).join("") : '<tr><td colspan="6"><div class="empty-block"><strong>Sin comercios</strong><p>No hay comercios con ese estado.</p></div></td></tr>';
      $$("[data-set]").forEach(function (b) {
        b.addEventListener("click", function () {
          const parts = b.dataset.set.split(":"), m = list.find(function (x) { return x.id === parts[0]; }), to = parts[1];
          const go = async function () {
            const r = await attempt(function () { return window.PN_API.adminSetStatus(m.id, to); }, to === "suspended" ? m.tradeName + " suspendido" : m.tradeName + " activo");
            if (r.ok) { m.accountStatus = to; draw(); }
          };
          if (to === "suspended") confirmAction("Suspender comercio", m.tradeName + " no podrá ingresar al panel ni recibir cobros hasta que lo reactives.", "Suspender", go); else go();
        });
      });
    };
    const kv = function (k, v) { return "<dt>" + k + "</dt><dd>" + (v === "" || v == null ? '<span class="muted">—</span>' : v) + "</dd>"; };
    const waLink = function (phone) {
      let d = String(phone || "").replace(/\D/g, "");
      if (!d) return "";
      if (d.charAt(0) === "0") d = "595" + d.slice(1);
      return "https://wa.me/" + d;
    };
    const credRow = function (m, kind) {
      const c = (m.credentials || []).find(function (x) { return x.kind === kind; });
      if (!c) return '<span class="status st-off">Falta</span>';
      const st = c.status === "verified" ? '<span class="status st-ok">Verificada</span>' : c.status === "failed" ? '<span class="status st-off">Con error</span>' : '<span class="status st-wait">Por verificar</span>';
      return st + (c.status_detail ? '<br><small class="muted">' + esc(c.status_detail) + "</small>" : "") + (c.checked_at ? '<br><small class="muted">Probada ' + whenShort(c.checked_at) + "</small>" : "");
    };
    const openMerchant = function (m) {
      const bank = (m.banks || []).find(function (b) { return b.active; }) || (m.banks || [])[0];
      const pl = D.plans.find(function (x) { return x.id === m.planId; });
      const wa = waLink(m.phone || m.ownerPhone), phone = m.phone || m.ownerPhone;
      const gmail = (m.credentials || []).find(function (x) { return x.kind === "gmail"; });
      const bin = (m.credentials || []).find(function (x) { return x.kind === "binance"; });
      const checks = [];
      if (m.acceptsTransfer) {
        checks.push([!!bank, "Cuenta de Solar Banco cargada"]);
        checks.push([!!(bank && bank.document), "Cédula del titular cargada"]);
        checks.push([!!m.mailbox, "Correo de avisos indicado"]);
        checks.push([!!gmail && gmail.status === "verified", "Clave de Gmail verificada"]);
      }
      if (m.acceptsBinance) {
        checks.push([!!m.binance, "Pay ID de Binance cargado"]);
        checks.push([!!bin && bin.status === "verified", "Clave de Binance verificada"]);
      }
      checks.push([!!pl, "Plan elegido" + (pl ? ": " + esc(pl.name) : "")]);
      if (!m.exempt) checks.push([planPaid(m), planPaid(m) ? "Plan pagado, vigente hasta el " + dateLong(m.planExpiresAt) : "Plan sin pagar"]);
      checks.push([!!phone, "Teléfono de contacto cargado"]);
      const act = m.accountStatus === "pending_review" && planPaid(m) ? '<button class="btn btn-primary btn-sm" type="button" data-m-set="active">Activar comercio</button>' :
        m.accountStatus === "active" ? '<button class="btn btn-ghost btn-sm" type="button" data-m-set="suspended">Suspender</button>' :
        (m.accountStatus === "suspended" || m.accountStatus === "paused") && planPaid(m) ? '<button class="btn btn-primary btn-sm" type="button" data-m-set="active">' + (m.accountStatus === "paused" ? "Reanudar" : "Reactivar") + "</button>" : "";
      openDrawer(m.tradeName,
        '<div class="drawer-section"><div style="display:flex;justify-content:space-between;align-items:center;gap:12px">' + acctState(m) + (act ? "<div>" + act + "</div>" : "") + "</div>" +
        (m.activationRequestedAt ? '<p class="muted" style="margin-top:8px;font-size:12.5px">Pidió la activación el ' + dateLong(m.activationRequestedAt) + "</p>" : "") + "</div>" +
        '<div class="drawer-section adm-open"><button class="btn btn-ghost btn-sm" type="button" data-m-view="movimientos">Ver movimientos</button><button class="btn btn-ghost btn-sm" type="button" data-m-view="ordenes">Órdenes</button></div>' +
        '<div class="drawer-section"><h3>Para validar antes de activar</h3><ul class="checklist">' + checks.map(function (c) { return '<li class="' + (c[0] ? "ok" : "no") + '">' + (c[0] ? "✓ " : "✗ ") + c[1] + "</li>"; }).join("") + "</ul></div>" +
        '<div class="drawer-section"><h3>Contacto</h3><dl class="kv">' +
        kv("Titular de la cuenta", esc(m.ownerName)) + kv("Correo de ingreso", m.ownerEmail ? '<a href="mailto:' + esc(m.ownerEmail) + '">' + esc(m.ownerEmail) + "</a>" : "") +
        kv("Correo del comercio", m.email ? '<a href="mailto:' + esc(m.email) + '">' + esc(m.email) + "</a>" : "") +
        kv("Teléfono", phone ? esc(phone) + (wa ? ' · <a href="' + esc(wa) + '" target="_blank" rel="noopener">WhatsApp</a>' : "") : "") +
        "</dl></div>" +
        '<div class="drawer-section"><h3>Comercio</h3><dl class="kv">' +
        kv("Nombre comercial", esc(m.tradeName)) + kv("Razón social", esc(m.legalName)) + kv("RUC / CI", esc(m.ruc)) + kv("Rubro", esc(m.category)) +
        kv("Ciudad", esc(m.city)) + kv("Dirección", esc(m.address)) + kv("Sitio web", m.website ? '<a href="' + esc(m.website) + '" target="_blank" rel="noopener">' + esc(m.website) + "</a>" : "") +
        kv("Moneda", esc(m.defaultCurrency)) + kv("Dirección de pago", '<span class="mono">' + esc(m.slug) + "</span>") + kv("Alta", dateLong(m.createdAt)) + "</dl></div>" +
        (m.acceptsTransfer ? '<div class="drawer-section"><h3>Cuenta que recibe las transferencias</h3>' + (bank ? '<dl class="kv">' +
          kv("Banco", esc(bank.bank)) + kv("Titular", esc(bank.holder)) + kv("Tipo", esc(bank.account_type)) + kv("N.º de cuenta", '<span class="mono">' + esc(bank.number) + "</span>") +
          kv("Cédula", bank.document ? '<span class="mono">' + esc(bank.document) + "</span>" : "") + kv("Moneda", esc(bank.currency)) + "</dl>" : '<p class="muted">Todavía no cargó la cuenta.</p>') +
          '<dl class="kv" style="margin-top:12px">' + kv("Correo de avisos", esc(m.mailbox)) + kv("Clave de Gmail", credRow(m, "gmail")) + "</dl></div>" : "") +
        (m.acceptsBinance ? '<div class="drawer-section"><h3>Binance Pay</h3><dl class="kv">' + kv("Pay ID", m.binance ? '<span class="mono">' + esc(m.binance.pay_id) + "</span>" : "") +
          (m.binance && m.binance.nickname ? kv("Alias", esc(m.binance.nickname)) : "") + kv("Clave de Binance", credRow(m, "binance")) + "</dl></div>" : "") +
        '<div class="drawer-section"><h3>Plan</h3>' + (pl ? '<dl class="kv">' + kv("Plan", esc(pl.name)) + kv("Precio mensual", money(pl.price, "PYG")) +
          (m.planExpiresAt ? kv("Vence", esc(new Date(m.planExpiresAt).toLocaleString("es-PY", { day: "numeric", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit", hour12: false, timeZone: "America/Asuncion" }))) : "") +
          kv("Transferencias por mes", pl.included ? nf0.format(pl.included) : "A convenir") + kv("Binance Pay por mes", pl.includedBinance ? nf0.format(pl.includedBinance) : "A convenir") +
          kv("Espacio de comprobantes", fmtMb(pl.storageMb)) + kv("Comercios", pl.maxStores || "") + "</dl>" : '<p class="muted">Todavía no eligió un plan.</p>') + "</div>",
        function (body) {
          $$("[data-m-view]", body).forEach(function (b) {
            b.addEventListener("click", function () { closeDrawer(); location.hash = "#/admin-comercio?id=" + encodeURIComponent(m.id) + "&ver=" + b.dataset.mView; });
          });
          $$("[data-m-set]", body).forEach(function (b) {
            b.addEventListener("click", function () {
              const to = b.dataset.mSet;
              const go = async function () {
                const r = await attempt(function () { return window.PN_API.adminSetStatus(m.id, to); }, to === "suspended" ? m.tradeName + " suspendido" : m.tradeName + " activo");
                if (r.ok) { m.accountStatus = to; closeDrawer(); draw(); }
              };
              if (to === "suspended") confirmAction("Suspender comercio", m.tradeName + " no podrá ingresar al panel ni recibir cobros hasta que lo reactives.", "Suspender", go); else go();
            });
          });
        });
    };
    $("[data-a-rows]").addEventListener("click", function (e) {
      const tr = e.target.closest("[data-open-m]");
      if (tr && !e.target.closest("button, a")) openMerchant(list.find(function (x) { return x.id === tr.dataset.openM; }));
    });
    $("[data-a-rows]").addEventListener("keydown", function (e) {
      const tr = e.target.closest("tr[data-open-m]");
      if (tr && (e.key === "Enter" || e.key === " ")) { e.preventDefault(); openMerchant(list.find(function (x) { return x.id === tr.dataset.openM; })); }
    });
    $("[data-a-f]").addEventListener("change", draw);
    window.PN_API.adminMerchants().then(function (rows) { list = rows; draw(); }, function () { $("[data-a-rows]").innerHTML = '<tr><td colspan="6"><div class="empty-block"><strong>No pudimos cargar los comercios</strong><p>Intentá de nuevo en unos segundos.</p></div></td></tr>'; });
  };

  views.admComercio = async function (params) {
    const id = params.get("id"), ver = params.get("ver") === "movimientos" ? "movimientos" : "ordenes";
    const hash = location.hash;
    view.innerHTML = '<section class="sheet"><div class="sheet-body"><p class="muted">Cargando…</p></div></section>';
    let data;
    try { data = await window.PN_API.adminMerchantActivity(id); }
    catch (e) {
      if (location.hash === hash) view.innerHTML = '<section class="sheet"><div class="sheet-body"><p class="muted">No pudimos cargar este comercio. <a href="#/admin-comercios">Volver a Comercios</a></p></div></section>';
      return;
    }
    if (location.hash !== hash) return;
    other = data;
    orderTab = "all"; orderPage = 0;
    views[ver](new URLSearchParams());
    const head = $(".page-head", view);
    $("h1", head).textContent = data.tradeName;
    const lead = $("p", head);
    if (lead) lead.remove();
    head.insertAdjacentHTML("beforebegin", '<nav class="adm-path" aria-label="Comercio"><a href="#/admin-comercios">‹ Comercios</a><div>' +
      [["ordenes", "Órdenes"], ["movimientos", "Movimientos"]].map(function (t) {
        return '<a href="#/admin-comercio?id=' + encodeURIComponent(id) + "&ver=" + t[0] + '"' + (t[0] === ver ? ' aria-current="page"' : "") + ">" + t[1] + "</a>";
      }).join("") + "</div></nav>");
  };

  const adminLoading = function (title, lead) {
    view.innerHTML = '<div class="page-head"><div><h1>' + title + "</h1><p>" + lead + '</p></div></div><section class="sheet" data-adm-box><div class="sheet-body"><p class="muted">Cargando…</p></div></section>';
    return $("[data-adm-box]", view);
  };
  const adminFail = function (box, what) { box.innerHTML = '<div class="sheet-body"><p class="muted">No pudimos cargar ' + what + ". Actualizá la página en unos minutos.</p></div>"; };
  const usedOf = function (used, limit) { return nf0.format(used || 0) + (limit ? " de " + nf0.format(limit) : ""); };

  views.admUsuarios = async function () {
    const box = adminLoading("Usuarios", "Cada persona registrada, con sus comercios, su plan y su consumo.");
    let list;
    try { list = await window.PN_API.adminUsers(); }
    catch (e) { if (box.isConnected) adminFail(box, "los usuarios"); return; }
    if (!box.isConnected) return;
    const names = function (u) { return u.merchant_id ? [u.trade_name || "Sin nombre"].concat((u.stores || []).map(function (s) { return s.name; })) : []; };
    const planOf = function (u) { return u.exempt ? null : planById(u.plan_id); };
    box.innerHTML = '<div class="toolbar"><div class="field-inline">' + ICON.search + '<label class="sr-only" for="u-q">Buscar usuario</label><input id="u-q" type="search" placeholder="Nombre, correo o comercio" data-u-q></div></div>' +
      '<div class="table-scroll"><table class="table stack"><thead><tr><th>Usuario</th><th>Comercios</th><th>Plan</th><th>Uso del mes</th><th>Estado</th></tr></thead><tbody data-u-rows></tbody></table></div>';
    const draw = function () {
      const q = $("[data-u-q]", box).value.trim().toLowerCase();
      const rows = list.filter(function (u) { return !q || [u.name, u.email, u.phone].concat(names(u)).join(" ").toLowerCase().indexOf(q) >= 0; });
      $("[data-u-rows]", box).innerHTML = rows.length ? rows.map(function (u) {
        const pl = planOf(u);
        return '<tr class="is-link" data-open-u="' + u.id + '" tabindex="0"><td data-m="full"><div class="cell-2"><strong>' + esc(u.name || u.email) + "</strong><small>" + esc(u.email) + (u.phone ? " · " + esc(u.phone) : "") + "</small></div></td>" +
          '<td data-m="hide">' + (esc(names(u).join(", ")) || "—") + "</td>" +
          '<td data-m="hide">' + (u.exempt ? "Sin límite" : esc(pl ? pl.name : "—")) + "</td>" +
          '<td data-m="hide">' + (u.merchant_id ? '<div class="cell-2"><span>Transf. ' + usedOf(u.transfer, pl && pl.included) + "</span><small>Binance " + usedOf(u.binance, pl && pl.includedBinance) + "</small></div>" : "—") + "</td>" +
          '<td data-m="end">' + (u.merchant_id ? acctState({ accountStatus: u.account_status, planExpiresAt: u.plan_expires_at, exempt: u.exempt }) : "—") + "</td></tr>";
      }).join("") : '<tr><td colspan="5"><div class="empty"><strong>Sin resultados</strong>Probá con otro nombre o correo.</div></td></tr>';
    };
    const kv = function (k, v) { return "<dt>" + k + "</dt><dd>" + (v === "" || v == null ? '<span class="muted">—</span>' : v) + "</dd>"; };
    const open = function (u) {
      const pl = planOf(u);
      const stores = u.merchant_id ? [{ name: u.trade_name || "Sin nombre", commerce_code: u.commerce_code, website: u.website, active: true }].concat(u.stores || []) : [];
      const paid = u.plan_expires_at && new Date(u.plan_expires_at) > new Date();
      const act = !u.merchant_id || u.exempt ? "" : u.account_status === "active" ? '<button class="btn btn-ghost btn-sm" type="button" data-u-set="suspended">Suspender</button>' :
        (u.account_status === "suspended" && paid) ? '<button class="btn btn-primary btn-sm" type="button" data-u-set="active">Reactivar</button>' : "";
      openDrawer(u.name || u.email,
        (u.merchant_id ? '<div class="drawer-section"><div style="display:flex;justify-content:space-between;align-items:center;gap:12px">' + acctState({ accountStatus: u.account_status, planExpiresAt: u.plan_expires_at, exempt: u.exempt }) + act + "</div></div>" +
          '<div class="drawer-section adm-open"><button class="btn btn-ghost btn-sm" type="button" data-m-view="movimientos">Ver movimientos</button><button class="btn btn-ghost btn-sm" type="button" data-m-view="ordenes">Órdenes</button></div>' : "") +
        '<div class="drawer-section"><h3>Datos</h3><dl class="kv">' + kv("Correo", '<a href="mailto:' + esc(u.email) + '">' + esc(u.email) + "</a>") + kv("Teléfono", esc(u.phone)) + kv("RUC / CI", esc(u.ruc)) + kv("Ciudad", esc(u.city)) + kv("Registro", dateLong(u.created_at)) + "</dl></div>" +
        (u.merchant_id ? '<div class="drawer-section"><h3>Comercios (' + stores.length + ")</h3><ul class=\"refund-list adm-stores\">" + stores.map(function (s) {
          return "<li><div><strong>" + esc(s.name) + "</strong><small>ID " + esc(s.commerce_code || "—") + (s.website ? " · " + esc(s.website) : "") + "</small></div>" + (s.active === false ? '<span class="status st-off">Pausado</span>' : "") + "</li>";
        }).join("") + "</ul></div>" +
        '<div class="drawer-section"><h3>Uso del plan</h3><dl class="kv">' + kv("Plan", u.exempt ? "Sin límite" : esc(pl ? pl.name : "")) +
          (u.plan_expires_at && !u.exempt ? kv("Vence", whenLong(u.plan_expires_at)) : "") +
          kv("Transferencias", usedOf(u.transfer, pl && pl.included)) + kv("Binance Pay", usedOf(u.binance, pl && pl.includedBinance)) +
          (pl ? kv("Comercios", usedOf(stores.length, pl.maxStores)) : "") +
          kv("Comprobantes", bytes(u.storage_bytes) + (pl && pl.storageMb ? " de " + bytes(pl.storageMb * 1048576) : "")) +
          kv("Créditos", nf0.format(u.credits || 0)) + kv("Cupo hasta", dayMonth(u.period_to)) + "</dl></div>" : '<div class="drawer-section"><p class="muted">Todavía no creó un comercio.</p></div>'),
        function (body) {
          $$("[data-m-view]", body).forEach(function (b) {
            b.addEventListener("click", function () { closeDrawer(); location.hash = "#/admin-comercio?id=" + encodeURIComponent(u.merchant_id) + "&ver=" + b.dataset.mView; });
          });
          $$("[data-u-set]", body).forEach(function (b) {
            b.addEventListener("click", function () {
              const to = b.dataset.uSet;
              const go = async function () {
                const r = await attempt(function () { return window.PN_API.adminSetStatus(u.merchant_id, to); }, to === "suspended" ? "Cuenta suspendida" : "Cuenta reactivada");
                if (r.ok) { u.account_status = to; closeDrawer(); draw(); }
              };
              if (to === "suspended") confirmAction("Suspender cuenta", (u.name || u.email) + " no podrá ingresar al panel ni recibir cobros hasta que la reactives.", "Suspender", go); else go();
            });
          });
        });
    };
    const pick = function (e) {
      const tr = e.target.closest("tr[data-open-u]");
      if (tr) open(list.find(function (u) { return u.id === tr.dataset.openU; }));
    };
    $("[data-u-rows]", box).addEventListener("click", pick);
    $("[data-u-rows]", box).addEventListener("keydown", function (e) { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); pick(e); } });
    $("[data-u-q]", box).addEventListener("input", draw);
    draw();
  };

  views.admReembolsos = async function () {
    const box = adminLoading("Reembolsos", "Enviá el dinero y después aprobá el pedido: el usuario recibe el aviso.");
    let list, users;
    try { const r = await Promise.all([window.PN_API.adminRefunds(), window.PN_API.adminUsers()]); list = r[0]; users = r[1]; }
    catch (e) { if (box.isConnected) adminFail(box, "los reembolsos"); return; }
    if (!box.isConnected) return;
    const owner = function (f) { return users.find(function (u) { return u.merchant_id === f.merchant_id; }) || {}; };
    const dest = function (f) {
      const d = f.destination || {};
      return f.method === "binance" ? "<span>Binance Pay " + esc(d.pay_id) + "</span><small>" + esc(d.nickname || "") + "</small>"
        : "<span>Solar Banco " + esc(d.number) + "</span><small>" + esc(d.holder) + (d.document ? " · CI " + esc(d.document) : "") + "</small>";
    };
    const draw = function () {
      list.sort(function (a, b) { return (a.status === "paid") - (b.status === "paid") || new Date(b.created_at) - new Date(a.created_at); });
      box.innerHTML = list.length ? '<div class="table-scroll"><table class="table stack"><thead><tr><th>Usuario</th><th>Pedido</th><th>Enviar a</th><th class="r">Monto</th><th class="r">Estado</th></tr></thead><tbody>' + list.map(function (f) {
        const u = owner(f);
        return '<tr><td data-m="full"><div class="cell-2"><strong>' + esc(u.name || u.trade_name || "—") + "</strong><small>" + esc(u.trade_name || "") + (u.email ? " · " + esc(u.email) : "") + "</small></div></td>" +
          '<td data-m="full"><div class="cell-2"><span>N.º ' + f.number + " · " + refundDetail(f) + "</span><small>" + whenShort(f.created_at) + "</small></div></td>" +
          '<td data-m="full"><div class="cell-2">' + dest(f) + "</div></td>" +
          '<td class="amount" data-m="end">' + moneyHTML(f.amount, f.currency) + (Number(f.fee) > 0 ? '<small class="adm-fee">Tu gestión ' + money(f.fee, f.currency) + "</small>" : "") + "</td>" +
          '<td class="r" data-m="end">' + (f.status === "paid" ? refundStatus(f) : '<button class="btn btn-primary btn-xs" type="button" data-pay-refund="' + f.id + '">Aprobar</button>') + "</td></tr>";
      }).join("") + "</tbody></table></div>" : '<div class="sheet-body"><p class="muted">No hay pedidos de reembolso.</p></div>';
      $$("[data-pay-refund]", box).forEach(function (b) {
        b.addEventListener("click", function () {
          const f = list.find(function (x) { return x.id === b.dataset.payRefund; });
          confirmAction("Aprobar reembolso", "Confirmá solo si ya enviaste " + money(f.amount, f.currency) + ". El usuario recibe el aviso de que el dinero salió.", "Ya lo envié", async function () {
            const r = await attempt(function () { return window.PN_API.adminMarkRefund(f.id); }, "Reembolso aprobado");
            if (r.ok) { f.status = "paid"; draw(); }
          });
        });
      });
    };
    draw();
  };

  views.admEntidades = function () {
    view.innerHTML = '<div class="page-head"><div><h1>Entidades de origen</h1><p>Bancos y billeteras que ve el comprador. Se aprueba solo si la entidad elegida coincide con la del aviso de Solar Banco.</p></div>' +
      '<div class="page-actions"><button class="btn btn-primary btn-sm" type="button" data-new>' + ICON.plus + "Nueva entidad</button></div></div>" +
      '<section class="sheet" data-picons><div class="sheet-head"><h2>Íconos del checkout</h2></div><div class="picons" data-picon-list></div></section>' +
      '<section class="sheet"><div class="table-scroll"><table class="table stack"><thead><tr><th>En el checkout</th><th>Como figura en el correo</th><th>Identificador del pagador</th><th>Visible</th><th></th></tr></thead><tbody data-rows></tbody></table></div></section>';
    const PICONS = [["solar", "Solar Banco", "Cabecera de los datos de la cuenta"], ["transfer", "Transferencia bancaria", "Método de pago"], ["binance", "Binance Pay", "Método de pago"]];
    const drawIcons = function (cur) {
      $("[data-picon-list]").innerHTML = PICONS.map(function (x) {
        const ic = cur[x[0]];
        return '<div class="picon"><span class="ent-icon lg">' + (ic ? '<img src="' + esc(ic.url) + '" alt="">' : esc(x[1].charAt(0))) + '</span><div><strong>' + x[1] + '</strong><small>' + x[2] + '</small><label class="btn btn-ghost btn-xs" style="margin-top:6px">' + (ic ? "Cambiar" : "Subir ícono") + '<input type="file" accept="image/png,image/jpeg,image/webp" data-picon="' + x[0] + '" hidden></label></div></div>';
      }).join("");
      $$("[data-picon]").forEach(function (inp) {
        inp.addEventListener("change", async function () {
          const f = inp.files[0];
          if (!f) return;
          if (["image/png", "image/jpeg", "image/webp"].indexOf(f.type) < 0) { toast("Usá una imagen PNG, JPG o WebP.", true); return; }
          if (f.size > 250 * 1024) { toast("El ícono pesa más de 250 KB.", true); return; }
          const r = await attempt(async function () { const path = await window.PN_API.uploadEntityIcon(f); await window.PN_API.savePlatformIcon(inp.dataset.picon, path); return path; }, "Ícono actualizado");
          if (r.ok) window.PN_API.platformIcons().then(drawIcons, function () {});
        });
      });
    };
    window.PN_API.platformIcons().then(drawIcons, function () { drawIcons({}); });
    const kind = function (k) { return (ID_KINDS.find(function (x) { return x[0] === k; }) || [0, k])[1]; };
    const draw = function () {
      $("[data-rows]").innerHTML = D.entities.length ? D.entities.map(function (e) {
        return '<tr><td data-m="full"><div class="ent-cell"><span class="ent-icon">' + (e.iconUrl ? '<img src="' + esc(e.iconUrl) + '" alt="">' : esc(e.name.charAt(0).toUpperCase())) + '</span><strong>' + esc(e.name) + '</strong></div></td><td data-m="hide"><span class="mono">' + esc(e.emailName) + '</span></td><td data-m="hide">' + kind(e.idKind) + '</td><td data-m="end">' + (e.active ? '<span class="status st-ok">Sí</span>' : '<span class="status st-off">No</span>') + '</td><td class="r" data-m="end"><button class="btn-text" type="button" data-edit="' + e.id + '">Editar</button></td></tr>';
      }).join("") : '<tr><td colspan="5"><div class="empty-block"><strong>Todavía no cargaste entidades</strong><p>Sin entidades, tus comercios no pueden recibir pagos por transferencia. Cargá cada banco con su nombre en el checkout y el nombre exacto que Solar escribe en el aviso.</p></div></td></tr>';
      $$("[data-edit]").forEach(function (b) { b.addEventListener("click", function () { form(D.entities.find(function (x) { return x.id === b.dataset.edit; })); }); });
    };
    const form = function (e) {
      const isNew = !e;
      let newIcon = null;
      const v = e || { name: "", emailName: "", iconPath: null, iconUrl: null, idKind: "account_last4", active: true, sort: D.entities.length + 1 };
      openDrawer(isNew ? "Nueva entidad" : "Editar entidad",
        '<form novalidate data-ent-form><div class="form-grid">' +
        '<div class="full ent-up"><span class="ent-icon lg" data-icon-prev>' + (v.iconUrl ? '<img src="' + esc(v.iconUrl) + '" alt="">' : esc((v.name || "?").charAt(0).toUpperCase())) + '</span><div><label class="btn btn-ghost btn-sm" for="entIcon" style="cursor:pointer">' + (v.iconUrl ? "Cambiar ícono" : "Subir ícono") + '</label><input id="entIcon" type="file" accept="image/png,image/jpeg,image/webp" data-icon hidden><span class="hint" style="display:block;margin-top:6px">PNG, JPG o WebP cuadrado, hasta 250 KB.</span><span class="err" data-icon-err role="alert" style="display:block"></span></div></div>' +
        field({ name: "name", label: "Nombre en el checkout", value: v.name, rules: "required", full: true, hint: "Ej.: Banco GNB" }) +
        field({ name: "emailName", label: "Nombre en el correo de Solar", value: v.emailName, rules: "required", full: true, hint: "Tal como aparece en la línea Entidad del aviso." }) +
        field({ name: "idKind", label: "Identificador del pagador", type: "select", value: v.idKind, options: ID_KINDS, full: true }) +
        field({ name: "sort", label: "Orden", value: v.sort, rules: "integer", attrs: ' inputmode="numeric"' }) +
        '<label class="check full"><input type="checkbox" name="active"' + (v.active ? " checked" : "") + "><span>Visible en el checkout</span></label></div>" +
        '<div class="form-actions">' + (isNew ? "" : '<button class="btn-text danger" type="button" data-del style="margin-right:auto">Eliminar</button>') + '<button class="btn btn-ghost btn-sm" type="button" data-drawer-cancel>Cancelar</button><button class="btn btn-primary btn-sm" type="submit">Guardar</button></div></form>',
        function (body) {
          $("[data-drawer-cancel]", body).addEventListener("click", closeDrawer);
          $("[data-icon]", body).addEventListener("change", function (ev) {
            const f = ev.target.files[0], er = $("[data-icon-err]", body);
            er.textContent = "";
            if (!f) return;
            if (["image/png", "image/jpeg", "image/webp"].indexOf(f.type) < 0) { er.textContent = "Usá una imagen PNG, JPG o WebP."; ev.target.value = ""; return; }
            if (f.size > 250 * 1024) { er.textContent = "El ícono pesa más de 250 KB."; ev.target.value = ""; return; }
            newIcon = f;
            $("[data-icon-prev]", body).innerHTML = '<img src="' + URL.createObjectURL(f) + '" alt="">';
          });
          const del = $("[data-del]", body);
          if (del) del.addEventListener("click", function () {
            confirmAction("Eliminar entidad", "Los compradores dejarán de ver " + e.name + ". Si solo querés ocultarla, desactivá «Visible en el checkout».", "Eliminar", async function () {
              const r = await attempt(function () { return window.PN_API.deleteEntity(e.id); }, "Entidad eliminada");
              if (r.ok) { D.entities = D.entities.filter(function (x) { return x !== e; }); closeDrawer(); draw(); }
            });
          });
          bindForm($("[data-ent-form]", body), async function (fd, f) {
            const draft = { id: isNew ? null : e.id, name: fd.get("name").trim(), emailName: fd.get("emailName").trim(), idKind: fd.get("idKind"), iconPath: v.iconPath, active: !!fd.get("active"), sort: Number(fd.get("sort") || 0) };
            const r = await submitting(f, async function () { if (newIcon) draft.iconPath = await window.PN_API.uploadEntityIcon(newIcon); return window.PN_API.saveEntity(draft); }, isNew ? "Entidad creada" : "Entidad actualizada", { "23505": "Ya existe una entidad con ese nombre." });
            if (!r.ok) return;
            if (isNew) D.entities.push(r.value); else Object.assign(e, r.value);
            D.entities.sort(function (a, b) { return a.sort - b.sort || a.name.localeCompare(b.name); });
            closeDrawer(); draw();
          });
        });
    };
    $("[data-new]").addEventListener("click", function () { form(null); });
    draw();
  };

  function fmtMb(mb) { return !mb ? "—" : mb >= 1024 ? nf0.format(mb / 1024) + " GB" : mb + " MB"; }
  views.admPlanes = function () {
    view.innerHTML = '<div class="page-head"><div><h1>Planes</h1><p>Planes mensuales que ven los comercios al darse de alta.</p></div>' +
      '<div class="page-actions"><button class="btn btn-primary btn-sm" type="button" data-new>' + ICON.plus + "Nuevo plan</button></div></div>" +
      '<section class="sheet"><div class="table-scroll"><table class="table stack"><thead><tr><th>Plan</th><th class="r">Precio mensual</th><th class="r">Transferencia</th><th class="r">Binance Pay</th><th class="r">Espacio</th><th>Visible</th><th></th></tr></thead><tbody data-rows></tbody></table></div></section>';
    const draw = function () {
      $("[data-rows]").innerHTML = D.plans.length ? D.plans.map(function (p) {
        return '<tr><td data-m="full"><div class="cell-2"><strong>' + esc(p.name) + "</strong>" + (p.description ? "<small>" + esc(p.description) + "</small>" : "") + '</div></td><td class="amount">' + moneyHTML(p.price, "PYG") + '</td><td class="r num" data-m="hide">' + (p.included ? nf0.format(p.included) : "A convenir") + '</td><td class="r num" data-m="hide">' + (p.includedBinance ? nf0.format(p.includedBinance) : "—") + '</td><td class="r num" data-m="hide">' + fmtMb(p.storageMb) + '</td><td data-m="end">' + (p.active ? '<span class="status st-ok">Sí</span>' : '<span class="status st-off">No</span>') + '</td><td class="r" data-m="end"><button class="btn-text" type="button" data-edit="' + p.id + '">Editar</button></td></tr>';
      }).join("") : '<tr><td colspan="7"><div class="empty-block"><strong>Todavía no hay planes</strong><p>Mientras no cargues planes, los comercios solicitan la activación y se les propone un plan al contactarlos.</p></div></td></tr>';
      $$("[data-edit]").forEach(function (b) { b.addEventListener("click", function () { form(D.plans.find(function (x) { return x.id === b.dataset.edit; })); }); });
    };
    const form = function (p) {
      const isNew = !p;
      const v = p || { name: "", price: "", priceUsd: "", included: "", includedBinance: "", storageMb: "", description: "", active: true, sort: D.plans.length + 1 };
      openDrawer(isNew ? "Nuevo plan" : "Editar plan",
        '<form novalidate data-plan-form><div class="form-grid">' +
        field({ name: "name", label: "Nombre", value: v.name, rules: "required", full: true }) +
        field({ name: "price", label: "Precio mensual", value: v.price, rules: "required integer", addon: "Gs.", attrs: ' inputmode="numeric"' }) +
        field({ name: "priceUsd", label: "Precio en dólares (Binance Pay)", value: v.priceUsd || "", rules: "positive", addon: "US$", attrs: ' inputmode="decimal"', hint: "Vacío si no se cobra por Binance Pay." }) +
        field({ name: "included", label: "Transferencias por mes", value: v.included || "", rules: "integer", attrs: ' inputmode="numeric"', hint: "Vacío si es a convenir." }) +
        field({ name: "includedBinance", label: "Binance Pay por mes", value: v.includedBinance || "", rules: "integer", attrs: ' inputmode="numeric"' }) +
        (D.stores ? field({ name: "maxStores", label: "Comercios por cuenta", value: v.maxStores || 1, rules: "required integer", attrs: ' inputmode="numeric"' }) : "") +
        field({ name: "storageMb", label: "Espacio para comprobantes", value: v.storageMb || "", rules: "integer", addon: "MB", attrs: ' inputmode="numeric"', hint: "Al llenarse se borran los comprobantes más viejos." }) +
        field({ name: "description", label: "Descripción corta", value: v.description, full: true, hint: "Opcional" }) +
        field({ name: "sort", label: "Orden", value: v.sort, rules: "integer", attrs: ' inputmode="numeric"' }) +
        '<label class="check full"><input type="checkbox" name="active"' + (v.active ? " checked" : "") + "><span>Visible para los comercios</span></label></div>" +
        '<div class="form-actions">' + (isNew ? "" : '<button class="btn-text danger" type="button" data-del style="margin-right:auto">Eliminar</button>') + '<button class="btn btn-ghost btn-sm" type="button" data-drawer-cancel>Cancelar</button><button class="btn btn-primary btn-sm" type="submit">Guardar</button></div></form>',
        function (body) {
          $("[data-drawer-cancel]", body).addEventListener("click", closeDrawer);
          const del = $("[data-del]", body);
          if (del) del.addEventListener("click", function () {
            confirmAction("Eliminar plan", "Los comercios que lo eligieron quedan sin plan asignado. Si solo querés ocultarlo, desactivá «Visible para los comercios».", "Eliminar", async function () {
              const r = await attempt(function () { return window.PN_API.deletePlan(p.id); }, "Plan eliminado");
              if (r.ok) { D.plans = D.plans.filter(function (x) { return x !== p; }); closeDrawer(); draw(); }
            });
          });
          bindForm($("[data-plan-form]", body), async function (fd, f) {
            const draft = { id: isNew ? null : p.id, name: fd.get("name").trim(), price: Number(fd.get("price")), priceUsd: fd.get("priceUsd") ? Number(String(fd.get("priceUsd")).replace(",", ".")) : null, included: fd.get("included") ? Number(fd.get("included")) : null, includedBinance: fd.get("includedBinance") ? Number(fd.get("includedBinance")) : null, storageMb: fd.get("storageMb") ? Number(fd.get("storageMb")) : null, maxStores: Number(fd.get("maxStores")) || null, description: fd.get("description").trim(), active: !!fd.get("active"), sort: Number(fd.get("sort") || 0) };
            const r = await submitting(f, function () { return window.PN_API.savePlan(draft); }, isNew ? "Plan creado" : "Plan actualizado");
            if (!r.ok) return;
            if (isNew) D.plans.push(r.value); else Object.assign(p, r.value);
            D.plans.sort(function (a, b) { return a.sort - b.sort || a.price - b.price; });
            closeDrawer(); draw();
          });
        });
    };
    $("[data-new]").addEventListener("click", function () { form(null); });
    draw();
    window.PN_API.creditPrice().then(function (c) {
      if (!c || currentName !== "admPlanes") return;
      view.insertAdjacentHTML("beforeend", '<section class="sheet"><div class="sheet-head"><h2>Créditos<span class="sub">Precio por verificación suelta</span></h2></div><form novalidate data-price-form><div class="sheet-body"><div class="form-grid">' +
        field({ name: "pyg", label: "Precio por crédito", value: c.pyg, rules: "required integer", addon: "Gs.", attrs: ' inputmode="numeric"' }) +
        field({ name: "usd", label: "Precio en dólares (Binance Pay)", value: c.usd == null ? "" : String(c.usd).replace(".", ","), rules: "positive", addon: "US$", attrs: ' inputmode="decimal"' }) +
        field({ name: "min", label: "Compra mínima", value: c.min, rules: "required integer", attrs: ' inputmode="numeric"' }) +
        '</div></div><div class="form-actions"><button class="btn btn-primary btn-sm" type="submit">Guardar</button></div></form></section>');
      const f = $("[data-price-form]", view);
      bindForm(f, async function (fd) {
        await submitting(f, function () { return window.PN_API.saveCreditPrice({ pyg: Number(fd.get("pyg")), usd: fd.get("usd") ? Number(String(fd.get("usd")).replace(",", ".")) : null, min: Number(fd.get("min")) }); }, "Precio actualizado");
      });
    });
  };

  /* ================= Enrutado ================= */
  const TITLES = { dashboard: "Dashboard", estadisticas: "Estadísticas", comercio: "Mi comercio", productos: "Mis productos", links: "Links de pago", movimientos: "Movimientos", ordenes: "Órdenes", deudas: "Deudas", api: "API key", webhook: "Webhook", notificaciones: "Notificaciones", uso: "Uso", cuenta: "Mi cuenta", configuracion: "Configuración", admComercios: "Comercios", admComercio: "Comercios", admUsuarios: "Usuarios", admReembolsos: "Reembolsos", admEntidades: "Entidades de origen", admPlanes: "Planes" };
  let currentName = null;
  function route() {
    const hash = location.hash.replace(/^#\/?/, "");
    const parts = hash.split("?");
    const ADMIN_ROUTES = { "admin-comercios": "admComercios", "admin-comercio": "admComercio", "admin-usuarios": "admUsuarios", "admin-reembolsos": "admReembolsos", "admin-entidades": "admEntidades", "admin-planes": "admPlanes" };
    const asked = ADMIN_ROUTES[parts[0]] || parts[0];
    const name = views[asked] && (!/^adm/.test(asked) || D.user.isAdmin) ? asked : "dashboard";
    const params = new URLSearchParams(parts[1] || "");
    chartHosts.length = 0;
    view.classList.remove("view-enter"); void view.offsetWidth; view.classList.add("view-enter");
    other = null;
    views[name](params);
    $$(".side-nav a").forEach(function (a) { if (a.dataset.route === (name === "admComercio" ? "admComercios" : name)) a.setAttribute("aria-current", "page"); else a.removeAttribute("aria-current"); });
    document.title = TITLES[name] + " · Paynext";
    if (name !== currentName) { window.scrollTo(0, 0); view.focus({ preventScroll: true }); }
    currentName = name;
    closeSide();
    if (/^(dashboard|estadisticas|ordenes|movimientos)$/.test(name)) {
      refreshOrders().then(function (changed) {
        if (changed && currentName === name && drawer.hidden && modal.hidden) views[name](params);
      });
    }
  }
  window.addEventListener("hashchange", route);

  /* Menú lateral en móvil */
  const side = $("#side"), scrim = $(".side-scrim"), openBtn = $("[data-side-open]");
  function openSide() { side.classList.add("is-open"); scrim.hidden = false; openBtn.setAttribute("aria-expanded", "true"); }
  function closeSide() { side.classList.remove("is-open"); scrim.hidden = true; openBtn.setAttribute("aria-expanded", "false"); }
  openBtn.addEventListener("click", openSide);
  $$("[data-side-close]").forEach(function (b) { b.addEventListener("click", closeSide); });

  /* Búsqueda global */
  $("[data-search]").addEventListener("submit", function (e) {
    e.preventDefault();
    const q = $("#q").value.trim();
    const exact = D.orders.find(function (o) { return o.id.toLowerCase() === q.toLowerCase() || o.reference === q; });
    if (exact) showOrder(exact);
    orderTab = "all"; orderPage = 0;
    location.hash = "#/ordenes" + (q ? "?q=" + encodeURIComponent(q) : "");
    if (exact) setTimeout(function () { openOrder(exact.id); }, 60);
  });

  function bindText() {
    $$("[data-bind]").forEach(function (el) {
      const path = el.dataset.bind.split(".");
      if (el.dataset.bind === "merchant.initial" && D.merchant.logoUrl) { el.innerHTML = '<img src="' + esc(D.merchant.logoUrl) + '" alt="" style="width:100%;height:100%;object-fit:cover;border-radius:inherit">'; el.style.overflow = "hidden"; }
      else el.textContent = D[path[0]][path[1]];
    });
  }

  if (D.user.isAdmin) {
    const ico = function (d) { return '<svg viewBox="0 0 20 20" aria-hidden="true"><path d="' + d + '"/></svg>'; };
    const nav = $(".side-nav");
    nav.insertAdjacentHTML("beforeend", '<p class="side-group" id="g-adm">Administración</p><ul aria-labelledby="g-adm">' +
      '<li><a href="#/admin-comercios" data-route="admComercios">' + ico("M3 8l1.5-4h11L17 8M3 8v9h14V8M3 8h14M8 17v-5h4v5") + 'Comercios<span class="nav-count" data-review-count></span></a></li>' +
      '<li><a href="#/admin-entidades" data-route="admEntidades">' + ico("M2.5 8L10 3.5 17.5 8M4 8v7M8 8v7M12 8v7M16 8v7M2.5 17h15") + 'Entidades</a></li>' +
      '<li><a href="#/admin-usuarios" data-route="admUsuarios">' + ico("M7 9a3 3 0 100-6 3 3 0 000 6zM2 17a5 5 0 0110 0M13.5 9a2.5 2.5 0 100-5M14 12.5a4.500 4.500 0 014 4.500") + "Usuarios</a></li>" +
      '<li><a href="#/admin-reembolsos" data-route="admReembolsos">' + ico("M4 8h9a4 4 0 010 8H8M4 8l3-3M4 8l3 3") + "Reembolsos</a></li>" +
      '<li><a href="#/admin-planes" data-route="admPlanes">' + ico("M4 4h12v12H4zM4 8h12M8 8v8") + "Planes</a></li></ul>");
    window.PN_API.adminMerchants().then(function (rows) { const n = rows.filter(function (m) { return m.accountStatus === "pending_review"; }).length; $("[data-review-count]").textContent = n || ""; }, function () {});
  }
  $("[data-logout]").addEventListener("click", function () { window.PN_API.signOut("local"); });

  /* ---------- Campanita de avisos ---------- */
  (function bell() {
    const root = $("[data-bell]"), btn = $("[data-bell-btn]"), pop = $("[data-bell-pop]"), dot = $("[data-bell-n]");
    let list = [], open = false;
    const ROUTE = { payment_verified: "#/ordenes", payment_review: "#/ordenes", payment_rejected: "#/ordenes", plan_status: "#/uso", refund_status: "#/uso", admin_refund: "#/admin-reembolsos", account_approved: "#/dashboard", admin_new_merchant: "#/admComercios", admin_activation_request: "#/admComercios", admin_plan_paid: "#/admComercios", admin_plan_expiry: "#/admComercios" };
    const ago = function (iso) {
      const m = Math.max(0, Math.round((Date.now() - new Date(iso)) / 60000));
      if (m < 1) return "ahora";
      if (m < 60) return "hace " + m + " min";
      if (m < 1440) return "hace " + Math.round(m / 60) + " h";
      return whenShort(iso);
    };
    const unread = function () { return list.filter(function (n) { return !n.read_at; }); };
    const draw = function () {
      const n = unread().length;
      dot.hidden = !n; dot.textContent = n > 9 ? "9+" : String(n);
      btn.setAttribute("aria-label", n ? "Notificaciones, " + n + " sin leer" : "Notificaciones");
      if (!open) return;
      pop.innerHTML = '<div class="bell-head"><strong>Notificaciones</strong>' + (n ? '<button class="btn-text" type="button" data-bell-all>Marcar como leídas</button>' : "") + "</div>" +
        (list.length ? '<ul class="bell-list">' + list.map(function (x) {
          const lines = String(x.body).split("\n");
          return '<li><button type="button" class="bell-item' + (x.read_at ? "" : " is-new") + '" data-n="' + x.id + '" data-k="' + esc(x.kind) + '"><strong>' + esc(lines[0]) + "</strong>" + (lines[1] ? "<span>" + lines.slice(1).map(esc).join("<br>") + "</span>" : "") + "<small>" + ago(x.created_at) + "</small></button></li>";
        }).join("") + "</ul>" : '<p class="bell-empty">Todavía no tenés notificaciones.</p>');
      const all = $("[data-bell-all]", pop);
      if (all) all.addEventListener("click", function () { mark(null); });
      $$("[data-n]", pop).forEach(function (b) {
        b.addEventListener("click", function () {
          mark([Number(b.dataset.n)]); setOpen(false);
          const num = /ORD-\d+/.exec(b.textContent), o = num && D.orders.find(function (x) { return x.id === num[0]; });
          if (o && ROUTE[b.dataset.k] === "#/ordenes") { showOrder(o); setTimeout(function () { openOrder(o.id); }, 60); }
          if (ROUTE[b.dataset.k]) location.hash = ROUTE[b.dataset.k];
        });
      });
    };
    const mark = function (ids) {
      list.forEach(function (x) { if (!x.read_at && (!ids || ids.indexOf(x.id) >= 0)) x.read_at = new Date().toISOString(); });
      draw();
      window.PN_API.markNotificationsRead(ids).catch(function () { /* se reintenta al abrir */ });
    };
    const setOpen = function (v) { open = v; pop.hidden = !v; btn.setAttribute("aria-expanded", v); draw(); };
    const load = function () { return window.PN_API.notifications().then(function (r) { list = r; root.hidden = false; draw(); }, function () { /* sin campanita hasta que exista la tabla */ }); };
    btn.addEventListener("click", function () { setOpen(!open); });
    document.addEventListener("click", function (e) { if (open && !root.contains(e.target)) setOpen(false); });
    document.addEventListener("keydown", function (e) { if (open && e.key === "Escape") { setOpen(false); btn.focus(); } });
    document.addEventListener("visibilitychange", function () { if (!document.hidden) load(); });
    load(); setInterval(function () { if (!document.hidden) load(); }, 30000);
  })();
  bindText();
  renderStoreChip();
  updateBadges();
  route();
})();
