# Resto de la ficha pública en Cloudflare D1, con sus escrituras

Fecha: 2026-12-24. Tercer grupo del paso 2 de `salida-de-supabase.md`: fotos, marca, menú, eventos, ofertas, descripción, botón "Pedir" y reservas. **Apagado por defecto**: sin las variables de abajo las consultas son las mismas de hoy. Mismo diseño que `resenas-d1.md` y `guardados-d1.md` (escritura doble, retención, comparación); aquí solo está lo que cambia.

## 1. Qué entra

| | Ahora puede contestar la copia |
|---|---|
| Ficha pública | fotos con su categoría, marca, eventos, "Pedir", descripción, ofertas, reservas, menú, si está reclamada y si recibe mensajes. Una sola consulta para todos |
| `/negocios/[slug]/menu`, `/eventos`, `/marca/[slug]` | completas; las tarjetas de otros negocios siguen igual |
| Cada foto (`/api/fotos-lugar/[id]`) | si se puede mostrar y dónde está guardada |
| Configuración de reservas (`GET /api/lugar/[slug]/reservas`) | días, tope de personas y anticipación |
| Mi negocio › Fotos, Yo | las fotos y el logo del negocio; las fotos propias y cuántas son |

| Escribe | Ruta | Función SQL (sin cambios) |
|---|---|---|
| Dueño o encargado: eventos y "Pedir" | `/api/negocio/lugar`, `/api/pro/place-events` | `dir_event_mutate`, `dir_order_link_mutate` |
| Menú | `/api/negocio/menu`, `/api/pro/menu` | `pro_menu_mutate`, `pro_menu_import_review` |
| Ofertas, descripción | `/api/negocio/ofertas`, `/api/negocio/perfil` | `dir_owner_offer_write`, `dir_owner_place_about_write` |
| Reservas (configuración) | `/api/negocio/reservas`, `/api/pro/table-reservations` | `dir_reservation_settings_mutate` |
| Fotos: subir, quitar, portada, logo, importar de Instagram | `/api/lugar/[slug]/fotos`, `place-photo-add.ts` | `dir_place_photo_add`, `dir_place_photo_remove` |
| Marca: reclamar, editar | `/api/marca/[slug]/reclamo`, `/api/pro/brand-info` | `dir_brand_claim_open`, `dir_brand_info_mutate` |
| Administración: fotos, eventos, marcas | `/api/admin/directorio` | `dir_admin_photo_moderate`, `dir_admin_event_moderate`, `dir_admin_brand_*` |
| Reclamar o crear un negocio (cambia si está reclamado; área `resenas`) | `/api/lugar/[slug]/reclamo`, `/api/negocio/crear` | `dir_claim_open*`, `dir_place_owner_create` |
| Recolector y SQL directo | — | entra en el minuto siguiente |

**Por qué no basta la copia pública** (`directorio-d1.md`): ya trae la mayoría de estos bloques, pero solo para visitantes sin sesión y puede ir atrasada hasta 30 minutos. **Se sigue usando para ellos y no se duplicó su lectura.** Esta copia cubre a quien tiene sesión, que debe ver su cambio enseguida, y los bloques que la pública deja en vivo: categorías de fotos, marca, menú y reservas.

**Siguen en Supabase, a propósito:**

- Lo que decide una escritura, y los editores del dueño (eventos, "Pedir", ofertas, descripción, menú, marca, reservas): muestran borradores, motivos de moderación y la revisión con la que se guarda.
- Los cupos de reserva, las colas del panel y lo que solo ve el equipo.
- El nombre de quien subió una foto (`profiles`: cuentas).
- Las tarjetas de otros negocios y los cercanos: son del listado, que ya tiene su copia.
- Teléfono, horario, características y origen de los datos: grupo 3.
- **Los precios** (`price_items`, `price_observations`): son del comparador, con su propia recolección. Quedan como grupo aparte en el inventario.

**Tablas copiadas** (área `ficha`): `dir_place_media`, `dir_brands`, `dir_place_brands`, `dir_reservation_settings`, `dir_events`, `dir_place_offers`, `dir_place_about`, `dir_place_order_links`, `pro_menu_settings`, `pro_menu_sections` y `pro_menu_items`, solo con las columnas que se usan. **No salen de Supabase:** motivos y autores de moderación, la huella de cada foto, quién creó o editó, ni de dónde salió un plato.

Los negocios salen del área `resenas`, que ahora lleva también si están reclamados, moneda, cantón y coordenadas. Por eso **esta área necesita `REVIEWS_D1_SYNC=1`**. Va en la base **privada**: lleva quién subió cada foto, fotos en revisión y platos en borrador.

## 2. Piezas

| Pieza | Archivo |
|---|---|
| Puerta que cargan las rutas (0,3 KB comprimidos) | `src/lib/directory/d1/place.ts` |
| Lecturas, cada una con su permiso (4 KB, se cargan solo con el área encendida) | `src/lib/directory/d1/place-copy.ts` |
| Fotos y marcas, detrás del caché que ya tenían | `src/lib/edge-cache/public-rpc.ts` |
| Tablas de D1 | `cloudflare/d1/datos/migrations/0004_place.sql` |
| Lo que la base anota y entrega | `docs/infra/por-aplicar/812_place_copies.sql` (necesita la 809; se deshace con `docs/infra/rollback/812_place_copies.sql`, antes que la 809) |

No hay rutas nuevas.

## 3. Permisos

La copia no tiene RLS. Cada consulta de `place-copy.ts` lleva el suyo, y la persona sale siempre de la sesión. Lo que la copia no muestra se pregunta a Supabase, que decide. Pruebas en `tests/direct-chat/ficha-d1.test.mjs`.

| Regla | Dónde | Prueba |
|---|---|---|
| Negocio no publicado, sección apagada o sin licencia: nada, ni en su marca ni en `/eventos` | `PUBLIC` | "a place that is not published…" |
| Negocio cerrado: conserva fotos; sin pedidos, ofertas, reservas, menú ni mensajes | `PUBLISHED`, `CLAIMED` | "a closed place keeps its photos…" |
| Foto en revisión, oculta, retirada o importada sin permiso | `photos`, `photo` | "a photo is served to anyone only while…", "a photo under review…" |
| Evento vencido, cancelado u oculto; oferta vencida, futura o terminada; plato en borrador, archivado o no disponible | `VISIBLE_EVENT`, `offers`, `menu` | "a photo under review…" |
| Pedidos, reservas y menú: solo negocio reclamado (el menú, también en disputa). Mensajes: con un encargado **activo** | `CLAIMED`, `MENU`, `managed` | "a place without an owner, or with only a former manager…" |
| Marca oculta: no sale. Marca unida a otra: lleva a la otra | `brand` | "a brand: its branches…" |
| Quién subió una foto no llega a la página; las fotos en revisión solo las ve su autor | `placePhotoMeta`, `photosByFromCopy` | "who uploaded a photo…" |
| Mi negocio › Fotos: solo quien administra el negocio (`businessPage`, siempre en Supabase) | página | la misma |
| Sin sesión, otra cuenta o encargado inactivo: no escriben, y la copia no cambia | rutas y funciones SQL | "another account, a former manager and nobody cannot write…" |
| Toda escritura de estas tablas pasa por `writeArea` | rutas | "every write of these tables…" (revisa el código) |
| Funciones y tablas de la 812 | solo la llave de servicio | "the browser roles cannot call…" |

Un encargado quitado o un negocio oculto con SQL directo se nota en la corrida siguiente (un minuto; 10 como máximo si la sincronización falla).

## 4. Encender (primero test; producción, de noche)

Antes: la base `contratacr-datos-test`, la 808, la 809 y la 810 (`areas-d1.md`, sección 5; `resenas-d1.md`, sección 4).

1. `npx wrangler d1 migrations apply contratacr-datos-test --remote -c cloudflare/d1/datos/wrangler.jsonc` (crea lo de `0004`).
2. Pasar la 812 a `supabase/migrations` con el número que siga, después de la 809 y la 810, y aplicarla con el flujo de siempre. Si las reseñas ya se copiaban, se comparan enteras otra vez y mientras tanto contesta Supabase.
3. En el ambiente de GitHub, `REVIEWS_D1_SYNC=1` y `PLACE_D1_SYNC=1`, y desplegar.
4. `node scripts/data-d1/compare.mjs --project=<ref> --areas=resenas,ficha` debe terminar en `0 differences`.
5. `PLACE_D1_READ=1` y desplegar.

La `0004` y la 812 van **antes** de volver a encender reseñas o guardados con este código: sin ellas faltan columnas de los negocios, no se copian y contesta Supabase.

**Regresar:** `PLACE_D1_READ=0` y desplegar. De inmediato, sin desplegar: `update copy_state set v='apagada' where area='ficha' and k='schema'` en D1; se vuelve a encender con `v='1'`. Apagar la copia de `resenas` también devuelve la ficha a Supabase. Supabase siempre está completo: no se pierde nada. Apagado total: `PLACE_D1_SYNC=0`; si no se va a volver a usar, vaciar las once tablas.

## 5. Consumo (estimación)

Filas leídas, medidas en una D1 local con un negocio de 40 fotos, 80 platos, 10 eventos y una marca de 60 sucursales: ficha completa, 317; lo que falta a la copia pública, 277; marca en la ficha, 215; página de la marca, 1 034; menú, 230; una foto, 29; `/eventos` con 300 eventos en el país, 4 516. Lo demás es cálculo; no se consultó cuántas filas hay de verdad.

| | Estimado al mes | Incluido en Workers Paid |
|---|---|---|
| Filas leídas, por cada 100 000 fichas como esa | 53 millones | 25 000 millones |
| Por cada millón de fotos que no estén en el borde | 29 millones | |
| Por cada 100 000 visitas a `/eventos` | 452 millones | |
| Filas escritas por el control de cada minuto | 0,2 millones | 50 millones |
| Filas escritas por la comparación diaria, por cada 10 000 filas copiadas | 0,3 millones | |
| Filas escritas por cada 1 000 cambios | unas 20 000 | |
| Tamaño, por cada 100 000 fotos | unos 80 MB | 10 GB por base |

Cabe en el plan actual. Cada escritura agrega unas ocho idas a D1 y dos preguntas cortas a Supabase antes de responder; el tiempo real no se ha medido.

## 6. Pruebas

- `node --test tests/direct-chat/ficha-d1.test.mjs`: las migraciones 270 a 289, 538 a 547, 581, 603, 604 y 720 reales, más la 808, la 809, la 810 y la 812, sobre un Postgres en memoria; las tablas de D1 sobre SQLite; las rutas y páginas, apagadas y encendidas. Compara cada bloque de diez negocios con su función SQL.
- `node scripts/data-d1/compare.mjs --bench`: carga, cambios, comparación y estas lecturas en una D1 local de verdad (workerd). Resultado del 2026-12-24: 0 diferencias; con `--spoil`, 1.

**Sin comprobar:** la D1 real y sus tiempos; la 812 en el Postgres alojado; las pantallas en un navegador; el tamaño final de los Workers; leer una foto importada de un menú (`pro_menu_import_review`) y la importación de Instagram por su ruta (comparten el mismo código de escritura); que dos platos, ofertas o fotos con el mismo orden y la misma hora salgan igual (hoy Supabase tampoco lo fija); el orden de provincias con tilde inicial contra la base alojada.
