# D1 guarda primero: el caso de favoritos y el patrón

Fecha: 2026-12-25. **Apagado por defecto.** La 0024 y la 836 están aplicadas en test, donde favoritos ya guarda primero en D1. Primer caso del punto 3 de `lo-que-queda-en-supabase.md`: con `FAVORITES_D1_WRITE=1`, lo que una persona guarda o quita se confirma en D1 y después se repite en Supabase, que queda de respaldo. La lectura es la de `favoritos-d1.md`.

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
| 6 | Solicitudes, propuestas, empleos, postulaciones, promociones | L | permisos entre dos personas, cupos, moderación y avisos por trigger |
| 7 | Reseñas y directorio (dueños, reclamos, reservas, colas del panel) | L | la mayor parte de las reglas está en funciones SQL |
| 8 | Mensajes directos | L | envío que ocurre una sola vez, bloqueos, archivos, tiempo real |
| 9 | Perfiles, con las cuentas | L | rol, cierre de cuenta y datos privados en la misma fila; Pro la lee |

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
- **Cuándo cambiarlo:** antes de mudar eventos de uso, avisos o mensajes, o si se acercan 50 escrituras por segundo sostenidas. El camino es un candado por área, cambiando a la vez la copia y los envíos en una SQL nueva, y enviar en grupo.
