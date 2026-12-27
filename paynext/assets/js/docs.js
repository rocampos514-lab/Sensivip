/* Documentación: todo el contenido está en el HTML; esto solo agrega pestañas, copiado y el botón Volver. */
(function () {
  "use strict";
  var all = function (s, el) { return Array.prototype.slice.call((el || document).querySelectorAll(s)); };

  var back = document.querySelector("[data-back]");
  if (back && document.referrer.indexOf(location.origin + "/") === 0 && history.length > 1) {
    back.addEventListener("click", function (e) { e.preventDefault(); history.back(); });
  }

  all(".code").forEach(function (box) {
    var panes = all("pre", box);
    var copy = box.querySelector("[data-copy]");
    var tabs = all("[data-tab]", box).map(function (label) {
      if (panes.length < 2) return label;
      var b = document.createElement("button");
      b.type = "button";
      b.textContent = label.textContent;
      b.setAttribute("data-tab", "");
      label.replaceWith(b);
      return b;
    });
    var show = function (i) {
      panes.forEach(function (p, n) { p.hidden = n !== i; });
      if (panes.length > 1) tabs.forEach(function (t, n) { t.setAttribute("aria-pressed", String(n === i)); });
    };
    if (panes.length > 1) {
      tabs.forEach(function (t, i) { t.addEventListener("click", function () { show(i); }); });
      show(0);
    }
    if (navigator.clipboard) {
      copy.hidden = false;
      copy.addEventListener("click", function () {
        var pane = panes.filter(function (p) { return !p.hidden; })[0];
        navigator.clipboard.writeText(pane.textContent).then(function () {
          copy.textContent = "Copiado";
          setTimeout(function () { copy.textContent = "Copiar"; }, 1800);
        });
      });
    }
  });

  var links = all(".toc a");
  var sections = all("main section");
  var mark = function () {
    var on = sections[0];
    sections.forEach(function (s) { if (s.getBoundingClientRect().top < 140) on = s; });
    links.forEach(function (a) { a.classList.toggle("is-on", a.getAttribute("href") === "#" + on.id); });
  };
  window.addEventListener("scroll", mark, { passive: true });
  mark();
})();
