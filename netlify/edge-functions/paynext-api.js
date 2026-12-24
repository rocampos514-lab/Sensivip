/*
 * API de Paynext en el dominio propio: /api/v1/* se entrega a la función "api" de Supabase.
 * Supabase ve la IP de Netlify, así que la del cliente viaja en una cabecera que solo se acepta
 * junto con API_PROXY_SECRET (variable de entorno en Netlify y secreto en Supabase).
 */
const TARGET = "https://bvlyorbtvccfjnvdifqt.supabase.co/functions/v1/api";

export default async (request, context) => {
  const url = new URL(request.url);
  const headers = new Headers(request.headers);
  headers.delete("host");
  headers.delete("x-paynext-client-ip");
  headers.delete("x-paynext-proxy");
  const secret = Netlify.env.get("API_PROXY_SECRET");
  if (secret) {
    headers.set("x-paynext-proxy", secret);
    headers.set("x-paynext-client-ip", context.ip || "");
  }
  return fetch(TARGET + url.pathname.slice("/api".length) + url.search, {
    method: request.method,
    headers,
    body: request.body,
    redirect: "manual",
  });
};

export const config = { path: ["/api/v1", "/api/v1/*"] };
