# Guardados y listas en Cloudflare D1, con sus escrituras

Fecha: 2026-12-24. Segundo grupo del paso 2 de `salida-de-supabase.md`. **Apagado por defecto**: sin las variables de abajo las consultas son las mismas de hoy. Mismo diseño que `resenas-d1.md` (escritura doble, retención, comparación); aquí solo está lo que cambia.

## 1. Qué entra

| | Ahora puede contestar la copia |
|---|---|
| Guardados, Mi panel, el marcador de cada negocio y el asistente (`GET /api/listas`) | las listas propias con sus negocios |
| Lista compartida (`/lista/<enlace>`) | nombre y negocios públicos |
| Vehículos e inmuebles (`/api/anuncios/guardados`, `/api/anuncios/[code]/guardar`) | anuncios guardados y si uno está guardado. Esa sección está apagada en producción y encendida en test |

| Escribe | Ruta | Función SQL (sin cambios) |
|---|---|---|
| Persona con sesión: crear, renombrar, borrar, compartir, dejar de compartir, agregar, quitar | `/api/listas` | `dir_saved_list_mutate` |
| Persona con sesión: guardar o quitar un anuncio | `/api/anuncios/[code]/guardar` | `dir_listing_save_set` |
| Vendedor: cambia o retira su anuncio, o sube una foto que lo manda a revisión | `/api/pro/dir-listings`, `/api/pro/dir-listing-photos` | `dir_listing_mutate`, `dir_listing_media_mutate` |

**Siguen en Supabase, a propósito:** lo que decide una escritura (dueño, revisión, topes, repetidos), el registro de cambios de las listas, las estadísticas del vendedor (cuántos guardaron) y las sugerencias de "¿Ya ha estado aquí?", que son la búsqueda. Los favoritos de profesionales, empleos y ofertas (`/api/saved`) no son del directorio: van con el paso 7 general.

**Tablas copiadas** (área `guardados`): `dir_saved_lists`, `dir_saved_list_items`, `dir_listing_saves` y `dir_listings`, solo con las columnas que se muestran. **No salen de Supabase:** quién vende, la descripción y la ubicación exacta de un anuncio, y `dir_saved_list_changes`.

Los negocios y si son públicos salen del área `resenas`, que ahora lleva también zona y nombre de la sección. Por eso **esta área necesita `REVIEWS_D1_SYNC=1`** (no hace falta leer las reseñas de la copia). Si una de las dos copias está incompleta, vieja, retenida o apagada, contesta Supabase.

Va en la base **privada** (`contratacr-datos…`): lleva cuentas y la clave de cada enlace compartido.

## 2. Piezas

| Pieza | Archivo |
|---|---|
| Puerta que cargan las rutas (0,6 KB comprimidos) | `src/lib/directory/d1/saved.ts` (`readSaved`, `savedListingsFromCopy`) |
| Lecturas, cada una con su permiso | `src/lib/directory/d1/saved-copy.ts` |
| Permiso de un negocio y revisión de lo que se pide, compartidos con reseñas | `src/lib/directory/d1/private-copy.ts` |
| Área que necesita otra | `needs` en `src/lib/data-d1/areas.ts` |
| Tablas de D1 | `cloudflare/d1/datos/migrations/0003_saved.sql` |
| Lo que la base anota y entrega | `docs/infra/por-aplicar/810_saved_copies.sql` (necesita la 809; se deshace con `docs/infra/rollback/810_saved_copies.sql`, antes que la 809) |

## 3. Permisos

La copia no tiene RLS. La persona sale siempre de la sesión. Pruebas en `tests/direct-chat/guardados-d1.test.mjs`.

| Regla | Dónde | Prueba |
|---|---|---|
| Listas privadas: solo su dueño, y solo las activas | `mine` | "another account and nobody cannot read…" |
| Enlace: solo mientras está compartida y activa; sin dueño ni identificadores | `shared` | la misma |
| Dejar de compartir o borrar: el enlace muere en la misma acción, y uno nuevo no revive el viejo | `writeArea` en `/api/listas` | "whoever writes sees it at once…" |
| Negocio no publicado, sección apagada o sin licencia: no sale en ninguna lista | `PUBLIC` | "the copy answers as the functions…", "what stops being public…" |
| Anuncios guardados: solo los propios, y solo los que hoy son públicos | `listingSaved`, `savedListingsFromCopy`, `open` en la ruta | "another account and nobody cannot read…" |
| Sin sesión, otra cuenta, otro sitio, lista borrada, revisión vieja o negocio no publicado: no escriben, y la copia no cambia | rutas y funciones SQL | "another account and nobody cannot write…" |
| Cuenta cerrada: sin sesión no lee nada; la copia guarda lo mismo que Supabase | rutas | "an account that is closed…" |
| Funciones de la 808 a la 810 y las tablas | solo la llave de servicio | "the browser roles cannot call…" |

**Pendiente que ya existe hoy, con o sin copia:** `finalize_account_deletion` no toca las listas ni los anuncios guardados (sus tablas no tienen llave hacia la cuenta). Al eliminar una cuenta, sus listas quedan guardadas y un enlace compartido sigue abriendo, sin mostrar de quién es. No se cambió aquí. Al corregirlo en Supabase, la copia lo sigue sola.

## 4. Encender (primero test; producción, de noche)

Antes: la base `contratacr-datos-test`, la 808 y la 809 (`areas-d1.md`, sección 5; `resenas-d1.md`, sección 4).

1. `npx wrangler d1 migrations apply contratacr-datos-test --remote -c cloudflare/d1/datos/wrangler.jsonc` (crea lo de `0003` y `0004`).
2. Pasar la 810 a `supabase/migrations` con el número que siga, después de la 809, y aplicarla con el flujo de siempre. Si las reseñas ya se copiaban, se comparan enteras otra vez y mientras tanto contesta Supabase. Después, la 812 (`ficha-d1.md`): sin ella el código actual no copia los negocios.
3. En el ambiente de GitHub, `REVIEWS_D1_SYNC=1` y `SAVED_D1_SYNC=1`, y desplegar.
4. `node scripts/data-d1/compare.mjs --project=<ref> --areas=resenas,guardados` debe terminar en `0 differences`.
5. `SAVED_D1_READ=1` y desplegar.

**Regresar:** `SAVED_D1_READ=0` y desplegar. De inmediato, sin desplegar: `update copy_state set v='apagada' where area='guardados' and k='schema'` en D1; se vuelve a encender con `v='1'`. Apagar `resenas` de cualquiera de las dos formas de copiar también devuelve los guardados a Supabase. Supabase siempre está completo: no se pierde nada. Apagado total: `SAVED_D1_SYNC=0`; si no se va a volver a usar, vaciar las cuatro tablas, porque llevan cuentas.

## 5. Consumo (estimación)

Filas leídas, medidas en una D1 local: 6 listas con 20 negocios cada una, 656; persona sin listas, 25; lista compartida de 20, 149; un anuncio, 26; 30 anuncios guardados, 115. Lo demás es cálculo; no se consultó cuántas listas hay.

| | Estimado al mes | Incluido en Workers Paid |
|---|---|---|
| Filas leídas, por cada 100 000 consultas de listas como la de arriba | 66 millones | 25 000 millones |
| Filas escritas por el control de cada minuto | 0,2 millones | 50 millones |
| Filas escritas por la comparación diaria, por cada 10 000 filas guardadas | 0,3 millones | |
| Filas escritas por cada 1 000 cambios de una lista | unas 20 000 | |
| Tamaño, por cada 100 000 negocios guardados | unos 40 MB | 10 GB por base |

Cabe en el plan actual. Cada cambio agrega unas ocho idas a D1 y dos preguntas cortas a Supabase (guardados y negocios) antes de responder; el tiempo real no se ha medido.

## 6. Pruebas

- `node --test tests/direct-chat/guardados-d1.test.mjs`: las migraciones 270 a 277, 286, 310 (anuncios) y 599 reales, más la 808, la 809, la 810 y la 812, sobre un Postgres en memoria; las tablas de D1 sobre SQLite; las rutas y la página compartida, apagadas y encendidas.
- `node scripts/data-d1/compare.mjs --bench`: carga, cambios, comparación y estas lecturas en una D1 local de verdad (workerd). Resultado del 2026-12-24: 0 diferencias; con `--spoil`, 1.

**Sin comprobar:** la D1 real y sus tiempos; la 810 en el Postgres alojado; las pantallas en un navegador; el tamaño final de los Workers; la subida de una foto repetida por su ruta (la prueba retira el anuncio cambiando su estado); que dos negocios guardados en el mismo instante salgan en el mismo orden (hoy Supabase tampoco lo fija).
