# Respaldo de originales en R2

Aprobado por el dueño el 2026-12-16: copia privada de TODOS los originales recolectados (≈21 GB, ≈0,20 USD/mes) en el
bucket R2 `contratacr-place-photos`, que se mantiene al día mientras sigue la recolección. La Mac queda como copia local.

- Qué se respalda: `collector/{img,data,review}` y `collector-web/{img,data,review}` de `/Users/contratacr/contratacr-archivo`.
- Dónde: `<host supabase>/respaldo/originales/<collector|collector-web>/<img|data|review>/<ruta relativa>`.
- Cómo: `scripts/directory/respaldo-r2.mjs` sube por `/api/internal/place-photo-put` de test (llave de servicio, binding
  `PLACE_PHOTOS`). Solo nombres seguros, sin `..`, extensiones jpg, jpeg, png, webp, avif, gif, json, html, txt, gz, pdf y
  máximo 25 MB solo bajo `respaldo/` (las fotos y el archivo del directorio siguen en 8 MB).
- Privado: el bucket no tiene URL r2.dev ni dominio propio; la ruta pública `/api/fotos-lugar` rechaza `respaldo/` y
  `dir-archive/`. Leer el respaldo solo se puede con la llave de servicio (GET de la ruta interna, devuelve tamaño + sha256).
- Manifiesto local: `/Users/contratacr/contratacr-archivo/respaldo-r2-manifest.json` (ruta → tamaño, mtime, sha256).
  Lo que no cambió se salta; lo que cambió se sube con `?replace=1`. Registro: `respaldo-r2.log`.

## Corrida incremental (repetir cuando haya recolección nueva)

```sh
cd <repo> && set -a && eval "$(grep -E '^(NEXT_PUBLIC_SUPABASE_URL|SUPABASE_SERVICE_ROLE_KEY)=' /Users/contratacr/Desktop/contratacr/contratacr-test/.env.test)" && set +a
node scripts/directory/respaldo-r2.mjs            # simulación: cuenta lo nuevo y lo cambiado
nohup caffeinate -i node scripts/directory/respaldo-r2.mjs --apply >> /Users/contratacr/contratacr-archivo/respaldo-r2.log 2>&1 &
```

`caffeinate -i` evita que la Mac se duerma a mitad de la subida. Opciones: `--concurrency 6` (bajarla si test se pone lento), `--verify-pct 1`. Se puede cortar (Ctrl-C) y relanzar: sigue
donde quedó. Cada petición se corta a los 60 s (180 s si pasa de 8 MB) y se reintenta; si en 10 min no avanza nada, sale
con código 3 para que el cron lo relance. Avance cada 1000 archivos y resumen al final, con la verificación de una muestra aleatoria (GET + sha256).

## QA

- [ ] La simulación sin `--apply` no sube nada y muestra totales, pendientes y omitidos.
- [ ] Una segunda corrida con `--apply` sin cambios locales dice «pendientes 0» y la verificación da 100 % correctos.
- [ ] Sin llave, o con llave equivocada, `PUT/GET /api/internal/place-photo-put?path=respaldo/...` responde 401
      (`tests/e2e/place-photo-put.spec.ts`). Rutas con `..`, otra carpeta o extensión fuera de la lista dan 400 `bad_path`.
- [ ] Ninguna URL pública sirve `respaldo/`: `/api/fotos-lugar/<id>` solo sirve rutas de fotos de lugares.
