(function () {
  "use strict";

  var reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;

  /* Cabecera: borde al desplazarse */
  var header = document.querySelector("[data-header]");
  if (header) {
    var onScroll = function () { header.classList.toggle("is-scrolled", window.scrollY > 8); };
    onScroll();
    window.addEventListener("scroll", onScroll, { passive: true });
  }

  /* Menú móvil */
  var toggle = document.querySelector("[data-nav-toggle]");
  var nav = document.getElementById("nav");
  if (toggle && nav) {
    var setOpen = function (open) {
      toggle.setAttribute("aria-expanded", String(open));
      toggle.querySelector(".sr-only").textContent = open ? "Cerrar menú" : "Abrir menú";
      nav.classList.toggle("is-open", open);
    };
    toggle.addEventListener("click", function () {
      setOpen(toggle.getAttribute("aria-expanded") !== "true");
    });
    nav.addEventListener("click", function (e) {
      if (e.target.closest("a")) setOpen(false);
    });
    document.addEventListener("keydown", function (e) {
      if (e.key === "Escape") setOpen(false);
    });
    window.matchMedia("(min-width: 1021px)").addEventListener("change", function (mq) {
      if (mq.matches) setOpen(false);
    });
  }

  /* Pestañas accesibles (métodos de pago y ejemplos de código) */
  function initTabs(tabs, onChange) {
    if (!tabs.length) return;
    function select(tab, focus) {
      tabs.forEach(function (t) {
        var active = t === tab;
        t.setAttribute("aria-selected", String(active));
        t.tabIndex = active ? 0 : -1;
        document.getElementById(t.getAttribute("aria-controls")).hidden = !active;
      });
      if (focus) tab.focus();
      if (onChange) onChange(tab);
    }
    tabs.forEach(function (tab, i) {
      tab.addEventListener("click", function () { select(tab, false); });
      tab.addEventListener("keydown", function (e) {
        var next = null;
        if (e.key === "ArrowRight") next = tabs[(i + 1) % tabs.length];
        if (e.key === "ArrowLeft") next = tabs[(i - 1 + tabs.length) % tabs.length];
        if (e.key === "Home") next = tabs[0];
        if (e.key === "End") next = tabs[tabs.length - 1];
        if (next) { e.preventDefault(); select(next, true); }
      });
    });
  }

  initTabs(Array.prototype.slice.call(document.querySelectorAll("[data-tab]")));

  var copyBtn = document.querySelector("[data-copy]");
  initTabs(Array.prototype.slice.call(document.querySelectorAll("[data-code-tab]")), function () {
    if (copyBtn) copyBtn.textContent = "Copiar";
  });

  /* Copiar el ejemplo visible */
  if (copyBtn) {
    copyBtn.addEventListener("click", function () {
      var visible = document.querySelector("[data-code] .code-body:not([hidden])");
      if (!visible || !navigator.clipboard) return;
      navigator.clipboard.writeText(visible.textContent).then(function () {
        copyBtn.textContent = "Copiado";
        setTimeout(function () { copyBtn.textContent = "Copiar"; }, 1800);
      }, function () {
        copyBtn.textContent = "No se pudo copiar";
      });
    });
  }

  /* Registro de verificación: los datos se confirman uno a uno al entrar en pantalla */
  var ledger = document.querySelector("[data-ledger]");
  if (ledger && !reduceMotion && "IntersectionObserver" in window) {
    var ticks = ledger.querySelectorAll(".tick");
    var status = ledger.querySelector("[data-ledger-status]");
    ledger.classList.add("is-pending");
    status.textContent = "Verificando";
    status.classList.replace("status-ok", "status-wait");

    var run = function () {
      ledger.classList.remove("is-pending");
      ticks.forEach(function (t, i) {
        t.style.transitionDelay = (300 + i * 260) + "ms";
      });
      setTimeout(function () {
        status.textContent = "Aprobado";
        status.classList.replace("status-wait", "status-ok");
      }, 300 + ticks.length * 260 + 150);
    };

    var io = new IntersectionObserver(function (entries) {
      if (entries[0].isIntersecting) { io.disconnect(); run(); }
    }, { threshold: 0.5 });
    io.observe(ledger);
  }

  /* Año del pie */
  var year = document.querySelector("[data-year]");
  if (year) year.textContent = new Date().getFullYear();
})();
