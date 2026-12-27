# Copia del directorio público en Cloudflare D1

Fecha: 2026-12-22. Primer paso para servir el directorio desde Cloudflare. **Apagada por defecto**: sin las variables de abajo el sitio funciona igual que antes.

## 1. Por qué

`dir_search`, `dir_facets` y `dir_section_filter_stats` leen todos los lugares de una sección para mostrar 20. En una base de 0,4 GB de memoria eso es lento y la puede dejar sin memoria. En D1 el orden de cada lista ya está escrito en un índice, así que una página lee solo sus filas.

## 2. Piezas

| Pieza | Archivo |
|---|---|
| Tablas e índices de D1 | `cloudflare/d1/directorio/migrations/0001_directory.sql` |
| De un lugar público a sus filas (texto, orden, horario) | `src/lib/directory/d1/encode.ts` |
| Lector: mismo JSON, orden y cursor que las tres funciones | `src/lib/directory/d1/read.ts` |
| Sincronización (cron de cada minuto del Worker principal) | `src/lib/directory/d1/sync.ts` |
| Tablas de fichas y tarjetas (se llenan solas) | `cloudflare/d1/directorio/migrations/0002_pages.sql` |
| Lector de cercanos, zonas, mapa del sitio, tarjetas y ficha | `src/lib/directory/d1/pages.ts` (reglas comunes de cercanos: `src/lib/directory/near-core.ts`) |
| Escritura de fichas y tarjetas | `src/lib/directory/d1/pages-store.ts` |
| Interruptor, tiempo límite y retiro inmediato | `src/lib/directory/d1/index.ts` |
| Lo que la base anota y entrega | `supabase/migrations/782_dir_public_copy_sync.sql` |
| Lo que entrega para fichas y tarjetas | `supabase/migrations/783_dir_public_copy_pages.sql` |
| Conexión de cada ambiente al desplegar | `scripts/cloudflare/directory-d1-binding.mjs` |
| Pruebas locales | `scripts/directory/d1/` |

Límites de D1 (Workers Paid, documentación de Cloudflare, 2026-12-22): 10 GB por base, 100 parámetros por consulta, 100 KB por sentencia, 2 MB por valor o fila, 30 s por consulta o `batch`, 1 000 consultas por invocación, una consulta a la vez por base. Incluye 25 000 millones de filas leídas y 50 millones escritas al mes.

## 3. Qué se guarda

Solo lugares publicados, y solo lo que `dir_search` ya muestra. Además hay datos derivados que el orden necesita: si hay foto, teléfono, sitio web y horario, y los periodos de apertura, que ya son públicos en la ficha. No se guardan correos, número de licencia, dirección del sitio web, notas, moderación, personas, identificadores internos de lugares ni lugares ocultos o en borrador. La excepción técnica es el cursor de la comparación, que guarda el identificador del último lugar comparado mientras corre.

La tabla `page` (0002) guarda además lo que ya muestran la tarjeta y la ficha a un visitante sin cuenta: fotos, logo, sitio web, WhatsApp público, texto «Sobre el negocio», ofertas, eventos, fuentes y el comentario más reciente, sin el nombre de quien lo escribió. No guarda nombres de personas ni el número de licencia (la respuesta de `dir_place_public` sí lo trae; la copia lo quita).

`o_rel`, `o_best`, `o_new`, `o_dist`, `o_pa` y `o_pd` son la llave de orden de las migraciones 777 y 778 escrita como un texto de ancho fijo. «Abierto ahora», las ofertas de hoy y la distancia se calculan al leer.

La búsqueda por texto recorre la sección con las mismas reglas de la base. No se usa FTS5 porque no encuentra pedazos de menos de tres letras y daría otros resultados.

## 4. Qué sigue en la base

- Vehículos y propiedades.
- Producto y precio de producto (farmacias, supermercados, pulperías, ferreterías, veterinarias).
- Una palabra como `5e9f9`, que la búsqueda de texto de Postgres lee como número.
- Todo lo que la base rechazaría: el error lo sigue dando ella.
- La ficha completa para quien tiene sesión, y las fichas cerradas de forma permanente o que no están en la copia.
- En la ficha sin sesión, solo los bloques que ese lugar tenga: reseñas, precios (siempre en gasolineras), marca, reservas, menú y fotos con el nombre de quien las subió.
- Reclamar, reservar y escribir reseñas. Leer las reseñas tiene su propia copia, privada y con su variable: `resenas-d1.md`.
- Los límites de uso de `/api/directorio/*`, que escriben en la base.

## 5. Sincronización

Corre después de la revisión de caídas (con la base caída no hace nada), con una sola lectura a la vez:

1. **Cambios.** Disparadores en las tablas del lugar anotan cada cambio en `dir_sync_log`, en la misma transacción y venga de donde venga (panel, dueño, importadores, SQL). Cada minuto se copian, primero los retiros.
2. **Comparación.** Es la primera carga, y luego corre una vez al día entre las 2 y las 5 a. m. Lee 1 000 direcciones por minuto por llave primaria y pide completos, de 100 en 100, solo los lugares que faltan o cambiaron. Va por llave y no por sección porque así cada página usa un índice que ya existe. Al final quita lo que la base ya no tiene.

3. **Fichas y tarjetas.** Cada escritura de un lugar borra su fila de `page` y la anota en `page_todo`, en la misma transacción. Cada minuto se copian hasta 500, de 50 en 50. Mientras un lugar no tiene fila, su tarjeta y su ficha se leen de la base y las listas siguen igual; el mapa del sitio espera a que la sección esté completa. Un error aquí solo pausa esta parte.

Cuando un visitante escribe una reseña, su ficha se lee de la base hasta la corrida siguiente (`renewDirectoryPage`). Un cambio en el nombre o la atribución de una fuente (`dir_data_sources`) no se anota: `insert or ignore into page_todo select slug from place` en D1 vuelve a copiar todo.

Un error en los pasos 1 o 2 detiene la corrida y espera 5 minutos. Si nadie leyó los cambios durante dos días, la base deja de anotarlos y la copia se compara entera antes de volver a usarse. Una comparación que quitaría más del 20 % no se cree: apaga la copia y no borra nada.

## 6. Retiros

Un lugar oculto o eliminado sale de la copia así:

- **En la misma acción** (`hideFromDirectoryCopy`), antes de responder al equipo. Queda una marca con la hora para que una lectura anterior no lo devuelva.
- **A más tardar en la siguiente corrida** por la nota de la base, si lo anterior falló o el cambio vino de otro lado.
- **En la comparación diaria**, si nada de lo anterior lo vio.

Las listas de D1 no pasan por la caché de tres horas de las búsquedas. La caché de páginas anónimas no cambia.

Caminos del servidor que cambian la publicación de un lugar:

| Camino | Efecto | Copia |
|---|---|---|
| `POST /api/admin/directorio` `report` → `dir_admin_report_resolve` | ocultar, cerrar, eliminar, cambiar de sección | misma acción (el cambio de sección, siguiente corrida) |
| `POST /api/admin/directorio` `place_request` → `dir_place_mutate` | publicar o rechazar | rechazo en la misma acción; publicación en la siguiente corrida |
| `POST /api/admin/directorio` `permit` → `dir_admin_pharmacy_verify` | verificar y publicar | siguiente corrida |
| `POST /api/admin/directorio` `place_create` → `dir_admin_place_create` | crear publicado | siguiente corrida |
| Código del dueño → `dir_owner_phone_verify` | publicar | siguiente corrida |
| `dir_report_resolve`, `dir_import_commit`, `dir_import_reclassify`, `dir_legacy_business_migrate` y `_rollback`, `scripts/directory/*`, SQL directo | cualquiera | siguiente corrida |

## 7. Cuándo se usa la copia

Solo con `DIRECTORY_D1_READ=1`, la conexión `DIRECTORIO_D1`, y una copia completa, de esta misma base y al día (30 minutos como máximo). Si falta algo, si la consulta no se responde en la copia, si falla o si tarda más de 2,5 s, se usa el camino de siempre. Después de un fallo descansa 30 s.

## 8. Encender (primero test, después producción)

Cada ambiente tiene su propia base. Los pasos 1 y 2 usan la cuenta de Cloudflare.

1. `npx wrangler d1 create contratacr-directorio-test` (producción: `contratacr-directorio`). Copiar el id en `cloudflare/d1/directorio/wrangler.jsonc` en lugar del id de relleno.
2. `npx wrangler d1 migrations apply contratacr-directorio-test --remote -c cloudflare/d1/directorio/wrangler.jsonc`
3. Aplicar las migraciones 782 y 783 con el flujo de siempre.
4. En el ambiente de GitHub (`test` o `production`) crear las variables `DIRECTORY_D1_DATABASE_ID`, `DIRECTORY_D1_DATABASE_NAME` y `DIRECTORY_D1_SYNC=1`, y desplegar. La copia se llena sola: unos 1 000 lugares por minuto.
5. Revisar que esté completa: `npx wrangler d1 execute contratacr-directorio-test --remote -c cloudflare/d1/directorio/wrangler.jsonc --command "select k,v from state where k in('complete','fresh_at','walk_done_at')"`. `complete` debe ser 1.
6. Crear `DIRECTORY_D1_READ=1` y desplegar.

Si la primera parte ya estaba encendida: aplicar 783, después 0002 (paso 2) y desplegar. Las fichas se llenan en cerca de una hora (28 000 lugares); `select count(*) from page_todo` debe llegar a 0.

**Apagar:** `DIRECTORY_D1_READ=0` y desplegar. Sin esperar un despliegue: `update state set v='0' where k='complete'` en D1 apaga la lectura de inmediato, pero la comparación siguiente la vuelve a encender si `DIRECTORY_D1_SYNC` sigue en 1. Para que quede apagada hasta desplegar, poner además `pause_until` en una hora futura (milisegundos). Con `DIRECTORY_D1_SYNC=0` la base deja de anotar cambios a los dos días.

## 9. Pruebas

Usan una base aparte, `d1_bench` (u otra `d1_bench_*` con `D1_BENCH_DB`), en el Postgres local, y una D1 local. Nunca usan la cuenta de Cloudflare ni una base alojada.

1. Crear `d1_bench` con una copia solo del esquema de la base local, más las filas de `dir_verticals`, `provincias`, `cantones` y `dir_data_sources`. Aplicar la 782, la 783 y `scripts/directory/d1/bench-seed.sql`.
2. `node scripts/directory/d1/compare.mjs <carpeta>`: igualdad de páginas, cursores, totales y conteos.
3. `node scripts/directory/d1/compare-pages.mjs <carpeta>`: cercanos, zonas, mapa del sitio, tarjetas y ficha. Ejecuta las funciones de la aplicación con el interruptor apagado (contra un PostgREST de prueba) y encendido.
4. `node scripts/directory/d1/sync-check.mjs <carpeta>` (al final, porque edita lugares): disparadores, retiros, reglas de uso y datos privados.

Resultado del 2026-12-22 (27 958 lugares publicados sintéticos, D1 local con los límites de Cloudflare, reloj fijo):

- 5 066 páginas, 847 conteos y 26 datos de filtros comparados en las 26 secciones de lugares: **0 diferencias**. Siete páginas seguidas por sección, provincia y cantón en cada orden (cinco en «lugares»). Con cada filtro, cinco páginas por relevancia y una en los demás órdenes. Una fila alterada a propósito sí sale como diferencia.
- `sync-check.mjs`: 27 comprobaciones correctas.
- `compare-pages.mjs`: **0 diferencias** (tabla de abajo). Cuando un cuadro de búsqueda tiene más de 150 lugares, la lectura de la base toma 150 sin orden y puede saltarse uno más cercano (1 caso de 636); la copia no, y la prueba quita ese tope para comparar.

| Consulta | Filas leídas (media / máxima) | D1 local | Postgres local |
|---|---|---|---|
| Página de sección, provincia o cantón, cualquier orden | 20 a 52 / 62 | 5 a 11 ms | 40 a 313 ms |
| Con filtros | 214 a 337 / 5 672 | 8 ms | 36 a 94 ms |
| Cerca, con radio | 250 a 606 / 7 265 | 7 ms | 11 a 15 ms |
| Cerca, sin radio | 3 500 / 56 013 | 13 a 15 ms | 113 a 117 ms |
| Texto | 7 588 / 55 992 | 16 ms | 115 ms |
| Conteos | 5 057 / 65 726 | 19 ms | 51 a 72 ms |
| Datos de filtros | 12 002 / 155 969 | 17 ms | 10 ms |

Una página de 20 lee 21 filas del índice, 21 tarjetas y un horario por lugar que lo tenga. Las máximas son de «lugares». Los conteos y los datos de filtros siguen en la caché del borde. La copia ocupa unos 125 MB.

| Cercanos, zonas, mapa del sitio, tarjetas y ficha | Comparados | Filas leídas (media / máxima) | D1 local | Postgres local |
|---|---|---|---|---|
| Lugares cercanos | 636 | 275 / 1 817 | 19 ms | 11 ms |
| Lugares de una zona | 636 | 576 / 3 700 | 10 ms | 14 ms |
| Mapa del sitio de una sección | 48 | 2 305 / 13 285 | 40 ms | 12 ms |
| Tarjetas, de 20 en 20 | 1 398 | 68 / 68 | 7 ms | 6 ms |
| Ficha | 7 905 | 9 / 9 | 8 ms | 8 ms |

La ficha se comparó por bloques contra las funciones que llama la página; la página completa no se dibujó en un navegador.

Sin medir todavía: tiempos en la D1 real, la primera carga desde una base alojada, y las etiquetas de marca o cantón que empatan en cantidad y solo se distinguen por signos (el orden de Postgres se imita con `Intl.Collator`).

## 10. Un negocio que cambia dos veces seguidas (0004)

Lo encontró el ensayo de la noche del cambio (2026-12-27). Si un negocio cambiaba otra vez cuando su ficha todavía esperaba copiarse, por ejemplo al guardar su horario, la sincronización fallaba con `UNIQUE constraint failed: page_todo.slug`. **Se detenía ahí y en cada intento siguiente**, porque las fichas pendientes se copian al final. El sitio seguía bien, pero preguntando a Supabase.

La 0004 corrige los dos disparadores de la 0002. No cambia tablas ni filas, y lo que estaba detenido sigue solo en la siguiente corrida.

**Ver si está pasando:** en los registros del Worker, `[directorio-d1] sync stopped`; o en `contratacr-directorio-test`, `select k,v from state where k in('fresh_at','pause_until')` con `fresh_at` de hace más de unos minutos.

**Aplicar:** `npx wrangler d1 migrations apply contratacr-directorio-test --remote -c cloudflare/d1/directorio/wrangler.jsonc`. No hace falta desplegar. Conviene aplicarla antes de encender que D1 guarde primero lo de un negocio.

**Regresar:** `docs/infra/rollback/d1_dir_0004_page_todo.sql`. Prueba: `tests/direct-chat/directorio-cambia-dos-veces.test.mjs`.
