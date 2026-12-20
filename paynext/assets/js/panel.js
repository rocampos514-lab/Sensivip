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
      if (!modal.hidden) closeModal();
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
    ruc: function (v) { return /^\d{5,8}-\d$/.test(v.trim()) || "El RUC debe tener el formato 80012345-6."; },
    url: function (v) { return !v || /^https?:\/\/[^\s.]+\.[^\s]{2,}$/.test(v) || "Ingresá una dirección web completa."; },
    https: function (v) { return /^https:\/\/[^\s.]+\.[^\s]{2,}$/.test(v.trim()) || "La URL debe empezar con https://"; },
    positive: function (v) { return v === "" || (Number(v.replace(",", ".")) > 0) || "Ingresá un monto mayor a cero."; },
    integer: function (v) { return v === "" || /^\d+$/.test(v) || "Usá solo números enteros."; },
    account: function (v) { return /^\d{6,20}$/.test(v.replace(/[\s-]/g, "")) || "Entre 6 y 20 dígitos."; },
    slug: function (v) { return /^[a-z0-9]+(-[a-z0-9]+)*$/.test(v) || "Solo minúsculas, números y guiones."; },
    ipv4: function (v) { return /^((25[0-5]|2[0-4]\d|1\d\d|[1-9]?\d)\.){3}(25[0-5]|2[0-4]\d|1\d\d|[1-9]?\d)$/.test(v.trim()) || "Ingresá una IPv4 válida."; },
    telegram: function (v) { return !v || /^@[A-Za-z0-9_]{5,32}$/.test(v) || "Usuario de Telegram, por ejemplo @comercio_py."; },
    minutes: function (v) { const n = Number(v); return (/^\d+$/.test(v) && n >= 5 && n <= 1440) || "Entre 5 y 1440 minutos."; },
    password: function (v) { return v.length >= 10 || "Mínimo 10 caracteres."; },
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
    const rawMax = Math.max.apply(null, totals) || 1;
    const step = niceStep(rawMax / 4);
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
  function rangeDays(n) { return D.daily.slice(-n); }
  function sumDays(days) {
    return days.reduce(function (a, d) {
      a.tCount += d.transfer.count; a.bCount += d.binance.count; a.pyg += d.transfer.pyg; a.usd += d.binance.usd;
      a.created += d.created; a.failed += d.transfer.failed + d.binance.failed; return a;
    }, { tCount: 0, bCount: 0, pyg: 0, usd: 0, created: 0, failed: 0 });
  }
  function monthToDate(offsetMonths) {
    const ref = new Date(Date.UTC(NOWL.getUTCFullYear(), NOWL.getUTCMonth() - offsetMonths, 1));
    const lastDay = NOWL.getUTCDate();
    return D.daily.filter(function (d) {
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
    const list = D.orders.filter(function (o) { return o.verifySeconds && (!method || o.method === method); });
    if (!list.length) return 0;
    return Math.round(list.reduce(function (a, o) { return a + o.verifySeconds; }, 0) / list.length);
  }
  function pendingCount() { return D.orders.filter(function (o) { return o.status === "pending" || o.status === "review"; }).length; }
  function updateBadges() { $("[data-pending-count]").textContent = pendingCount() || ""; }

  /* ================= Vistas ================= */
  const views = {};

  /* ---------- Dashboard ---------- */
  views.dashboard = function () {
    const cur = sumDays(monthToDate(0));
    const prev = sumDays(monthToDate(1));
    const hour = NOWL.getUTCHours();
    const hello = hour < 12 ? "Buenos días" : hour < 19 ? "Buenas tardes" : "Buenas noches";
    const waiting = pendingCount();
    const last30 = rangeDays(30);
    const total = cur.tCount + cur.bCount;
    const rate = total / (cur.created || 1) * 100;
    const review = D.orders.filter(function (o) { return o.status === "review"; });

    view.innerHTML =
      '<div class="page-head"><div><h1>' + hello + ", " + esc(D.user.name.split(" ")[0]) + "</h1>" +
      "<p>" + DAYS[NOWL.getUTCDay()].replace(/^./, function (c) { return c.toUpperCase(); }) + " " + NOWL.getUTCDate() + " de diciembre" +
      (waiting ? " · " + waiting + (waiting === 1 ? " orden necesita" : " órdenes necesitan") + " atención" : "") + "</p></div>" +
      '<div class="page-actions"><a class="btn btn-ghost btn-sm" href="#/ordenes">Ver órdenes</a></div></div>' +

      '<section class="sheet"><dl class="kpis">' +
      kpi("Cobrado en guaraníes", moneyHTML(cur.pyg, "PYG"), delta(cur.pyg, prev.pyg) + " frente a noviembre") +
      kpi("Cobrado en dólares", moneyHTML(cur.usd, "USD"), delta(cur.usd, prev.usd) + " frente a noviembre") +
      kpi("Pagos verificados", nf0.format(total), nf0.format(rate).replace(".", ",") + " % de las órdenes creadas") +
      kpi("Verificación promedio", secs(avgVerify()), "Binance Pay " + secs(avgVerify("binance")) + " · Transferencia " + secs(avgVerify("transfer"))) +
      "</dl></section>" +

      (review.length ? '<section class="sheet" style="margin-top:20px;border-color:#F1D9B0;background:#FFFCF6"><div class="sheet-head" style="border:0">' +
        "<div><h2>" + review.length + (review.length === 1 ? " pago en revisión" : " pagos en revisión") + '</h2><p class="muted" style="font-size:13.5px;margin-top:2px">' +
        esc(review[0].id) + " · el monto recibido no coincide con la orden. Revisalo antes de entregar el pedido.</p></div>" +
        '<button class="btn btn-ghost btn-sm" type="button" data-open-order="' + esc(review[0].id) + '">Revisar</button></div></section>' : "") +

      '<section class="sheet"><div class="sheet-head"><h2>Pagos verificados<span class="sub">Últimos 30 días</span></h2>' +
      '<div class="legend"><span><i class="sw-transfer"></i>Transferencia</span><span><i class="sw-binance"></i>Binance Pay</span></div></div>' +
      '<div class="chart-wrap" data-chart-main></div></section>' +

      '<div class="split"><section class="sheet"><div class="sheet-head"><h2>Últimas órdenes</h2><a class="btn-text" href="#/ordenes">Ver todas</a></div>' +
      '<div class="table-scroll"><table class="table stack"><thead><tr><th>Orden</th><th>Cliente</th><th>Método</th><th class="r">Monto</th><th>Estado</th></tr></thead><tbody>' +
      D.orders.slice(0, 7).map(function (o) {
        return '<tr class="is-link" data-open-order="' + o.id + '" tabindex="0"><td><div class="cell-2"><strong>' + o.id + "</strong><small>" + whenShort(o.createdAt) + "</small></div></td>" +
          '<td data-m="hide">' + esc(o.customer) + '</td><td data-m="hide">' + methodTag(o.method) + '</td><td class="amount" data-m="end">' + moneyHTML(o.amount, o.currency) + "</td><td>" + statusPill(o.status) + "</td></tr>";
      }).join("") + "</tbody></table></div></section>" +

      '<div><section class="sheet"><div class="sheet-head"><h2>Por método<span class="sub">Diciembre</span></h2></div><div class="sheet-body">' +
      '<div class="split-bar" role="img" aria-label="Transferencia ' + Math.round(cur.tCount / total * 100) + " %, Binance Pay " + Math.round(cur.bCount / total * 100) + ' %">' +
      '<span class="sw-transfer" style="width:' + (cur.tCount / total * 100) + '%"></span><span class="sw-binance" style="width:' + (cur.bCount / total * 100) + '%"></span></div>' +
      '<ul class="method-list"><li><i class="sw-transfer"></i><span class="m-name">Transferencia bancaria</span><span class="m-val">' + money(cur.pyg, "PYG") + '</span><span class="m-sub">' + nf0.format(cur.tCount) + " pagos · " + Math.round(cur.tCount / total * 100) + " %</span></li>" +
      '<li><i class="sw-binance"></i><span class="m-name">Binance Pay</span><span class="m-val">' + money(cur.usd, "USD") + '</span><span class="m-sub">' + nf0.format(cur.bCount) + " pagos · " + Math.round(cur.bCount / total * 100) + " %</span></li></ul>" +
      "</div></section>" +
      '<section class="sheet"><div class="sheet-head"><h2>Lectura de pagos</h2><a class="btn-text" href="#/comercio">Gestionar</a></div><ul class="channel-list">' +
      '<li><div><div class="ch-name">Correo bancario</div><div class="ch-meta">' + esc(D.channels.mailbox.address) + " · " + D.channels.mailbox.lastRead + '</div></div><span class="status st-ok">Conectado</span></li>' +
      '<li><div><div class="ch-name">Binance Pay</div><div class="ch-meta">Pay ID ' + esc(D.channels.binance.payId) + " · " + D.channels.binance.lastSync + '</div></div><span class="status st-ok">Conectado</span></li>' +
      '<li><div><div class="ch-name">Webhook</div><div class="ch-meta">' + D.deliveries.filter(function (d) { return d.code !== 200; }).length + ' entregas con error en 24 h</div></div><span class="status st-review">Con errores</span></li>' +
      "</ul></section></div></div>";

    mountChart($("[data-chart-main]"), {
      label: "Pagos verificados por día, últimos 30 días",
      colors: ["#024BE5", "#D97A06"],
      data: last30.map(function (d) {
        return {
          label: dateShort(d.date),
          values: [d.transfer.count, d.binance.count],
          tip: "<strong>" + dayLabel(d.date + "T12:00:00-03:00") + '</strong><div class="row"><span>Transferencia</span><span>' + d.transfer.count + '</span></div><div class="row"><span>Binance Pay</span><span>' + d.binance.count + '</span></div><div class="row"><span>Total</span><span>' + (d.transfer.count + d.binance.count) + "</span></div>"
        };
      })
    });
  };
  function kpi(label, value, foot) {
    return '<div class="kpi"><dt>' + label + "</dt><dd>" + value + '</dd><div class="kpi-foot">' + foot + "</div></div>";
  }

  /* ---------- Estadísticas ---------- */
  let statsRange = 30;
  views.estadisticas = function () {
    const days = rangeDays(statsRange);
    const prevDays = D.daily.slice(-statsRange * 2, -statsRange);
    const s = sumDays(days), p = sumDays(prevDays);
    const verified = s.tCount + s.bCount;
    const detected = verified + s.failed + Math.round(verified * 0.03);
    const conv = verified / s.created * 100;
    const pConv = (p.tCount + p.bCount) / (p.created || 1) * 100;

    const buckets = [["Menos de 10 s", 0, 10], ["10 a 30 s", 10, 30], ["30 s a 1 min", 30, 60], ["1 a 2 min", 60, 120], ["Más de 2 min", 120, 1e9]];
    const vs = D.orders.filter(function (o) { return o.verifySeconds; });
    const bucketCounts = buckets.map(function (b) { return vs.filter(function (o) { return o.verifySeconds >= b[1] && o.verifySeconds < b[2]; }).length; });
    const bMax = Math.max.apply(null, bucketCounts);

    const top = D.products.map(function (pr) {
      return { p: pr, revenue: pr.price * pr.sold * statsRange / 90 };
    }).sort(function (a, b) {
      const av = a.p.currency === "USD" ? a.revenue * 7350 : a.revenue;
      const bv = b.p.currency === "USD" ? b.revenue * 7350 : b.revenue;
      return bv - av;
    }).slice(0, 6);

    view.innerHTML =
      '<div class="page-head"><div><h1>Estadísticas</h1><p>' + dateLong(days[0].date) + " – " + dateLong(days[days.length - 1].date) + "</p></div>" +
      '<div class="page-actions"><div class="seg" role="group" aria-label="Período">' +
      [7, 30, 90].map(function (n) { return '<button type="button" data-range="' + n + '" aria-pressed="' + (n === statsRange) + '">' + n + " días</button>"; }).join("") +
      "</div></div></div>" +

      '<section class="sheet"><dl class="kpis">' +
      kpi("Órdenes creadas", nf0.format(s.created), delta(s.created, p.created) + " período anterior") +
      kpi("Pagos verificados", nf0.format(verified), delta(verified, p.tCount + p.bCount) + " período anterior") +
      kpi("Conversión", nf2.format(conv).replace(/,?0+$/, "") + " %", (conv >= pConv ? '<span class="delta up">+' : '<span class="delta down">−') + Math.abs(conv - pConv).toFixed(1).replace(".", ",") + " pts</span> período anterior") +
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
      '<p class="muted" style="font-size:13px;margin-top:14px">' + nf0.format(s.created - detected) + " órdenes vencieron sin recibir pago.</p></div></section>" +
      '<section class="sheet"><div class="sheet-head"><h2>Tiempo de verificación</h2><span class="muted" style="font-size:13px">Últimas ' + vs.length + " órdenes</span></div><div class=\"sheet-body\">" +
      buckets.map(function (b, i) { return funnelRow(b[0], bucketCounts[i], bMax, true); }).join("") +
      "</div></section></div>" +

      '<section class="sheet"><div class="sheet-head"><h2>Productos más vendidos</h2><a class="btn-text" href="#/productos">Ver catálogo</a></div>' +
      '<div class="table-scroll"><table class="table stack"><thead><tr><th>Producto</th><th class="r">Unidades</th><th class="r">Precio</th><th class="r">Ingresos</th></tr></thead><tbody>' +
      top.map(function (t) {
        const units = Math.max(1, Math.round(t.p.sold * statsRange / 90));
        return '<tr><td data-m="full"><div class="prod-name"><span class="prod-thumb">' + initials(t.p.name) + "</span><div class=\"cell-2\"><strong>" + esc(t.p.name) + '</strong><small class="mono">' + t.p.sku + "</small></div></div></td>" +
          '<td class="r num">' + units + ' u.</td><td class="r num" data-m="hide">' + money(t.p.price, t.p.currency) + '</td><td class="amount" data-m="end">' + moneyHTML(t.p.price * units, t.p.currency) + "</td></tr>";
      }).join("") + "</tbody></table></div></section>";

    $$("[data-range]").forEach(function (b) {
      b.addEventListener("click", function () { statsRange = +b.dataset.range; views.estadisticas(); });
    });
    const fmtLabel = function (d) { return statsRange <= 7 ? DAYS[toLocal(d.date).getUTCDay()].slice(0, 3) + " " + toLocal(d.date).getUTCDate() : dateShort(d.date); };
    mountChart($("[data-chart-pyg]"), {
      label: "Monto cobrado por transferencia por día", colors: ["#024BE5"], height: 210, format: compact,
      data: days.map(function (d) { return { label: fmtLabel(d), values: [d.transfer.pyg], tip: "<strong>" + dateLong(d.date) + '</strong><div class="row"><span>' + d.transfer.count + ' pagos</span><span>' + money(d.transfer.pyg, "PYG") + "</span></div>" }; })
    });
    mountChart($("[data-chart-usd]"), {
      label: "Monto cobrado por Binance Pay por día", colors: ["#D97A06"], height: 210,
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
  views.comercio = function () {
    const m = D.merchant, c = D.channels;
    view.innerHTML =
      '<div class="page-head"><div><h1>Mi comercio</h1><p>Datos que ven tus clientes al pagar y cuentas donde recibís el dinero.</p></div></div>' +
      '<section class="sheet"><div class="merchant-head"><div class="merchant-logo" aria-hidden="true">K</div><div><h2 data-merchant-name>' + esc(m.tradeName) + "</h2>" +
      "<dl><div><dt>RUC</dt><dd>" + esc(m.ruc) + "</dd></div><div><dt>ID de comercio</dt><dd class=\"mono\">" + esc(m.merchantId) + "</dd></div><div><dt>Alta</dt><dd>" + dateLong(m.createdAt) + "</dd></div></dl></div>" +
      '<span class="status st-ok">Comercio verificado</span></div></section>' +

      '<section class="sheet"><div class="sheet-head"><h2>Cuentas de cobro</h2><button class="btn btn-ghost btn-sm" type="button" data-add-account>' + ICON.plus + "Agregar cuenta bancaria</button></div>" +
      '<ul class="acct-list" data-accounts></ul></section>' +

      '<section class="sheet"><div class="sheet-head"><h2>Datos del comercio</h2></div><form novalidate data-merchant-form><div class="sheet-body"><div class="form-grid">' +
      field({ name: "tradeName", label: "Nombre comercial", value: m.tradeName, rules: "required", hint: "Aparece en tus links de pago." }) +
      field({ name: "legalName", label: "Razón social", value: m.legalName, rules: "required" }) +
      field({ name: "ruc", label: "RUC", value: m.ruc, rules: "required ruc", attrs: ' inputmode="numeric"' }) +
      field({ name: "category", label: "Rubro", type: "select", value: m.category, options: ["Electrónica y accesorios", "Indumentaria y calzado", "Alimentos y bebidas", "Servicios profesionales", "Educación", "Salud y bienestar", "Software y suscripciones", "Otro"] }) +
      field({ name: "email", label: "Correo de contacto", type: "email", value: m.email, rules: "required email" }) +
      field({ name: "phone", label: "Teléfono", type: "tel", value: m.phone, rules: "phone" }) +
      field({ name: "website", label: "Sitio web", type: "url", value: m.website, rules: "url", placeholder: "https://" }) +
      field({ name: "city", label: "Ciudad", value: m.city, rules: "required" }) +
      field({ name: "address", label: "Dirección", value: m.address, full: true }) +
      '</div></div><div class="form-actions"><span class="note">Los cambios de razón social y RUC se revisan en 24 horas hábiles.</span><button class="btn btn-ghost btn-sm" type="reset">Descartar</button><button class="btn btn-primary btn-sm" type="submit">Guardar cambios</button></div></form></section>';

    renderAccounts();
    bindForm($("[data-merchant-form]"), function (fd) {
      m.tradeName = fd.get("tradeName"); m.legalName = fd.get("legalName"); m.ruc = fd.get("ruc"); m.category = fd.get("category");
      m.email = fd.get("email"); m.phone = fd.get("phone"); m.website = fd.get("website"); m.city = fd.get("city"); m.address = fd.get("address");
      $("[data-merchant-name]").textContent = m.tradeName;
      bindText();
      toast("Datos del comercio guardados");
    });
    $("[data-add-account]").addEventListener("click", openAccountForm);
  };
  function renderAccounts() {
    const c = D.channels;
    $("[data-accounts]").innerHTML =
      c.bank.map(function (a) {
        return '<li><span class="acct-icon">' + ICON.bank + '</span><div><div class="a-title">' + esc(a.bank) + " · " + (a.currency === "USD" ? "Dólares" : "Guaraníes") + '</div><div class="a-sub">' + esc(a.type) + " " + maskNumber(a.number) + " · " + esc(a.holder) + "</div></div>" +
          '<div class="a-end"><span class="status st-ok">Activa</span><button class="btn-text danger" type="button" data-remove-acct="' + a.id + '">Quitar</button></div></li>';
      }).join("") +
      '<li><span class="acct-icon mail">' + ICON.mail + '</span><div><div class="a-title">Correo de avisos bancarios</div><div class="a-sub">' + esc(c.mailbox.address) + " · " + c.mailbox.read24h + " avisos leídos en 24 h</div></div>" +
      '<div class="a-end"><span class="status st-ok">Conectado</span></div></li>' +
      '<li><span class="acct-icon binance">' + ICON.binance + '</span><div><div class="a-title">Binance Pay</div><div class="a-sub">Pay ID ' + esc(c.binance.payId) + " · " + esc(c.binance.nickname) + " · clave de " + c.binance.keyLabel.toLowerCase() + "</div></div>" +
      '<div class="a-end"><span class="status st-ok">Conectado</span></div></li>';
    $$("[data-remove-acct]").forEach(function (b) {
      b.addEventListener("click", function () {
        const acc = c.bank.find(function (a) { return a.id === b.dataset.removeAcct; });
        confirmAction("Quitar cuenta", "Las órdenes nuevas dejarán de mostrar " + acc.bank + " " + maskNumber(acc.number) + ". Las órdenes abiertas se siguen verificando.", "Quitar cuenta", function () {
          c.bank = c.bank.filter(function (a) { return a !== acc; });
          renderAccounts(); toast("Cuenta quitada");
        });
      });
    });
  }
  function openAccountForm() {
    openDrawer("Agregar cuenta bancaria",
      '<form novalidate data-acct-form><div class="form-grid">' +
      field({ name: "bank", label: "Banco", type: "select", full: true, rules: "required", value: "", options: [["", "Elegí un banco"], "ueno bank", "Banco Itaú Paraguay", "Banco Continental", "Visión Banco", "Banco Basa", "Banco GNB", "Banco Atlas", "Banco Familiar", "Sudameris Bank"] }) +
      field({ name: "holder", label: "Titular", value: D.merchant.legalName, rules: "required", full: true, hint: "Debe coincidir con la razón social o el RUC del comercio." }) +
      field({ name: "type", label: "Tipo de cuenta", type: "select", options: ["Cuenta corriente", "Caja de ahorro"] }) +
      field({ name: "currency", label: "Moneda", type: "select", options: [["PYG", "Guaraníes"], ["USD", "Dólares"]] }) +
      field({ name: "number", label: "Número de cuenta", rules: "required account", full: true, attrs: ' inputmode="numeric" autocomplete="off"' }) +
      '</div><div class="form-actions"><button class="btn btn-ghost btn-sm" type="button" data-drawer-cancel>Cancelar</button><button class="btn btn-primary btn-sm" type="submit">Agregar cuenta</button></div></form>',
      function (body) {
        $("[data-drawer-cancel]", body).addEventListener("click", closeDrawer);
        bindForm($("[data-acct-form]", body), function (fd) {
          D.channels.bank.push({ id: "acc_" + Date.now(), bank: fd.get("bank"), holder: fd.get("holder"), number: fd.get("number").replace(/[\s-]/g, ""), currency: fd.get("currency"), type: fd.get("type"), status: "active" });
          closeDrawer(); renderAccounts(); toast("Cuenta agregada");
        });
      });
  }

  /* ---------- Mis productos ---------- */
  views.productos = function () {
    view.innerHTML =
      '<div class="page-head"><div><h1>Mis productos</h1><p>' + D.products.length + " productos · " + D.products.filter(function (p) { return p.active; }).length + " a la venta</p></div>" +
      '<div class="page-actions"><button class="btn btn-primary btn-sm" type="button" data-new-product>' + ICON.plus + "Nuevo producto</button></div></div>" +
      '<section class="sheet"><div class="toolbar"><div class="field-inline">' + ICON.search + '<label class="sr-only" for="p-q">Buscar producto</label><input id="p-q" type="search" placeholder="Nombre o SKU" data-p-q></div>' +
      '<div class="field-inline"><label class="sr-only" for="p-f">Estado</label><select id="p-f" data-p-f><option value="">Todos</option><option value="on">A la venta</option><option value="off">Pausados</option><option value="low">Stock bajo</option></select></div></div>' +
      '<div class="table-scroll"><table class="table stack"><thead><tr><th>Producto</th><th class="r">Precio</th><th class="r">Stock</th><th class="r">Vendidos</th><th>A la venta</th><th></th></tr></thead><tbody data-p-rows></tbody></table></div></section>';
    const draw = function () {
      const q = $("[data-p-q]").value.trim().toLowerCase(), f = $("[data-p-f]").value;
      const list = D.products.filter(function (p) {
        if (q && (p.name + " " + p.sku).toLowerCase().indexOf(q) < 0) return false;
        if (f === "on" && !p.active) return false;
        if (f === "off" && p.active) return false;
        if (f === "low" && p.stock > 10) return false;
        return true;
      });
      $("[data-p-rows]").innerHTML = list.length ? list.map(function (p) {
        const st = p.stock === 0 ? '<span class="stock-out">Sin stock</span>' : p.stock <= 10 ? '<span class="stock-low">' + p.stock + " u.</span>" : p.stock + " u.";
        return '<tr><td data-m="full"><div class="prod-name"><span class="prod-thumb">' + initials(p.name) + '</span><div class="cell-2"><strong>' + esc(p.name) + '</strong><small class="mono">' + esc(p.sku) + "</small></div></div></td>" +
          '<td class="amount">' + moneyHTML(p.price, p.currency) + '</td><td class="r num" data-m="end">' + st + '</td><td class="r num" data-m="hide">' + p.sold + "</td>" +
          '<td><label class="switch"><input type="checkbox" data-toggle-product="' + p.id + '"' + (p.active ? " checked" : "") + ' aria-label="' + esc(p.name) + ' a la venta"><span></span></label></td>' +
          '<td class="r" data-m="end"><button class="btn-text" type="button" data-edit-product="' + p.id + '">Editar</button></td></tr>';
      }).join("") : '<tr><td colspan="6"><div class="empty"><strong>Sin resultados</strong>Probá con otro nombre o SKU.</div></td></tr>';
      $$("[data-toggle-product]").forEach(function (i) {
        i.addEventListener("change", function () {
          const p = D.products.find(function (x) { return x.id === i.dataset.toggleProduct; });
          p.active = i.checked; toast(p.name + (p.active ? " ahora está a la venta" : " quedó pausado"));
        });
      });
      $$("[data-edit-product]").forEach(function (b) { b.addEventListener("click", function () { productForm(D.products.find(function (x) { return x.id === b.dataset.editProduct; })); }); });
    };
    $("[data-p-q]").addEventListener("input", draw);
    $("[data-p-f]").addEventListener("change", draw);
    $("[data-new-product]").addEventListener("click", function () { productForm(null); });
    draw();
  };
  function productForm(p) {
    const isNew = !p;
    p = p || { name: "", sku: "", price: "", currency: D.merchant.defaultCurrency, stock: "", active: true, sold: 0 };
    openDrawer(isNew ? "Nuevo producto" : "Editar producto",
      '<form novalidate data-prod-form><div class="form-grid">' +
      field({ name: "name", label: "Nombre", value: p.name, rules: "required", full: true }) +
      field({ name: "sku", label: "SKU", value: p.sku, rules: "sku", hint: "Opcional", attrs: ' style="text-transform:uppercase"' }) +
      field({ name: "stock", label: "Stock", value: p.stock, rules: "integer", attrs: ' inputmode="numeric"', hint: "Vacío si no controlás stock" }) +
      '<div class="field full"><label for="f-price">Precio</label><div class="input-group"><select class="select addon-select" name="currency" aria-label="Moneda"><option value="PYG"' + (p.currency === "PYG" ? " selected" : "") + '>Gs.</option><option value="USD"' + (p.currency === "USD" ? " selected" : "") + '>US$</option></select>' +
      '<input class="input" id="f-price" name="price" inputmode="decimal" value="' + esc(p.price) + '" data-rules="required positive"></div><span class="err" role="alert"></span></div>' +
      field({ name: "description", label: "Descripción", type: "textarea", full: true, value: p.description || "", hint: "Se muestra en el link de pago." }) +
      '<label class="check full"><input type="checkbox" name="active"' + (p.active ? " checked" : "") + "><span>A la venta<small>Si lo pausás, sus links de pago dejan de aceptar órdenes.</small></span></label>" +
      '</div><div class="form-actions"><button class="btn btn-ghost btn-sm" type="button" data-drawer-cancel>Cancelar</button><button class="btn btn-primary btn-sm" type="submit">' + (isNew ? "Crear producto" : "Guardar") + "</button></div></form>",
      function (body) {
        $("[data-drawer-cancel]", body).addEventListener("click", closeDrawer);
        const sku = body.querySelector('[name="sku"]');
        sku.addEventListener("input", function () { sku.value = sku.value.toUpperCase(); });
        bindForm($("[data-prod-form]", body), function (fd) {
          const price = Number(String(fd.get("price")).replace(/\./g, "").replace(",", "."));
          Object.assign(p, { name: fd.get("name").trim(), sku: fd.get("sku") || "—", price: price, currency: fd.get("currency"), stock: fd.get("stock") === "" ? 999 : Number(fd.get("stock")), active: !!fd.get("active"), description: fd.get("description") });
          if (isNew) { p.id = "prd_" + Date.now(); D.products.unshift(p); }
          closeDrawer(); views.productos(); toast(isNew ? "Producto creado" : "Producto actualizado");
        });
      });
  }

  /* ---------- Links de pago ---------- */
  views.links = function (params) {
    const open = params.get("nuevo") === "1";
    view.innerHTML =
      '<div class="page-head"><div><h1>Links de pago</h1><p>Compartilos por WhatsApp, redes o correo. Cada pago crea una orden y se verifica solo.</p></div>' +
      '<div class="page-actions"><button class="btn btn-primary btn-sm" type="button" data-toggle-create aria-expanded="' + open + '">' + ICON.plus + "Crear link</button></div></div>" +
      '<section class="sheet" data-create' + (open ? "" : " hidden") + '><div class="link-create"><form novalidate data-link-form data-group="methods">' +
      '<div class="form-grid">' +
      field({ name: "title", label: "Concepto", rules: "required", full: true, placeholder: "Ej.: Parlante Ñandutí · color arena" }) +
      '<div class="field"><span class="label">Monto</span><div class="seg" role="group" aria-label="Tipo de monto"><button type="button" data-amount-mode="fixed" aria-pressed="true">Fijo</button><button type="button" data-amount-mode="open" aria-pressed="false">Lo define el cliente</button></div></div>' +
      '<div class="field" data-amount-field><label for="f-lamount">Importe</label><div class="input-group"><select class="select addon-select" name="currency" aria-label="Moneda"><option value="PYG">Gs.</option><option value="USD">US$</option></select><input class="input" id="f-lamount" name="amount" inputmode="decimal" data-rules="required positive" placeholder="0"></div><span class="err" role="alert"></span></div>' +
      '<div class="field full"><span class="label">Métodos aceptados</span><div style="display:flex;gap:20px;flex-wrap:wrap;margin-top:2px"><label class="check"><input type="checkbox" name="methods" value="transfer" checked><span>Transferencia bancaria</span></label><label class="check"><input type="checkbox" name="methods" value="binance" checked><span>Binance Pay</span></label></div><span class="err" role="alert">Elegí al menos un método.</span></div>' +
      field({ name: "slug", label: "Dirección del link", rules: "required slug", full: true, addon: esc(D.payBase), attrs: ' autocomplete="off"' }) +
      field({ name: "limit", label: "Límite de pagos", rules: "integer", hint: "Opcional", attrs: ' inputmode="numeric"' }) +
      field({ name: "expires", label: "Vence el", type: "date", hint: "Opcional", attrs: ' min="' + NOWL.toISOString().slice(0, 10) + '"' }) +
      '</div><div style="display:flex;justify-content:flex-end;gap:10px;margin-top:20px"><button class="btn btn-ghost btn-sm" type="button" data-cancel-create>Cancelar</button><button class="btn btn-primary btn-sm" type="submit">Crear link</button></div></form>' +
      '<aside class="link-preview" aria-label="Así lo verá tu cliente"><div class="pay-card"><div class="pc-merchant"><span>K</span>' + esc(D.merchant.tradeName) + '</div><h3 data-pv-title>Concepto del pago</h3><div class="pc-amount" data-pv-amount>Gs. 0</div>' +
      '<div class="pc-methods" data-pv-methods></div><div class="pc-foot"><img src="../assets/img/logo-mark.svg" alt="">Verificado por Paynext</div></div></aside></div></section>' +

      '<section class="sheet"><div class="table-scroll"><table class="table stack"><thead><tr><th>Link</th><th class="r">Monto</th><th>Métodos</th><th>Pagos</th><th>Vence</th><th>Activo</th></tr></thead><tbody data-link-rows></tbody></table></div></section>';

    drawLinks();
    const form = $("[data-link-form]"), createBox = $("[data-create]"), toggle = $("[data-toggle-create]");
    let mode = "fixed", slugTouched = false;
    const setOpen = function (v) { createBox.hidden = !v; toggle.setAttribute("aria-expanded", v); if (v) form.elements.title.focus(); };
    toggle.addEventListener("click", function () { setOpen(createBox.hidden); });
    $("[data-cancel-create]").addEventListener("click", function () { form.reset(); setOpen(false); history.replaceState(null, "", "#/links"); });
    $$("[data-amount-mode]").forEach(function (b) {
      b.addEventListener("click", function () {
        mode = b.dataset.amountMode;
        $$("[data-amount-mode]").forEach(function (x) { x.setAttribute("aria-pressed", x === b); });
        const amt = form.elements.amount;
        amt.disabled = mode === "open";
        amt.dataset.rules = mode === "open" ? "" : "required positive";
        if (mode === "open") { amt.value = ""; amt.closest(".field").classList.remove("is-invalid"); }
        preview();
      });
    });
    const slugify = function (s) { return s.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 40); };
    form.elements.title.addEventListener("input", function () { if (!slugTouched) form.elements.slug.value = slugify(form.elements.title.value); preview(); });
    form.elements.slug.addEventListener("input", function () { slugTouched = true; });
    form.addEventListener("input", preview);
    form.addEventListener("change", preview);
    function preview() {
      $("[data-pv-title]").textContent = form.elements.title.value.trim() || "Concepto del pago";
      const cur = form.elements.currency.value;
      const raw = Number(String(form.elements.amount.value).replace(/\./g, "").replace(",", "."));
      $("[data-pv-amount]").textContent = mode === "open" ? "Monto a elección" : money(raw > 0 ? raw : 0, cur);
      const ms = $$('input[name="methods"]:checked', form).map(function (i) { return i.value; });
      $("[data-pv-methods]").innerHTML = ms.map(function (m) { return "<div>" + methodTag(m) + "</div>"; }).join("") || '<div class="muted">Elegí un método</div>';
    }
    preview();
    bindForm(form, function (fd) {
      const slug = fd.get("slug");
      if (D.links.some(function (l) { return l.slug === slug; })) {
        const f = form.elements.slug.closest(".field");
        f.classList.add("is-invalid"); f.querySelector(".err").textContent = "Ya tenés un link con esa dirección.";
        form.elements.slug.focus(); return;
      }
      D.links.unshift({
        id: "lnk_" + Date.now(), title: fd.get("title").trim(), slug: slug,
        amount: mode === "open" ? null : Number(String(fd.get("amount")).replace(/\./g, "").replace(",", ".")),
        currency: fd.get("currency"), methods: fd.getAll("methods"), uses: 0,
        limit: fd.get("limit") ? Number(fd.get("limit")) : null, expires: fd.get("expires") || null, active: true, created: NOWL.toISOString().slice(0, 10)
      });
      form.reset(); slugTouched = false; setOpen(false); history.replaceState(null, "", "#/links");
      drawLinks(); copy("https://" + D.payBase + slug, "Link creado y");
    });
  };
  function drawLinks() {
    $("[data-link-rows]").innerHTML = D.links.map(function (l) {
      const url = D.payBase + l.slug;
      const expired = l.expires && new Date(l.expires + "T23:59:59-03:00") < NOW;
      const full = l.limit && l.uses >= l.limit;
      const usage = l.limit ? '<div class="usage"><span class="num">' + l.uses + " / " + l.limit + '</span><span class="usage-bar"><span style="width:' + Math.min(100, l.uses / l.limit * 100) + '%"></span></span></div>' : '<span class="num">' + l.uses + "</span>";
      return '<tr><td data-m="full"><div class="cell-2"><strong>' + esc(l.title) + '</strong><span class="link-url">' + esc(url) +
        '<button class="copy-btn" type="button" data-copy="https://' + esc(url) + '" aria-label="Copiar link">' + ICON.copy + "</button></span></div></td>" +
        '<td class="amount">' + (l.amount == null ? '<span class="muted" style="font-weight:400">A elección</span>' : moneyHTML(l.amount, l.currency)) + "</td>" +
        '<td data-m="hide">' + l.methods.map(function (m) { return m === "binance" ? '<span class="method binance">Binance</span>' : '<span class="method">Transf.</span>'; }).join(" &nbsp;") + "</td>" +
        '<td data-m="end">' + usage + '</td><td data-m="hide">' + (l.expires ? (expired ? '<span class="status st-off">Venció ' + dateShort(l.expires) + "</span>" : dateLong(l.expires)) : '<span class="muted">Sin vencimiento</span>') + "</td>" +
        '<td data-m="end">' + (full ? '<span class="status st-off">Completo</span>' : '<label class="switch"><input type="checkbox" data-toggle-link="' + l.id + '"' + (l.active && !expired ? " checked" : "") + (expired ? " disabled" : "") + ' aria-label="Link activo"><span></span></label>') + "</td></tr>";
    }).join("");
    $$("[data-copy]", view).forEach(function (b) { b.addEventListener("click", function () { copy(b.dataset.copy, "Link"); }); });
    $$("[data-toggle-link]").forEach(function (i) {
      i.addEventListener("change", function () {
        const l = D.links.find(function (x) { return x.id === i.dataset.toggleLink; });
        l.active = i.checked; toast(l.active ? "Link activado" : "Link desactivado");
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
    const dest = function (o) {
      if (o.method === "binance") return "Binance Pay · " + D.channels.binance.payId.slice(-4);
      const acc = D.channels.bank.find(function (a) { return a.currency === o.currency; }) || D.channels.bank[0];
      return acc ? acc.bank + " " + maskNumber(acc.number) : "Cuenta bancaria";
    };
    const draw = function () {
      const q = $("[data-m-q]").value.trim().toLowerCase(), m = $("[data-m-m]").value, c = $("[data-m-c]").value;
      rows = D.orders.filter(function (o) {
        if (o.status !== "verified") return false;
        if (m && o.method !== m) return false;
        if (c && o.currency !== c) return false;
        if (q && (o.id + " " + o.customer + " " + o.reference).toLowerCase().indexOf(q) < 0) return false;
        return true;
      });
      const tot = { PYG: 0, USD: 0, fPYG: 0, fUSD: 0 };
      rows.forEach(function (o) { tot[o.currency] += o.amount; tot["f" + o.currency] += D.fees.perVerification[o.currency]; });
      $("[data-sum]").innerHTML =
        "<div><dt>Recibido en guaraníes</dt><dd>" + moneyHTML(tot.PYG, "PYG") + "</dd></div>" +
        "<div><dt>Recibido en dólares</dt><dd>" + moneyHTML(tot.USD, "USD") + "</dd></div>" +
        "<div><dt>Comisiones por verificación</dt><dd>" + moneyHTML(tot.fPYG, "PYG") + ' <small style="margin-left:6px">+ US$</small>' + num(tot.fUSD, "USD") + "</dd></div>";
      let lastDay = "", html = "";
      rows.forEach(function (o) {
        const day = dayLabel(o.createdAt);
        if (day !== lastDay) { html += '<tr class="day-row"><td colspan="6">' + day + "</td></tr>"; lastDay = day; }
        html += '<tr class="is-link" data-open-order="' + o.id + '" tabindex="0"><td class="num" data-m="hide">' + time(o.createdAt) + "</td>" +
          '<td><div class="cell-2"><strong>' + esc(o.customer) + "</strong><small>" + o.id + " · " + esc(o.product) + "</small></div></td>" +
          '<td data-m="hide">' + methodTag(o.method) + '<div class="muted" style="font-size:12.5px">' + esc(dest(o)) + "</div></td>" +
          '<td data-m="hide"><span class="code-pill">' + esc(o.reference) + "</span></td>" +
          '<td class="amount credit" data-m="end">+' + moneyHTML(o.amount, o.currency) + "</td>" +
          '<td class="r num debit" data-m="hide">−' + money(D.fees.perVerification[o.currency], o.currency) + "</td></tr>";
      });
      $("[data-m-rows]").innerHTML = html || '<tr><td colspan="6"><div class="empty"><strong>Sin movimientos</strong>No hay pagos verificados con esos filtros.</div></td></tr>';
      $("[data-m-foot]").innerHTML = "<span>" + rows.length + " movimientos</span><span>El dinero llega directo a tus cuentas. Paynext no retiene fondos.</span>";
    };
    ["[data-m-q]", "[data-m-m]", "[data-m-c]"].forEach(function (s) { $(s).addEventListener(s === "[data-m-q]" ? "input" : "change", draw); });
    $("[data-export]").addEventListener("click", function () {
      const head = ["fecha", "orden", "cliente", "producto", "metodo", "referencia", "moneda", "monto", "comision"];
      const lines = [head.join(";")].concat(rows.map(function (o) {
        return [o.createdAt, o.id, o.customer, o.product, o.method, o.reference, o.currency, o.amount, D.fees.perVerification[o.currency]].map(function (v) { return '"' + String(v).replace(/"/g, '""') + '"'; }).join(";");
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

  /* ---------- Órdenes ---------- */
  let orderTab = "all", orderPage = 0;
  views.ordenes = function (params) {
    const q0 = params.get("q") || "";
    const tabs = [["all", "Todas"], ["pending", "Esperando pago"], ["review", "En revisión"], ["verified", "Verificadas"], ["rejected", "Rechazadas"], ["expired", "Vencidas"]];
    view.innerHTML =
      '<div class="page-head"><div><h1>Órdenes</h1><p>Cada orden se cierra sola cuando el pago coincide en monto y referencia.</p></div></div>' +
      '<section class="sheet"><div class="tabs" role="tablist" aria-label="Estado de la orden">' +
      tabs.map(function (t) {
        const c = t[0] === "all" ? D.orders.length : D.orders.filter(function (o) { return o.status === t[0]; }).length;
        return '<button role="tab" type="button" data-tab="' + t[0] + '" aria-selected="' + (orderTab === t[0]) + '">' + t[1] + '<span class="count">' + c + "</span></button>";
      }).join("") + "</div>" +
      '<div class="toolbar"><div class="field-inline">' + ICON.search + '<label class="sr-only" for="o-q">Buscar orden</label><input id="o-q" type="search" placeholder="Orden, cliente o referencia" value="' + esc(q0) + '" data-o-q></div>' +
      '<div class="field-inline"><label class="sr-only" for="o-m">Método</label><select id="o-m" data-o-m><option value="">Todos los métodos</option><option value="transfer">Transferencia</option><option value="binance">Binance Pay</option></select></div></div>' +
      '<div class="table-scroll"><table class="table stack"><thead><tr><th>Orden</th><th>Cliente</th><th>Producto</th><th>Método</th><th class="r">Monto</th><th>Estado</th></tr></thead><tbody data-o-rows></tbody></table></div>' +
      '<div class="table-foot"><span data-o-count></span><div class="pager"><button class="btn btn-ghost btn-xs" type="button" data-prev>Anterior</button><button class="btn btn-ghost btn-xs" type="button" data-next>Siguiente</button></div></div></section>';
    const PER = 12;
    const draw = function () {
      const q = $("[data-o-q]").value.trim().toLowerCase(), m = $("[data-o-m]").value;
      const list = D.orders.filter(function (o) {
        if (orderTab !== "all" && o.status !== orderTab) return false;
        if (m && o.method !== m) return false;
        if (q && (o.id + " " + o.customer + " " + o.reference + " " + o.email).toLowerCase().indexOf(q) < 0) return false;
        return true;
      });
      const pages = Math.max(1, Math.ceil(list.length / PER));
      orderPage = Math.min(orderPage, pages - 1);
      const slice = list.slice(orderPage * PER, orderPage * PER + PER);
      $("[data-o-rows]").innerHTML = slice.length ? slice.map(function (o) {
        return '<tr class="is-link" data-open-order="' + o.id + '" tabindex="0"><td><div class="cell-2"><strong>' + o.id + "</strong><small>" + whenShort(o.createdAt) + "</small></div></td>" +
          '<td data-m="hide"><div class="cell-2"><span>' + esc(o.customer) + "</span><small>" + esc(o.email) + "</small></div></td>" +
          '<td data-m="hide">' + esc(o.product) + (o.qty > 1 ? ' <span class="muted">× ' + o.qty + "</span>" : "") + "</td>" +
          '<td data-m="hide">' + methodTag(o.method) + '</td><td class="amount" data-m="end">' + moneyHTML(o.amount, o.currency) + "</td><td>" + statusPill(o.status) + "</td></tr>";
      }).join("") : '<tr><td colspan="6"><div class="empty"><strong>No hay órdenes</strong>Cambiá el filtro o la búsqueda.</div></td></tr>';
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
  function openOrder(id) {
    const o = D.orders.find(function (x) { return x.id === id; });
    if (!o) return;
    const created = new Date(o.createdAt);
    const plus = function (s) { return time(new Date(created.getTime() + s * 1000)); };
    const payAt = 60 * (4 + (parseInt(o.id.slice(-2), 10) % 9));
    let tl = '<li class="done">Orden creada' + (o.link ? " desde link de pago" : " por API") + "<small>" + whenShort(o.createdAt) + "</small></li>";
    if (o.status === "pending") tl += "<li>Esperando el pago del cliente<small>Vence a las " + plus(D.settings.orderExpiry * 60) + "</small></li>";
    if (o.status === "expired") tl += '<li class="fail">Orden vencida sin pago<small>' + plus(D.settings.orderExpiry * 60) + "</small></li>";
    if (/verified|review|rejected/.test(o.status)) tl += '<li class="done">' + (o.method === "binance" ? "Pago detectado en Binance Pay" : "Aviso de transferencia recibido de " + esc(o.fromBank)) + "<small>" + plus(payAt) + "</small></li>";
    if (o.status === "verified") tl += '<li class="done">Monto y referencia coinciden · webhook enviado<small>' + plus(payAt + o.verifySeconds) + " · " + secs(o.verifySeconds) + "</small></li>";
    if (o.status === "review") tl += '<li class="warn">El monto recibido difiere en ' + money(o.currency === "USD" ? 1 : 1000, o.currency) + "<small>Requiere tu aprobación</small></li>";
    if (o.status === "rejected") tl += '<li class="fail">Comprobante ya usado en otra orden<small>' + plus(payAt + 40) + "</small></li>";

    openDrawer(o.id,
      '<div class="drawer-section"><div style="display:flex;justify-content:space-between;align-items:center;gap:12px"><div class="detail-amount">' + moneyHTML(o.amount, o.currency) + "</div>" + statusPill(o.status) + "</div>" +
      '<p class="muted" style="margin-top:4px">' + esc(o.product) + (o.qty > 1 ? " × " + o.qty : "") + "</p></div>" +
      '<div class="drawer-section"><h3>Detalle</h3><dl class="kv">' +
      "<dt>Cliente</dt><dd>" + esc(o.customer) + '<br><span class="muted">' + esc(o.email) + "</span></dd>" +
      "<dt>Método</dt><dd>" + methodTag(o.method) + "</dd>" +
      (o.status !== "pending" && o.status !== "expired" ? "<dt>" + (o.method === "binance" ? "Order ID Binance" : "N.º de operación") + '</dt><dd><span class="code-pill">' + esc(o.reference) + "</span></dd>" : "") +
      (o.fromBank && o.status !== "pending" && o.status !== "expired" ? "<dt>Banco de origen</dt><dd>" + esc(o.fromBank) + "</dd>" : "") +
      "<dt>Creada</dt><dd>" + dateLong(created) + ", " + time(created) + "</dd>" +
      (o.status === "verified" ? "<dt>Comisión</dt><dd>" + money(D.fees.perVerification[o.currency], o.currency) + "</dd>" : "") +
      "</dl></div>" +
      '<div class="drawer-section"><h3>Historial</h3><ol class="timeline">' + tl + "</ol></div>" +
      (o.status === "review" ? '<div class="form-actions"><button class="btn btn-ghost btn-sm" type="button" data-reject>Rechazar</button><button class="btn btn-primary btn-sm" type="button" data-approve>Aprobar pago</button></div>' : "") +
      (o.status === "pending" ? '<div class="form-actions"><button class="btn btn-ghost btn-sm" type="button" data-copy-pay>' + ICON.copy + "Copiar link de la orden</button></div>" : ""),
      function (body) {
        const approve = $("[data-approve]", body), reject = $("[data-reject]", body), cp = $("[data-copy-pay]", body);
        if (approve) approve.addEventListener("click", function () {
          o.status = "verified"; o.verifySeconds = o.verifySeconds || 64;
          closeDrawer(); updateBadges(); route(); toast(o.id + " aprobada");
        });
        if (reject) reject.addEventListener("click", function () {
          confirmAction("Rechazar pago", "La orden " + o.id + " quedará rechazada y se notificará a tu sistema por webhook. Si el cliente ya transfirió, deberás devolverle el dinero desde tu banco.", "Rechazar pago", function () {
            o.status = "rejected"; closeDrawer(); updateBadges(); route(); toast(o.id + " rechazada");
          });
        });
        if (cp) cp.addEventListener("click", function () { copy("https://" + D.payBase + "o/" + o.id.toLowerCase(), "Link"); });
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
  views.api = function () {
    const k = D.apiKeys;
    view.innerHTML =
      '<div class="page-head"><div><h1>API key</h1><p>Usá la clave secreta solo desde tu servidor. Nunca la incluyas en una app o en el navegador.</p></div>' +
      '<div class="page-actions"><a class="btn btn-ghost btn-sm" href="#/documentacion">Ver documentación</a></div></div>' +
      '<section class="sheet"><dl class="api-meta"><div><dt>Solicitudes en 24 h</dt><dd>' + nf0.format(k.requests24h) + "</dd></div><div><dt>Respuestas con error</dt><dd>" + k.errors24h + ' <span class="muted" style="font-size:14px;font-weight:400">' + nf2.format(k.errors24h / k.requests24h * 100) + " %</span></dd></div><div><dt>Último uso</dt><dd>" + k.lastUsed + "</dd></div></dl></section>" +
      '<section class="sheet"><div class="sheet-head"><h2>Claves de producción</h2><span class="muted" style="font-size:13px">Creadas el ' + dateLong(k.createdAt) + "</span></div>" +
      '<div class="key-row"><div><h3>Clave pública</h3><p>Identifica tu comercio en el checkout.</p></div><div class="key-box"><code data-pk>' + esc(k.publishable) + '</code><button class="copy-btn" type="button" data-copy-key="pk" aria-label="Copiar clave pública">' + ICON.copy + "</button></div><span></span></div>" +
      '<div class="key-row"><div><h3>Clave secreta</h3><p>Crea órdenes y consulta pagos.</p></div><div class="key-box"><code data-sk></code><button class="copy-btn" type="button" data-reveal aria-label="Mostrar clave secreta" aria-pressed="false">' + ICON.eye + '</button><button class="copy-btn" type="button" data-copy-key="sk" aria-label="Copiar clave secreta">' + ICON.copy + "</button></div>" +
      '<button class="btn btn-ghost btn-sm" type="button" data-roll>' + ICON.refresh + "Regenerar</button></div></section>" +
      '<section class="sheet"><div class="sheet-head"><h2>IP permitidas</h2><span class="muted" style="font-size:13px">Si la lista está vacía se aceptan solicitudes desde cualquier IP.</span></div><ul class="ip-list" data-ips></ul>' +
      '<form class="ip-add" novalidate data-ip-form>' + field({ name: "ip", label: '<span class="sr-only">Nueva IP</span>', rules: "required ipv4", placeholder: "Ej.: 181.124.32.18" }).replace('<div class="field">', '<div class="field" style="flex:1">') +
      '<button class="btn btn-ghost btn-sm" type="submit" style="height:42px;align-self:flex-end">Agregar</button></form></section>';
    let shown = false;
    const mask = function () { $("[data-sk]").textContent = shown ? k.secret : k.secret.slice(0, 8) + "•".repeat(20) + k.secret.slice(-4); };
    mask();
    $("[data-reveal]").addEventListener("click", function (e) { shown = !shown; e.currentTarget.setAttribute("aria-pressed", shown); e.currentTarget.setAttribute("aria-label", shown ? "Ocultar clave secreta" : "Mostrar clave secreta"); mask(); });
    $$("[data-copy-key]").forEach(function (b) { b.addEventListener("click", function () { copy(b.dataset.copyKey === "pk" ? k.publishable : k.secret, b.dataset.copyKey === "pk" ? "Clave pública" : "Clave secreta"); }); });
    $("[data-roll]").addEventListener("click", function () {
      confirmAction("Regenerar clave secreta", "La clave actual dejará de funcionar de inmediato. Actualizá tu servidor con la nueva clave para no interrumpir los cobros.", "Regenerar clave", function () {
        const chars = "ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789";
        const bytes = new Uint8Array(32); (window.crypto || window.msCrypto).getRandomValues(bytes);
        k.secret = "pn_sec_" + Array.prototype.map.call(bytes, function (b) { return chars[b % chars.length]; }).join("");
        shown = true; mask(); toast("Clave secreta regenerada. Copiala ahora.");
      });
    });
    const drawIps = function () {
      $("[data-ips]").innerHTML = k.allowlist.length ? k.allowlist.map(function (ip) { return "<li><span>" + esc(ip) + '</span><button class="btn-text danger" type="button" data-rm-ip="' + esc(ip) + '">Quitar</button></li>'; }).join("") : '<li class="muted" style="font-family:var(--font)">Sin restricciones de IP</li>';
      $$("[data-rm-ip]").forEach(function (b) { b.addEventListener("click", function () { k.allowlist = k.allowlist.filter(function (x) { return x !== b.dataset.rmIp; }); drawIps(); toast("IP quitada"); }); });
    };
    drawIps();
    bindForm($("[data-ip-form]"), function (fd, form) {
      const ip = fd.get("ip").trim();
      if (k.allowlist.indexOf(ip) >= 0) { toast("Esa IP ya está en la lista", true); return; }
      k.allowlist.push(ip); form.reset(); form.querySelector(".field").classList.remove("is-valid"); drawIps(); toast("IP agregada");
    });
  };

  /* ---------- Documentación ---------- */
  views.documentacion = function () {
    const base = "https://api.paynext.com.py/v1";
    const code = function (id, tabsObj) {
      const keys = Object.keys(tabsObj);
      return '<div class="code" data-code="' + id + '"><div class="code-tabs" role="tablist">' + keys.map(function (k, i) { return '<button type="button" role="tab" data-lang="' + k + '" aria-selected="' + (i === 0) + '">' + k + "</button>"; }).join("") +
        '<button class="copy-btn" type="button" data-copy-code aria-label="Copiar código">' + ICON.copy + "</button></div>" +
        keys.map(function (k, i) { return '<pre data-pane="' + k + '"' + (i ? " hidden" : "") + "><code>" + tabsObj[k] + "</code></pre>"; }).join("") + "</div>";
    };
    view.innerHTML =
      '<div class="page-head"><div><h1>Documentación</h1><p>API REST con respuestas JSON. Base: <span class="mono">' + base + "</span></p></div></div>" +
      '<div class="docs"><nav class="docs-toc" aria-label="Contenido"><p>Primeros pasos</p><a href="#d-auth">Autenticación</a><a href="#d-flow">Cómo se verifica un pago</a>' +
      '<p>Órdenes</p><a href="#d-create">Crear una orden</a><a href="#d-get">Consultar una orden</a><a href="#d-status">Estados</a>' +
      "<p>Eventos</p><a href=\"#d-webhooks\">Webhooks</a><a href=\"#d-signature\">Firma</a><a href=\"#d-errors\">Errores</a></nav>" +
      '<article class="doc-article">' +
      '<section id="d-auth"><h2>Autenticación</h2><p>Enviá tu clave secreta en el encabezado <code>Authorization</code> de cada solicitud. Las claves se gestionan en <a href="#/api">API key</a>.</p>' +
      code("auth", { cURL: "curl " + base + "/orders \\\n  -H <span class=\"s\">\"Authorization: Bearer pn_sec_…\"</span>" }) + "</section>" +
      '<section id="d-flow"><h2>Cómo se verifica un pago</h2><p>Creás una orden con el monto exacto. Tu cliente paga por transferencia a tu cuenta o por Binance Pay a tu Pay ID. Paynext lee el aviso del banco en tu correo, o la transacción en Binance con una clave de solo lectura, y compara monto, moneda y referencia con la orden.</p><p>Cuando todo coincide, la orden pasa a <code>verified</code> y enviamos el evento <code>order.verified</code> a tu webhook. El dinero nunca pasa por Paynext.</p></section>' +
      '<section id="d-create"><h2>Crear una orden</h2><div class="endpoint"><span class="verb">POST</span>/v1/orders</div>' +
      '<ul class="params">' +
      '<li><div><code>amount</code><span class="req">requerido</span><span class="type">integer | decimal</span></div><span>Monto exacto. Guaraníes sin decimales, dólares con hasta dos.</span></li>' +
      '<li><div><code>currency</code><span class="req">requerido</span><span class="type">"PYG" | "USD"</span></div><span>Moneda de la orden.</span></li>' +
      '<li><div><code>methods</code><span class="type">array</span></div><span><code>transfer</code>, <code>binance</code> o ambos. Por defecto, los habilitados en tu comercio.</span></li>' +
      '<li><div><code>reference</code><span class="type">string</span></div><span>Tu identificador interno, por ejemplo el número de pedido.</span></li>' +
      '<li><div><code>customer</code><span class="type">object</span></div><span><code>name</code> y <code>email</code> del comprador. El nombre se compara con el titular de la transferencia.</span></li>' +
      '<li><div><code>expires_in</code><span class="type">integer</span></div><span>Minutos hasta el vencimiento. Por defecto ' + D.settings.orderExpiry + ".</span></li></ul>" +
      code("create", {
        cURL: "curl -X POST " + base + "/orders \\\n  -H <span class=\"s\">\"Authorization: Bearer pn_sec_…\"</span> \\\n  -H <span class=\"s\">\"Content-Type: application/json\"</span> \\\n  -d <span class=\"s\">'{\n    \"amount\": 289000,\n    \"currency\": \"PYG\",\n    \"reference\": \"PED-10432\",\n    \"customer\": { \"name\": \"Sofía Ayala\", \"email\": \"sofia.ayala@gmail.com\" }\n  }'</span>",
        "Node.js": "<span class=\"k\">const</span> res = <span class=\"k\">await</span> fetch(<span class=\"s\">\"" + base + "/orders\"</span>, {\n  method: <span class=\"s\">\"POST\"</span>,\n  headers: {\n    Authorization: <span class=\"s\">`Bearer ${process.env.PAYNEXT_SECRET}`</span>,\n    <span class=\"s\">\"Content-Type\"</span>: <span class=\"s\">\"application/json\"</span>\n  },\n  body: JSON.stringify({ amount: 289000, currency: <span class=\"s\">\"PYG\"</span>, reference: <span class=\"s\">\"PED-10432\"</span> })\n});\n<span class=\"k\">const</span> order = <span class=\"k\">await</span> res.json();\n<span class=\"c\">// order.checkout_url → enviá a tu cliente</span>",
        PHP: "<span class=\"k\">$ch</span> = curl_init(<span class=\"s\">\"" + base + "/orders\"</span>);\ncurl_setopt_array(<span class=\"k\">$ch</span>, [\n  CURLOPT_POST =&gt; <span class=\"k\">true</span>,\n  CURLOPT_RETURNTRANSFER =&gt; <span class=\"k\">true</span>,\n  CURLOPT_HTTPHEADER =&gt; [\n    <span class=\"s\">\"Authorization: Bearer \"</span> . getenv(<span class=\"s\">\"PAYNEXT_SECRET\"</span>),\n    <span class=\"s\">\"Content-Type: application/json\"</span>\n  ],\n  CURLOPT_POSTFIELDS =&gt; json_encode([<span class=\"s\">\"amount\"</span> =&gt; 289000, <span class=\"s\">\"currency\"</span> =&gt; <span class=\"s\">\"PYG\"</span>])\n]);\n<span class=\"k\">$order</span> = json_decode(curl_exec(<span class=\"k\">$ch</span>), <span class=\"k\">true</span>);"
      }) +
      "<h3>Respuesta</h3>" + code("create-res", { JSON: "{\n  <span class=\"k\">\"id\"</span>: <span class=\"s\">\"ord_8KxQ2mVt\"</span>,\n  <span class=\"k\">\"status\"</span>: <span class=\"s\">\"pending\"</span>,\n  <span class=\"k\">\"amount\"</span>: 289000,\n  <span class=\"k\">\"currency\"</span>: <span class=\"s\">\"PYG\"</span>,\n  <span class=\"k\">\"checkout_url\"</span>: <span class=\"s\">\"https://" + D.payBase + "o/ord_8KxQ2mVt\"</span>,\n  <span class=\"k\">\"expires_at\"</span>: <span class=\"s\">\"2026-12-19T22:10:00-03:00\"</span>\n}" }) + "</section>" +
      '<section id="d-get"><h2>Consultar una orden</h2><div class="endpoint"><span class="verb get">GET</span>/v1/orders/{id}</div><p>Devuelve la orden con su estado actual y, si fue pagada, el bloque <code>payment</code> con el método, la referencia leída y la hora de verificación.</p></section>' +
      '<section id="d-status"><h2>Estados</h2><ul class="params">' +
      "<li><div><code>pending</code></div><span>Creada, esperando el pago.</span></li>" +
      "<li><div><code>review</code></div><span>Se detectó un pago, pero el monto o el titular no coinciden. Requiere aprobación manual.</span></li>" +
      "<li><div><code>verified</code></div><span>Pago confirmado. Podés entregar el pedido.</span></li>" +
      "<li><div><code>rejected</code></div><span>Comprobante duplicado o pago inexistente.</span></li>" +
      "<li><div><code>expired</code></div><span>Venció sin recibir pago.</span></li></ul></section>" +
      '<section id="d-webhooks"><h2>Webhooks</h2><p>Configurá la URL en <a href="#/webhook">Webhook</a>. Enviamos un <code>POST</code> con JSON por cada evento suscripto y reintentamos hasta tres veces si no respondés con un código 2xx en 10 segundos.</p>' +
      code("wh", { JSON: "{\n  <span class=\"k\">\"id\"</span>: <span class=\"s\">\"evt_91240\"</span>,\n  <span class=\"k\">\"type\"</span>: <span class=\"s\">\"order.verified\"</span>,\n  <span class=\"k\">\"created_at\"</span>: <span class=\"s\">\"2026-12-19T21:36:12-03:00\"</span>,\n  <span class=\"k\">\"data\"</span>: {\n    <span class=\"k\">\"order_id\"</span>: <span class=\"s\">\"ord_8KxQ2mVt\"</span>,\n    <span class=\"k\">\"reference\"</span>: <span class=\"s\">\"PED-10432\"</span>,\n    <span class=\"k\">\"amount\"</span>: 289000,\n    <span class=\"k\">\"currency\"</span>: <span class=\"s\">\"PYG\"</span>,\n    <span class=\"k\">\"payment\"</span>: { <span class=\"k\">\"method\"</span>: <span class=\"s\">\"transfer\"</span>, <span class=\"k\">\"bank_reference\"</span>: <span class=\"s\">\"48213907\"</span> }\n  }\n}" }) + "</section>" +
      '<section id="d-signature"><h2>Firma</h2><p>Cada envío incluye el encabezado <code>Paynext-Signature</code>: un HMAC-SHA256 del cuerpo crudo con tu secreto de webhook. Comparalo antes de procesar el evento.</p>' +
      code("sig", { "Node.js": "<span class=\"k\">import</span> crypto <span class=\"k\">from</span> <span class=\"s\">\"node:crypto\"</span>;\n\n<span class=\"k\">const</span> expected = crypto\n  .createHmac(<span class=\"s\">\"sha256\"</span>, process.env.PAYNEXT_WEBHOOK_SECRET)\n  .update(rawBody)\n  .digest(<span class=\"s\">\"hex\"</span>);\n\n<span class=\"k\">if</span> (!crypto.timingSafeEqual(Buffer.from(expected), Buffer.from(signature))) {\n  <span class=\"k\">return</span> res.status(401).end();\n}" }) + "</section>" +
      '<section id="d-errors"><h2>Errores</h2><ul class="params">' +
      '<li><div><code>400</code></div><span>Parámetros inválidos. El cuerpo indica el campo en <code>error.param</code>.</span></li>' +
      "<li><div><code>401</code></div><span>Clave ausente, revocada o IP no permitida.</span></li>" +
      "<li><div><code>404</code></div><span>La orden no existe o pertenece a otro comercio.</span></li>" +
      "<li><div><code>409</code></div><span>Ya existe una orden abierta con la misma <code>reference</code>.</span></li>" +
      "<li><div><code>429</code></div><span>Demasiadas solicitudes. Límite: 60 por minuto.</span></li></ul></section>" +
      "</article></div>";

    $$("[data-code]").forEach(function (box) {
      $$("[data-lang]", box).forEach(function (b) {
        b.addEventListener("click", function () {
          $$("[data-lang]", box).forEach(function (x) { x.setAttribute("aria-selected", x === b); });
          $$("[data-pane]", box).forEach(function (p) { p.hidden = p.dataset.pane !== b.dataset.lang; });
        });
      });
      $("[data-copy-code]", box).addEventListener("click", function () {
        const pane = $$("[data-pane]", box).find(function (p) { return !p.hidden; });
        copy(pane.textContent, "Código");
      });
    });
    const links = $$(".docs-toc a");
    links.forEach(function (a) {
      a.addEventListener("click", function (e) { e.preventDefault(); const t = document.getElementById(a.getAttribute("href").slice(1)); if (t) t.scrollIntoView({ behavior: "smooth", block: "start" }); });
    });
    if ("IntersectionObserver" in window) {
      const io = new IntersectionObserver(function (entries) {
        entries.forEach(function (en) {
          if (en.isIntersecting) links.forEach(function (a) { a.classList.toggle("is-on", a.getAttribute("href") === "#" + en.target.id); });
        });
      }, { rootMargin: "-80px 0px -70% 0px" });
      $$(".doc-article section").forEach(function (s) { io.observe(s); });
    }
  };

  /* ---------- Webhook ---------- */
  views.webhook = function () {
    const w = D.webhook;
    view.innerHTML =
      '<div class="page-head"><div><h1>Webhook</h1><p>Recibí en tu servidor cada cambio de estado de tus órdenes.</p></div></div>' +
      '<section class="sheet"><form novalidate data-wh-form data-group="events"><div class="sheet-body"><div class="form-grid">' +
      field({ name: "url", label: "URL de destino", type: "url", value: w.url, rules: "https", full: true, hint: "Debe responder 2xx en menos de 10 segundos." }) +
      '<div class="field full"><label for="f-whsecret">Secreto de firma</label><div class="input-group"><input class="input has-btn mono" id="f-whsecret" readonly value=""><button class="addon-btn" type="button" data-wh-reveal>Mostrar</button><button class="addon-btn" type="button" data-wh-copy>Copiar</button></div><span class="hint">Usalo para validar el encabezado Paynext-Signature.</span></div>' +
      '<div class="field full"><span class="label">Eventos</span><div class="event-grid" style="margin-top:4px">' +
      D.webhookEvents.map(function (e) { return '<label class="check"><input type="checkbox" name="events" value="' + e.id + '"' + (w.events.indexOf(e.id) >= 0 ? " checked" : "") + "><span>" + e.label + "<code>" + e.id + "</code></span></label>"; }).join("") +
      '</div><span class="err" role="alert">Elegí al menos un evento.</span></div>' +
      '<label class="check full"><input type="checkbox" name="active"' + (w.active ? " checked" : "") + "><span>Envíos activos<small>Si lo desactivás, los eventos se guardan durante 72 horas para reenviarlos.</small></span></label>" +
      '</div></div><div class="form-actions"><button class="btn btn-ghost btn-sm" type="button" data-wh-ping>Enviar evento de verificación</button><button class="btn btn-primary btn-sm" type="submit">Guardar</button></div></form></section>' +
      '<section class="sheet"><div class="sheet-head"><h2>Entregas recientes</h2><span class="muted" style="font-size:13px" data-wh-rate></span></div>' +
      '<div class="table-scroll"><table class="table stack"><thead><tr><th>Evento</th><th>Orden</th><th>Fecha</th><th>Respuesta</th><th class="r">Duración</th><th class="r">Intentos</th><th></th></tr></thead><tbody data-wh-rows></tbody></table></div></section>';
    let shown = false;
    const secretInput = $("#f-whsecret");
    const mask = function () { secretInput.value = shown ? w.secret : w.secret.slice(0, 6) + "•".repeat(18); $("[data-wh-reveal]").textContent = shown ? "Ocultar" : "Mostrar"; };
    mask();
    $("[data-wh-reveal]").addEventListener("click", function () { shown = !shown; mask(); });
    $("[data-wh-copy]").addEventListener("click", function () { copy(w.secret, "Secreto"); });
    const drawDeliveries = function () {
      const ok = D.deliveries.filter(function (d) { return d.code === 200; }).length;
      $("[data-wh-rate]").textContent = Math.round(ok / D.deliveries.length * 100) + " % entregados al primer intento";
      $("[data-wh-rows]").innerHTML = D.deliveries.map(function (d) {
        const good = d.code >= 200 && d.code < 300;
        return '<tr><td data-m="full"><span class="mono">' + d.event + '</span></td><td data-m="hide">' + d.order + "</td><td>" + whenShort(d.at) + "</td>" +
          '<td data-m="end"><span class="code-pill ' + (good ? "ok" : "bad") + '">' + d.code + (d.code === 408 ? " Timeout" : "") + '</span></td><td class="r num" data-m="hide">' + (d.ms >= 10000 ? "10 s" : d.ms + " ms") + '</td><td class="r num" data-m="hide">' + d.attempts + "</td>" +
          '<td class="r" data-m="end">' + (good ? "" : '<button class="btn-text" type="button" data-resend="' + d.id + '">Reenviar</button>') + "</td></tr>";
      }).join("");
      $$("[data-resend]").forEach(function (b) {
        b.addEventListener("click", function () {
          const d = D.deliveries.find(function (x) { return x.id === b.dataset.resend; });
          b.disabled = true; b.textContent = "Enviando…";
          setTimeout(function () { d.code = 200; d.ms = 212; d.attempts += 1; drawDeliveries(); toast(d.event + " entregado a tu servidor"); }, 900);
        });
      });
    };
    drawDeliveries();
    $("[data-wh-ping]").addEventListener("click", function (e) {
      const b = e.currentTarget; b.disabled = true; b.textContent = "Enviando…";
      setTimeout(function () {
        D.deliveries.unshift({ id: "evt_" + (91241 + D.deliveries.length), event: "order.verified", order: D.orders[2].id, at: new Date().toISOString(), code: 200, ms: 187, attempts: 1 });
        drawDeliveries(); b.disabled = false; b.textContent = "Enviar evento de verificación"; toast("Tu servidor respondió 200 en 187 ms");
      }, 900);
    });
    bindForm($("[data-wh-form]"), function (fd) {
      w.url = fd.get("url").trim(); w.events = fd.getAll("events"); w.active = !!fd.get("active");
      toast("Webhook guardado");
    });
  };

  /* ---------- Notificaciones ---------- */
  views.notificaciones = function () {
    const n = D.notifications;
    const label = { email: "Correo", telegram: "Telegram", panel: "Panel" };
    view.innerHTML =
      '<div class="page-head"><div><h1>Notificaciones</h1><p>Elegí qué avisos recibís y por dónde.</p></div></div>' +
      '<form novalidate data-notif-form><section class="sheet"><div class="table-scroll"><table class="notif-matrix"><thead><tr><th>Evento</th>' +
      n.channels.map(function (c) { return '<th class="c">' + label[c] + "</th>"; }).join("") + "</tr></thead><tbody>" +
      n.rows.map(function (r) {
        return '<tr><th scope="row">' + r.label + "<small>" + r.detail + "</small></th>" + n.channels.map(function (c) {
          return '<td class="c"><label class="switch"><input type="checkbox" name="' + r.id + "." + c + '"' + (n.prefs[r.id][c] ? " checked" : "") + ' aria-label="' + r.label + " por " + label[c] + '"><span></span></label></td>';
        }).join("") + "</tr>";
      }).join("") + "</tbody></table></div></section>" +
      '<section class="sheet"><div class="sheet-head"><h2>Destinos</h2></div><div class="sheet-body"><div class="form-grid">' +
      field({ name: "email", label: "Correo", type: "email", value: n.email, rules: "required email" }) +
      field({ name: "telegram", label: "Usuario de Telegram", value: n.telegram, rules: "telegram", hint: "Escribile /start a @PaynextAvisosBot para vincularlo." }) +
      '</div></div><div class="form-actions"><button class="btn btn-primary btn-sm" type="submit">Guardar preferencias</button></div></section></form>';
    bindForm($("[data-notif-form]"), function (fd) {
      n.rows.forEach(function (r) { n.channels.forEach(function (c) { n.prefs[r.id][c] = fd.get(r.id + "." + c) === "on"; }); });
      n.email = fd.get("email"); n.telegram = fd.get("telegram");
      toast("Preferencias guardadas");
    });
  };

  /* ---------- Mi cuenta ---------- */
  views.cuenta = function () {
    const u = D.user;
    view.innerHTML =
      '<div class="page-head"><div><h1>Mi cuenta</h1></div></div>' +
      '<section class="sheet"><div class="profile-band"><span class="user-avatar">' + esc(u.initials) + '</span><div><h2 data-user-name>' + esc(u.name) + "</h2><p>" + esc(u.role) + " de " + esc(D.merchant.tradeName) + " · " + esc(u.email) + "</p></div></div></section>" +
      '<div class="split even"><section class="sheet"><div class="sheet-head"><h2>Datos personales</h2></div><form novalidate data-profile-form><div class="sheet-body"><div class="form-grid">' +
      field({ name: "name", label: "Nombre y apellido", value: u.name, rules: "required", full: true }) +
      field({ name: "email", label: "Correo", type: "email", value: u.email, rules: "required email", full: true, hint: "Te enviaremos un enlace para confirmar el cambio." }) +
      field({ name: "phone", label: "Celular", type: "tel", value: u.phone, rules: "phone", full: true }) +
      '</div></div><div class="form-actions"><button class="btn btn-primary btn-sm" type="submit">Guardar</button></div></form></section>' +
      '<section class="sheet"><div class="sheet-head"><h2>Contraseña</h2><span class="muted" style="font-size:13px">Último cambio: ' + dateLong(u.lastPasswordChange) + "</span></div><form novalidate data-pass-form><div class=\"sheet-body\"><div class=\"form-grid\">" +
      field({ name: "current", label: "Contraseña actual", type: "password", rules: "required", full: true, attrs: ' autocomplete="current-password"' }) +
      '<div class="field full"><label for="f-newpass">Nueva contraseña</label><input class="input" id="f-newpass" name="newpass" type="password" data-rules="required password" autocomplete="new-password"><div class="strength" data-strength data-level="0" aria-hidden="true"><span></span><span></span><span></span><span></span></div><span class="hint" data-strength-label>Mínimo 10 caracteres. Combiná letras, números y símbolos.</span><span class="err" role="alert"></span></div>' +
      field({ name: "confirm", label: "Repetir nueva contraseña", type: "password", rules: "required match:newpass", full: true, attrs: ' autocomplete="new-password"' }) +
      '</div></div><div class="form-actions"><button class="btn btn-primary btn-sm" type="submit">Cambiar contraseña</button></div></form></section></div>' +
      '<section class="sheet"><div class="setting-rows"><div><div><h3>Verificación en dos pasos</h3><p>Pedimos un código de tu app de autenticación al iniciar sesión y al regenerar claves.</p></div><div class="ctrl"><span class="status ' + (u.twoFactor ? "st-ok" : "st-off") + '" data-2fa-status style="margin-right:14px">' + (u.twoFactor ? "Activada" : "Desactivada") + '</span><label class="switch"><input type="checkbox" data-2fa' + (u.twoFactor ? " checked" : "") + ' aria-label="Verificación en dos pasos"><span></span></label></div></div></div></section>' +
      '<section class="sheet"><div class="sheet-head"><h2>Sesiones activas</h2><button class="btn-text danger" type="button" data-close-others>Cerrar las demás</button></div><ul class="session-list" data-sessions></ul></section>';

    bindForm($("[data-profile-form]"), function (fd) {
      u.name = fd.get("name").trim(); u.email = fd.get("email"); u.phone = fd.get("phone");
      u.initials = initials(u.name); $("[data-user-name]").textContent = u.name; bindText(); toast("Datos guardados");
    });
    const np = $("#f-newpass");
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
    bindForm($("[data-pass-form]"), function (fd, form) {
      form.reset(); $$(".field", form).forEach(function (f) { f.classList.remove("is-valid"); });
      $("[data-strength]").dataset.level = 0;
      u.lastPasswordChange = NOWL.toISOString().slice(0, 10);
      toast("Contraseña actualizada. Cerramos tus otras sesiones.");
      u.sessions = u.sessions.filter(function (s) { return s.current; }); drawSessions();
    });
    $("[data-2fa]").addEventListener("change", function (e) {
      const input = e.target;
      if (!input.checked) {
        input.checked = true;
        confirmAction("Desactivar verificación en dos pasos", "Tu cuenta quedará protegida solo por la contraseña. No lo recomendamos para cuentas con claves de API activas.", "Desactivar", function () {
          u.twoFactor = false; input.checked = false; set2fa(); toast("Verificación en dos pasos desactivada", true);
        });
      } else { u.twoFactor = true; set2fa(); toast("Verificación en dos pasos activada"); }
    });
    function set2fa() { const s = $("[data-2fa-status]"); s.className = "status " + (u.twoFactor ? "st-ok" : "st-off"); s.textContent = u.twoFactor ? "Activada" : "Desactivada"; }
    function drawSessions() {
      $("[data-sessions]").innerHTML = u.sessions.map(function (s) {
        return '<li><div class="s-main"><strong style="font-weight:500">' + esc(s.device) + "</strong><small>" + esc(s.place) + " · " + esc(s.ip) + " · " + esc(s.last) + "</small></div>" +
          (s.current ? '<span class="status st-ok">Esta sesión</span>' : '<button class="btn btn-ghost btn-xs" type="button" data-end-session="' + s.id + '">Cerrar</button>') + "</li>";
      }).join("");
      $$("[data-end-session]").forEach(function (b) { b.addEventListener("click", function () { u.sessions = u.sessions.filter(function (s) { return s.id !== b.dataset.endSession; }); drawSessions(); toast("Sesión cerrada"); }); });
      $("[data-close-others]").hidden = u.sessions.length < 2;
    }
    drawSessions();
    $("[data-close-others]").addEventListener("click", function () { u.sessions = u.sessions.filter(function (s) { return s.current; }); drawSessions(); toast("Cerraste las demás sesiones"); });
  };

  /* ---------- Configuración ---------- */
  views.configuracion = function () {
    const s = D.settings;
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
      '<section class="sheet danger-zone"><div class="sheet-head"><h2>Pausar comercio</h2></div><div class="setting-rows"><div><div><h3>Dejar de aceptar órdenes</h3><p>Tus links de pago y la API rechazarán órdenes nuevas. Las abiertas se siguen verificando hasta vencer.</p></div><div class="ctrl"><button class="btn btn-ghost btn-sm" type="button" data-pause style="color:var(--bad);border-color:#F0C9C5">Pausar comercio</button></div></div></div></section>';

    const tol = $('[name="toleranceUSD"]');
    tol.dataset.rules = "usdtol";
    RULES.usdtol = function (v) { return /^\d+([.,]\d{1,2})?$/.test(v) || "Usá hasta dos decimales, por ejemplo 0,01."; };
    bindForm($("[data-settings-form]"), function (fd) {
      s.orderExpiry = Number(fd.get("orderExpiry")); s.tolerancePYG = Number(fd.get("tolerancePYG") || 0); s.toleranceUSD = Number(String(fd.get("toleranceUSD")).replace(",", "."));
      s.requireName = !!fd.get("requireName"); s.autoReview = !!fd.get("autoReview"); s.receiptEmail = !!fd.get("receiptEmail");
      D.merchant.defaultCurrency = fd.get("currency"); s.timezone = fd.get("timezone"); s.language = fd.get("language");
      toast("Configuración guardada");
    });
    $("[data-pause]").addEventListener("click", function () {
      confirmAction("Pausar " + D.merchant.tradeName, "Tus clientes verán el link como no disponible hasta que lo reactives.", "Pausar comercio", function () { toast("Comercio pausado. Podés reactivarlo desde aquí.", true); });
    });
  };

  /* ================= Enrutado ================= */
  const TITLES = { dashboard: "Dashboard", estadisticas: "Estadísticas", comercio: "Mi comercio", productos: "Mis productos", links: "Links de pago", movimientos: "Movimientos", ordenes: "Órdenes", api: "API key", documentacion: "Documentación", webhook: "Webhook", notificaciones: "Notificaciones", cuenta: "Mi cuenta", configuracion: "Configuración" };
  let currentName = null;
  function route() {
    const hash = location.hash.replace(/^#\/?/, "");
    const parts = hash.split("?");
    const name = views[parts[0]] ? parts[0] : "dashboard";
    const params = new URLSearchParams(parts[1] || "");
    chartHosts.length = 0;
    view.classList.remove("view-enter"); void view.offsetWidth; view.classList.add("view-enter");
    views[name](params);
    $$(".side-nav a").forEach(function (a) { if (a.dataset.route === name) a.setAttribute("aria-current", "page"); else a.removeAttribute("aria-current"); });
    document.title = TITLES[name] + " · Paynext";
    if (name !== currentName) { window.scrollTo(0, 0); view.focus({ preventScroll: true }); }
    currentName = name;
    closeSide();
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
    orderTab = "all"; orderPage = 0;
    location.hash = "#/ordenes" + (q ? "?q=" + encodeURIComponent(q) : "");
    if (exact) setTimeout(function () { openOrder(exact.id); }, 60);
  });

  function bindText() {
    $$("[data-bind]").forEach(function (el) {
      const path = el.dataset.bind.split(".");
      el.textContent = D[path[0]][path[1]];
    });
  }

  bindText();
  updateBadges();
  route();
})();
