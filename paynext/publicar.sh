#!/bin/sh
# Arma la carpeta que se publica en paynext.com.py. Uso: sh paynext/publicar.sh carpeta_nueva
# Solo entra lo público: nada de worker, supabase ni los generadores de la documentación.
set -eu
src=$(cd "$(dirname "$0")" && pwd)
out=$1
mkdir -p "$out/site/docs" "$out/netlify/edge-functions"
cp -R "$src/index.html" "$src/assets" "$src/panel" "$src/privacidad" "$src/terminos" "$out/site/"
cp "$src/docs/index.html" "$src/docs/api.md" "$out/site/docs/"
cp "$src/../netlify/edge-functions/paynext-geo.js" "$out/netlify/edge-functions/"
cat > "$out/netlify.toml" <<'TOML'
[build]
  publish = "site"

[[headers]]
  for = "/panel/*"
  [headers.values]
    X-Content-Type-Options = "nosniff"
    X-Frame-Options = "DENY"
    Referrer-Policy = "strict-origin-when-cross-origin"
    X-Robots-Tag = "noindex, nofollow"
TOML
