# Guardados y listas en Cloudflare D1, con sus escrituras

Fecha: 2026-12-24. Segundo grupo del paso 2 de `salida-de-supabase.md`. **Apagado por defecto**: sin las variables de abajo las consultas son las mismas de hoy. Mismo diseño que `resenas-d1.md` (escritura doble, retención, comparación); aquí solo está lo que cambia.

## 1. Qué entra

| | Ahora puede contestar la copia |
|---|---|
| Guardados, Mi panel, el marcador de cada negocio y el asistente (`GET /api/listas`) | las listas propias con sus negocios |
| Lista compartida (`/lista/<enlace>`) | nada: la contesta Supabase |
| Vehículos e inmuebles (`/api/anuncios/guardados`, `/api/anuncios/[code]/guardar`) | anuncios guardados y si uno está guardado. Esa sección está apagada en producción y encendida en test |

| Escribe | Ruta | Función SQL (sin cambios) |
|---|---|---|
| Persona con sesión: crear, renombrar, borrar, compartir, dejar de compartir, agregar, quitar | `/api/listas` | `dir_saved_list_mutate` |
| Persona con sesión: guardar o quitar un anuncio | `/api/anuncios/[code]/guardar` | `dir_listing_save_set` |
| Vendedor: cambia o retira su anuncio, o sube una foto que lo manda a revisión | `/api/negocio/anuncios` (antes `/api/pro/dir-listings`), `/api/pro/dir-listing-photos` | `dir_listing_mutate`, `dir_listing_media_mutate` |

**Siguen en Supabase, a propósito:** lo que decide una escritura (dueño, revisión, topes, repetidos), el registro de cambios de las listas, las estadísticas del vendedor (cuántos guardaron) y las sugerencias de "¿Ya ha estado aquí?", que son la búsqueda. Los favoritos de profesionales, empleos y ofertas (`/api/saved`) no son del directorio: van con el paso 7 general.

**Tablas copiadas** (área `guardados`): `dir_saved_lists`, `dir_saved_list_items`, `dir_listing_saves` y `dir_listings`, solo con las columnas que se muestran. **No salen de Supabase:** quién vende, la descripción y la ubicación exacta de un anuncio, y `dir_saved_list_changes`.

Los negocios y si son públicos salen del área `resenas`, que ahora lleva también zona y nombre de la sección. Por eso **esta área necesita `REVIEWS_D1_SYNC=1`** (no hace falta leer las reseñas de la copia). Si una de las dos copias está incompleta, vieja, retenida o apagada, contesta Supabase.

Va en la base **privada** (`contratacr-datos…`): lleva cuentas. El código del enlace **no se copia** (`datos-personales-en-d1.md`): la copia solo sabe si la lista se comparte, y a su dueño se le lee de Supabase.

## 2. Piezas

| Pieza | Archivo |
|---|---|
| Puerta que cargan las rutas (0,6 KB comprimidos) | `src/lib/directory/d1/saved.ts` (`readSaved`, `savedListingsFromCopy`) |
| Lecturas, cada una con su permiso | `src/lib/directory/d1/saved-copy.ts` |
| Permiso de un negocio y revisión de lo que se pide, compartidos con reseñas | `src/lib/directory/d1/private-copy.ts` |
| Área que necesita otra | `needs` en `src/lib/data-d1/areas.ts` |
| Tablas de D1 | `cloudflare/d1/datos/migrations/0003_saved.sql` |
| Lo que la base anota y entrega | `supabase/migrations/810_saved_copies.sql` (necesita la 809; se deshace con `docs/infra/rollback/810_saved_copies.sql`, antes que la 809) |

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

**Cuenta eliminada:** la migración 811 termina sus listas, cierra sus enlaces y quita sus anuncios guardados; la copia lo sigue sola.

## 4. Encender

Los pasos, para test y para producción, están en un solo lugar: `encender-d1-en-test.md`. Necesita `REVIEWS_D1_SYNC=1`.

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

## 7. Guardar primero en D1: las listas de negocios

`SAVED_D1_WRITE=1` (apagada por defecto; exige `SAVED_D1_SYNC`, `SAVED_D1_READ` y `REVIEWS_D1_SYNC`). El mecanismo es el de `escrituras-d1.md`; el código, `src/lib/directory/saved-lists-write.ts` y `src/lib/directory/d1/saved-lists-first.ts`; el SQL, la 839; la migración de D1, la `0027`.

### Qué entra y qué no

| Tabla | Con la variable |
|---|---|
| `dir_saved_lists`, `dir_saved_list_items` de una lista **sin compartir**: crear, renombrar, borrar, agregar, quitar | **D1 primero** |
| Todo lo de una lista **compartida**, y compartir o dejar de compartir | Supabase, después de enviar lo pendiente de esa persona. Un enlace que la copia no conoce se pregunta a la base: ahí ya tiene que estar muerto cuando la persona recibe la respuesta |
| `dir_listing_saves` (guardar un vehículo o inmueble) | Supabase. La regla "no el propio" necesita saber quién vende, que nunca se copia: preguntarlo cuesta la misma llamada que se ahorraría. Esa sección está apagada en producción |
| `dir_listings` | Supabase: la escribe quien vende y la modera el equipo |

"Compartir" es solo el enlace de lectura. No hay listas que editen dos personas: cada una la escribe su dueño.

### Quién las escribe y las lee

| Quién | Qué hace | Con la variable |
|---|---|---|
| `/api/listas` POST: Guardados, el marcador de cada negocio, "He estado" y "Quiero ir", y el asistente. La app móvil abre el mismo sitio | los siete cambios | según la tabla de arriba |
| `/api/listas` GET | lee | la copia; si no se le puede creer, Supabase, donde puede faltar lo que está en la cola |
| Eliminar la cuenta (811) | cierra sus listas y sus enlaces | además `olvidarListas`, en D1 y en la cola, antes y después |
| Ocultar un negocio, apagar una sección | deja de verse en las listas | Supabase, y la copia lo trae |
| Panel, tareas programadas, correos, avisos, navegador directo | nada: las tablas solo las abre la llave de servicio | — |
| Pruebas e2e y copia de producción a test | directo en Supabase | apagar la variable antes de recargar test |

### Qué regla pone la base y dónde queda

| Regla (`dir_saved_list_mutate`, 286) | Con D1 primero |
|---|---|
| Con sesión, y solo el dueño | la ruta, y la condición de cada cambio. Además, cuenta cerrada, eliminada o sin segundo factor: 401 o 403 en vivo, que antes esta ruta no revisaba |
| Número de revisión: quien trae uno viejo recibe "recargue" | es parte de la condición, en la misma transacción que escribe |
| La misma acción pedida dos veces se hace una sola vez | `first_actions` en D1, un día; en Supabase, como antes |
| Nombre de 1 a 80 letras, sin enlaces; espacios repetidos son uno | la ruta. Un nombre con tabuladores o caracteres de control va a Supabase |
| Solo negocios publicados; no repetidos | se mira en D1 |
| 50 listas activas, 30 nuevas por día, 500 negocios por lista, 300 cambios por hora | las tres primeras se cuentan en D1. La de 300 la cuenta cada base con lo suyo. Sigue el tope de 30 pedidos por minuto |
| Una lista borrada no vuelve; nunca cambia de dueño | la condición, y otra vez en la 839 |
| Registro de cambios | una línea por cada cambio que llega. Varios rápidos sobre lo mismo pueden llegar como uno |
| Supabase rechaza un cambio que ya se había confirmado | sale de D1 y su dueño recibe un aviso en la campana, una vez (con la 0045 de D1). Repetir esa acción no contesta que sí |

Lo que no está claramente permitido lo contesta la función de Supabase, con su error de siempre. **Al recibir un cambio manda la revisión más alta**: uno que llega tarde no cambia nada. La lista se envía siempre antes que sus negocios; si un negocio llega primero, se vuelve a intentar.

### Encender y regresar

1. Las lecturas del área encendidas y `compare.mjs --areas=resenas,guardados` en `0 differences`.
2. Desplegar este código, apagado. Después la `0027` en D1 (necesita la `0024`) y la 839 en Supabase (necesita la 837).
3. `SAVED_D1_WRITE=1` y desplegar. En uno o dos minutos `leads` de `guardados` es `1`.

Regresar: `SAVED_D1_WRITE=0` (en `0`, sin borrarla hasta que la cola esté vacía) y desplegar, con las demás en `1`. De inmediato, `schema='apagada'` como en la sección 4; lo pendiente se envía igual. La reversa de la 839, con la cola de `guardados` vacía, antes que la de la 837 y la de la 810.

Después de eliminar una cuenta, y hasta la comparación de la noche, `compare.mjs` puede marcar como `missing` los negocios de sus listas ya cerradas: salieron de D1 a propósito.

### Medido y sin comprobar

En una D1 local (workerd), con 1 200 listas y 12 000 negocios guardados: crear lee 52 filas y escribe 8; agregar, 48 y 10; quitar, 53 y 9; renombrar, 43 y 6. Un cambio con la revisión vieja lee 39 y no escribe. Aparte va el envío.

**Sin comprobar:** la 839 en el Postgres alojado, la D1 real, tiempos, el tamaño final de los Workers, navegadores y teléfonos.
