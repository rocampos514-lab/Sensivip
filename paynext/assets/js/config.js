/*
 * Conexión pública con Supabase. Solo contiene la URL del proyecto y la clave
 * publicable, pensadas para ir en el navegador. Los datos se protegen con RLS.
 * Nunca se escribe aquí una clave secreta ni la service role.
 */
window.PN_CONFIG = {
  supabaseUrl: "https://bvlyorbtvccfjnvdifqt.supabase.co",
  supabaseKey: "sb_publishable_TCVsKhzYRRPK3QkwBg0BTQ_LO3ybfmL",
  payDomain: "pay.paynext.com.py",
  apiBase: "https://bvlyorbtvccfjnvdifqt.supabase.co/functions/v1/api/v1",
  telegramBot: "paynext_notificaciones_bot",
  tutorialUrl: ""
};
