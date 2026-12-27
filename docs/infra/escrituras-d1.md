# D1 guarda primero: el caso de favoritos y el patrón

Fecha: 2026-12-25. **Apagado por defecto.** La 0024 y la 836 están aplicadas en test, donde favoritos ya guarda primero en D1. Primer caso de las escrituras de `lo-que-queda-en-supabase.md`: con `FAVORITES_D1_WRITE=1`, lo que una persona guarda o quita se confirma en D1 y después se repite en Supabase, que queda de respaldo. La lectura es la de `favoritos-d1.md`.

## 1. Quién escribe y lee estas dos tablas

`saved_items` y `saved_professionals`, buscado en todo el repositorio.

| Quién | Qué hace | Con D1 primero |
|---|---|---|
| `/api/saved` (botones, Favoritos, Mi panel; la app móvil abre el mismo sitio) | lee, guarda, quita | D1. `src/lib/saved/escritura.ts` |
| Asistente, "guardar en favoritos" (`flujos/cuenta/servidor.ts`) | lee si ya está; guarda, quita | pasa por `/api/saved`; pregunta a D1 |
| Armazón de cada página con sesión | lee las claves | D1 |
| Eliminar la cuenta (`finalize_account_deletion`, 166, y las cascadas) | borra lo suyo, y lo que otros guardaron de sus empleos, promociones y perfil | Supabase borra y la copia lo trae; además `olvidarGuardados` lo quita de D1 y de la cola, antes y después |
| Borrar un perfil profesional (cascada) | borra a quienes lo guardaron | Supabase, y la copia lo trae |
| Auditoría (trigger de la 101, solo profesionales) | anota quién | igual: la 836 conserva a la persona como autora |
| Copia de producción a test, cuentas de prueba, limpiezas y pruebas e2e (`scripts/`, `tests/e2e`) | escriben directo en Supabase | llega a D1 en el minuto siguiente. **Apagar la variable antes de recargar test** |
| Panel, app móvil, navegador directo a Supabase, funciones programadas | nada | — |
| Combinar cuentas, exportar los datos de una cuenta | no se encontró código que lo haga | — |

El permiso de la base para que una persona escriba lo suyo directamente sigue ahí: hace falta con la variable apagada. Solo alcanza sus propias filas, y D1 lo recibe por la copia.

## 2. Qué regla pone la base y dónde queda

| Regla | Hoy, en Supabase | Con D1 primero |
|---|---|---|
| Cada quien lo suyo | RLS | el dueño sale de la sesión, nunca del pedido; toda consulta lo lleva |
| Cuenta cerrada o ya eliminada | la ruta (con la copia encendida) y la llave foránea | `cuentaNoPuedeEscribir`, en vivo: 401 |
| Segundo factor | 247 y 253, antes de cada consulta | `cuentaNoPuedeEscribir`: el mismo 403 |
| Sin repetidos | índice único | índice único en D1 (0024) |
| Tipo de lo guardado, identificadores | `check` y tipos | la ruta, como antes |
| El profesional existe | llave foránea: 400 | se pregunta antes: 400. Si desaparece después, Supabase lo rechaza al repetirlo y sale de D1 |
| Un profesional ya guardado no se cambia | sin permiso de modificar | `do nothing` |
| Texto que la base no acepta (carácter nulo, medio emoji) | error de `jsonb`: 400 | se revisa antes: 400 |
| Topes: 120 cambios por minuto, 50 por pedido, 512 KB | la ruta | igual. No hay tope de favoritos por persona, ni antes ni ahora |

## 3. Cómo funciona

1. **Guardar.** Una transacción de D1 deja la fila y anota su llave en `pending_writes`. La nota no lleva la tarjeta: al enviarla se lee cómo está la fila en ese momento, o que ya no está. Diez toques seguidos son una nota, y gana el último.
2. **Contestar.** En cuanto D1 confirma. Si D1 no confirma, 503 y no se escribe en ningún otro lado; el botón se queda como estaba.
3. **Repetir en Supabase.** Enseguida, después de contestar, con `favorites_apply` (836): deja la fila como en D1 y contesta cómo quedó. Solo entonces se borra la nota. Si falla, el cron de cada minuto insiste, con esperas de 40 s a 21 min, sin rendirse. Después de una hora lo avisa en los registros.
4. **Un envío a la vez por llave**, y con hora límite: lo que llega tarde a Supabase se rechaza. Así un envío lento no cae sobre uno más nuevo.
   Un "no" de una regla sin código propio (P0001) cuenta como rechazo desde la 904: sale de la cola en vez de reintentarse sin fin. Una falla de otro tipo se sigue reintentando.
5. **La copia de Supabase a D1 sigue**, porque ahí se borran cuentas y perfiles. No toca una llave que tiene nota, y nunca escribe notas: no hay ciclo. La 836 borra el aviso que ella misma causa, así que tampoco vuelve al minuto siguiente.
6. **Quién manda** está en D1 (`copy_state`, `leads`), no en la variable: cada escritura lo mira en su misma transacción, y por eso dos versiones del sitio abiertas a la vez no se contradicen. Solo lo cambia el cron. A `1`: variable encendida, copia completa y de hace menos de 3 minutos, y la 836 aplicada. A `0`: variable apagada y cola vacía. Mientras es `1`, la edad de la copia no importa.

**Límite que hay que saber:** la sesión y la cuenta se comprueban en Supabase. Si Supabase no contesta nada, nadie puede guardar (401 o 503), igual que hoy. La cola cubre lo que falla después de esa revisión. Esto cambia solo cuando se muden las cuentas (paso 9).

**Con D1 caída**, las listas las contesta Supabase: puede faltar lo que todavía estaba en la cola. **Nadie guarda en ningún lado** (503) en un área que guarda primero en D1, tampoco un voto ni la respuesta a un contacto: no se sabe si esa persona tiene en la cola un cambio anterior, y ese llegaría después y le ganaría al último. Lo mismo mientras se regresa, con la variable en `0`. Con la variable sin crear no hay cola, y guarda Supabase como siempre. Una reseña no espera: un contacto ya reseñado no se vuelve a abrir.

## 4. Encender, en test

1. Favoritos ya se lee de D1 y `compare.mjs` da `0 differences`.
2. **Primero desplegar este código**, apagado. Después aplicar la 0024 en D1 (`contratacr-datos-test`) y la 836 en Supabase. Con el código anterior, la 0024 podría detener la copia de esta área.
3. `FAVORITES_D1_WRITE=1` en el ambiente de GitHub y desplegar. Exige `_SYNC` y `_READ`; sin ellas no hace nada.
4. En uno o dos minutos, `leads` debe ser `1`:

```
npx wrangler d1 execute contratacr-datos-test --remote -c cloudflare/d1/datos/wrangler.jsonc --command "select k,v from copy_state where area='favoritos'; select count(*) n,min(at) oldest,max(tries) tries from pending_writes"
node scripts/data-d1/compare.mjs --project=<ref> --areas=favoritos
```

La comparación mira los dos sentidos: `missing` está solo en Supabase, `extra` solo en D1, `waiting` está en la cola y no es diferencia.

## 5. Regresar

| | Cómo | Qué pasa con la cola |
|---|---|---|
| Normal | `FAVORITES_D1_WRITE=0` y desplegar; **en `0`, no borrarla**: así, si D1 cae, nadie guarda por encima de la cola. **Dejar `_SYNC` y `_READ` en `1`** hasta que `pending_writes` esté vacía; después ya se puede borrar | Se sigue enviando. Mientras quede algo, D1 contesta las lecturas. Quien vuelva a tocar un botón envía primero lo suyo |
| De inmediato | en D1: `update copy_state set v='apagada' where area='favoritos' and k='schema'` | Se sigue enviando en el minuto siguiente. Hasta entonces lo pendiente no se ve, pero no se pierde |
| Quitar la 836 | con la variable apagada y la cola en 0, su reversa, antes que la de la 831 | Con algo en la cola, no: ya no tendría cómo llegar |

Para volver a encender después del cambio inmediato: `v='1'`; D1 manda otra vez cuando la copia vuelva a estar al día. La cola se envía aunque estén apagadas las tres variables. **No borrar `pending_writes` a mano.**

En los 20 segundos siguientes a un envío fallido, y ya apagada, tocar otra vez algo pendiente puede contestar 503: es preferible a adelantarse al envío.

## 6. Medido en local

`compare.mjs --bench`: D1 de workerd y Postgres en memoria, 1 200 guardados y 600 profesionales. Son instrucciones y filas, no tiempos de red. No incluye la revisión de la sesión y la cuenta, igual en los dos modos.

| Acción | Con copia (hoy en test): D1 | Supabase | D1 primero: D1 | Supabase |
|---|---|---|---|---|
| Guardar | 7 instrucciones, 25 filas leídas, 6 escritas | 2 llamadas | 9, 61 y 10 | 1 |
| Guardar otra vez | 7, 27 y 6 | 2 | 9, 61 y 8 | 1 |
| Quitar | 7, 24 y 5 | 2 | 9, 55 y 6 | 1 |
| Guardar un profesional | 9, 29 y 7 | 2 | 9, 63 y 10 | 2 |
| Quitar un profesional | 9, 28 y 6 | 2 | 9, 55 y 6 | 1 |
| Guardar, Supabase sin contestar | — | falla | 6, 49 y 7 | 1, y queda en la cola |

- Hoy la persona espera sus dos llamadas a Supabase, y el minuto siguiente trae otra para confirmar el aviso. Con D1 primero espera una transacción de D1; la llamada a Supabase va después de contestar.
- Una fila escrita cuenta también sus índices. D1 trabaja más por acción: es el precio de la cola, y se quita cuando Supabase deje de ser respaldo.
- La cola cuesta una pregunta a D1 por minuto, 3 filas leídas, esté encendida o no.

## 7. Patrón para otra área

1. Inventario como el de la sección 1. Si una función SQL o un trigger hace algo más que guardar (avisar, contar, cobrar un cupo, moderar), eso se muda antes: la cola repite filas, no efectos.
2. `write` en `areas.ts` y su línea en `LED` (`tables.ts`): función de Supabase, tablas y lo que hace única cada fila, con el dueño primero. `keys` si la llave en Supabase no es `id`; `shared` si Supabase también escribe ahí: entonces D1 decide solo con la copia completa y de menos de 10 minutos.
3. Migración de D1: índice único y `leads` en `0`. `pending_writes` ya existe.
4. Una función `apply_<tabla>` que deja **una fila** como está en D1 y devuelve su llave. Lo común (candado, hora límite, rechazo por fila, aviso propio, filas que resultaron) lo hace `area_apply` (837) para todas las áreas; favoritos sigue con la suya (836).
5. Las escrituras por `writeLed`, con cada regla de la base comprobada antes. Agregar el área a `src/lib/account-deletion/olvidar.ts`.
6. Las lecturas que deciden una escritura también pasan a D1.
7. Las pruebas de `tests/direct-chat/contactos-primero-d1.test.mjs` y `votos-primero-d1.test.mjs`, con lo compartido en `_d1-primero.mjs`.

**Regla que salió de los dos casos siguientes:** D1 atiende solo lo que está claramente permitido. Un rechazo, un tope, una fila que no se conoce o una copia vieja van a la función de Supabase de siempre, que decide y contesta su mismo error. Y vuelve a decidir cuando recibe lo que D1 guardó.

**No sirve tal cual** para sumas (contadores), cupos, estados que solo avanzan ni lo que escriben dos personas a la vez: ahí "gana el último" pierde datos. Necesitan una condición dentro de la transacción de D1 (la revisión que se leyó) y anotar la operación, no solo la llave. Para lo que escribe una sola persona con revisión, topes o acciones que no se repiten ya existe esa forma: `Act` en `first.ts` y `first_actions` (0027), con las listas como ejemplo.

## 8. Lo que falta, por área

S = una sesión de trabajo, M = varias, L = semanas con revisión. Leído en el código, sin haber empezado ninguna; favoritos, la más simple, tomó una sesión y todavía no se ha probado en un ambiente real.

| Orden | Área | Tamaño | Por qué |
|---|---|---|---|
| 1 | Contactos por confirmar; votos y reacciones | Hechas, apagadas | `seguimientos-d1.md`, sección 6, y `votos-d1.md`, sección 5. Contestar un contacto sigue en Supabase, por sus efectos |
| 2 | Listas de negocios | Hecha, apagada | `guardados-d1.md`, sección 7. Las compartidas y los anuncios guardados siguen en Supabase |
| 3 | Eventos de uso | M | solo se agregan, pero son muchos: conviene enviarlos en grupo, sin nota por fila. Antes hay que medir el volumen |
| 4 | Cotizaciones | M | dos partes escriben, con numeración, y comparte tablas con Pro |
| — | Soporte | con el 8 | revisado: no es seguro con este patrón. `cuenta-d1.md`, sección 8 |
| 5 | Avisos y sus colas de correo y teléfono | L | los crean funciones y triggers de casi todas las áreas; van junto con ellas |
| 6 | Solicitudes, propuestas, empleos, postulaciones, promociones | L | permisos entre dos personas, cupos, moderación y avisos por trigger. **Revisado: después de las cuentas.** Hechas y apagadas: enviar una propuesta (de 6 a 2) y elegirla (de 8 a 3), `solicitudes-d1.md`, sección 12, y postularse (de 12 a 9), `empleos-d1.md`, sección 11. Lo demás, `publicaciones-primero-d1.md` |
| 7 | Reseñas y directorio (dueños, reclamos, reservas, colas del panel) | L | la mayor parte de las reglas está en funciones SQL. Hecho y apagado: el menú de un negocio (`menu-primero-d1.md`) y sus ofertas, eventos, descripción, respuestas a reseñas, horario y servicios (`lo-del-dueno-primero-d1.md`) |
| 7a | Reseñas con cuenta, y votos y reacciones de negocios | Hechas, apagadas | `votos-d1.md`, sección 6. Sin cuenta siguen en Supabase. Las respuestas del dueño, en su propia cola: `lo-del-dueno-primero-d1.md`, sección 7 |
| 8 | Mensajes directos | L | envío que ocurre una sola vez, bloqueos, archivos, tiempo real |
| 9 | Perfiles, con las cuentas | L | rol, cierre de cuenta y datos privados en la misma fila; Pro la lee. **Es lo siguiente.** Cuentas: plan y ensayo local hechos, sin conectar (`cuentas-d1.md`); empieza por confirmar la sesión en D1 |

**En claro:** favoritos prueba el mecanismo, no adelanta el total. Las áreas 1 a 4 son la parte parecida (soporte salió de ahí); de la 5 a la 9 está casi todo el trabajo y casi todo el riesgo. No hay base para una fecha antes de ver esta funcionando en test unas semanas y de terminar una del grupo 6.

## 9. Sin comprobar

- Tiempos reales de D1 y de la cola; el tamaño final de los Workers; navegadores y teléfonos.
- Las pruebas e2e que miran Supabase justo después de guardar: con la variable encendida la fila llega un momento después, y habría que esperarla.
- El candado (sección 10) en el Postgres alojado.

## 10. El candado compartido, medido

La copia y los envíos usan un solo candado (`pg_advisory_xact_lock(8080001)`): sus llamadas pasan de una en una, sean del área que sean. Medido el 2026-12-25 con Postgres 17 local y pgbench: cada llamada lleva una escritura, con 0 fallos en todas las corridas. El disco confirma cada escritura (`fsync_writethrough`), que es lo que más tarda con el candado tomado.

| Prueba | Llamadas por segundo | Espera p50 / p95 |
|---|---|---|
| Un área sola: favoritos, contactos, votos | 467, 241, 397 | 3,0 / 4,1 · 4,0 / 4,9 · 1,3 / 5,5 ms |
| Tres áreas a la vez, 3 conexiones | 286 | 11 / 16 ms |
| Tres áreas, 30 conexiones | 320 | 90 / 125 ms |
| Tres áreas, 60 conexiones | 283 | 211 / 259 ms |
| Tres áreas y la copia de las 29, 30 conexiones | 348 | 85 / 110 ms |
| Lo mismo a un ritmo de 50 por segundo (*) | 47 | 10 / 18 ms |

(*) Con la Mac ocupada por otro trabajo. En ese estado, el máximo de tres áreas bajó a entre 53 y 129 por segundo, y la espera p95 con 60 conexiones llegó a 1,2 s.

- **Aguanta para las siguientes áreas pequeñas.** El total no crece al sumar áreas: se reparte. La persona no espera el candado cuando D1 guarda primero, porque el envío va después de contestar; sí lo espera la escritura con copia de hoy.
- **Límites:** quien no obtiene el candado en 3 s falla y el cron lo repite. Con el candado tomado, `area_apply` espera a lo sumo 0,5 s por una fila ocupada, para no detener a las demás.
- **Una cola de avisos larga** (una importación grande) hacía recorrer toda la tabla en cada envío: `area_apply` ya busca por área. Con 100 000 avisos, de 14 a 17 ms a 6 o 7 ms.
- **Cuándo cambiarlo:** ya está escrito, sin aplicar: el candado por área, abajo y en la sección 11 (843).

### Con un candado por área (843)

Medido el 2026-12-25 en la base local de Supabase (Postgres 15, con las migraciones hasta la 842), dos veces cada versión, alternadas. No se compara con la tabla de arriba: es otro Postgres. 0 fallos en todas.

| Prueba | Antes: por segundo, p95 | Con la 843 |
|---|---|---|
| Un área sola | 664 a 683, 1,7 ms | 671 a 738, 1,5 a 1,7 ms |
| Tres áreas, 3 conexiones | 698 a 738, 5 a 6 ms | 1 418 a 1 422, 3,7 ms |
| Tres áreas, 30 conexiones | 619 a 666, 58 a 67 ms | 2 152 a 2 297, 34 a 35 ms |
| Tres áreas, 60 conexiones | 587 a 642, 125 a 140 ms | 1 740 a 2 130, 73 a 139 ms |
| Las 29 a la vez, 30 conexiones | 596 a 653, 57 a 60 ms | 4 773 a 6 047, 10 a 15 ms |
| Tres áreas a 50 por segundo, mientras otra copia una importación de 20 000 filas | p95 303 a 307 ms, máximo 415 | p95 13 a 14 ms, máximo 18 |
| Lo mismo, con otra área ocupada 2 s | p95 1,6 s | p95 14 a 15 ms |

## 11. Diseño para las áreas grandes: eventos, avisos y mensajes

Diseño, 2026-12-25. Escrito, sin aplicar: el candado por área y la llave del envío. Límites de Cloudflare leídos ese día en su documentación (D1, Durable Objects, alarmas y Queues).

### En una línea

| Área | Dónde se guarda primero | Por qué |
|---|---|---|
| Eventos de uso | D1, en su propia base, en grupos | solo se agregan, cada uno con su identificador; ninguna persona los espera |
| Mensajes | Durable Object, uno por conversación | dos personas escriben y el orden importa |
| Avisos | D1, por persona: escrito y apagado (`avisos-primero-d1.md`) | una lista, un contador y una marca caben en una transacción; no hizo falta un objeto |
| Push | Durable Object, uno por persona (`push-do.md`) | un solo dueño de lo que se envía a su teléfono |
| Correos | **Supabase, por ahora** (`correo-do.md`); un solo Durable Object cuando salgan las cuentas | un cupo y una cola: tiene que haber un único lugar que reserve, y hoy ya lo hay |
| Listas, votos, contactos, favoritos | D1, como hoy | una persona escribe lo suyo |

D1 queda como índice para leer (bandeja, búsqueda, panel) de lo que guardan los objetos.

### Candado por área, en Supabase

**Escrito, sin aplicar:** `supabase/migrations/843_area_lock.sql`. El candado único ordenaba la copia y los envíos de todas las áreas. Su trabajo es que la hora de cada respuesta (`at`) siga el orden real, y eso solo hace falta **dentro de cada tabla**.

1. Cambia a la vez las cinco que lo toman: `area_sync_rows`, `area_sync_changes`, `area_sync_list`, `area_apply` y `favorites_apply`. Cambiar solo algunas rompe el orden. Respuestas, permisos y ajustes no cambian.
2. Cada llamada toma el candado viejo **compartido** y después el de su área, exclusivo (`area_sync_lock`). Una llamada que venía de la versión anterior todavía excluye a las nuevas.
3. El número es `area_sync_state.lock_no`, único. Un área nueva recibe el suyo sola.
4. **El área es la de la tabla, no la de quien pide.** Los votos escriben `review_reactions`, que copia `resenas`: `area_apply` toma los de todas sus tablas, en orden de número y antes de leer.
5. `area_sync_read` lee sin candado, para quien ya lo tiene. Así ninguna función lo pide dos veces, y al regresar no quedan dos llamadas esperándose.

**Aplicar.** No necesita despliegue. Va después de la 842. Agrega una columna a `area_sync_state`, que leen los disparadores de cada tabla copiada: si está ocupada, suelta a los 0,3 s y vuelve a intentar hasta 40 veces, para no detener a nadie. Si termina en "lock timeout" no aplicó nada: repetirla.

**Regresar.** `docs/infra/rollback/843_area_lock.sql`, en cualquier momento y sin despliegue. Va **antes** que la reversa de la 837, la 836, la 809 o la 808. Deja la columna y las dos funciones de apoyo, que ya nadie usa: las llamadas en curso las necesitan.

**Migraciones nuevas.** No tomar `8080001` a mano: llamar a `area_sync_lock` con las áreas de las tablas (lo revisa `candado-por-area.test.mjs`).

| Probado, con conexiones de verdad | Resultado |
|---|---|
| Orden dentro de cada tabla: escribir, leer, copiar y enviar las mismas filas, 24 conexiones | 0 respuestas fuera de orden. La misma prueba sin candado encuentra 2 176 |
| Votos y reseñas sobre la misma tabla | 0. Con el candado de quien pide, en vez del de la tabla, 833 |
| Envíos con dos a cuatro tablas en distinto orden, 16 conexiones | 0 trabados. Sin orden fijo se traban |
| Aplicar y regresar varias veces seguidas con llamadas en curso | 0 errores y 0 fuera de orden |
| Primera vez, a 50 por segundo y con 6 conexiones sin pausa | 0,1 s y de 0,2 a 0,5 s |
| Primera vez, con 24 conexiones sin pausa | se rindió a los 20 s, sin aplicar nada y sin que fallara ninguna llamada |

**Sin comprobar:** el Postgres alojado; si la misma fila la tocan dos áreas a la vez, ahora pueden esperarse (hasta 0,5 s, y el cron repite).

Eventos no debe usar este candado: ver abajo.

### Eventos de uso

**Escrito y apagado, de otra forma** (`eventos-en-grupo.md`): una cola pequeña en D1 en vez de mudar las tablas. Cuesta un tercio por interacción y las lecturas no cambian. Lo de abajo es la propuesta original.

- **Qué cambia:** `interaction_events` y `app_journey_events` se guardan en D1 y **no llevan una nota por fila**. La fila es la cola: tiene un número que crece, y una sola marca (`enviado_hasta`) dice hasta dónde llegó Supabase.
- **Envío:** el cron manda grupos de 200 a 500 con `insert ... on conflict (id) do nothing`, fuera de `area_apply` y sin candado. La marca avanza cuando Supabase contesta. Repetir un grupo no duplica.
- **La copia de Supabase a D1 se apaga** para esas tablas, después de traer el historial: si no, cada evento volvería.
- **Reglas que pasan antes al servidor:** no contar lo propio (246, disparador), y el identificador del evento creado una sola vez por visita (hoy `interaction_events` lo pone la base: repetir el pedido cuenta doble).
- **Contar:** las cifras salen de las filas o de un resumen por día que se calcula, nunca de sumar uno al recibir.
- **Quién lee para decidir:** el correo de seguimiento, el aviso de promoción y `get_account_activity` leen eventos en Supabase. Con el envío en grupo ven lo de hace un minuto o dos: alcanza para los dos primeros; Estadísticas ya se lee de D1.
- **No entra** `growth_conversion_events`: tiene estados y reserva de envío a Meta. Va con las colas.
- **Base aparte** (`contratacr-eventos`): una D1 atiende una consulta a la vez y admite 10 GB. Los eventos no deben frenar los favoritos. Conviene decidir también cuánto tiempo se guardan.
- **Antes de empezar, medir** cuántos eventos entran por segundo en la hora más cargada y cuánto pesa la tabla.

### Colas de envío: qué puede ser único y qué no

Un correo o un push no se puede deshacer, y ningún sistema garantiza "exactamente una vez" con un tercero. Cloudflare entrega "al menos una vez" tanto en Queues como en las alarmas. Lo que se puede cumplir es: **no se pierde, y ante la duda no se repite solo**.

1. **El efecto nace con el hecho.** La nota "avisar a tal persona" se guarda en la misma transacción que el mensaje o el cambio, con una llave que sale del hecho (`mensaje:<id>:push:<persona>`), nunca de la hora. Una llave repetida no entra.
2. **Un solo dueño reserva.** Cola y cupo viven en el mismo objeto; nadie más puede tomarlos. Con dos lugares capaces de reservar sale doble: por eso la cola de correo no se escribe en los dos lados (`actividad-d1.md`).
3. **Estados que solo avanzan:** `pendiente`, `enviando`, `enviado`, `fallido` o `dudoso`. Se anota `enviando` antes de llamar al proveedor. Si no se sabe qué contestó, queda en `dudoso`, y se concilia con su confirmación (Brevo ya avisa de cada correo). No se reenvía solo.
4. **Volver a mirar antes de enviar:** cuenta activa, avisos permitidos, mensaje no eliminado, conversación no leída todavía. Hoy lo hace la base al sacar de la cola.
5. **Lo que llega tarde caduca.** Un push de hace horas no se manda (201).
6. **Un aviso por conversación** (806): la fila es una por persona y conversación; se actualiza. El push no: cada mensaje lleva el suyo.

**Orden de la mudanza.** Las colas no pueden ir después que los mensajes ni antes que todo lo que las llena. **La puerta única está hecha** (`puerta-de-avisos.md`): los avisos del servidor pasan por `avisar()`, con llave, y todavía escriben en Supabase. Quedan 11 funciones de SQL que avisan solas; llegan al objeto por la copia de cada minuto.

**El push ya está escrito y apagado, sin migración** (`push-do.md`): en vez de un dueño por persona, cambia de dueño cada fila. Resuelve los puntos 1 a 6, 8 y 9 para el push; los teléfonos se quedan en Supabase. Los correos (7) se quedan en Supabase por decisión: `correo-do.md`.

**Lo que faltaba para el paso 5:**

1. **Un solo dueño del push por persona.** Hoy la cola la llena el disparador de la 167 con cada fila. Para quien ya esté en el objeto, ese disparador no debe encolar: si los dos lo hacen, sale doble. Hace falta una migración que mire `leads`.
2. **Llave del push de los mensajes.** La fila es una por conversación y se actualiza: su `id` no sirve de llave del push. Tiene que ser la del mensaje. En los demás avisos, también los de SQL, sirve el `id` de la fila.
3. **Lo que nace en SQL espera la copia,** hasta un minuto. Para mensajes es mucho: la ruta debe avisar al objeto al responder (`empujarGuardado()` ya es ese punto), y la copia solo recoge lo que se perdió.
4. **Mudar con la persona** sus teléfonos registrados y lo pendiente, y conservar lo que hoy hace la cola: idioma de cada teléfono, no enviar un chat ya leído, descartar lo de más de 6 horas, 5 intentos, dar de baja el teléfono que ya no existe y revisar que un administrador lo siga siendo.
5. **Estado `dudoso`.** Hoy, si el proveedor no contesta, se reintenta y puede sonar dos veces.
6. **Revisar la cuenta al enviar.** La cola de hoy solo lo hace con administradores.
7. **Correos:** ya entran con llave a `email_deliveries`. La que salía de la hora, la del caso cerrado a mano, ya sale del caso y su última respuesta. **No se mudan solos:** son como mucho 300 al día y la reserva depende de 8 tablas que siguen en Supabase (`correo-do.md`). La cola y el cupo se mudan juntos, la noche del cambio (`actividad-d1.md`).
8. **Cuenta eliminada:** borrar el objeto de la persona, con su lista en D1.
9. **Regresar por persona:** vaciar lo pendiente del objeto y devolverle la cola a Supabase, con prueba de que nada sale dos veces.

### Mensajes: el orden entre dos personas

**Primera etapa escrita y apagada** (`mensajes-do.md`): el objeto numera y compara, y Supabase sigue mandando. El modo que manda no conviene todavía: no quita pedidos mientras cuentas y avisos sigan en Supabase. Lo de abajo es el diseño completo.

- **Un objeto por conversación.** Atiende un pedido a la vez, así que pone un **número seguido** (`n`) a cada mensaje. Ese número es el orden; la hora solo se muestra. Dos mensajes en el mismo instante quedan igual para los dos.
- **Llave del envío**, creada en el teléfono o navegador antes de mandar y guardada con el mensaje: si se corta la red y reintenta, recibe el mismo mensaje. **Escrita en Supabase, sin aplicar** (840, `envio-una-vez.md`): sirve sin mudar nada, y es la misma que usará el objeto.
- **Leído y recibido son "hasta el número n"**, por persona, y solo suben. Así un "leído" viejo que llega tarde no borra uno nuevo, y no hay que tocar cada mensaje. Los no leídos se cuentan: mensajes de la otra persona después de mi número. No hay contador que se descuadre.
- **Editar, eliminar para todos, ocultar para mí:** cambios con su propio número, sobre el mismo mensaje. Eliminado gana siempre a editado.
- **Permiso en cada envío:** los dos participantes salen de la conversación, nunca del pedido. Bloqueo, cuenta cerrada y conversación eliminada se guardan en el objeto, y quien los cambia espera su respuesta. Si el objeto no puede confirmarlos, no envía.
- **Qué guarda:** los mensajes y los dos números, en su SQLite (hasta 10 GB por objeto). Los archivos siguen en R2, con el permiso preguntado al objeto.
- **Hacia afuera:** en la misma transacción anota tres cosas pendientes: la fila para D1 (bandeja y panel), la copia de respaldo a Supabase y el aviso a la otra persona. Una alarma las manda en orden de `n` y borra la nota al recibir respuesta. Hay una sola alarma por objeto y se rinde a los 6 reintentos: tiene que volver a programarse sola antes de terminar.
- **Respaldo en Supabase:** ahí el disparador de la 806 crearía otra vez el aviso y el push. La función que recibe la copia tiene que guardar **sin efectos**, marcándolo en su transacción, y con prueba de que ninguno sale.
- **Tiempo real:** ya existe un objeto por persona que lleva señales (`tiempo-real-do.md`). El de la conversación lo llama; no se abre otra conexión.

### Qué hace mejor cada uno

| | D1 | Durable Objects |
|---|---|---|
| Orden entre dos personas | no: hay que inventar una revisión y reintentar | sí: un solo lugar atiende en orden |
| Carga | una consulta a la vez **para toda la base** | una a la vez **por conversación o persona**; unas 1 000 por segundo cada uno |
| Hacer algo después, sin cron | no | alarma propia, al menos una vez |
| Guardar y avisar en vivo | en dos pasos | en el mismo lugar |
| Preguntar sobre muchos a la vez (bandeja, búsqueda, panel, reportes) | sí | no: solo conoce lo suyo |
| Comparar con Supabase, respaldar, revisar a mano | directo, con las herramientas de hoy | hay que escribirlo |
| Borrar una cuenta | una consulta | hay que saber todos sus objetos: la lista vive en D1 |
| Si falla | caen todas las áreas de esa base | cae esa conversación |

**Regla:** si dos partes escriben lo mismo, o hay algo que se envía una sola vez, Durable Object. Si una persona escribe lo suyo, o hay que buscar entre muchos, D1.

### Orden propuesto

| Paso | Qué | Tamaño | Sirve aunque no se mude nada |
|---|---|---|---|
| 1 | Llave del envío en mensajes (840) y en soporte (844): hecha, por aplicar (`envio-una-vez.md`) | S | sí: evita duplicados hoy |
| 2 | Candado por área: hecho, por aplicar (843) | S | sí: las copias dejan de esperarse |
| 3 | Eventos, en su base y en grupos | M | sí: es lo que más filas agrega |
| 4 | Puerta única de avisos en el servidor: hecha, por publicar (`puerta-de-avisos.md`). Los de SQL, inventariados | L | sí: un aviso repetido entra una vez |
| 4b | Avisos primero en D1, por persona: escrito y apagado (`avisos-primero-d1.md`) | M | — |
| 5 | Colas en objetos. Push: escrito y apagado (`push-do.md`). Correo: se queda en Supabase hasta que salgan las cuentas (`correo-do.md`) | M | — |
| 6 | Mensajes, y soporte con ellos. Mensajes en sombra: escrito y apagado (`mensajes-do.md`) | L | sí: encuentra envíos que no pasan por la puerta única |

Los pasos 5 y 6 se encienden **por conversación o por persona**, no de golpe: cada una tiene un solo dueño a la vez, anotado en D1 como `leads`. Regresar es dejar de aceptar en el objeto, vaciar sus pendientes y devolver el dueño a Supabase.

### Qué hay que decidir y qué no se sabe

- Cuánto historial de eventos se guarda, y si los mensajes viejos se quedan en el objeto o pasan a D1.
- El volumen real de eventos, avisos y mensajes, y su hora más cargada: no se consultó.
- El costo de los objetos despiertos (`tiempo-real-do.md`, sección 6) y el tiempo de abrir una conversación fría.
- Si el proveedor de correo y el de push rechazan una llave repetida: no se comprobó, y el diseño no depende de eso.

## 12. Cuando Supabase rechaza algo que ya se había confirmado

La persona ya vio "guardado". Si Supabase no lo recibe después, la fila sale de D1 y ella recibe un aviso en la aplicación, una sola vez: qué fue, y un enlace para volver a hacerlo. No dice el motivo ni manda correo. El código es `src/lib/notifications/no-se-guardo.ts`; usa tipos de aviso que ya existen, porque la base solo acepta los de su lista. 

| Qué se había confirmado | Quién recibe el aviso | Cuándo no se avisa |
|---|---|---|
| Reseña | quien la escribió | ya está como la escribió, o escribió otra después |
| Cerrar una solicitud; cerrar o pausar un empleo | quien publicó | cambió de estado, la borró o la volvió a publicar |
| Enviar una propuesta, o cambiarla (el aviso dice que el cliente sigue viendo la anterior) | quien la envió | envió otra después y llegó |
| Elegir una propuesta | el cliente | la solicitud ya no está abierta, o la volvió a publicar |
| Corregir una solicitud | el cliente | ya dice lo que escribió, la guardó otra vez o la borró |
| Postularse a un empleo | quien se postuló | tiene otra postulación en ese empleo |
| "Me sirvió" y reacciones | quien marcó, un aviso por reseña | lo marcó otra vez y llegó |
| Un cambio en una lista de negocios | su dueño, un aviso por lista | lo hizo otra vez y llegó |

Antes de avisar se pregunta en Supabase cómo quedó, no en la copia: puede estar apagada o atrasada, y lo que la persona hizo otra vez después de apagar los interruptores está solo ahí. Si no contesta, se intenta después. A una cuenta que ya no existe no se le avisa, y nadie más se entera. Archivar y guardar un favorito no avisan. Repetir un cambio de lista rechazado no contesta que sí: se revisa como nuevo, también sin la 0045. Lo que escribe el negocio se avisa en su propia pantalla, no aquí: `lo-del-dueno-primero-d1.md`, sección 6.

**Los votos** no dejaban nota, y anotar cada uno costaría una escritura más. Se anotan solo los rechazados (`refused_votes`, D1 0045), en el momento del rechazo: uno que llega no cuesta nada. Los de las listas van en la misma tabla (`kind` `list`). Sin la 0045 todo sigue igual y no se avisa. La tarea del minuto hace una pregunta corta más a D1, y ninguna a Supabase si no hay rechazados.
