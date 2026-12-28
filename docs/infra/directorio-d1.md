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

## 11. Cargar muchos negocios con la copia encendida (2026-12-27, solo en local)

```
node scripts/directory/d1/load-size.mjs --sizes=200,1000,5000 --speeds=normal,slow --rate=2,10 --total=27900 --batch=1000 --pause=5
```

Negocios inventados, en un Postgres y una D1 propios que se borran al final: 30 400 publicados y copiados, y 27 900 que entran por partes. No recibe direcciones ni llaves. Los minutos no se esperan: el reloj de la copia salta al siguiente, y a cada llamada se le suma lo que tardaría lejos de aquí. **Esas demoras son supuestos, no medidas:** "normal", tres veces lo local más 150 ms en Supabase, y dos veces más 50 ms en D1; "lenta", diez veces más 500 ms, y cinco veces más 200 ms.

**Recomendación: tandas de 1 000 con 5 minutos entre una y otra, fuera de 2 a 5 a. m.** Las 27 900 entran en unas dos horas y media. Antes hacen falta la 0004 (sección 10) y el arreglo de abajo.

| Tanda | Todos en las listas | Todas las fichas | Lo más vieja que estuvo la copia | Pregunta a Supabase por vieja |
|---|---|---|---|---|
| 200 | 1 min | 1 min (cambiando 3 veces, 2) | 1 min | no |
| 1 000 | 1 a 2 min | 2 a 3 min | 1 a 2 min | no |
| 5 000 | 2 a 3 min | 11 a 14 min (cambiando 3 veces, 12 a 17) | 2 a 6 min | no |

La copia deja de usarse a los 30 minutos sin ponerse al día. Los tiempos cuentan la espera hasta el minuto siguiente. Con 5 000 el límite es el de 500 fichas por minuto, no la base.

**Lo que sí se pide a Supabase mientras tanto:** la ficha y los datos de tarjeta de los negocios recién llegados, y el mapa del sitio de una sección con fichas en espera. Con 1 000 son unos tres minutos por tanda; con 5 000, hasta 17.

**Cambian dos y tres veces mientras se copian** (llegan sin horario; reciben horario y foto durante la copia, y teléfono y calificación mientras espera su ficha): con la 0004 terminan iguales en los dos lados, en las seis pruebas. Con los disparadores de antes (`--old-triggers`), la tanda de 1 000 se detiene con el error de la sección 10. La de 200 pasa igual, porque sus fichas ya se copiaron cuando llega el segundo cambio: por eso no basta con probar una tanda pequeña.

**Lo que encontró: una carga sin pausa dejaba vieja la copia.** La sincronización solo se daba por al día cuando una pregunta de cambios volvía vacía. Con negocios entrando sin parar eso no pasaba: la copia no se declaraba al día y las fichas nunca se copiaban. Medido antes del arreglo, 45 minutos seguidos:

| Negocios por segundo | Velocidad | Antes | Ahora |
|---|---|---|---|
| 2 | normal | al día | al día |
| 2 | lenta | **vieja, 5 464 fichas en espera** | 1 min, 0 en espera |
| 10 | normal | **vieja, 27 341 en espera** | 1 min, hasta 4 569 en espera |
| 10 | lenta | sin medir | 2 min, hasta 5 172 en espera |

Ahora una respuesta de menos de 500 cambios ya dice que no había más al preguntar, y la copia queda al día a esa hora; lo que llegue después entra al minuto siguiente. Es la regla que ya usaban las demás copias. No lleva SQL ni variable: sale con el despliegue. Regresar: revertir ese cambio en `src/lib/directory/d1/sync.ts`. Prueba: `tests/direct-chat/directorio-carga-sin-pausa.test.mjs`; las 27 de `sync-check.mjs` siguen bien.

**Costo en D1**, medido con los contadores de la D1 local, que cuentan también los índices:

| | Filas leídas | Filas escritas |
|---|---|---|
| Carga completa: 27 900 negocios, tres cambios cada uno, en 28 tandas | 1,8 millones | 2,75 millones (unas 98 por negocio) |
| La comparación diaria, con 58 300 | 0,58 millones | 0,06 millones |
| Un mes de comparaciones y de minutos sin cambios | 18 millones | 1,9 millones |
| Incluido al mes en Workers Paid, para toda la cuenta | 25 000 millones | 50 millones |

La carga usa cerca del 5,5 % de las escrituras incluidas en un mes y casi nada de las lecturas. Si la cuenta ya las hubiera gastado, serían unos 3 dólares (1 por millón). Con el plan gratis no cabría: 100 000 escritas al día. No se consultó el consumo real de la cuenta. **Aparte:** si la copia de la ficha (`ficha-d1.md`) está encendida, sus filas no están aquí; con su estimado de 20 000 por cada 1 000 cambios, serían hasta 1,7 millones más.

**Mirar durante la carga**, entre tandas, y no seguir hasta que `n` sea 0 y `fresh_at` sea de hace menos de dos minutos:

```
select (select count(*) from page_todo) n,(select v from state where k='fresh_at') fresh_at,(select v from state where k='pause_until') pause_until
```

**Sin comprobar:** las velocidades alojadas, y lo que cada tanda le cuesta a Supabase. El cargador de verdad se prueba en la sección 12. La primera tanda conviene que sea de 200.

## 12. El cargador de verdad, cortado y deshecho (2026-12-27, solo en local)

`node scripts/directory/d1/load-real.mjs [--first=200] [--second=1000] [--cuts=4] [--store=r2|supabase]`, unos cuatro minutos. Corre `load-prod-daily.mjs` como otro proceso contra una base propia, con negocios, fotos y logos inventados, y la copia lo va siguiendo. No acepta direcciones ni llaves.

| Paso | Resultado |
|---|---|
| Tanda de 200 | 195 publicados en D1 (los otros 5 están cerrados), en la corrida siguiente |
| Tanda de 1 000, parada con Ctrl-C y cortada 4 y 7 veces sin aviso | al seguir quedan los 1 200, cada uno una vez, con su estado, teléfono, sitio y horario; 1 170 publicados en D1, iguales |
| Correrla otra vez | nada por cargar, nada cambia |
| Deshacer la de 1 000, también cortada | 999 ocultos y fuera de D1, con sus fichas; queda uno que ya tenía dueño; la primera tanda sigue igual |
| Fotos y logos: 984 y 190 (con 3 fotos por negocio), en un R2 local por la ruta de verdad del Worker (`place-photo-put`), y también en el almacén de Supabase | ocho fallas puestas a propósito: a mitad de una foto, a mitad de un logo, y antes o después de anotar la foto; la mitad, deteniendo el cargador. Al seguir, cada foto está una vez, entera, y no sobra ningún archivo |
| Tope de R2, con uno pequeño a propósito | se detiene solo, sin pasarlo y sin borradores; otra corrida con el mismo tope tampoco lo pasa |
| Fotos de lo deshecho | su dirección deja de contestar; las de los demás negocios siguen |
| Lo más vieja que estuvo la copia | 1,6 minutos |

**Lo que encontró:** un corte sin aviso podía dejar negocios creados pero sin publicar, y al seguir se daban por hechos. En una corrida con 4 cortes fueron 13 de 1 000. Ahora el cargador anota cuáles va a crear antes de crearlos, y al seguir termina solo esos, si nadie los ha tocado.

Con las fotos: un negocio cortado a la mitad no completaba las que le faltaban, porque el máximo por negocio se contaba otra vez sobre las ya cargadas; y si se perdía la respuesta al anotar una foto, se borraban sus archivos aunque la foto hubiera quedado anotada. Además, la misma imagen con otro nombre ya no se sube. Corregido también en `import-collected.mjs`.

**Seguir después de un corte:** el mismo comando, con el mismo `--state` y la misma `--tanda`.

**Deshacer una tanda:** cargarla con un nombre, `--tanda 2027-01-05`. Después, `--deshacer 2027-01-05` con el mismo `--state` dice qué haría, y con `--apply` lo hace. Los oculta, no borra nada, y salen de D1 en la corrida siguiente. No toca los que ya tienen dueño, reclamo o revisión del equipo. Lo deshecho no vuelve a cargarse solo. Sin `--tanda`, el nombre es la fecha (UTC). Las tandas cargadas antes de este cambio no tienen nombre y no se pueden deshacer así.

**Cuántas fotos y hasta dónde.** El cargador sube 3 fotos por negocio (`--max-photos` lo cambia) y cuenta lo que lleva en R2. **Antes de pasar 9 GB se detiene solo** (`--r2-limit-gb`; 1 GB = 1 000 millones de bytes): el negocio al que ya no le caben las fotos se carga sin ninguna y queda en la lista, los que faltan no empiezan, y sale con el código 4. Para seguir, el mismo comando con un tope mayor. La cuenta está junto al `--state`, en un archivo que termina en `.r2.jsonl`: no lo borre, y si corre varios a la vez, dé el mismo `--r2-ledger` a todos. Se anota antes de subir, así que un corte puede contar de más, nunca de menos. **No cuenta** los otros archivos del sitio, los de auditoría, ni lo que sube `import-collected.mjs`.

**Cuánto pesan** (`node scripts/directory/d1/photo-size.mjs --base <exporte>`; solo lee el archivo). Con lo aceptado por el filtro al 2026-12-27, 42 326 negocios, 13 547 con imágenes. Cada foto son tres tamaños, unos 231 KB; un 3 % se rechaza por muy pequeña. Las cifras de antes estaban en otra unidad y salían un 7 % más bajas:

| Fotos por negocio | Peso de todo |
|---|---|
| 6 (medido con 600 negocios) | unos 12,4 GB |
| 4 (calculado con ese mismo peso por foto) | unos 9,8 GB |
| **3** (calculado) | unos 7,8 GB |

R2 da 10 GB gratis, contando todo el sitio. **Con 3 fotos entran todos los negocios, con el tope en 9 GB.** Con 4 se detendría cerca del 92 %. El control de tamaño del cargador mide la base y el almacén de Supabase, no R2. Los logos (12 MB) van a Supabase.

**Deshacer no borra archivos:** las fotos dejan de mostrarse y siguen ocupando espacio. La dirección directa de un logo, en su depósito público, sigue abriendo.

**Sin comprobar:** el tiempo y el costo contra una base y un R2 alojados.
