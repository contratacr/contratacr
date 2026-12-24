# Reseñas del directorio en Cloudflare D1, con sus escrituras

Fecha: 2026-12-24. Primer grupo del paso 2 de `salida-de-supabase.md`. **Apagado por defecto**: sin las variables de abajo las consultas son las mismas de hoy. Usa la copia privada y la sincronización de `areas-d1.md`; aquí solo está lo que cambia.

## 1. Qué entra

| | Ahora puede contestar la copia |
|---|---|
| Ficha pública | lista de reseñas en sus cuatro órdenes y páginas, votos "Útil", reacciones, barras de 1 a 5 estrellas, la reseña propia, lo que el negocio puede responder |
| Mi negocio › Reseñas | la lista y las respuestas |
| Yo | cantidad y lista de reseñas propias |
| Analítica del panel | cantidad de reseñas nuevas |

| Escribe | Ruta | Función SQL (sin cambios) |
|---|---|---|
| Visitante con o sin cuenta | `/api/lugar/[slug]/resenas` | `dir_review_submit` |
| Persona con sesión | `/api/lugar/[slug]/resenas/votos`, `/api/review-reactions` | `dir_review_helpful_vote`, `review_react` |
| Dueño o encargado | `/api/negocio/respuestas`, `/api/pro/review-replies` | `dir_review_reply_write` |
| Administración | `/api/admin/directorio`: reseñas, reportes, reclamos, permisos, crear y publicar | `dir_admin_*`, `dir_place_mutate` |
| Quien reclama o crea su negocio | `/api/reclamos/[id]/verificar`, `/api/negocio/crear/verificar` | `dir_claim_verify_code`, `dir_owner_phone_verify` |
| Eliminación de cuenta | `account-deletion/process.ts` | `finalize_account_deletion` |
| Importadores y SQL directo | — | entra en el minuto siguiente |

**Siguen en Supabase, a propósito:** todo lo que decide una escritura (la revisión previa al reseñar, los permisos y topes, los avisos al dueño), la lista de negocios que una cuenta administra, la cola de moderación con sus reportes, las estadísticas del dueño y el respaldo de las tarjetas.

**Tablas copiadas** (área `resenas`): `dir_reviews`, `dir_review_helpful_votes`, `dir_review_reply_history`, `review_reactions`, `dir_place_managers`, `dir_places` y `dir_verticals`, solo con las columnas que estas lecturas usan (los negocios y secciones, también con la zona y los nombres que muestran las listas guardadas, `guardados-d1.md`). **No salen de Supabase:** el dispositivo y el contacto de quien reseña sin cuenta, quién moderó, y el teléfono, correo y dirección del negocio. `review_reactions` se copia entera, también las reacciones a profesionales, aunque esas se siguen leyendo de Supabase.

Va en la base **privada** (`contratacr-datos…`), nunca en la del directorio público, porque lleva identificadores de cuentas.

## 2. Piezas

| Pieza | Archivo |
|---|---|
| Lecturas, cada una con su permiso | `src/lib/directory/d1/reviews.ts` (`readReviews`) |
| Escritura doble | `writeArea` en `src/lib/data-d1/index.ts` |
| Tablas de D1 | `cloudflare/d1/datos/migrations/0002_reviews.sql` |
| Lo que la base anota y entrega | `docs/infra/por-aplicar/809_review_copies.sql` (necesita la 808; se deshace con `docs/infra/rollback/809_review_copies.sql`, antes que la 808) |

**Escribir:** se marca la copia como retenida, se escribe en Supabase, se copia lo que cambió y se responde. Mientras está retenida contesta Supabase. Así quien escribe ve su cambio enseguida.

| Si falla | Qué pasa |
|---|---|
| Copiar el cambio | la copia queda retenida; contesta Supabase hasta la corrida siguiente |
| El Worker a mitad de camino | igual |
| Copiar y también retener (D1 lee pero no escribe) | quien escribió lleva 10 minutos una cookie propia, `ccr_escritura`, que manda sus lecturas a Supabase; los demás ven la copia hasta que vence a los 10 minutos |
| Leer de la copia, o copia incompleta, vieja o de otra base | contesta Supabase |

**Comparar:** conteos y huellas de todas las filas una vez al día, entre las 2 y las 5 a. m.; la comparación completa a mano es `scripts/data-d1/compare.mjs`.

## 3. Permisos

La copia no tiene RLS. Cada consulta de `reviews.ts` lleva el suyo, y la persona sale siempre de la sesión. Las escrituras las siguen decidiendo la ruta y la función SQL.

| Regla | Dónde | Prueba en `tests/direct-chat/resenas-d1.test.mjs` |
|---|---|---|
| Solo negocios públicos (publicado o cerrado, sección activa, licencia si la pide) | `PUBLIC` | "a place that is not public…" |
| Solo reseñas publicadas; una respuesta oculta no se muestra | cada consulta | "another account… cannot read what is private" |
| Lo que el negocio responde: solo su dueño o encargado **activo** | `replyTargets` | la misma: otra cuenta, encargado inactivo y encargado de otro lugar |
| La reseña propia y "mis reseñas": solo su autor | `mine`, `reviewsByFromCopy` | la misma |
| Lista de Mi negocio | `businessPlaces`, siempre en Supabase | "the pages show the same…" |
| Sin sesión, otra cuenta, encargado inactivo, reseña propia o negocio no publicado: no escriben, y la copia no cambia | rutas y funciones SQL | "…cannot write, and the copy stays as it was" |
| Encargado quitado o negocio oculto desde el sitio: deja de valer en la misma acción | `writeArea` | "a manager who is revoked…" |
| Funciones de la 809 | solo la llave de servicio | "the browser roles cannot call…" |

Un encargado quitado con SQL directo sigue viendo en la ficha el editor de respuestas hasta la corrida siguiente (un minuto; 10 como máximo si la sincronización falla). No puede guardar: eso lo decide Supabase.

## 4. Encender (primero test; producción, de noche)

Antes: la base `contratacr-datos-test` y la 808, como dice `areas-d1.md`, sección 5, pasos 1 a 3.

1. `npx wrangler d1 migrations apply contratacr-datos-test --remote -c cloudflare/d1/datos/wrangler.jsonc` (crea lo de `0002` y `0003`).
2. Pasar la 809 y la 810 a `supabase/migrations` con los números que sigan, en ese orden y después de la 808, y aplicarlas con el flujo de siempre. Sin la 810 el código actual no copia las reseñas (le faltan columnas de los negocios) y contesta Supabase.
3. En el ambiente de GitHub, `DATA_D1_DATABASE_ID` y `REVIEWS_D1_SYNC=1`, y desplegar. Con 28 000 negocios la primera carga son unas 340 llamadas cortas, repartidas en varios minutos.
4. `node scripts/data-d1/compare.mjs --project=<ref> --areas=resenas` debe terminar en `0 differences`.
5. `REVIEWS_D1_READ=1` y desplegar.

No depende de `DIRECTORY_D1_READ`. Con las dos encendidas, la ficha de un visitante sin sesión no consulta Supabase por el negocio ni por sus reseñas.

**Regresar:** `REVIEWS_D1_READ=0` y desplegar. De inmediato, sin desplegar: `update copy_state set v='apagada' where area='resenas' and k='schema'` en D1; se vuelve a encender con `v='1'`. Supabase siempre está completo: no se pierde nada. Apagado total: `REVIEWS_D1_SYNC=0` (los guardados también vuelven a Supabase); si no se va a volver a usar, vaciar las siete tablas, porque llevan cuentas.

## 5. Consumo (estimación)

Filas leídas, medidas en una D1 local con un negocio de 60 reseñas: lista 119 a 375, reacciones 150, estrellas 131. Lo demás es cálculo, con 28 000 negocios (la cantidad del ensayo del directorio, no la de producción).

| | Estimado al mes | Incluido en Workers Paid |
|---|---|---|
| Filas leídas, por cada 100 000 fichas con 60 reseñas | 40 millones | 25 000 millones |
| Filas escritas por la comparación diaria | 0,9 millones | 50 millones |
| Filas escritas por el control de cada minuto | 0,2 millones | |
| Filas escritas por cada 1 000 reseñas, votos o respuestas | unas 15 000 | |
| Tamaño | menos de 30 MB | 10 GB por base |
| Salida de Supabase | unos 80 MB | se resta lo que las fichas dejan de leer |

Cabe en el plan actual. Cada escritura de una persona agrega unas cinco idas a D1 y una pregunta corta a Supabase antes de responder; el tiempo real no se ha medido.

## 6. Pruebas

- `node --test tests/direct-chat/resenas-d1.test.mjs`: las migraciones 270 a 277, 604 y 720 reales, más la 808, la 809 y la 810, sobre un Postgres en memoria; las tablas de D1 sobre SQLite; y las rutas y páginas de la aplicación, apagadas y encendidas. Compara cada función con la copia para cinco personas, cuatro órdenes y todas las páginas.
- `node scripts/data-d1/compare.mjs --bench`: carga, cambios, comparación y todas estas lecturas en una D1 local de verdad (workerd). Resultado del 2026-12-24: 0 diferencias; con `--spoil`, 1.

**Sin comprobar:** la D1 real y sus tiempos; la 809 en el Postgres alojado; las pantallas en un navegador; el tamaño final de los Workers (este código suma unos 2 a 3 KB comprimidos); que dos reseñas con la misma hora exacta salgan en el mismo orden en "mis reseñas".

## 7. Inventario del directorio

74 tablas `dir_*` en las migraciones y 262 funciones; el sitio llama 126: 62 solo leen y 64 escriben. Contado en el código y las migraciones, no en la base.

**Ya se leen de una copia:** búsqueda, filtros, cercanos, zonas, mapa del sitio, tarjetas y ficha sin sesión (`directorio-d1.md`), las reseñas (este documento) y los guardados y listas (`guardados-d1.md`, 2026-12-24).

**Falta, en este orden** (el 1, guardados y listas, está hecho; sigue el 2):

| # | Grupo | Tablas | Lee | Escribe | Tamaño y qué lo detiene |
|---|---|---|---|---|---|
| 2 | Resto de la ficha pública | `dir_place_media`, `dir_brands`, `dir_place_brands`, `dir_reservation_settings`, `dir_events`, `dir_place_offers`, `dir_place_about`, `dir_place_order_links`, menús y precios | todos, también cada foto que no está en el borde (`dir_place_photo_object`) | dueño, administración, recolector | M. La ficha con sesión aún lee todo en vivo |
| 3 | Datos del negocio | `dir_places`, `dir_place_hours`, `dir_place_history`, `dir_field_provenance`, `dir_place_attribute_answers` | dueño, administración | dueño, administración, recolector | M. Hay que avisar a las dos copias |
| 4 | Preguntas, visitas y reportes | `dir_questions`, `dir_answers`, `dir_qa_flags`, `dir_place_checkins`, `dir_reports`, `dir_review_flags`, `dir_place_media_flags` | todos; administración | visitante, dueño, administración | S |
| 5 | Colas del panel | `dir_moderation_log` y las de cada grupo | administración | administración | M. Unas diez funciones `dir_admin_*_queue` por reescribir, después de los grupos que leen |
| 6 | Reservas y mensajes al negocio | `dir_reservations`, `dir_reservation_*`, `dir_place_threads`, `dir_place_thread_messages`, `dir_place_contacts` | cliente y negocio | cliente y negocio | L. Con el chat (paso 7 general): turnos y cupos |
| 7 | Reclamos y encargados | `dir_place_claims`, `dir_place_claim_events`, `dir_claim_uploads`, `dir_brand_claims`, `dir_brand_managers`, `dir_place_phone_checks`, `dir_place_permits` | quien reclama, administración | los mismos | M. Documentos, correos y códigos: con las cuentas (paso 9) |
| 8 | Contadores | `dir_place_activity_*`, `dir_listing_activity_*` | dueño, analítica | cada visita | M. No conviene copiarlos: escribir directo en Analytics Engine o un Durable Object |
| 9 | Anuncios de vehículos e inmuebles | `dir_listing*` | — | — | Apagada en producción, encendida en test; se mueve si se enciende. Ya se copia lo que muestra un anuncio guardado (`guardados-d1.md`) |
| 10 | Recolector e importaciones | `dir_import_*`, `dir_data_sources` | scripts | scripts | Siguen en Supabase hasta la noche del cambio |

Que D1 **mande** (y no Supabase) queda para el final: hay que reescribir en TypeScript los topes, recibos y candados de las 64 funciones que escriben.
