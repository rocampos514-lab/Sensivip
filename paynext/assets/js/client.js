/* Paynext — cliente de Supabase compartido por el acceso y el panel. */
(function () {
  "use strict";
  const c = window.PN_CONFIG;
  window.PN_DB = window.supabase.createClient(c.supabaseUrl, c.supabaseKey, {
    auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: true, flowType: "implicit" }
  });
})();
