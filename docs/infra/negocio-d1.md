# Datos del negocio en Cloudflare D1, con sus escrituras

Fecha: 2026-12-24. Cuarto grupo del paso 2 de `salida-de-supabase.md`: nombre, contacto, dirección, horario, características, sección y estado. **Apagado por defecto**: sin las variables las consultas son las mismas de hoy. Mismo diseño que `resenas-d1.md` (escritura doble, retención, comparación); aquí solo está lo que cambia. Se enciende con `encender-d1-en-test.md`.

## 1. Qué entra

| | Ahora puede contestar la copia |
|---|---|
| Ficha pública con sesión, reclamar, asistente | los datos del lugar, fotos, fuentes, origen del horario, y lo que confirmaron los visitantes |
| Mi negocio › Información | contacto con correo, dirección, horario, características |
| Buscador | los negocios con ese nombre: cuántos, de qué sección y la página de su cadena. Con más de 40, la base toma 40 sin orden fijo y la copia los primeros por identificador: la sección con más negocios puede variar |
| Buscar mi negocio (`/api/negocio/buscar`) | la lista por nombre, provincia y cantón |
| Panel › Negocios | buscar por nombre en cualquier estado, con sus encargados; teléfonos por revisar; cantidades por estado en Analítica |

| Escribe | Ruta | Función SQL (sin cambios) |
|---|---|---|
| Dueño o encargado: contacto, horario, características | `/api/negocio/perfil` | `dir_owner_place_update`, `dir_owner_place_attributes_write` |
| Visitante con sesión: "¿tiene parqueo?" | `/api/lugar/[slug]/atributos` | `dir_place_attribute_answer` |
| Crear, verificar o pedir un negocio | `/api/negocio/crear`, `crear/verificar`, `/api/negocio/solicitud` | `dir_place_owner_create`, `dir_owner_phone_verify`, `dir_place_mutate` |
| Reclamar | `/api/lugar/[slug]/reclamo`, `/api/reclamos/[id]/verificar` | `dir_claim_*` |
| Equipo: crear, publicar, corregir, cambiar de sección, cerrar, ocultar, permisos, fotos | `/api/admin/directorio` | `dir_admin_*`, `dir_place_mutate` |
| Recolector y SQL directo | — | entra en el minuto siguiente |

**Siguen en Supabase, a propósito:** lo que decide una escritura (duplicados al crear, topes, permisos), la lista de negocios de una cuenta, los reclamos, las colas del panel (`colas-d1.md`) y el logo que sale junto a cada resultado de "buscar mi negocio". `dir_place_history` y `dir_place_actions` no se copian: el sitio no lee la primera, y de la segunda solo se copian las solicitudes de los dueños, con las colas.

**Tablas copiadas** (área `negocio`):

- `dir_place_details`: una vista nueva con **una fila por negocio**, con su horario y la fuente de cada dato adentro. Así no se copian cientos de miles de filas de horarios y procedencia.
- `dir_place_attribute_answers` y `dir_data_sources`.

El nombre, la sección, el estado y la zona salen del área `resenas`, y las fotos del área `ficha`. Por eso **necesita `REVIEWS_D1_SYNC=1` y `PLACE_D1_SYNC=1`**. Va en la base **privada**: lleva el correo del negocio y lugares sin publicar. **No salen de Supabase:** quién reclamó, notas, recibos, referencias de cada fuente ni el historial.

## 2. Piezas

| Pieza | Archivo |
|---|---|
| Puerta que cargan las rutas | `src/lib/directory/d1/business.ts` |
| Lecturas, cada una con su permiso (solo con el área encendida) | `src/lib/directory/d1/business-copy.ts` |
| Escribir en varias áreas a la vez | `writeArea(['resenas','negocio'], …)` en `src/lib/data-d1/index.ts` |
| Una sola pregunta por minuto | `quietAreas` en `src/lib/data-d1/sync.ts` |
| Aviso a la copia pública después de editar | `renewDirectoryPlace` en `src/lib/directory/d1/index.ts` |
| Tablas de D1 | `cloudflare/d1/datos/migrations/0005_business.sql` |
| Lo que la base anota y entrega | `supabase/migrations/813_business_copies.sql` (necesita la 812; se deshace con `docs/infra/rollback/813_business_copies.sql`, antes que la 812) |

No hay rutas nuevas. La 813 trae también el grupo `preguntas-d1.md`.

**Una edición, una nota.** Guardar un horario cambia el lugar, sus franjas y su procedencia; los disparadores dejan una sola nota por negocio y transacción.

## 3. Trabajo en Supabase con todo encendido

| | Antes de la 813 | Ahora |
|---|---|---|
| Minuto sin cambios, estas nueve áreas | 9 preguntas | **1 pregunta** (`area_sync_pending`), 2 bytes de respuesta |
| Con la copia pública y la de profesionales | 11 | **3** |
| Minuto con cambios | — | esa pregunta y dos por cada área que cambió |
| Comparación | — | `negocio`, una vez por semana de 2 a 5 a. m.; las demás, como dice cada documento |

La pregunta son dos búsquedas por índice por área; cada 10 minutos escribe además una fila por área. En el ensayo local, 0,2 ms. Comparar 28 000 negocios fueron 57 consultas y 1,4 s en total en un Postgres en memoria (la tabla de negocios sola, 0,3 s); por eso es semanal: los disparadores ya anotan cada cambio. Si la base no tiene la 813, se pregunta área por área como antes. Si no contesta, se espera al minuto siguiente sin insistir.

## 4. Permisos

La copia no tiene RLS. Cada consulta de `business-copy.ts` lleva el suyo, y la persona sale siempre de la sesión. Lo que la copia no puede mostrar se pregunta a Supabase, que decide. Pruebas en `tests/direct-chat/negocio-d1.test.mjs`.

| Regla | Dónde | Prueba |
|---|---|---|
| Negocio no publicado, sección apagada o sin licencia: nada | `PUBLIC` | "a place that is not published…" |
| Correo del negocio: solo su encargado activo | `ownerPlace` | "the e-mail of a place only reaches…" |
| Panel del dueño: negocio reclamado y encargado **activo** | `managed` | "another account, a former manager, the manager of another place…" |
| Quién respondió qué: nadie; cada persona solo ve cuáles contestó | `attributeState` | "a visitor sees their answer at once…" |
| Búsqueda por nombre: solo publicados, y salud apagada no sale | `lookupFromCopy` | "a place that is not published…" |
| Buscar en cualquier estado y teléfonos: solo administración | ruta y página | "none of them can write…" |
| Sin sesión, otra cuenta o encargado inactivo: no escriben y la copia no cambia | rutas y funciones SQL | la misma |
| Toda escritura pasa por `writeArea` | rutas | "every write of these tables…" (revisa el código) |
| Funciones, vista y tablas de la 813 | solo la llave de servicio | "the browser roles cannot call…" |

Un encargado quitado con SQL directo se nota en la corrida siguiente (un minuto; 10 como máximo si la sincronización falla).

## 5. Regresar

`BUSINESS_D1_READ=0` y desplegar. De inmediato, sin desplegar: `update copy_state set v='apagada' where area='negocio' and k='schema'` en D1; se vuelve a encender con `v='1'`. Apagar la copia de `resenas` o `ficha` también devuelve este grupo a Supabase, que siempre está completo. Apagado total: `BUSINESS_D1_SYNC=0`; si no se va a volver a usar, vaciar las tres tablas.

## 6. Consumo (estimación)

Filas leídas, medidas en una D1 local: datos de la ficha, 133; origen del horario, 41; confirmaciones, 83; panel del dueño, 40. Buscar por nombre recorre todos los nombres: 3 125 filas con 3 011 negocios, unas 28 000 con 28 000. Lo demás es cálculo.

| | Estimado al mes | Incluido en Workers Paid |
|---|---|---|
| Filas leídas, por cada 100 000 fichas con sesión | 26 millones | 25 000 millones |
| Por cada 100 000 búsquedas por nombre | 2 800 millones | |
| Filas escritas por el control de cada minuto, las nueve áreas juntas | 0,4 millones | 50 millones |
| Filas escritas por la comparación semanal | 0,2 millones | |
| Filas escritas por cada 1 000 ediciones | unas 10 000 | |
| Tamaño, con 28 000 negocios | unos 40 MB | 10 GB por base |

Cabe en el plan actual. La búsqueda por nombre es lo que más lee, porque contesta mientras la persona escribe.

## 7. Pruebas

- `node --test tests/direct-chat/negocio-d1.test.mjs`: las migraciones reales del directorio más la 808 a la 813 sobre un Postgres en memoria, las tablas de D1 sobre SQLite, y las rutas y páginas, apagadas y encendidas. Compara once negocios en todos los estados con cada función SQL.
- `node scripts/data-d1/compare.mjs --bench`: carga, cambios, comparación y estas lecturas en una D1 local de verdad (workerd). Resultado del 2026-12-24: 0 diferencias; con `--spoil`, 1.

**Sin comprobar:** la D1 real y sus tiempos; la 813 en el Postgres alojado y cuánto tarda ahí la comparación; las pantallas en un navegador; el tamaño final de los Workers; el orden de nombres con tilde inicial contra la base alojada; el código por correo de un reclamo con esta área encendida (usa el mismo camino de escritura).

**Existe hoy, con o sin copia:** al eliminar una cuenta, sus respuestas sobre un lugar quedan guardadas con su identificador (`finalize_account_deletion` no toca `dir_place_attribute_answers`). No se muestran a nadie. Al corregirlo en Supabase, la copia lo sigue sola.
