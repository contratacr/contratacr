# Encender en producción, por noches

Fecha: 2026-12-30. **Nada aplicado.** Sigue a `produccion-por-partes.md` (cómo aplicar el SQL) y a `encender-d1-en-test.md` (qué es cada interruptor). Aquí va qué se enciende cada noche, con qué comparación y cómo se vuelve.

**Ya no se espera el uso real de test.** Lo hace `scripts/cambio/uso-real-en-test.mjs` en unos diez minutos (`encender-d1-en-test.md`, sección 8).

## 1. Lo que cambia respecto al plan anterior

Se probó en local cuáles copias funcionan con el SQL que producción **ya tiene** (`node scripts/cambio/noche.mjs --areas=todas`):

| Con | Copias iguales, de 37 |
|---|---|
| lo que producción tiene hoy | 19 |
| y la parte `copias` | 32 |
| y la 846, sola | 33 (entra `sesiones`) |
| las cinco partes que faltan, sin la 846 | 36 |

Por eso las noches 1 a 4, todo lo público, **no llevan SQL de Supabase**.

## 2. Las noches

Desde las 11 p. m., y antes de las 2 a. m., cuando empieza la comparación diaria. Entre una y otra, un día sin novedades (sección 4). Una sola copia grande por noche. `anuncios` no está: producción tiene esa sección apagada.

| Noche | Se enciende (`X` = `X_D1_SYNC` y después `X_D1_READ`) | SQL de Supabase | Áreas que se comparan | Dura |
|---|---|---|---|---|
| **1** | `CATALOG`, `REVIEWS` | ninguno | `catalogo,resenas` | 1 h |
| 2 | `PLACE` (fotos, menú, eventos, ofertas) | ninguno; antes, el paso de la sección 5 en D1 | `ficha` | 1 h 15 |
| 3 | `BUSINESS`, `LINKS` | ninguno | `negocio,enlaces` | 1 h |
| 4 | `QUESTIONS`, `PRICES`, `BOARDS` | ninguno | `preguntas,precios,tableros` | 1 h |
| 5 | `FAVORITES`, `SAVED`, `FOLLOWUPS`, `REVIEW_VOTES`, `CLAIMS`, `CONTACTS`, `QUEUES`, `COSTS` | parte `copias` | las de las noches 1 a 4, otra vez, y `favoritos,guardados,seguimientos,votos,reclamos,contactos,colas,costos` | 1 h 30 |
| 6 | `SESSIONS` y después `OWN_ROWS`, cada una con su `scope` | la 846, sola (decisión 1) | `sesiones,propia` | 1 h 15 |
| 7 | `NOTICES`, `REQUESTS`, `JOBS` | ninguno | `avisos,solicitudes,empleos` | 1 h |
| 8 | `CHAT`; luego `PEOPLE`, `REACH`, `BAR`, `SANCTIONS`, `HELD_FILES`, cada una con su `scope` | ninguno | `chat,personas,alcance,barra,sanciones,retenidos` | 1 h 30 |
| 9 | `ACTIVITY` (descarga tablas grandes: sola); después `SENDS`, `STATS`, `EVENTS` | ninguno | `actividad,envios,estadisticas,eventos` | 2 h |
| 10 | Archivos en R2, en los dos lados | ninguno | `archivos-r2.md`, sección 4 | 2 h; copiar puede tomar otra noche |
| 11 | D1 guarda primero los avisos: `NOTICES_D1_WRITE`, `CRON_ONE_QUESTION`, `APP_PHONES`, `PUSH_COLA_DO` | parte `avisos` | `avisos,aparatos` | 1 h 30 |
| 12 | Mensajes con objeto: `MENSAJES_DO`, `_READ`, `_WRITE` | parte `mensajes` | `chat` y las cuentas `dif_` | 1 h 30 |
| 13 | `REQUESTS_D1_WRITE`, `JOBS_D1_WRITE`, `STATES` | parte `solicitudes` | `solicitudes,empleos,estados` | 1 h 30 |
| 14 | `REVIEW_VOTES_D1_WRITE`, `PLACE_D1_WRITE`, `QUESTIONS_D1_WRITE`, `SAVED_D1_WRITE`, `FAVORITES_D1_WRITE`, `FOLLOWUPS_D1_WRITE`, `COMPARE` | parte `negocios` | `votos,ficha,respuestas,horarios,preguntas,guardados,favoritos,seguimientos,comparador` | 2 h |
| 15 | Lo que lleva datos de contacto, primero en la base cifrada: `CONTACT_D1`, `BUSINESS_D1_WRITE`, `CLAIMS_D1_WRITE`, `RESERVATIONS_D1_WRITE`, `SUPPORT_D1_WRITE`, `MAIL_D1_WRITE`, `GUEST_REVIEWS_D1_WRITE`, `LISTINGS_D1_WRITE`, `TEAM_D1_WRITE` | parte `contacto` (931, 932, 953, 955, 960 a 963, 980, 985, 986) | las clases de `datos-de-contacto.md` y las cuentas `first:` (`negocio-primero-d1.md`, `reservas-primero-d1.md`, `soporte-primero-d1.md`, `resenas-sin-cuenta-primero-d1.md`, `anuncios-primero-d1.md`, con 0076 en D1; `equipo-primero-d1.md`). `first:mail` no compara (`correo-do.md`, sección 8) | 2 h |

- **De la 1 a la 9 solo cambia de dónde se lee.** Cada escritura sigue yendo primero a Supabase, y volver no pierde nada. De la 11 en adelante, D1 guarda primero: para volver hay que vaciar antes la cola.
- **Antes de la 11, `RATE_LIMIT_DO=on` en producción** (`docs/pro/rate-limits.md`). `data-d1-binding.mjs` detiene la publicación si hay una escritura `*_D1_WRITE=1` sin eso. No lo pide para `VISITS`, `USAGE_EVENTS` y `USAGE_SCREENS`, que solo cuentan.
- **D1:** todas sus tablas están en producción desde el 28 de diciembre. La única migración nueva, la `0074`, es de Mi negocio y no hace falta en estas noches.
- **Decisión 1, la noche 6.** Leer de D1 lo privado (7 y 8) casi no quita peticiones mientras la sesión se siga preguntando a Supabase. En el ensayo, de 8 958 pedidos quedan 7 430 con las noches 1 a 5, pero 8 553 con las de avisos, solicitudes y mensajes encendidas y sin `sesiones`. La 846 está hoy en espera junto con las cuentas; por sí sola no enciende nada, y en el ensayo `sesiones` se copia igual con ella. Recomendación: pasarla a una parte propia después de `copias`. Si no se aprueba, seguir con la 10 y dejar la 7 y la 8 para después.
- **La noche 15 no se puede dar todavía:** falta crear la base cifrada de producción y su llave, y que `contact-d1-binding.mjs` la acepte ahí. Antes tiene que quedar encendida en test. `BUSINESS_D1_WRITE` va después de la 14, porque el contacto y el horario comparten revisión.
- `EVENTS` (errores del navegador) nunca se encendió en test: probarlo ahí antes de la noche 9, o dejarlo fuera.
- Los detalles de las noches 6, 8 y 10 a 14 están en el documento de cada área. Antes de cada una, repetir su ensayo de la sección 6.

## 3. Noche 1, paso a paso

Público y de solo lectura: categorías, provincias y reseñas de negocios. Quien abre una reseña sin sesión deja de consultar Supabase.

```
cd <repositorio, en main>
export CLOUDFLARE_ACCOUNT_ID=5caf14b53df75c99c1356e3ada70768c
R="-R contratacr/contratacr"
d1() { npx wrangler d1 execute contratacr-datos --remote -c cloudflare/d1/datos/wrangler.jsonc --command "$1"; }
publicar() { gh workflow run cloudflare-compatibility.yml $=R --ref main -f mode=deploy-preview -f worker_name=contratacr -f target_environment=production; }
```

(`$=R` es de zsh; en bash, `$R`.)

**1. Antes (10 min).** Los dos primeros tienen que coincidir con lo que dice este documento; si no, parar.

```
gh variable get D1_SWITCHES $=R --env production        # VISITS_D1_WRITE=1 PHONE_SEEN_D1=1
d1 "select area,k,v from copy_state where area in('catalogo','resenas') and k in('schema','complete','source') union all select 'visitas',k,v from visit_state where k in('mode','ready')"
gh workflow run supabase-backup.yml $=R --ref main -f target=production
```

`schema` en 1 y `complete` en 0. Esperar el respaldo en verde. En el *SQL Editor* de Supabase, `largas` en 0 y `areas` en 2, y anotar las cantidades:

```sql
select count(*) filter(where xact_start<now()-interval '5 seconds') largas from pg_stat_activity where pid<>pg_backend_pid() and datname=current_database();
select count(distinct area) areas from public.area_sync_tables where area in('catalogo','resenas');
select (select count(*) from categories) categorias,(select count(*) from dir_places) negocios,(select count(*) from dir_reviews) resenas,(select count(*) from dir_place_managers) encargados;
```

**2. Copiar (8 min de publicación, y de 5 a 15 de copia).** `D1_SWITCHES` se escribe completa: lo que no se repite, se apaga.

```
gh variable set D1_SWITCHES $=R --env production -b "VISITS_D1_WRITE=1 PHONE_SEEN_D1=1 CATALOG_D1_SYNC=1 REVIEWS_D1_SYNC=1"
publicar
d1 "select area,k,v from copy_state where area in('catalogo','resenas') and k in('complete','walk_on','walk_n','fresh_at')"
```

Repetir el último hasta que `complete` sea 1 en las dos. Con 28 000 negocios son unas 340 llamadas cortas. **Si a los 30 minutos no avanza `walk_n`,** o Supabase pasa de 80 % de CPU: paso 5.

**3. Comparar.**

```
d1 "select (select count(*) from categories) categorias,(select count(*) from dir_places) negocios,(select count(*) from dir_reviews) resenas,(select count(*) from dir_place_managers) encargados"
node scripts/data-d1/compare.mjs --project=kskueodxaksxvjrysouw --production --areas=catalogo,resenas
```

El segundo pide `NEXT_PUBLIC_SUPABASE_URL` y `SUPABASE_SERVICE_ROLE_KEY` de producción en el entorno: lo corre quien las tenga, y no se pegan en ningún archivo. Usa la sesión de `wrangler` de la computadora; no hace falta `CLOUDFLARE_API_TOKEN`.

| Para seguir | |
|---|---|
| Las cuatro cantidades | iguales a las del paso 1, y ninguna en 0 |
| `compare.mjs` | `0 differences`. Una sola diferencia detiene la noche |

**4. Leer (8 min de publicación).**

```
gh variable set D1_SWITCHES $=R --env production -b "VISITS_D1_WRITE=1 PHONE_SEEN_D1=1 CATALOG_D1_SYNC=1 REVIEWS_D1_SYNC=1 CATALOG_D1_READ=1 REVIEWS_D1_READ=1"
publicar
```

Revisar en un teléfono, sin sesión y con una cuenta propia: la portada con sus categorías, un negocio con reseñas y sus tres órdenes, votar una reseña y quitar el voto, y "Mis reseñas". Con otra cuenta, el voto no sale como propio.

**5. Volver.** De inmediato, sin publicar; Supabase siempre está completo:

```
d1 "update copy_state set v='apagada' where area in('catalogo','resenas') and k='schema'"
```

En el ensayo, a los 31 segundos ya leía de Supabase. Vuelve con `v='1'`. Para dejarlo apagado: `D1_SWITCHES` como estaba en el paso 1, y `publicar`.

## 4. Al otro día, antes de la noche siguiente

```
d1 "select area,max(case when k='complete' then v end) completa,max(case when k='hold' then v end) detenida,round((unixepoch()*1000-max(case when k='fresh_at' then cast(v as integer) end))/60000.0,1) minutos,datetime(max(case when k='walk_done_at' then cast(v as integer) end)/1000,'unixepoch') comparada from copy_state group by area having completa='1'"
```

| | Para seguir | Detiene |
|---|---|---|
| `completa`, `detenida` | 1 y 0 | otra cosa |
| `minutos` | hasta 3 | más de 10: ya se está leyendo de Supabase |
| `comparada` | de la madrugada de hoy | más vieja, en las que se comparan cada día |
| `npx wrangler tail contratacr --search areas-d1` por 5 minutos | sin `sync stopped` | uno que se repite |
| Consumo de Supabase | no sube | sube |

## 5. Noches 2 a 9

Los mismos cinco pasos. Cambian las áreas, y `D1_SWITCHES` suma a lo de la noche anterior:

| Noche | Agregar al copiar | Agregar al leer | Cantidades que se anotan |
|---|---|---|---|
| 2 | `PLACE_D1_SYNC=1` | `PLACE_D1_READ=1` | `dir_place_media`, `pro_menu_items`, `dir_place_offers` |
| 3 | `BUSINESS_D1_SYNC=1 LINKS_D1_SYNC=1` | `BUSINESS_D1_READ=1 LINKS_D1_READ=1` | `dir_place_details`, `profile_address_rows` |
| 4 | `QUESTIONS_D1_SYNC=1 PRICES_D1_SYNC=1 BOARDS_D1_SYNC=1` | los mismos con `_READ` | `dir_questions`, `price_published`, `board_jobs` |
| 5 a 9 | los de la sección 2 con `_SYNC` | los mismos con `_READ` | una tabla de cada área |

En la 4 puede haber tablas en 0 de verdad: vale si las dos bases dicen 0.

**Noche 2, antes de copiar.** `respuestas` y `horarios` usan las mismas variables que `ficha`, y su SQL llega en la noche 14. Dejarlas en espera, o cada minuto habría dos llamadas con error:

```
d1 "update copy_state set v='apagada' where area in('respuestas','horarios') and k='schema'"
```

En la noche 14, después de la parte `negocios`, las dos vuelven con `v='1'`.

**Noche 5, la parte `copias`.** Antes de copiar, `produccion-por-partes.md`, sección 2, con `parte=copias`. Bloquea lecturas 59 ms (926). Va después de respaldo en verde y con `largas` en 0. Después se comparan de nuevo las áreas ya encendidas. No quitar la parte con lecturas de las noches 5 a 9 encendidas.

**Noches 6 y 8.** Las que llevan `scope` se terminan de encender en D1, una por una: `update copy_state set v='all' where area='barra' and k='scope'`. Regresan con `v='off'`.

## 6. Ensayo local

```
node scripts/cambio/noche.mjs --areas=catalogo,resenas
node scripts/cambio/noche.mjs --con=copias --areas=<las encendidas y las de esa noche>
```

Una copia de la base local regresa a lo que producción tiene, con D1 en todas sus migraciones. Se hace la primera copia, se compara, se lee con todas las cuentas y sin sesión con las copias apagadas y encendidas, se cambia un dato y se regresa. Se borra todo al terminar; unos dos minutos.

Resultado del 2026-12-30, con 82 cuentas y 1 102 negocios; 5 067 lecturas de cada cuenta, ajenas y sin sesión en cada ensayo:

| Noches | Tablas y filas comparadas | Diferencias | Pedidos a Supabase, antes y después |
|---|---|---|---|
| 1 | 14 y 1 751 | 0 | 8 958 y 8 418 |
| 1 y 2, con `negocio` | 28 y 3 018, más 9 919 lecturas de página | 0 | 8 958 y 8 418 (esas rutas no las leen; las páginas, sí) |
| 1 a 4, con `anuncios` | 43 y 3 573, más 11 050 | 0 | 8 958 y 7 923 |
| 1 a 5 | 72 y 3 828, más 11 022 | 0 | 8 958 y 7 430 |
| 1 a 9, sin la 6 | 94 y 4 436, más 11 022 | 0 | 8 958 y 8 553 |

La reseña de un negocio sin sesión pasa de 1 pedido a 0. `--break=copia` pone una fila distinta y el ensayo se detiene ahí. No se leyó con la sesión en D1 (noche 6): el ensayo no usa sesiones de verdad; solo se comprobó que se copia. Las noches 10 a 14 no se ensayaron aquí; la parte SQL de cada una, sí (`produccion-por-partes.md`).

**Sin comprobar:** la base y la D1 de producción; no se consultaron, así que las cantidades y el estado de `visit_state` se ven en el paso 1. Los tiempos alojados, el comando `publicar` lanzado a mano (el mismo flujo corre solo con cada cambio en `main`) y las pantallas en un teléfono.

## 7. Lo que falta para apagar Supabase

Con las quince noches hechas, **Supabase todavía no se puede apagar**: seguiría siendo la que decide.

| # | Falta | Tamaño | Depende de |
|---|---|---|---|
| 1 | Las quince noches de arriba | S cada una; unas cuatro semanas de calendario | aprobar cada noche |
| 2 | **Cuentas:** conectadas en el código y apagadas. Falta crear la base de test, encender, y probar en web y en los dos teléfonos: clave, Google, Apple, código por correo, segundo factor, recuperar y eliminar | L | pasos de Isaac en los paneles (`cuentas-d1.md`, sección 12) |
| 3 | **Mi negocio.** Decidido el 2026-12-27: objetos de Cloudflare, sin otro Postgres, y solo la parte sencilla (clientes, cotizaciones, citas, trabajos y cobros); lo demás queda guardado y apagado. Construido lo principal y apagado; de las 136 rutas sin conectar hay que separar las que pertenecen a esa parte. El pase de un negocio nunca corrió contra una base alojada | L | — |
| 4 | **Datos de contacto** en su base cifrada: solo en test. Abrir un caso y escribir en él: construido y apagado (`soporte-primero-d1.md`), y las reseñas sin cuenta (`resenas-sin-cuenta-primero-d1.md`). Falta publicar desde ahí solicitudes, empleos y promociones | M | — |
| 5 | Crear o corregir un negocio, los reclamos que revisa el equipo, y las reservas: construidos y apagados (`negocio-primero-d1.md`, `reservas-primero-d1.md`). Los reclamos con código, los de una marca, la lista de espera y los anuncios propios (`anuncios-d1.md`, sección 1) se escriben solo en Supabase | L | 4 |
| 6 | Panel del equipo, permisos y consentimientos, que hoy decide la base | M | 2 y 4 |
| 7 | Cola y cupo de correos, y los avisos que nacen en SQL: van con las cuentas y con lo que los causa. Hecho y apagado lo que se podía antes: un correo no se pierde si Supabase no contesta (`correo-do.md`, secciones 8 y 9) | M | 2 y 4 |
| 8 | Que D1 mande sola, sin que Supabase confirme cada cambio | M | 2 a 7 |
| 9 | Archivos en R2: el código está; falta encender y copiar (noche 10) | S | — |
| 10 | Restaurar un respaldo de verdad, con archivos, y repetir el ensayo del cambio con tamaños alojados | S | 8 |
| 11 | La noche del cambio, y 14 días con Supabase de respaldo | S | todo lo anterior, y la fecha |

Lo más largo es 2, 3 y 5. Las noches 1 a 14 bajan la carga de Supabase, pero no acortan esos tres: conviene avanzarlos en paralelo.
