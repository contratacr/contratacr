# Directorio liviano (2026-12-14)

Decisión del dueño: Supabase se queda en el plan gratis (500 MB). Test guarda una MUESTRA (~300 negocios); producción tendrá
todo, pero liviano y cargado día a día. Lo pesado va a archivos: la Mac (`/Users/contratacr/contratacr-archivo`) y R2
(`<host>/dir-archive/…` en el bucket `contratacr-place-photos`, vía `/api/internal/place-photo-put`, que no borra ni sobrescribe).

## Qué lee la app de la contabilidad
| Tabla | Quién la lee | Decisión |
|---|---|---|
| dir_field_provenance | funciones SQL: `dir_import_ref_place` (no duplicar por source_ref), `dir_place_public` (fuentes), `dir_place_hours_source`, `dir_field_independent` y `dir_listed_email_eligible` (reclamos, correo), `dir_import_field_is_ours` | Se queda en la base, solo de los negocios presentes. Liviano: una fila por campo escrito. |
| dir_place_history | `dir_email_change_trusted` (cambios del dueño), `place-request.ts` | Se queda para usuarios reales; las importaciones ya no escriben aquí (lean). |
| dir_place_actions | `/api/negocio/solicitud`, `place-request.ts`, `place-request-notice.ts` (solicitudes del dueño); recibos de idempotencia | Se quedan las del dueño y usuarios reales; las del importador van a JSONL. |
| dir_import_rows / dir_import_extra_rows | solo los importadores por lotes (resumen del lote) | Se vacían después de importar; copia en JSONL. |

## Modo lean (migración 770)
`dir_place_mutate` acepta `lean:true` solo del actor del sistema (`c0a7f0e5-…-000000000536`): escribe el negocio y su
procedencia, NO el recibo ni las fotos antes/después; las devuelve en `result.audit` y el script las guarda en
`audit/*.jsonl.gz` (y en R2 `dir-archive/audit/<proyecto>/`). Dueños, staff y la app no cambian. `--full-audit` = como antes.

## Recorte de test
Workflow «Supabase migrations» → target test, `directory_trim=true`, primero `dry_run=true`. Pasos: exportar todo en una sola
foto (repeatable read) a `*.jsonl.gz`, verificar filas = líneas → artefacto (90 días) → R2 → recorte en UNA transacción (el
dry run hace lo mismo y revierte) → VACUUM FULL → tamaños. Nunca se borra un negocio con datos de usuarios (cualquier FK
que no sea dato derivado de importación, referencias sueltas por id/slug en otras tablas, slugs usados por e2e y demo Pro).
Bajar la copia a la Mac: `gh run download <run> -D /Users/contratacr/contratacr-archivo/db-export/<run>`.

## Carga diaria a producción (plan)
1. Base: el exporte del recorte (`dir_places`, horarios, procedencia) en `db-export/<run>/`.
2. Cada día: `node scripts/directory/load-prod-daily.mjs --env-file <env> --base <db-export/run> --n 200 --dry-run`, revisar,
   y luego `--apply --r2-via https://test.contratacr.com` (test). Toma los siguientes N negocios revisados (decisions.json de
   collector y collector-web) que sean nuevos o cambiaron desde la última corrida (`collector/load-state.<proyecto>.json`):
   crea el negocio con el MISMO id y slug (lean), luego estado y horario, luego teléfono/sitio/horario vacíos, fotos a R2 y logo.
3. Control de tamaño antes de cada lote: aviso ≥80 %, se detiene ≥90 %.
4. Producción: solo con `--prod-ok-from-isaac` y `--r2-via https://contratacr.com`, después de que Isaac lo apruebe, con la
   migración 770 ya en main. Ritmo sugerido: 200–500 negocios por día (~1,1 KB por negocio en la base) vigilando el aviso.
