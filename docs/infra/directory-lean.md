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

## Todos los importadores, livianos (migración 771)
`dir_import_stage` / `dir_import_commit`, `dir_import_extras_stage` / `dir_import_extras_commit` y `dir_import_reclassify` aceptan
`lean:true` (otra vez solo del actor del sistema): sin recibo, cada llamada interna a `dir_place_mutate` también liviana, sin
historial, y al confirmar un lote BORRAN sus `dir_import_rows` / `dir_import_extra_rows` y las devuelven en `result.audit` (el lote en
`dir_import_batches` se queda: así se sabe qué parte ya se hizo). Ayudas comunes en `scripts/directory/lean-audit.mjs`.
| Script | Liviano por omisión | Notas |
|---|---|---|
| import-collected, load-prod-daily | sí (770) | como antes |
| osm-import-sections | sí (771) | `--sample`: no crea negocios nuevos; extras solo de referencias que ya tienen negocio |
| osm-filter-attributes, backfill-contacts, backfill-menu-links | sí (770) | solo tocan negocios que ya existen |
| taxonomy-reclassify, osm-reclassify-cleanup | sí (770 + 771) | con un `--actor` de personal se guarda todo como antes (la base ignora lean) |
| logos, commons-photos | no escriben recibos ni historial | buscan el negocio por la procedencia (`dir_field_provenance` osm/name), ya no por `dir_import_rows` (vacía) |
| openverse-photos, mapillary-streetview | no escriben recibos ni historial | solo filas de fotos / Street View (datos reales) |
| health-cleanup, stage-brands, stage-import, stage-osm-extras | no conectan a la base | generan SQL o lotes; health-cleanup y marcas van por el camino de personal (con historial), dentro del paquete de siembra |
Todos: `--full-audit` = como antes; `--audit-dir <dir>` (por omisión `~/contratacr-archivo/audit`); `--r2-via https://test.contratacr.com`.
Sin la 771 en la base avisan y siguen a la manera vieja.

## Volver a sembrar o llenar test sin recargar todo
- `seed_directory` / `scripts/directory/seed/run-seed.zsh`: solo en un directorio SIN negocios. Si `dir_places` tiene filas se
  niega (código 3). `SEED_DIRECTORY_FORCE=1` lo permite, solo con OK de Isaac (p. ej. retomar una siembra a medias en una base nueva).
- `directory_data` / `scripts/directory/run-test-data.mjs`: modo muestra por omisión (no crea negocios; limpieza, filtros, menús y
  contactos solo de los que ya están). `--full` vuelve a importar todas las secciones del extracto (decenas de miles: solo con OK).
  En CI la auditoría va al artefacto `directory-data-audit-<run>` (90 días) y a R2 `dir-archive/audit/<ref de test>/`.

## Recorte de test
Workflow «Supabase migrations» → target test, `directory_trim=true`, primero `dry_run=true`. Pasos: exportar todo en una sola
foto (repeatable read) a `*.jsonl.gz`, verificar filas = líneas → artefacto (90 días) → R2 → recorte en UNA transacción (el
dry run hace lo mismo y revierte) → VACUUM FULL → tamaños. Nunca se borra un negocio con datos de usuarios (cualquier FK
que no sea dato derivado de importación, referencias sueltas por id/slug en otras tablas, slugs usados por e2e y demo Pro).
Bajar la copia a la Mac: `gh run download <run> -D /Users/contratacr/contratacr-archivo/db-export/<run>`.

## Archivar la bitácora de importación (test y producción, 2026-12-21)
Workflow «Supabase migrations», input `bookkeeping_archive` (`scripts/ci/bookkeeping-archive.sh`). Toca SOLO la contabilidad;
nunca `dir_places`, `dir_place_hours`, `dir_place_media` ni tablas de usuarios, y en esa corrida no aplica migraciones.
| Tabla | Se archiva y se borra | Se queda |
|---|---|---|
| dir_import_rows, dir_import_extra_rows | todas las filas (TRUNCATE) | nada (solo las leen los importadores) |
| dir_place_actions, dir_place_history | filas del actor importador `c0a7f0e5-…-000000000536` y las de la siembra inicial (abajo) | dueños, usuarios y personal (solicitud, place-request, cambio de correo, ediciones a mano) |
| dir_field_provenance | filas de negocios que ya no existen (huérfanas) | la de los negocios presentes (la leen las funciones de la app) |

Pasos: `dry_run=true` solo cuenta (sesión de solo lectura, sin exportar). Real: exporta en una sola foto a `*.jsonl.gz` y verifica
líneas = filas → artefacto `dir-archive-<prod|test>-bookkeeping-<run>` (90 días, cifrado porque el repositorio es público) → R2 `dir-archive/<prod|test>-<fecha>-run<id>/`
por la ruta interna del Worker del mismo entorno (`https://contratacr.com` / `https://test.contratacr.com`, con lectura de vuelta)
→ en UNA transacción bloquea las 5 tablas (y `dir_places` en modo SHARE), vuelve a contar cada conjunto y compara filas y huella
de llaves con el exporte (si algo cambió no borra nada) → TRUNCATE / DELETE (borradas = exportadas, si no revierte) → VACUUM FULL (la procedencia, solo si perdió filas) →
tamaños antes y después en el resumen de la corrida.
Candados: se niega si `seed_directory`, `directory_data`, `directory_trim` o `pro_demo` vienen encendidos; en producción solo desde
`main` y con `confirm_production=ARCHIVAR-BITACORA-PROD` (también en el dry run); la URL de la base y la del API deben ser del
proyecto del entorno.
Nota: la procedencia tiene FK a `dir_places` y en producción no se borran negocios, así que lo normal es 0 huérfanas; el ahorro
sale de acciones, historial y filas de importación.

Producción (requisito: este workflow ya en `main`, y el sitio SIN modo mantenimiento, porque con `MAINTENANCE=1` la ruta interna
responde 503 y la copia a R2 falla antes de borrar):
```sh
# 1) Dry run: solo cuenta
gh workflow run "Supabase migrations" -R contratacr/contratacr --ref main \
  -f target=production -f dry_run=true -f bookkeeping_archive=true -f confirm_production=ARCHIVAR-BITACORA-PROD
# 2) Real: exporta, sube, borra, VACUUM FULL
gh workflow run "Supabase migrations" -R contratacr/contratacr --ref main \
  -f target=production -f dry_run=false -f bookkeeping_archive=true -f confirm_production=ARCHIVAR-BITACORA-PROD
gh run watch -R contratacr/contratacr "$(gh run list -R contratacr/contratacr -w 'Supabase migrations' -L 1 --json databaseId -q '.[0].databaseId')"
```
Test: lo mismo con `--ref test -f target=test` y sin `confirm_production`. La copia legible es la de R2. El artefacto
(`gh run download <run>`) se abre con `SEED_PACKAGE_KEY` (solo en los entornos de GitHub):
`node scripts/directory/seed/package-crypt.mjs decrypt bookkeeping.tar.gz.enc bk.tar.gz`.

### Siembra inicial (2026-12-22)
La primera carga (producción: corrida 44657486777, 2026-11-20 01:58:52–02:07:19 UTC) usó como actor una cuenta del personal, por
eso «solo el actor importador» daba 0 filas. Una fila es de la siembra solo si cumple TODO:
1. Su `action_id` es uno que las funciones de importación DERIVAN de un lote: `dir_derived_uuid(lote, 'create:N' | 'publish:N')`
   (271) o `'hours:N' | 'website:N' | 'email:N'` (278), con N de 1 a `row_count`, la acción que corresponde y, en el recibo,
   fuente `osm`; o es el recibo de carga (`rows`) de ese lote, con su mismo `action_id` y `batchId`.
2. El lote es de `osm`, está confirmado, y esa cuenta lo creó y lo confirmó dentro de la ventana de la corrida.
3. La fila tiene ese actor y se escribió dentro de la misma ventana.

Una edición a mano lleva un `action_id` al azar: se queda, aunque sea de la misma cuenta, el mismo minuto y fuente `osm`. También
se quedan los 8 recibos de confirmación de lote y los 2 de marcas (no se pueden probar con la condición 1; pesan ~64 kB).

Por qué la app no las necesita: `place-request.ts`, `place-request-notice.ts` y `/api/negocio/solicitud` leen solo recibos con
fuente `owner`; `dir_email_change_trusted` lee historial solo cuando la procedencia del correo es de tipo `owner`;
`dir_field_independent` lee solo `dir_field_provenance`, que no se toca. Recibos de idempotencia: repetir una carga sin recibo choca con la
llave del lote o `unique(source_id,file_sha256,part)`; repetir una confirmación da «Batch already decided»; repetir un alta da
«Place changed». Nada se duplica. El script vuelve a contar las filas que la app leería (deben ser 0) antes de borrar.

Ensayo local con la siembra completa (55 493 acciones, 55 475 historial; mismos tamaños que producción, 43 y 54 MB): 97 MB menos en
esas dos tablas, transacción y VACUUM FULL en ~3 s. Se quedaron la edición a mano, el arreglo de un reporte, el rechazo de una
fila, la solicitud y el cambio de correo de un dueño, y una fila de otra cuenta; una fila nueva después del exporte cancela todo.

Bloqueos: durante la transacción se puede leer todo; esperan las escrituras en `dir_places` y en las 5 tablas (editar un negocio,
reseñar, reservar, reclamar), y si esperan más que el límite de la app ven un error y repiten. Tope: 15 s para tomar los
bloqueos y 120 s por instrucción; si se pasa, revierte y no borra nada. Si un VACUUM falla después, volver a correr lo termina. VACUUM FULL bloquea también la
lectura de UNA tabla a la vez; `dir_field_provenance`, que lee cada ficha, se salta si no perdió filas. Hacerlo con poco uso.

### Qué más ocupa espacio
El dry run agrega una auditoría de solo lectura (`scripts/ci/supabase-size-audit.sql`): tamaño por esquema y tabla, índices con
pocas lecturas, edad de los registros de actividad, procedencia repetida y si la limpieza está programada. No borra nada.
| Tabla | Quién la lee | Regla de conservación | Riesgo y recomendación |
|---|---|---|---|
| dir_import_rows, dir_import_extra_rows (14 MB en producción) | solo importadores | ninguna | Ya incluidas en este archivo. |
| dir_field_provenance (36 MB) | fichas (fuentes), horario, reclamos, correo, no duplicar al importar | ninguna | Dejarla. Las filas anteriores del mismo campo son pocas y las de correo de los últimos 30 días sí se leen. |
| user_action_audit (37 728 filas) | convertir proyecto en trabajo (`convert-to-job`) y datos de usuario del panel | 90 días en `cleanup_operational_retention()` (172) | Ningún cron del repositorio llama esa función: confirmar en el dry run. Antes de activarla, archivar en R2 y excluir las acciones que leen esas dos pantallas. |
| interaction_events | panel, estadísticas, contactos, correos de seguimiento | 180 días, misma función | Dejarla. «Todo el tiempo» del panel usa el historial. |
| app_usage_events | analítica del panel | ninguna | Dejarla hasta decidir cuánto historial quiere el panel. |
| app_journey_events | analítica del panel | 90 días, cron `journey-retention` (249) | Nada que hacer. |
| Índices con 0 lecturas | — | — | Decidir solo con las lecturas de producción; nunca los únicos ni las llaves. 605 quitó uno que sí hacía falta (607). |

## Carga diaria a producción (plan)
1. Base: el exporte del recorte (`dir_places`, horarios, procedencia) en `db-export/<run>/`.
2. Cada día: `node scripts/directory/load-prod-daily.mjs --env-file <env> --base <db-export/run> --n 200 --dry-run`, revisar,
   y luego `--apply --r2-via https://test.contratacr.com` (test). Toma los siguientes N negocios revisados (decisions.json de
   collector y collector-web) que sean nuevos o cambiaron desde la última corrida (`collector/load-state.<proyecto>.json`):
   crea el negocio con el MISMO id y slug (lean), luego estado y horario, luego teléfono/sitio/horario vacíos, fotos a R2 y logo.
3. Control de tamaño antes de cada lote: aviso ≥80 %, se detiene ≥90 %.
4. Producción: solo con `--prod-ok-from-isaac` y `--r2-via https://contratacr.com`, después de que Isaac lo apruebe, con la
   migración 770 ya en main. Ritmo sugerido: 200–500 negocios por día (~1,1 KB por negocio en la base) vigilando el aviso.

## Filtro local de fotos (2026-12-22)

Ninguna foto ni logo recolectado se carga si el filtro no aceptó ese archivo exacto (sha256). Corre en la Mac con macOS Vision, sin red.
Código: `scripts/directory/photo-screen/` (`filtro.swift` saca señales, `rules.mjs` decide, `filtro.mjs` es el comando);
el cargador lo aplica en `scripts/directory/photo-screen.mjs`. La copia que corre está en `/Users/contratacr/contratacr-archivo/filtro-fotos/`.

- Compilar una vez: `swiftc -O filtro.swift -o filtro`. Fotos nuevas (cada 2 h, después de `export-decisions.py`): `node filtro.mjs nuevas` (señales, segunda pasada de caras pequeñas y decisión).
- Rechazar una a mano, para siempre: `node filtro.mjs rechazar collector/img/<slug>/<archivo> "<motivo>"`.
- `aceptadas.json` se reescribe; `rechazadas.json` es permanente y también rechaza la misma imagen con otro nombre. Sin alguna de las dos listas no se carga ninguna imagen; teléfono, sitio y horario sí.
- El filtro va antes del corte de `--max-photos`. Las fotos aceptadas entran en la huella del lugar: al aceptar una, el lugar vuelve a la cola.
- No es una garantía. «Escena que no corresponde» solo cubre casos claros (comida, animales o paisaje en negocios que no son de eso).
