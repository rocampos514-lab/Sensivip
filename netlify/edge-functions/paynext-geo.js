/* Ubicación aproximada de quien consulta, según la red de Netlify. No se envía la IP a terceros. */
export default async (request, context) => {
  const g = context.geo || {};
  return Response.json(
    { city: g.city || "", country: (g.country && g.country.name) || "" },
    { headers: { "Cache-Control": "no-store" } }
  );
};

export const config = { path: "/paynext/geo" };
