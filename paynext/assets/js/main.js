(function () {
  "use strict";

  var reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  var hasIO = "IntersectionObserver" in window;
  var root = document.documentElement;
  if (!reduceMotion && hasIO) root.classList.add("motion");

  function sleep(ms) { return new Promise(function (r) { setTimeout(r, ms); }); }

  /* Cabecera: el cristal aparece al desplazarse */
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
      if (open && header) header.classList.add("is-scrolled");
      else if (header) header.classList.toggle("is-scrolled", window.scrollY > 8);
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

  /* Pestañas accesibles */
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

  /* Selector de método con indicador deslizante */
  var methodTabs = Array.prototype.slice.call(document.querySelectorAll("[data-tab]"));
  var switchEl = document.querySelector(".method-switch");
  var thumb = null;
  function moveThumb(tab) {
    if (!thumb) return;
    thumb.style.width = tab.offsetWidth + "px";
    thumb.style.transform = "translateX(" + tab.offsetLeft + "px)";
  }
  if (switchEl && methodTabs.length) {
    thumb = document.createElement("span");
    thumb.className = "method-switch-thumb";
    thumb.setAttribute("aria-hidden", "true");
    switchEl.prepend(thumb);
    switchEl.classList.add("has-thumb");
    var current = function () { return switchEl.querySelector('[aria-selected="true"]'); };
    moveThumb(current());
    window.addEventListener("resize", function () { moveThumb(current()); });
    if (document.fonts && document.fonts.ready) document.fonts.ready.then(function () { moveThumb(current()); });
  }
  initTabs(methodTabs, moveThumb);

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

  /* Aparición al desplazarse */
  if (!reduceMotion && hasIO) {
    var groups = [
      [".how-head h2, .how-head .method-switch", 0.08],
      [".steps li", 0.1],
      [".verify-copy > *", 0.08],
      [".orbit", 0],
      [".custody h2, .custody-lead, .flow", 0.1],
      [".custody-points li", 0.12],
      [".dev-copy > *", 0.06],
      [".dev .code, .dev .events", 0.12],
      [".sell-copy > *, .buy", 0.06],
      [".connect-head > *, .keys section", 0.08],
      [".pricing-head > *, .rates tbody tr", 0.07],
      [".timeline li", 0.12],
      [".faq h2, .faq details", 0.05],
      [".closing h2, .closing-actions", 0.1]
    ];
    var revealIO = new IntersectionObserver(function (entries) {
      entries.forEach(function (en) {
        if (en.isIntersecting) { en.target.classList.add("is-in"); revealIO.unobserve(en.target); }
      });
    }, { threshold: 0.15, rootMargin: "0px 0px -6% 0px" });

    groups.forEach(function (g) {
      document.querySelectorAll(g[0]).forEach(function (el, i, all) {
        // El retardo se reinicia por contenedor para que cada bloque tenga su propio ritmo.
        var siblings = Array.prototype.filter.call(all, function (o) { return o.parentNode === el.parentNode; });
        el.style.setProperty("--d", (siblings.indexOf(el) * g[1]).toFixed(2) + "s");
        el.setAttribute("data-reveal", "");
        revealIO.observe(el);
      });
    });
    document.querySelectorAll("[data-reveal]").forEach(function (el) {
      if (!el.style.getPropertyValue("--d")) revealIO.observe(el);
    });
    var timeline = document.querySelector(".timeline");
    if (timeline) revealIO.observe(timeline);
  } else {
    document.querySelectorAll(".steps li, .timeline").forEach(function (el) { el.classList.add("is-in"); });
  }

  /* Registros de verificación: los datos se confirman uno a uno */
  if (!reduceMotion && hasIO) {
    document.querySelectorAll("[data-ledger]").forEach(function (ledger) {
      var ticks = ledger.querySelectorAll(".tick");
      var status = ledger.querySelector("[data-ledger-status]");
      ledger.classList.add("is-pending");
      if (status) {
        status.textContent = "Verificando";
        status.classList.replace("status-ok", "status-wait");
      }
      var io = new IntersectionObserver(function (entries) {
        if (!entries[0].isIntersecting) return;
        io.disconnect();
        ticks.forEach(function (t, i) { t.style.transitionDelay = (450 + i * 260) + "ms"; });
        ledger.classList.remove("is-pending");
        setTimeout(function () {
          if (!status) return;
          status.textContent = "Aprobado";
          status.classList.replace("status-wait", "status-ok");
        }, 450 + ticks.length * 260 + 150);
      }, { threshold: 0.5 });
      io.observe(ledger);
    });
  }

  /* Escena del hero: cobro por API → verificación → notificación */
  var stage = document.querySelector("[data-stage]");
  if (stage) {
    var payments = [
      { method: "bank_transfer", amount: "289000", reference: "pedido-10482" },
      { method: "binance_pay", amount: "85.00", reference: "pedido-10483" },
      { method: "bank_transfer", amount: "150000", reference: "pedido-10484" },
      { method: "binance_pay", amount: "42.50", reference: "pedido-10485" },
      { method: "bank_transfer", amount: "480000", reference: "pedido-10486" },
      { method: "binance_pay", amount: "150.00", reference: "pedido-10487" }
    ];
    var stack = stage.querySelector("[data-stack]");
    var pulse = stage.querySelector("[data-pulse]");
    var fields = {};
    stage.querySelectorAll("[data-k]").forEach(function (el) { fields[el.getAttribute("data-k")] = el; });
    var sides = {};
    stage.querySelectorAll("[data-side]").forEach(function (el) { sides[el.getAttribute("data-side")] = el; });
    var icons = {};
    stage.querySelectorAll("template[data-icon]").forEach(function (t) { icons[t.getAttribute("data-icon")] = t.innerHTML; });

    var formatAmount = function (value) {
      var parts = Number(value).toFixed(2).split(".");
      return parts[0].replace(/\B(?=(\d{3})+(?!\d))/g, ".") + "," + parts[1];
    };

    var buildNote = function (p) {
      var bank = p.method === "bank_transfer";
      var el = document.createElement("div");
      el.className = "note glass";
      el.innerHTML =
        '<span class="note-icon' + (bank ? "" : " note-icon-alt") + '">' + icons[p.method] + "</span>" +
        '<span class="note-body"><span class="note-title">' +
        (bank ? "Transferencia de Gs. " + formatAmount(p.amount).replace(",00", "") : "Binance Pay de " + formatAmount(p.amount) + " USDT") +
        '</span><span class="note-chip">' +
        (bank ? "Coincide con el aviso del banco" : "Order ID encontrado") +
        "</span></span>";
      return el;
    };

    var setPos = function (el, pos) { el.setAttribute("data-pos", pos); };

    if (!reduceMotion && hasIO) {
      var visible = false;
      new IntersectionObserver(function (entries) { visible = entries[0].isIntersecting; }, { threshold: 0.1 }).observe(stage);
      var gate = function () {
        return new Promise(function (resolve) {
          (function check() {
            if (visible && !document.hidden) resolve();
            else setTimeout(check, 250);
          })();
        });
      };

      var type = function (el, text) {
        el.classList.add("is-typing");
        el.textContent = "";
        var i = 0;
        return new Promise(function (resolve) {
          (function step() {
            el.textContent = text.slice(0, ++i);
            if (i < text.length) setTimeout(step, 34);
            else { el.classList.remove("is-typing"); resolve(); }
          })();
        });
      };

      // Estado inicial: dos avisos ya recibidos y el siguiente esperando debajo.
      stack.innerHTML = "";
      var idx = 0;
      var older = buildNote(payments[payments.length - 2]); setPos(older, "1");
      var latest = buildNote(payments[payments.length - 1]); setPos(latest, "0");
      var upcoming = buildNote(payments[idx]); setPos(upcoming, "next");
      stack.append(older, latest, upcoming);

      var run = async function () {
        await sleep(900);
        for (;;) {
          await gate();
          var p = payments[idx];
          await type(fields.method, p.method === "bank_transfer" ? "transfer" : "binance");
          await type(fields.amount, p.amount);
          await type(fields.reference, p.reference);
          await sleep(250);
          await gate();

          pulse.classList.remove("is-on");
          void pulse.offsetWidth;
          pulse.classList.add("is-on");
          await sleep(620);

          var side = sides[p.method];
          Object.keys(sides).forEach(function (k) { sides[k].classList.toggle("is-active", sides[k] === side); });
          side.classList.remove("is-active"); void side.offsetWidth; side.classList.add("is-active");

          // Desplaza la pila un puesto.
          stack.querySelectorAll('[data-pos="2"]').forEach(function (n) {
            setPos(n, "out");
            setTimeout(function () { n.remove(); }, 900);
          });
          stack.querySelectorAll('[data-pos="1"]').forEach(function (n) { setPos(n, "2"); });
          stack.querySelectorAll('[data-pos="0"]').forEach(function (n) { setPos(n, "1"); });
          setPos(upcoming, "0");

          idx = (idx + 1) % payments.length;
          upcoming = buildNote(payments[idx]);
          setPos(upcoming, "enter");
          stack.append(upcoming);
          void upcoming.offsetWidth;
          setPos(upcoming, "next");

          await sleep(2100);
        }
      };
      run();
    }
  }

  /* Verificación: los datos rotan y cada uno recorre el diagrama hasta aprobar el pedido */
  var orbit = document.querySelector("[data-orbit]");
  if (orbit) {
    var chips = Array.prototype.slice.call(orbit.querySelectorAll("[data-chip]"));
    var wires = orbit.querySelectorAll(".orbit-wire i");
    var shield = orbit.querySelector(".orbit-shield");
    var dest = orbit.querySelector(".orbit-dest");
    var caption = orbit.querySelector("[data-orbit-caption]");
    var n = chips.length;
    var active = 0;
    var place = function () {
      chips.forEach(function (chip, i) {
        var d = ((i - active) % n + n) % n;
        if (d > n / 2) d -= n;
        chip.setAttribute("data-slot", String(Math.max(-2, Math.min(2, d))));
      });
    };
    var restart = function (el, cls) { el.classList.remove(cls); void el.offsetWidth; el.classList.add(cls); };
    place();

    if (!reduceMotion && hasIO) {
      var orbitVisible = false;
      new IntersectionObserver(function (e) { orbitVisible = e[0].isIntersecting; }, { threshold: 0.2 }).observe(orbit);
      (async function loop() {
        for (;;) {
          await sleep(500);
          while (!orbitVisible || document.hidden) await sleep(250);
          for (var w = 0; w < wires.length; w++) {
            restart(wires[w], "is-on");
            await sleep(w === 0 ? 520 : 420);
            if (w === 1) restart(shield, "is-hit");
          }
          dest.classList.add("is-hit");
          await sleep(1700);
          dest.classList.remove("is-hit");
          caption.classList.add("is-out");
          active = (active + 1) % n;
          place();
          await sleep(350);
          caption.textContent = chips[active].getAttribute("data-caption");
          caption.classList.remove("is-out");
        }
      })();
    }
  }

  /* Eventos de un cobro: petición, verificación y webhook */
  var events = document.querySelector("[data-events]");
  if (events && !reduceMotion && hasIO) {
    var evItems = Array.prototype.slice.call(events.querySelectorAll("[data-ev]"));
    var evRef = events.querySelector("[data-ev-ref]");
    var evInput = events.querySelector("[data-ev-input]");
    var evCheck = events.querySelector("[data-ev-check]");
    var flows = [
      { ref: "pedido-10482", input: "Comprobante recibido", check: "Comparando con el aviso del banco", done: "Coincide con el aviso del banco" },
      { ref: "pedido-10483", input: "Order ID recibido", check: "Buscando en tu historial de Binance", done: "Transacción encontrada en Binance" }
    ];
    var evVisible = false;
    new IntersectionObserver(function (e) { evVisible = e[0].isIntersecting; }, { threshold: 0.3 }).observe(events);
    (async function loop() {
      var f = 0;
      for (;;) {
        while (!evVisible || document.hidden) await sleep(250);
        var flow = flows[f];
        evRef.textContent = flow.ref;
        evInput.textContent = flow.input;
        evCheck.textContent = flow.check;
        for (var i = 0; i < evItems.length; i++) {
          var li = evItems[i];
          li.classList.add("is-on");
          if (li.hasAttribute("data-ev-wait")) {
            li.classList.add("is-wait");
            await sleep(1400);
            li.classList.remove("is-wait");
            evCheck.textContent = flow.done;
          }
          await sleep(550);
        }
        await sleep(2600);
        evItems.forEach(function (li) { li.classList.remove("is-on"); });
        await sleep(600);
        f = (f + 1) % flows.length;
      }
    })();
  }

  /* Selector de variante y cantidad */
  var buy = document.querySelector("[data-buy]");
  if (buy) {
    var qty = 1;
    var gs = function (v) { return "Gs. " + String(v).replace(/\B(?=(\d{3})+(?!\d))/g, "."); };
    buy.addEventListener("click", function (e) {
      var option = e.target.closest("[data-price]");
      var step = e.target.closest("[data-qty]");
      if (!option && !step) return;
      if (option) {
        buy.querySelectorAll("[data-price]").forEach(function (b) { b.setAttribute("aria-pressed", String(b === option)); });
      }
      if (step) qty = Math.min(20, Math.max(1, qty + Number(step.getAttribute("data-qty"))));
      var unit = Number(buy.querySelector('[data-price][aria-pressed="true"]').getAttribute("data-price"));
      buy.querySelector("[data-buy-unit]").textContent = gs(unit);
      buy.querySelector("[data-buy-qty]").textContent = qty;
      buy.querySelector("[data-buy-total]").textContent = gs(unit * qty);
      buy.querySelector('[data-qty="-1"]').disabled = qty === 1;
      buy.querySelector('[data-qty="1"]').disabled = qty === 20;
    });
  }

  /* Año del pie */
  var year = document.querySelector("[data-year]");
  if (year) year.textContent = new Date().getFullYear();
})();
