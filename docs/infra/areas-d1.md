# Catálogo, eventos, correo y auditoría en Cloudflare D1

Fecha: 2026-12-24. Paso 5 de `salida-de-supabase.md`. **Apagado por defecto**: sin las variables de abajo todo se lee de Supabase. Mismo diseño que `directorio-d1.md` y `profesionales-d1.md`, escrito una sola vez para todas las tablas.

## 1. Qué entra y qué falta

| Área | Tablas completas | Quién lee de la copia | Quién escribe |
|---|---|---|---|
| Catálogo | `provincias`, `cantones`, `categories`, `category_groups`, `category_suggestions`, `service_suggestion_requests`, `insurers` | catálogo público (`approved-catalog.ts`), asistente, filtros y perfil (aseguradoras), panel (servicios, aseguradoras, cobertura, pendientes), "mis sugerencias", nombre del servicio en solicitudes, seguimiento por correo | panel, sugerir un servicio, aclaraciones, eliminación de cuenta |
| Eventos | `client_errors` | Salud, en el panel | `/api/client-error`, eliminación de cuenta |
| Correo | `email_bajas` | campañas, avisos por correo, resumen semanal, correos del ciclo de vida | enlace de baja, aviso de Brevo |
| Auditoría | `user_action_audit` | historial de datos de una cuenta, en el panel | `auditUserAction`, el trigger `audit_user_row_change`, limpieza y eliminación de cuenta |

Las reseñas del directorio usan esta misma base y sincronización, con sus variables `REVIEWS_D1_SYNC` y `REVIEWS_D1_READ`: `resenas-d1.md`. Los guardados y listas también, con `SAVED_D1_SYNC` y `SAVED_D1_READ`: `guardados-d1.md`. Y el resto de la ficha pública, con `PLACE_D1_SYNC` y `PLACE_D1_READ`: `ficha-d1.md`.

**Siguen leyéndose de Supabase, a propósito:** lo que decide una escritura (¿ya existe?, ¿está pendiente?), la revisión de "solicitud ya convertida en empleo", los nombres que otras consultas traen unidos (`categories(name)`, `provincias(name)`) y las funciones SQL.

**Faltan, y por qué:**

| Tabla | Qué la detiene |
|---|---|
| `interaction_events` | 11 lecturas, pero también 8 funciones SQL y dos triggers que excluyen interacciones propias. Una nota por cada visita duplicaría escrituras: conviene escribir directo a D1 o Analytics Engine |
| `app_journey_events` | solo la lee la función `admin_activity_journey`: hay que reescribirla |
| `growth_conversion_events` | cola con reserva de turnos en SQL (`claim_growth_conversions`) |
| `email_deliveries`, `email_cuota_diaria`, `admin_campaign_sends` | la cola de envío y el cupo se reservan en SQL (`claim_email_delivery`, `claim_outreach_email`): se mueven juntas, con esas funciones |
| `admin_cost_entries`, `admin_cost_services` | nada: es agregarlas a la lista (sección 7) |
| `admin_staff_permissions` | es permiso: va con las cuentas (paso 9) |
| `price_*` | van con el directorio |

## 2. Piezas

| Pieza | Archivo |
|---|---|
| Áreas, tablas y columnas | `src/lib/data-d1/tables.ts` |
| Copia, cambios y comparación (cron de cada minuto) | `src/lib/data-d1/sync.ts` |
| De una consulta de supabase-js a D1 | `src/lib/data-d1/read.ts` |
| `readArea(área, db)` y `refreshAreas(área)` | `src/lib/data-d1/index.ts` |
| Tablas de D1 | `cloudflare/d1/datos/migrations/0001_areas.sql` |
| Lo que la base anota y entrega | `docs/infra/por-aplicar/808_area_copies.sql` (se deshace con `docs/infra/rollback/808_area_copies.sql`) |
| Conexión de cada ambiente | `scripts/cloudflare/data-d1-binding.mjs` |
| Comparación completa y ensayo | `scripts/data-d1/compare.mjs` |

La 808 no está en `supabase/migrations` porque el flujo aplica todo lo que encuentra ahí.

- **Base aparte y privada** (`contratacr-datos-test`, `contratacr-datos`): lleva cuentas, correos y auditoría, y no se mezcla con el directorio público.
- **Escribir:** primero Supabase, que sigue mandando. Un trigger anota la llave de cada fila cambiada en la misma transacción, venga de donde venga. Las ediciones del panel, las bajas de correo y la eliminación de cuenta copian antes de responder; lo demás, en el minuto siguiente. Si copiar falla, el área vuelve a Supabase hasta la corrida siguiente.
- **Leer:** con la variable apagada, `readArea` devuelve el mismo cliente que recibió. Encendida, solo contesta consultas simples de una tabla; un filtro que no conoce, una respuesta de más de 1 000 filas sin límite o un valor inválido van a Supabase.
- **Regreso solo:** copia incompleta, de otra base, con más de 10 minutos, lenta (2,5 s) o con error. Después de un error descansa 30 s.
- **Comparación:** huellas de todas las filas, una vez al día entre las 2 y las 5 a. m. (la auditoría, cada semana, y de sus dos columnas largas solo el tamaño). Si quitaría más del 20 % no se cree: apaga la copia.
- **Columna nueva en Supabase:** la copia se detiene y se lee de Supabase hasta agregarla en las tres listas. Una prueba falla si difieren.

## 3. Permisos

La copia no tiene RLS: el permiso lo revisa la ruta, igual que hoy con la llave de servicio. El navegador nunca llega a D1.

| Dato | Quién | Dónde se comprueba (`tests/direct-chat/areas-d1.test.mjs`) |
|---|---|---|
| `service_suggestion_requests` | solo la persona de la sesión; lo que mande el navegador no cuenta | "another account cannot read nor change…" |
| Panel: servicios, aseguradoras, errores, historial de auditoría | administración | "without an administrator the panel reads and writes nothing…" |
| `email_bajas` | ninguna ruta la muestra | no hay ruta que la entregue |
| Aseguradoras | público: solo `id` y nombre de las aprobadas | "the public list of insurers…" |
| Funciones y tablas de la 808 | solo la llave de servicio | "the browser roles cannot call…" |

**Cambio que existe también con todo apagado:** la lista de aseguradoras ya no se pide del navegador a Supabase, sino a `/api/aseguradoras`, que hace la misma consulta. Es una consulta a la base, como antes, y un pedido al Worker.

## 4. Variables

En cada ambiente de GitHub, aplicadas al desplegar a los tres Workers.

| Área | Copiar | Leer |
|---|---|---|
| Catálogo | `CATALOG_D1_SYNC` | `CATALOG_D1_READ` |
| Eventos | `EVENTS_D1_SYNC` | `EVENTS_D1_READ` |
| Correo | `EMAIL_D1_SYNC` | `EMAIL_D1_READ` |
| Auditoría | `AUDIT_D1_SYNC` | `AUDIT_D1_READ` |

Solo `1` enciende. Para leer hacen falta las dos. `DATA_D1_DATABASE_ID` conecta la base; sin ella no cambia nada.

## 5. Encender (primero test; producción, de noche)

1. `npx wrangler d1 create contratacr-datos-test` (producción: `contratacr-datos`). Poner el id en `cloudflare/d1/datos/wrangler.jsonc` en lugar del de relleno.
2. `npx wrangler d1 migrations apply contratacr-datos-test --remote -c cloudflare/d1/datos/wrangler.jsonc`
3. Pasar la 808 de `docs/infra/por-aplicar` a `supabase/migrations`, con el número que siga, y aplicarla con el flujo de siempre.
4. En el ambiente de GitHub crear `DATA_D1_DATABASE_ID` y `CATALOG_D1_SYNC=1`, y desplegar. El catálogo se llena en dos o tres minutos.
5. Ver los conteos: `npx wrangler d1 execute contratacr-datos-test --remote -c cloudflare/d1/datos/wrangler.jsonc --command "select area,k,v from copy_state where k='complete' or k like 'compared_%'"`. `complete` debe ser 1 y cada `compared_` trae las filas de los dos lados.
6. Comparar el contenido, fila por fila: `node scripts/data-d1/compare.mjs --project=<ref> --areas=catalogo` (producción: agregar `--production`). Debe terminar en `0 differences`. Solo muestra cantidades.
7. Crear `CATALOG_D1_READ=1` y desplegar.
8. Repetir 4 a 7 con eventos, después correo y al final auditoría.

**Antes de la auditoría:** la tabla pesaba 180 MB (`supabase-io-budget.md`) y la primera copia la descarga entera una vez. Conviene limpiar primero lo que tenga más de 90 días. Mientras se copia, cada acción auditada escribe además una nota corta en Supabase.

## 6. Regresar

- **Con despliegue:** la variable `_READ` del área en `0`. Dejar `_SYNC` en `1` para que la copia siga al día.
- **De inmediato:** `update copy_state set v='apagada' where area='catalogo' and k='schema'` en D1 detiene la lectura y la copia de esa área; se vuelve a encender con `v='1'`.
- **Apagado total:** `_SYNC` en `0`. A los dos días Supabase deja de anotar, y al volver se compara todo. Mientras esté apagada, lo que se borre en Supabase queda en D1: si no se va a volver a usar, vaciar las tablas del área (correo y auditoría son datos personales).

Supabase nunca deja de estar completo: volver no pierde nada.

## 7. Agregar una tabla

Una línea en `tables.ts`, la tabla en una migración nueva de D1, y otra migración de Supabase que la inserte en `area_sync_tables` y cree sus tres triggers como la 808. Después, `readArea` en sus lecturas y `refreshAreas` en las escrituras que la persona ve de inmediato.

## 8. Pruebas

- `node --test tests/direct-chat/areas-d1.test.mjs`: la 808 tal cual sobre un Postgres en memoria con las columnas de las migraciones reales, las tablas de D1 sobre SQLite y las rutas de la aplicación, apagadas y encendidas.
- `node scripts/data-d1/compare.mjs --bench`: carga, cambios y comparación con datos inventados en una D1 local de verdad (workerd). Con `--spoil` altera una fila y debe salir 1 diferencia.

Ensayo del 2026-12-24: 10 tablas, 7 100 filas, 0 diferencias. Un minuto sin cambios es una pregunta de 54 bytes por área encendida.

**Sin comprobar:** la D1 real y sus tiempos; la 808 en el Postgres alojado y cuánto pesa ahí; el orden alfabético exacto frente al de esa base (`Intl.Collator`, solo afecta el orden en el panel); que esa base conteste las horas en UTC, como supone la comparación de fechas; el tamaño final de los Workers (el código nuevo son unos 6 KB comprimidos); las pantallas en un navegador.
