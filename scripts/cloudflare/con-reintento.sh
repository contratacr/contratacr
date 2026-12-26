#!/usr/bin/env bash
# Runs a wrangler command and repeats it (up to 3 times) ONLY when Cloudflare's API was busy or did not answer
# (429, 5xx, malformed response, dropped connection). Any other failure stops at once with its own exit code.
# Deploys are safe to repeat: the same bundle is uploaded again.
#   bash scripts/cloudflare/con-reintento.sh npx wrangler deploy ...
set -uo pipefail
salida=$(mktemp); trap 'rm -f "$salida"' EXIT
for intento in 1 2 3; do
  "$@" 2>&1 | tee "$salida"
  codigo=${PIPESTATUS[0]}
  [ "$codigo" -eq 0 ] && exit 0
  if [ "$intento" -eq 3 ] || ! grep -qE '429 Too Many Requests|-> 5[0-9][0-9] |malformed response from the API|ECONNRESET|ETIMEDOUT|fetch failed' "$salida"; then exit "$codigo"; fi
  espera=$((intento * ${REINTENTO_ESPERA:-45}))
  echo "Cloudflare no respondió bien (intento $intento de 3); se repite en ${espera} s."
  sleep "$espera"
done
