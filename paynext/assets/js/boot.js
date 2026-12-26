/* Paynext — arranque del panel: exige sesión, carga los datos y recién entonces monta la interfaz. */
(function () {
  "use strict";
  const boot = document.querySelector("[data-boot]");
  const app = document.querySelector("[data-app]");
  const LOGIN = "acceso/#ingresar";

  function showError(msg) {
    boot.innerHTML = '<div class="boot-error"><h1>No pudimos cargar tu cuenta</h1><p>' + msg + '</p><button class="btn btn-primary" type="button" data-retry>Reintentar</button></div>';
    boot.querySelector("[data-retry]").addEventListener("click", function () { location.reload(); });
  }

  /* Identificador de este navegador: permite reemplazar su sesión anterior al ingresar de nuevo. */
  function deviceId() {
    try {
      let id = localStorage.getItem("pn_device");
      if (!id) {
        id = Array.from(crypto.getRandomValues(new Uint8Array(16)), function (b) { return b.toString(16).padStart(2, "0"); }).join("");
        localStorage.setItem("pn_device", id);
      }
      return id;
    } catch (e) { return ""; }
  }

  /* Mantiene al día la actividad de la sesión y la cierra acá si la cerraron desde otro equipo. */
  async function watchSession(db) {
    let place = { country: "" };
    let ready;
    window.PN_SESSION_READY = new Promise(function (done) { ready = done; });
    try {
      const r = await fetch(location.pathname.split("/panel/")[0] + "/geo", { cache: "no-store" });
      if (r.ok) place = await r.json();
    } catch (e) { /* sin ubicación */ }
    const beat = async function () {
      if (document.hidden) return;
      const r = await db.rpc("touch_session", { p_city: "", p_country: place.country || "", p_device: deviceId() });
      if (!r.error && r.data === false) await db.auth.signOut({ scope: "local" });
    };
    beat().finally(ready);
    setInterval(beat, 60000);
    document.addEventListener("visibilitychange", beat);
  }

  async function start() {
    const db = window.PN_DB;
    // Con enlace de confirmación o de OAuth la sesión llega en la URL; supabase-js la consume al crear el cliente.
    const sess = (await db.auth.getSession()).data.session;
    if (!sess) { location.replace(LOGIN); return; }
    let data;
    try { data = await window.PN_LOAD(); }
    catch (e) { showError("Revisá tu conexión e intentá de nuevo."); return; }
    if (!data) { location.replace(LOGIN); return; }
    if (data.merchant.accountStatus !== "active" && !data.user.isAdmin) { location.replace("alta/"); return; }
    data.merchant.initial = (data.merchant.tradeName.trim().charAt(0) || "P").toUpperCase();
    window.PN_DATA = data;

    db.auth.onAuthStateChange(function (event) { if (event === "SIGNED_OUT") location.replace(LOGIN); });
    watchSession(db);

    app.hidden = false;
    const s = document.createElement("script");
    s.src = "../assets/js/panel.js";
    s.onload = function () { boot.remove(); };
    s.onerror = function () { showError("No pudimos iniciar el panel."); };
    document.body.appendChild(s);
  }
  start();
})();
