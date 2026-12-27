# Mensajes directos en Durable Objects, en sombra

Fecha: 2026-12-25; la lectura (sección 11), 2026-12-26. Primera etapa del paso 6 de `escrituras-d1.md`, sección 11. **Apagado por defecto** (`MENSAJES_DO`) y, encendido, **por conversación**. Sin SQL en Supabase; una migración de D1 (`0029`). Que el objeto guarde primero un mensaje de texto: sección 12; las fotos, la voz y los cambios: sección 13. Aparte y también apagado.

## 1. Qué hace y qué no

Supabase sigue guardando, ordenando y contestando. Hay un objeto por conversación que recibe el mismo envío **al mismo tiempo**, le pone su número y anota la llave. Cuando Supabase contesta, se le cuenta qué quedó guardado y dice si es distinto. **En sombra nadie lee mensajes del objeto y nadie lo espera** (leer de él es aparte: sección 11). Si falla o tarda, el mensaje sale igual.

## 2. Por qué no se hizo el modo que manda

Contado en local, con las rutas de verdad y las lecturas de D1 encendidas:

| Pedidos a Supabase | Hoy | Si mandara el objeto, con lo demás igual |
|---|---|---|
| Mandar un mensaje | 6 | 5 o 6: cuenta activa, moderación y sesión siguen ahí, y el envío se cambia por su respaldo |
| Abrir una conversación | 9 o 10 | baja solo cuando también salgan "leído", los avisos y las cuentas |
| Ver la bandeja | 4 | igual: un objeto solo conoce su conversación |

- **No quita carga todavía.** El aviso, el push, los no leídos y el correo nacen en la misma transacción que guarda el mensaje en Supabase. Con el objeto al mando habría que mandarle todo igual, y agregar qué hacer si uno guarda y el otro no.
- **El orden de hoy ya es uno solo:** la función del envío toma la fila de la conversación, y las dos personas ven la misma hora.
- **Conviene cuando** cuentas y avisos ya se escriban en Cloudflare.

La sombra sí sirve desde ahora: no agrega ningún pedido a Supabase por mensaje, salvo uno la primera vez de cada conversación y uno al bloquear desde un perfil; mide lo que no se sabe (una conversación fría, el costo) y encuentra por dónde se escriben mensajes sin pasar por la puerta única. Ya encontró uno: la tarjeta de una postulación llama directo a la función. Quedó seguida.

## 3. Piezas

| Pieza | Archivo |
|---|---|
| Objeto `Conversacion`, en su propio Worker sin dirección pública | `cloudflare-worker-mensajes.js`, `wrangler.mensajes.jsonc` |
| Lo que se dicen el sitio y el objeto | `src/lib/direct-chat/objeto-reglas.ts` |
| Llamarlo y anotar diferencias | `src/lib/direct-chat/objeto.ts` |
| Qué conversaciones entran, cuentas del día y diferencias | D1, `0029_message_objects.sql` |
| Enlace al desplegar | `scripts/cloudflare/messages-binding.mjs` |

**En sombra el objeto guarda** quién, la llave, la hora, el identificador y una huella del contenido. **Nunca el texto, ni el nombre de un archivo.** Se borra a los 7 días. Los archivos y las notas de voz siguen donde están, con sus permisos de siempre.

## 4. Permisos

- Las rutas revisan primero, igual que hoy. El objeto **vuelve a revisar** en cada entrada: solo las dos personas de la conversación, que salen de la fila y no del pedido, y no se pueden cambiar después.
- Escribir y editar, solo con la conversación abierta. Editar y eliminar, solo quien lo escribió. Desbloquear, solo quien bloqueó. Eliminado gana a editado.
- Ninguna entrada de la sombra devuelve lo guardado. Soporte y administración no tienen entrada.
- Una cuenta cerrada la detiene la ruta, antes de llegar al objeto.
- **Cuenta eliminada:** se borran sus objetos y sus filas de D1, también con la variable apagada. Si no se puede, la eliminación se repite.

## 5. Diferencias

| `what` en `message_shadow` | Qué es |
|---|---|
| `dif_orden` | uno empezó cuando el otro ya había terminado, y quedaron al revés |
| `dif_contenido`, `dif_borrado`, `dif_oculto` | no coincide lo que dice, si está eliminado o si está oculto |
| `dif_perdido`, `dif_doble` | el objeto lo olvidó, o Supabase guardó dos con la misma llave |
| `dif_falta`, `dif_sobra` | Supabase tiene uno que el objeto no vio, o al revés |
| `dif_permiso`, `dif_estado` | uno aceptó y el otro no, o no coincide el bloqueo |
| `cruzado`, `misma_hora` | **no son fallos:** envíos a la vez, donde cualquier orden vale |
| `sin_llegar`, `en_duda`, `rescatado` | cortes: no llegó al objeto, no se supo si Supabase guardó, o se completó después |
| `fria`, `fria_ms`, `tibia`, `tibia_ms` | cuántas llamadas y cuánto sumaron: el promedio es una entre la otra |

Se compara al enviar y al abrir una conversación desde Supabase (los últimos 100 mensajes de la semana, y nada de hace menos de un minuto). Cada diferencia se dice una vez. `message_shadow_differences` dice en qué conversación y mensaje, y se borra a los 30 días.

## 6. Encender, primero en test

1. Aplicar la `0029` en la base D1 de test. Conviene que ya esté la 840: sin ella un reintento guarda dos veces, y saldrá `dif_doble`.
2. GitHub, *Settings* → *Environments* → `test`: `MENSAJES_DO=1`. Desplegar. Se crea `contratacr-mensajes-preview` (producción: `contratacr-mensajes`) y cada Worker dice `messages: … bound`. Todavía no pasa nada: el alcance empieza en `off`.
3. Una conversación, en la consola de D1:

```sql
insert into message_objects(conversation_id, mode) values('<id>', 'shadow') on conflict do update set mode = 'shadow';
update message_object_state set v = 'chosen' where k = 'scope';
```

4. Después, todas: `update message_object_state set v = 'all' where k = 'scope';`. Para dejar una fuera, `mode = 'off'`.
5. Mirar: `select * from message_shadow order by day desc, what;`

## 7. Regresar

- **De inmediato, sin desplegar:** `update message_object_state set v = 'off' where k = 'scope';`. Vale desde el siguiente mensaje. No hay nada que devolver: todo está en Supabase.
- Una sola: `update message_objects set mode = 'off' where conversation_id = '<id>';`.
- Al volver a encender, cada objeto empieza de cero: lo escrito en la pausa no cuenta como diferencia.
- Del todo: variable en `0` y desplegar.

## 8. Costo (precios leídos el 2026-12-25; filas medidas en local, tiempo calculado)

| | Pedidos al objeto | Filas escritas en el objeto | D1 |
|---|---|---|---|
| Mensaje | 2 | 6 | 1 lectura y unas 3 filas |
| Abrir una conversación | 1 | 0 | 1 lectura y 1 fila |
| Primera vez | 2 más | 9 | 1 fila |

Con 100 000 mensajes y 300 000 aperturas al mes: 500 000 pedidos, la mitad de lo incluido, que se comparte con los demás objetos. Si cada llamada dejara el objeto despierto 10 segundos (caso alto), unos 640 000 GB-s: 3 USD al mes sobre lo incluido. El volumen real no se consultó.

## 9. Pruebas

`tests/direct-chat/mensajes-do.test.mjs`: el objeto real en workerd, las rutas reales y las funciones reales sobre un Postgres en memoria. Envíos a la vez, misma llave, corte antes y después de cada llamada, objeto reiniciado, apagar y encender con envíos en curso, cada diferencia, bloqueos, archivos, cuenta eliminada y "otra cuenta no puede" en cada entrada del objeto y de las rutas.

## 10. Sin comprobar y sin hacer

- Cloudflare de verdad: desplegar, y cuánto tarda una conversación fría. Lo dirá `fria_ms`.
- El Postgres de las pruebas atiende un pedido a la vez: el cruce de dos conexiones se probó con horas puestas a mano.
- No se comparan las tarjetas, a cuál mensaje responde, "leído", "recibido" ni eliminar la conversación para uno.
- **Para pasar al modo que manda:** dos semanas con todas encendidas y las `dif_` en cero o explicadas, y cuentas y avisos escribiéndose en Cloudflare. Falta el guardado del texto, la copia de salida a D1 y a Supabase sin repetir avisos, y mudar cada conversación con su historial.

## 11. La conversación abierta se vuelve a leer desde su objeto

Fecha: 2026-12-26. **Apagado** (`MENSAJES_DO_READ`) y nada aplicado. Aparte de la sombra: se puede encender una sin la otra. Supabase sigue guardando primero. Usa el mismo objeto, con sus propias tablas, y la `0038` de D1.

### Qué quita

Una hora con una conversación abierta y nada nuevo (30 repasos), sin contar la lista, contada con la ruta real (`HILO_COUNT=1`):

| | Relectura corta | Desde el objeto |
|---|---|---|
| Cuentas todavía en Supabase | 150 | 75 |
| Con las sesiones en D1 (`sesion-en-d1.md`), calculado | 90 | 15 |
| Si hay fotos o archivos | 30 más | 30 más: si el equipo retuvo uno se pregunta siempre |

Quedan una lectura completa cada 10 minutos y la revisión de la cuenta. La lista de conversaciones no sale de aquí, porque un objeto solo conoce su conversación: `lista-mensajes-d1.md`.

### Cómo nunca da algo viejo

1. Al releer, el objeto da los mensajes si los tiene; si no, da un **sello**. Lo que Supabase contesta entra con ese sello.
2. **Antes** de escribir cualquier cambio se le avisa al objeto y se espera su respuesta. Desde ahí no da nada, cambia el sello, y lo leído antes ya no puede entrar.
3. Al terminar se le vuelve a avisar. Si ese aviso se pierde, espera un minuto y sigue: cuesta consultas, no exactitud.
4. Si el objeto no contesta el primer aviso, se anota en D1 (`read_round`, `read_hold`) y Supabase contesta un minuto. Lo que alcanza a varias conversaciones (bloquear desde un perfil, apagar las confirmaciones de lectura) va siempre por D1.
5. No contesta el objeto si hay algo por marcar como leído o recibido, si la conversación no está abierta, si la persona la eliminó, o si lo guardado tiene más de 10 minutos.

El aviso al momento a la otra persona no cambia: sale después de guardar. Cuando su pantalla vuelve a leer, el objeto ya soltó lo anterior.

### Permisos

| Regla | Cómo |
|---|---|
| Otra cuenta | La ruta revisa contra D1 antes de llamar al objeto, y el objeto revisa otra vez contra la fila de la conversación |
| Sesión, cuenta cerrada, segundo factor | Se revisan en cada lectura, antes |
| Bloqueo o conversación eliminada para sí | Se avisa antes de escribir: el objeto deja de dar mensajes al instante y no vuelve mientras siga así. Contesta Supabase, con la regla de hoy |
| Cuenta eliminada | Se borra el objeto entero, antes y después de eliminarla |
| Quién ocultó un mensaje, y dónde está el audio de una nota | No salen del objeto; lo segundo ni entra |

**Este objeto sí guarda el texto**, como máximo una hora desde la última lectura de Supabase. Los archivos y las notas de voz siguen en su lugar y con sus permisos: solo se guarda su nombre y su ruta.

### Encender, en test

1. Antes: `chat` encendida y comparada (`chat-d1.md`), `CHAT_LEAN_REREAD=1` con su interruptor en `all` (`mensajes-relectura.md`), la `0029` y `MENSAJES_DO=1`. La sombra puede quedar en `off`.
2. Aplicar la `0038` en D1 y publicar con `MENSAJES_DO_READ=1`. Ya se avisan los cambios; todavía contesta Supabase.
3. A los 5 minutos, una conversación:

```sql
insert into message_objects(conversation_id, reads) values('<id>', 1) on conflict do update set reads = 1;
update message_object_state set v = 'chosen' where k = 'read';
```

4. Después, todas: `update message_object_state set v = 'all' where k = 'read';`. Para dejar una fuera, `reads = 0`.

**Regresar al instante, sin publicar:** `update message_object_state set v = 'off' where k = 'read';`. No hay nada que devolver. Después, si se quiere, la variable en `0`. Al volver a encender con la variable apagada en medio, repetir desde el paso 2 con `read` en `off`.

### Costo

Por mensaje, 2 pedidos al objeto y unas 6 filas escritas en él. Por relectura, 1 pedido y 1 lectura de D1. Es un viaje más antes de guardar un mensaje; si el objeto tarda más de 0,8 s no se espera. **Cuánto se nota no se midió.**

### Límites conocidos

- Si el objeto y D1 fallan los dos justo antes de un cambio, se les avisa después. Si tampoco se puede, esa pantalla puede tardar hasta 10 minutos en ver el cambio al releer.
- Un cambio hecho sin el sitio (la consola de Supabase) se ve en 10 minutos como máximo.
- El segundo visto ("recibido") que se marca al cargar la lista se avisa después de marcarlo, no antes: solo si se marcó algo.
- Más de 3 millones de caracteres: siempre desde Supabase.

### Pruebas

`node --test tests/direct-chat/mensajes-hilo-do.test.mjs`: 26 pruebas con el objeto real en workerd y las rutas reales. Después de cada cambio, lo que lee cada persona se compara con lo que tiene la base en ese instante. También con cada llamada cortada antes y después, el objeto reiniciado, varios envíos a la vez, y Supabase, D1 o el objeto caídos. Se quitaron 51 condiciones una por una: 49 hacen fallar una prueba; las otras dos solo evitan un pedido que el objeto ya rechaza.

**Sin comprobar:** Cloudflare de verdad, el tiempo que agrega al enviar, navegadores y teléfonos.

## 12. El objeto guarda primero: mandar un mensaje de texto

Fecha: 2026-12-26. **Apagado** (`MENSAJES_DO_WRITE`) y nada aplicado. No necesita la sombra ni la sección 11.

### Qué cambia

El mensaje de texto queda guardado en el objeto de su conversación y de ahí va a Supabase, en orden. **No quita consultas:** un envío le pide a Supabase lo mismo. Quita la dependencia: si Supabase está lento o caído al guardar, el mensaje no se pierde ni hay que escribirlo otra vez.

| | Hoy | Encendido |
|---|---|---|
| Normal | se guarda y contesta | igual, con dos viajes más dentro de Cloudflare |
| Supabase lento o caído al guardar | "no se envió" y el texto vuelve al cuadro | a los 2,5 segundos queda en la conversación como "Enviando", y llega solo |
| Bloqueado, texto inválido | error al instante | igual |

Siguen por el camino de hoy: las tarjetas y los envíos sin llave (páginas y apps de antes). Fotos, notas de voz, editar, eliminar, leído y bloquear tienen su propio interruptor: sección 13.

### Cómo no se pierde, ni se repite, ni cambia de orden

1. **Antes** de dárselo al objeto, D1 anota que esa conversación puede tener algo en espera (`message_outbox`). Sin esa nota no hay nada esperando.
2. El objeto revisa quién escribe, le pone identificador, hora (siempre mayor que la anterior) y lo guarda con su llave. La misma llave es el mismo mensaje; con otro contenido se rechaza.
3. Quien lo lleva a Supabase lleva **todo lo que espera, desde el primero**. La función de la 854 toma la fila de la conversación y guarda cada uno una sola vez, por llave o por identificador. Por eso da igual que lo hagan varios a la vez o que se pierda una respuesta.
4. Lo llevan: el mismo envío, el siguiente mensaje de cualquiera de los dos, quien abra la conversación y la tarea de cada minuto. Si falla, reintenta en 1, 2, 4… hasta 30 minutos.
5. Una foto, una nota de voz, una tarjeta o un mensaje con esto apagado **espera a que salga lo anterior**. Si no se puede, se rechaza y la persona reintenta: nunca se adelanta.
6. El aviso, el push, el no leído y el correo nacen cuando Supabase lo tiene, una vez.
7. Si el objeto no contesta, se espera a que ya no pueda aceptarlo y sale por el camino de hoy con la misma llave.

### Permisos

| Regla | Cómo |
|---|---|
| Otra cuenta | La ruta, el objeto y la función de Supabase revisan quién participa, cada uno por su lado |
| Lo que espera | Solo lo ve quien lo escribió. La otra persona lo ve cuando Supabase ya lo aceptó |
| Bloqueo | Se escribe al momento, sin esperar nada. Lo que quedaba en espera se rechaza y quien lo escribió ve "No se envió" |
| Cuenta eliminada | Se borra el objeto entero y su nota |
| La función de Supabase | Solo el servidor |

El texto se borra del objeto cuando Supabase lo tiene; la llave queda 7 días. Uno rechazado queda 7 días para mostrarlo. Uno en espera no se borra nunca por tiempo.

### Encender, en test

1. Antes: la `0029` y `MENSAJES_DO=1`; la 840 aplicada; y un secreto de tareas (`PUSH_WORKER_SECRET` o `CRON_SECRET`) en el Worker.
2. Supabase: `854_messages_from_their_object.sql`. **Primero esta:** sin ella los mensajes aceptados esperan.
3. D1 `datos`: `0040_message_outbox.sql`. Publicar con `MENSAJES_DO_WRITE=1`. Todavía guarda Supabase primero.
4. A los 5 minutos, una conversación:

```sql
insert into message_objects(conversation_id, writes) values('<id>', 1) on conflict do update set writes = 1;
update message_object_state set v = 'chosen' where k = 'write';
```

5. Después, todas: `update message_object_state set v = 'all' where k = 'write';`. Para dejar una fuera, `writes = 0`.

*Mirar:* `select count(*), min(at) from message_outbox where waits = 1;`. Lo normal es 0.

**Regresar al instante, sin publicar:** `update message_object_state set v = 'off' where k = 'write';`. Vale desde el siguiente mensaje; lo que esperaba sale antes que él. Para quitarlo del todo: esperar a que la consulta de arriba dé 0, la variable en `0`, publicar y después la reversa de la 854. **Volver a una publicación anterior a la 907 también necesita la cola en 0** (sección 13). Mientras esté el objeto (`MENSAJES_DO=1`), la tarea de cada minuto entrega lo pendiente aunque la variable esté en `0`.

### Costo

Por mensaje: 2 pedidos más al objeto y unas 6 filas escritas en él, y en D1 2 viajes y unas 4 filas. **Cuánto tarda de más no se midió.**

### Límites conocidos

- Si Supabase no contesta desde el principio, la ruta no puede leer la conversación y rechaza como hoy. El tramo cubre la caída o lentitud **al guardar**.
- Mientras espera, la lista de conversaciones no muestra ese mensaje al recargar; la conversación sí. Con la sección 22, también la lista.
- Si fallan a la vez D1 y el objeto, nadie sabe si hay algo en espera y el envío se rechaza, aunque Supabase esté bien.
- Un mensaje rechazado se va solo en 7 días, o al volver a enviarlo. Con la sección 22, también lo quita quien lo escribió.
- El primer contacto de un cliente que llega tarde, sin su petición, no se cuenta en las estadísticas: no se sabe si aceptó que se midiera.

### Pruebas

`node --test tests/direct-chat/mensajes-buzon-do.test.mjs`: 14 pruebas con el objeto real en workerd, las rutas y el SQL reales. Lo que queda en Supabase se compara con lo de hoy: mensaje, conversación, aviso, push, correo y conteo. 72 mensajes de dos personas a la vez con las llamadas fallando al azar: cada uno una vez y en su orden. También cada llamada cortada antes, después, tarde o que llega cuando ya nadie espera, D1 o el objeto caídos, el objeto reiniciado, bloqueo con mensajes en espera, 200 en espera a la vez y "otra cuenta no puede" en cada entrada. Se quitaron 58 condiciones una por una y en las 58 una prueba falla.

**Sin comprobar:** Cloudflare de verdad, varias conexiones reales a la vez en Postgres, el tiempo que agrega, navegadores y teléfonos.

## 13. Fotos, voz, editar, eliminar, leído y bloquear

Fecha: 2026-12-26. **Apagado** (`files` y `changes` en D1) y nada aplicado. Va encima de la sección 12: con ella apagada no hace nada.

### Qué cambia

La misma cola lleva también las fotos y notas de voz (`files`) y los cambios (`changes`): editar, eliminar para todos o para mí, leído, marcar leído o no leído, archivar, quitar la conversación y bloquear. Todo sale en el orden en que se pidió.

| Con Supabase caído al guardar | Hoy | Encendido |
|---|---|---|
| Foto o nota de voz | "no se envió" | "Enviando", y llega sola. El archivo se sube antes, como hoy |
| Editar | error | quien editó ve el cambio; la otra persona, cuando Supabase lo tenga |
| Eliminar para todos | error | nadie lo ve desde ese momento |
| Abrir con algo nuevo | error | se abre; el "leído" llega después |
| Bloquear | error y no queda bloqueado | ninguno de los dos escribe desde ese momento |

Pedidos por acción, contados en local (`MEDIR=1 node --test --test-name-pattern='^count$' tests/direct-chat/mensajes-cambios-do.test.mjs`), con las sesiones en Supabase:

| Acción | Supabase antes | Supabase ahora | D1 | Objeto |
|---|---|---|---|---|
| Texto, foto o voz | 4 | 4 | 2 | 2 |
| Abrir con algo nuevo | 8 | 6 | 3 | 2 |
| Editar | 7 | 4 | 2 | 2 |
| Eliminar para todos | 9 | 4 | 2 | 2 |
| Eliminar para mí | 4 | 4 | 2 | 2 |
| Marcar, archivar, quitar | 3 | 3 | 2 | 2 |
| Bloquear | 5 | 5 | 2 | 2 |
| Desbloquear, con la 908 | 3 | 4 | 1 | 1 |
| Desbloquear, sin la 908 | 8 | 9 | 1 | 1 |

### Reglas

1. **Lo que quita vale para los dos al momento** (eliminar, bloquear). **Lo que agrega** (mensaje, edición) lo ve la otra persona cuando Supabase lo acepta.
2. **Un bloqueo** detiene lo que esperaba de los dos: no se entrega. Los mensajes van igual a Supabase, marcados `anulado`, solo para saber si ya los tenía: pudo perderse la respuesta. No espera a nada, y no lo frena una cola llena. Si el objeto no contesta, se escribe directo como hoy.
3. **Desbloquear** va directo a Supabase, después de vaciar la cola. Si no se puede vaciar, no se desbloquea. Si la otra persona también bloqueó, la conversación sigue bloqueada por ella; una fila de `user_blocks` anterior al bloqueo que se quita no cuenta. La `908_unblock_in_one_step.sql` lo hace en un solo paso; mientras no esté aplicada, el código lo hace por pasos.
4. **Un cambio cuenta una vez.** Supabase guarda la hora del último cambio aplicado de cada conversación (`direct_conversation_queue`): una cola repetida o tardía no deshace lo que vino después.
5. **Los 15 minutos** se cuentan hasta que la persona lo pidió, no hasta que llegó.
6. **Leído** vale hasta el último mensaje que la persona recibió. Lo que llegó después sigue nuevo.
7. **Los archivos** de un mensaje eliminado se borran cuando Supabase también lo tiene eliminado. Los de un mensaje rechazado (fotos, archivos y audio) se borran cuando Supabase confirma el rechazo, no al bloquear; quien lo escribió ve "No se envió", sin la foto. Al eliminar una cuenta se borran también los de lo que esperaba en sus conversaciones, de las dos personas: ya no va a llegar. Si no se pueden borrar, la eliminación se reintenta. El Worker de mensajes se publica antes que el sitio; al revés, solo se borran los audios. Si el almacén falla, el objeto no olvida dónde están y la cola lo vuelve a intentar cada minuto, hasta un día; mientras tanto lo demás de la conversación sigue saliendo.
8. **Una cuenta restringida** ya no detiene la conversación: su mensaje se rechaza y lo de la otra persona sigue. Con la 854 sola, la cola se quedaba esperando; por eso la 907 va antes de encender `write`.
9. **Comparación:** cada cosa entregada se compara con lo que esperaba; lo distinto se anota en `message_shadow` (`dif_entrega`) y `message_shadow_differences` (`entrega`), sin texto ni persona. Con la sombra encendida, los cambios también se comparan ahí.

### Permisos

La ruta, el objeto y la función de Supabase revisan cada uno quién es. Además: editar y eliminar, solo el autor; un archivo, solo de la carpeta de esa conversación y de quien escribe; una nota de voz, solo de esa conversación; las ediciones en espera no se le dan a la otra persona. El objeto y D1 no guardan teléfonos ni correos.

**Lo que se quedó en Supabase a propósito:** el **reporte** que acompaña a un bloqueo lleva el correo de quien reporta y lo que dice de otra persona. No pasa al objeto ni a D1. Si no se puede guardar, la conversación queda bloqueada y la persona lee que el reporte no se envió.

### Encender, en test

1. Supabase: `907_conversation_changes_from_their_object.sql`, después de la 854 y **antes** de encender `write`.
2. D1 `datos`: `0046_message_changes.sql`. Publicar este código con `MENSAJES_DO_WRITE=1`. Los Workers de mensajes y del sitio, los dos: primero el de mensajes.
3. `908_unblock_in_one_step.sql`: no depende de nada de esto ni de la 907; se puede aplicar antes o después de publicar.
4. Encender el texto (sección 12) y dejarlo un día. `CHAT_LEAN_REREAD` debe estar encendido: sin él, cada vez que se abre una conversación se anota una lectura aunque no haya nada nuevo.
5. `update message_object_state set v = 'on' where k = 'files';` Al día siguiente, `... where k = 'changes';`.

*Mirar:* `select count(*), min(at) from message_outbox where waits = 1;` (lo normal es 0) y `select * from message_shadow where what = 'dif_entrega';` (lo normal es nada).

**Regresar al instante, sin publicar:** `update message_object_state set v = 'off' where k in ('files', 'changes');`. Vale desde la siguiente acción, y lo que esperaba sale antes. 

**Volver a una publicación anterior** (sin la sección 13): primero las dos en `off`, `write` en `off` y **la cola en 0** (`select count(*) from message_outbox where waits = 1;`). El código anterior no manda `tipo`: una edición en espera entraría como un mensaje nuevo.

Para quitar la 907: las dos en `off`, la cola en 0 y `docs/infra/rollback/907_conversation_changes_from_their_object.sql`, que deja la función de la 854.

### Límites conocidos

- Las rutas leen la conversación y el mensaje en Supabase antes de aceptar: con Supabase caído del todo se rechaza como hoy.
- Mientras un cambio espera, la lista de conversaciones (hasta encender la sección 22) y el aviso muestran lo de antes. Un archivo eliminado cuya dirección ya se tenía abre hasta que Supabase tenga la eliminación.
- Una nota de voz en espera no se puede reproducir después de recargar.
- Las fotos se suben antes de enviar el mensaje. Si la ruta lo rechaza en ese momento, sin pasar por la cola, o si nunca se envía, quedan en el almacenamiento, como hoy.
- Si alguien quita una conversación y la otra persona escribe mientras todo espera, vuelve a aparecer cuando Supabase lo tenga; si escribe quien la quitó, al momento.
- Un cambio rechazado al llegar deja todo como estaba, sin avisar. Solo pasa si alguien bloqueó mientras tanto.
- "Recibido" (dos rayas) desde la lista sigue directo: si falla, se marca la siguiente vez.
- Bloquear desde el perfil sigue directo: abarca más que el chat.

### Pruebas

`node --test tests/direct-chat/mensajes-cambios-do.test.mjs`: 18 pruebas con el objeto real en workerd, las rutas y el SQL reales. Después de cada una de 21 acciones, lo que queda en Supabase es igual a lo de hoy. También: Supabase caído, respuestas perdidas, llamadas cortadas al azar, colas tardías, cuenta restringida, cuenta eliminada con un audio en espera, y "otra cuenta no puede" leer, escribir, editar, eliminar, adjuntar, recibir el aviso ni la señal en vivo, por la ruta, el objeto y la base. También: un audio que Supabase ya tenía no se borra al bloquear, eliminar para todos resta una sola vez aunque se pierda una respuesta, y la nota de un mensaje en camino no se borra. Se quitaron condiciones una por una, 26 en la primera versión y 10 en estos arreglos, y siempre una prueba falla. Desbloquear: `tests/direct-chat/bloqueo.test.mjs`, con la 908 y sin ella.

**Sin comprobar:** Cloudflare y Supabase alojados, el tiempo que agrega, navegadores y teléfonos.

## 14. Una cuenta eliminada, y lo que llega tarde (2026-12-26)

Al eliminar una cuenta se vacían los objetos de sus conversaciones. Una llamada que ya iba en camino, o que el sitio dejó de esperar, podía llegar después y volver a crear las tablas. Casi siempre quedaban vacías; pero una lectura cruzada con la eliminación **sí podía dejar otra vez el texto** hasta una hora, y un mensaje en camino, quedarse en la cola del objeto sin nota en D1.

- Cada llamada que puede crear algo (`leer`, `cambiar`, `escribir`, `abrir`) dice **cuándo empezó**, antes de mirar D1 (`pedida`).
- Al vaciarse por una cuenta, el objeto guarda solo la hora (tabla `cierre`, sin personas ni texto) durante una hora. Lo que empezó antes no crea nada: una lectura va a Supabase y un mensaje se guarda ahí como siempre.
- Queda cerrado hasta que D1 también olvidó la conversación (`reabrir`), o un minuto si ese aviso se pierde. Lo que empieza después funciona como siempre.
- Un cambio atrasado hace que durante un minuto se lea de Supabase.

El Worker de mensajes y el sitio se pueden desplegar en cualquier orden; la protección rige con los dos. Compara la hora de dos máquinas de Cloudflare: una diferencia de reloj mayor que lo que tarda la llamada no estaría cubierta.

**Los demás objetos.** La cola de avisos al teléfono puede volver a crearse con una oferta tardía: solo números, sin texto; al minuto pregunta de quién es y se vacía. Los contadores de visitas los limpia otra vez la revisión del día. Límites, tiempo real y el contador en vivo no guardan nada de una cuenta. Una nota tardía en `message_objects` (solo números) puede quedar en D1 después de la segunda limpieza: no se corrigió.

## 15. Lo que sigue, en este orden

1. **Aceptar con Supabase caído desde el principio:** leer la conversación y el mensaje de D1 ya está, apagado (sección 16). Falta encenderlo con las sesiones y cuentas en D1.
2. **Que la lista y el contador muestren lo que espera** a quien lo escribió, y poder quitar un mensaje rechazado: hecho, apagado (sección 22).
3. **Que mande el objeto:** cuando cuentas y avisos se escriban en Cloudflare. El aviso, el push y los no leídos nacen hoy en la transacción de Supabase. Falta mudar cada conversación con su historial. Los reportes necesitan antes una decisión de dónde viven sus datos.

## 16. De quién es la conversación, leído de D1 (2026-12-26)

**Apagado** y nada aplicado. Necesita la sección 13 encendida y la copia del chat (`CHAT_D1_SYNC` y `CHAT_D1_READ`). No mueve nada: esas filas ya están en la copia.

### Qué depende todavía de Supabase, con lo anterior encendido

| Qué | Qué le pide a Supabase | Aquí |
|---|---|---|
| Mandar | cuenta activa, conversación, guardar, y contar si es el primer contacto | conversación y conteo, fuera |
| Editar, eliminar, ocultar | cuenta activa, mensaje, conversación, guardar | mensaje y conversación, fuera |
| Marcar, archivar, quitar, bloquear | cuenta activa, conversación, guardar (bloquear, además el reporte) | conversación, fuera |
| Leer: lista, contador, conversación sin nada nuevo | nada, con sus interruptores | — |
| Abrir con algo nuevo | conversación, mensajes, invitaciones, guardar lo leído y nombres | sección 18 |
| Subir foto o voz | cuenta y conversación | sección 20 |
| Oír una nota o abrir un archivo | cuenta, conversación y mensaje | sección 19 |
| Avisos | la cola del push; con el primer mensaje sin leer, también a quién escribirle por fuera; en cada envío, si toca invitar a una reseña | sigue |
| Reportes | guardar el reporte: lleva un correo | sigue, a propósito |
| Borrar la cuenta | todo: Supabase es quien la borra, y después las copias y los objetos | sigue |

La cuenta activa deja de costar con las sesiones en D1 (`sesion-en-d1.md`).

### Cómo decide

1. **D1 solo puede decir que sí:** conversación abierta, de quien pide, y mensaje que sigue ahí. Si dice que no, está vieja, detenida, tarda más de 800 ms o falla, se lee Supabase y contesta Supabase.
2. **Ese sí no es la última palabra.** El objeto revisa quién escribe y la función de Supabase vuelve a revisar persona, bloqueo, autor y los 15 minutos.
3. **Si no pasa por el objeto,** se lee Supabase otra vez antes de escribir.
4. **El primer contacto** no se cuenta si la conversación ya tenía mensajes. Vale para todo lo que pasa por el objeto, también con `check` apagado: una consulta menos.
5. **Una conversación que ya no existe** (cuenta eliminada, copia sin enterarse): el mensaje se rechaza y se borra lo que quedó en el objeto y en D1.

### Pedidos por acción

Mismo conteo de la sección 13, con las sesiones en Supabase y la copia encendida. Incluye 1 pedido para refrescar la copia (marcar no lo hace). No incluye el push ni la invitación a una reseña.

| Acción | Antes de esta sección | Con la sección apagada | Encendida | Encendida y sesiones en D1 (calculado) |
|---|---|---|---|---|
| Texto, foto o voz | 6 | 5 | 4 | 3 |
| Editar, eliminar, ocultar | 6 | 6 | 4 | 3 |
| Marcar | 3 | 3 | 2 | 1 |
| Archivar, quitar | 5 | 5 | 4 | 3 |
| Bloquear | 8 | 8 | 7 | 6 |

En D1 es 1 pedido más por acción.

### Encender y regresar

1. Aplicar la 0056 en `contratacr-datos-test` (deja `check` en `off`) y desplegar con `CHAT_CHECK_D1=1`.
2. `update message_object_state set v='compare' where k='check'`: contesta Supabase y se cuentan `copia_igual` y `dif_copia` en `message_shadow`. Lo distinto se vuelve a mirar a los 2 segundos antes de contarlo, y queda en `message_shadow_differences` como `copia`, sin texto ni persona.
3. Con días sin `dif_copia`, `v='on'`.

**Regresar:** `v='off'`, desde el siguiente pedido y sin desplegar. También `CHAT_CHECK_D1=0`, o `docs/infra/rollback/d1_0056_message_check.sql`. Nada queda esperando.

### Sin comprobar

- En Cloudflare: el tiempo real de la lectura en D1 y cuántas veces la copia está detenida cuando se escribe seguido.
- Abrir con algo nuevo está en la sección 18; oír y abrir archivos, en la 19; subirlos, en la 20.

### Lo que Mensajes todavía pide, con todo encendido (2026-12-27)

Medido con las rutas reales, el SQL real y el objeto en workerd, en local: secciones 11 a 20 y la copia de avisos encendidas, y la cuenta ya confirmada por su sesión en D1. "Subir", "oír" y "abrir un archivo", con la medición de sus pruebas. No es tráfico.

| Acción | Pedidos | Cuáles |
|---|---|---|
| Subir foto o voz | 0 | más guardar el archivo en Storage |
| Oír una nota, abrir un archivo | 0 | |
| Abrir otra vez, sin nada nuevo | 0 | la primera después de un cambio, 3: conversación, mensajes y quién confirma lecturas |
| Abrir con algo nuevo | 2 | quién confirma lecturas; guardar lo leído |
| Lista de conversaciones | 0 | 1 si hay algo que marcar como recibido |
| Marcar leído o no leído | 1 | guardar |
| Mandar texto, foto o voz | 2 | guardar; copiar el chat a D1 (sección 21) |
| Editar, eliminar, archivar | 3 | guardar; copiar el chat; copiar los avisos |
| Bloquear y reportar | 6 | guardar, reporte y bloqueo; copiar el chat, dos veces; copiar los avisos |

La lista y abrir hicieron en la medición 1 pedido más, la revisión de cuenta y segundo factor (`cuentaQueNoLee`): ahí las sesiones no estaban en D1. Se descontó, porque esa revisión también usa la copia de `sesion-en-d1.md`; esa combinación no se midió.

**Fuera de la medición** (leído en el código): por cada mensaje, el aviso al teléfono toma la cola, lee el aviso y los teléfonos y anota el resultado; con el primero sin leer, a quién escribirle por fuera; y, si hay archivos, si el equipo los retuvo (`archivos-retenidos-d1.md`).

### Qué pieza quita más en todo el sitio

No es de Mensajes. Según `salida-de-supabase.md` y `lo-que-queda-en-supabase.md`, con lo construido encendido:

1. **Primero, encender lo construido.** Es lo que más baja: una visita de diez minutos con sesión pasa de unas 35 consultas a unas 4.
2. **La pieza siguiente por construir: cuentas (paso 9), empezando por la ficha y el perfil propios.** Son 3 consultas por pestaña y por cada vez que se abre Mi panel, casi todo lo que le queda a esa visita. Los datos de contacto no van a D1, así que no se copian: no se vuelven a pedir si no cambiaron (`ficha-propia-d1.md`, apagado). Abre además el paso a publicar solicitudes, empleos y promociones.
3. **Las tareas programadas** son 1 170 al día con `quiet` y 967 con `hour` (`tareas-con-una-pregunta.md`): son el piso mientras algo nazca en Supabase. Las cuentas pesan más solo si esas 3 consultas se hacen más de unas 600 veces al día; el tráfico real no se ha medido.

En Mensajes, lo que queda es guardar, y eso se va cuando mande el objeto, después de cuentas y avisos.

## 17. La invitación a reseñar ContrataCR, sin preguntar en cada envío (2026-12-27)

**Apagado** (`REVIEW_INVITE_D1`, y `invite` en D1) y nada aplicado. No depende de las demás secciones: solo de la 0029.

Cada mensaje enviado le pregunta a Supabase si esa cuenta ya recibió la invitación a dejar una reseña en Google. Se da una sola vez, así que casi siempre la respuesta es "ya la tiene". Aquí esa respuesta se anota en D1 (`review_invites`: la cuenta y la hora) y no se vuelve a preguntar en 90 días. Vale también para publicar una solicitud, un empleo o una oferta, cotizar, contactar por WhatsApp y reseñar, que hacen la misma pregunta.

| Pedidos a Supabase por esta pregunta | Hoy | Encendido |
|---|---|---|
| Cada envío de una cuenta que ya la tiene | 1 | 0 |
| El primero después de encender, y uno cada 90 días | 1 | 1 |
| Una cuenta que todavía no la tiene | 1, y darla | igual |

En D1: 1 lectura por envío, y 1 escritura al anotar. Medio segundo de espera como máximo; después se pregunta a Supabase.

- **D1 solo puede decir "ya la tiene",** y solo porque Supabase lo dijo antes. No se anota al darla, sino cuando Supabase lo confirma la vez siguiente.
- **No se repite nunca:** quien la da sigue siendo Supabase, con su recibo permanente. Si D1 se equivocara, la tarea diaria se la da a quien le falte.
- **Otra cuenta:** la persona sale de la sesión. Al eliminar una cuenta se borra su nota, también con esto apagado.

**Encender:** aplicar la 0057 (deja `invite` en `off`) y desplegar con `REVIEW_INVITE_D1=1`. Después `update message_object_state set v='compare' where k='invite'`: contesta Supabase y se cuentan `invitacion_igual` y `dif_invitacion` en `message_shadow`, sin decir de quién. Sin `dif_invitacion`, `v='on'`.

**Regresar:** `v='off'`, desde el siguiente envío y sin desplegar. Del todo: la variable en `0`, desplegar y `docs/infra/rollback/d1_0057_review_invites.sql`.

Prueba: `node --test tests/direct-chat/invitacion-d1.test.mjs`. **Sin comprobar:** la D1 alojada y cuánto tarda.

## 18. Abrir una conversación con algo nuevo, desde D1 (2026-12-27)

**Apagado** (`open` en D1; usa la variable de la sección 16, `CHAT_CHECK_D1`) y nada aplicado. Necesita la sección 13 encendida (`changes`), la copia del chat y las notas de `sin-leer-d1.md` (`CHAT_UNREAD_D1`). Para abrir con su encabezado, además la copia `personas` (`lista-mensajes-d1.md`).

La conversación, sus mensajes, los nombres y de qué trata salen de la copia. Lo que se leyó se guarda primero en el objeto, como en la sección 13.

Pedidos a Supabase, con la ruta real (`MEDIR=1` en la prueba). Todos los interruptores anteriores, encendidos; las sesiones, en Supabase:

| Abrir con algo nuevo | Antes | Encendido | Encendido y sesiones en D1 (calculado) |
|---|---|---|---|
| Directo (un aviso, un enlace) | 9 | 4 | 2 |
| Desde la lista | 6 | 4 | 2 |

Los 2 que quedan: quién confirma lecturas, que se pregunta siempre en vivo porque es una decisión de privacidad, y guardar lo leído. En D1 es 1 pedido más. No incluye la pregunta por archivos retenidos (`archivos-retenidos-d1.md`).

### Cómo decide

1. **D1 solo puede decir que sí:** conversación abierta, de quien pide, sin eliminar de su lado y con algo sin leer. Lo demás lo lee y lo contesta Supabase.
2. **Es del momento:** quien escribe lo anota antes, y mientras la copia no lo tenga contesta Supabase. Con las dos personas escribiendo a la vez casi siempre contesta Supabase: la señal llega antes que la copia. **Baja al abrir un rato después,** no en medio de una charla.
3. También contesta Supabase con una copia de más de 3 minutos, detenida o a medias, si falta el último mensaje, con más de 1 000 mensajes, si falta alguien, si D1 tarda más de 800 ms o falla, y si no se sabe quién confirma lecturas.
4. **Si el objeto no lo recibe,** se hace todo como hoy, sin esperarlo dos veces. Si Supabase rechaza lo leído (una cuenta eliminada, por ejemplo), los mensajes no se dan y contesta Supabase.
5. Lo que espera en el objeto (un bloqueo, un mensaje, una eliminación) se ve igual que hoy. Los archivos retenidos salen sin dirección. Quién ocultó un mensaje y dónde está una nota de voz no salen del servidor.

### Encender y regresar

1. Aplicar la 0058 en `contratacr-datos-test` (deja `open` en `off`) y desplegar.
2. `update message_object_state set v='compare' where k='open'`: contesta Supabase y en `message_shadow` se cuentan `abrir_igual`, `abrir_tarde` (la copia iba atrás y sin nota: alguien cambia conversaciones sin anotarlo, o cambió en ese instante) y `dif_abrir` (sigue distinta ya puesta al día).
3. Con días sin `dif_abrir` y casi sin `abrir_tarde`, `v='on'`.

**Regresar:** `v='off'`, desde el siguiente pedido y sin desplegar; o `docs/infra/rollback/d1_0058_message_open.sql`. Lo leído que esperaba sale igual.

Prueba: `node --test tests/direct-chat/abrir-d1.test.mjs`: la respuesta y lo que queda en Supabase, iguales a los de hoy para las dos personas; otra cuenta, sin sesión, cuenta cerrada, sin segundo paso, bloqueada y eliminada. **Sin comprobar:** la D1 alojada, cuántas aperturas alcanza de verdad, navegadores y teléfonos.

## 19. Oír una nota y abrir un archivo: de quién es, desde D1 (2026-12-27)

**Apagado** (`hear` en D1; también usa `CHAT_CHECK_D1`) y nada aplicado. Solo necesita la copia del chat (`chat-d1.md`); no necesita que se escriba primero en el objeto.

Pedidos a Supabase por cada nota o archivo, con las rutas reales (`MEDIR=1` en la prueba), sin contar la pregunta por archivos retenidos, que se hace siempre y tiene su copia (`archivos-retenidos-d1.md`):

| | Antes | Encendido | Encendido y sesiones en D1 |
|---|---|---|---|
| Oír una nota (cada tramo que pide el teléfono cuenta) | 3 | 1 | 0 (antes, 2) |
| Abrir una foto o un PDF | 2 | 1 | 0 (antes, 2) |

### Cómo decide

1. **D1 solo puede decir que sí:** un mensaje que existe, no eliminado ni oculto para quien pide, con ese audio o esa ruta, en una conversación abierta suya que no quitó. Todo lo demás lo decide Supabase: bloqueada, recién subido sin enviar, copia de más de 3 minutos, detenida o a medias, D1 lenta (800 ms) o caída.
2. **La cuenta tiene que constar abierta en ese momento,** por su sesión en D1 o por Supabase. Si no se pudo preguntar, D1 no cuenta.
3. El audio tiene que ser de esa conversación por su nombre, diga lo que diga la fila.
4. Eliminar, ocultar, quitar o bloquear detiene la copia antes de escribir. Lo que se cambie fuera del sitio puede tardar hasta 3 minutos en verse.

### Las direcciones

La de una nota lleva el número del mensaje y la de un archivo, su ruta; ninguna sirve sin la sesión de quien participa, porque se pregunta en cada pedido. **Los archivos usan esa dirección solo con `FILES_R2_READ` (`archivos-r2.md`);** sin ella sale el enlace firmado de Supabase, que vence en 1 hora y sirve a quien lo tenga, como hoy.

### Encender y regresar

1. Aplicar la 0059 (deja `hear` en `off`) y desplegar.
2. `update message_object_state set v='compare' where k='hear'`: contesta Supabase y se cuentan `archivo_igual` y `dif_archivo` (D1 dice que sí y Supabase que no, también 2 segundos después). Un no de D1 no se cuenta. La diferencia guarda la conversación y, en las notas, el mensaje; nunca la ruta ni la persona.
3. Con días sin `dif_archivo`, `v='on'`.

**Regresar:** `v='off'`, desde el siguiente pedido y sin desplegar; o `docs/infra/rollback/d1_0059_message_files.sql`.

Prueba: `node --test tests/direct-chat/archivo-d1.test.mjs`: otra cuenta, sin sesión, cuenta cerrada o eliminada, rutas de otra conversación, oculto, eliminado, quitada, bloqueada y retenido. **Sin comprobar:** la D1 y el R2 alojados, y oír por tramos en teléfonos.

## 20. Subir una foto o una nota de voz, desde D1 (2026-12-27)

**Apagado** (`upload` en D1; también usa `CHAT_CHECK_D1`) y nada aplicado. Necesita la copia del chat (`chat-d1.md`) y la tabla de la 0040; no necesita que se escriba primero en el objeto.

Pedidos a Supabase por archivo, con las rutas reales (`MEDIR=1` en la prueba), sin contar el guardado en Storage:

| | Antes | Encendido | Encendido y sesiones en D1 |
|---|---|---|---|
| Foto, PDF o nota de voz | 2 | 1 | 0 (antes, 1) |

En D1 son 2 pedidos más.

### Cómo decide

1. **D1 solo puede decir que sí:** conversación abierta, de quien pide, que no la quitó, sin nada esperando en su objeto, con una copia de 3 minutos como máximo y la cuenta abierta en ese momento. Lo demás lo decide Supabase con las respuestas de hoy.
2. **Se pregunta dos veces:** antes de guardar y con el archivo ya guardado. Bloquear, quitar o eliminar desde el sitio detiene la copia antes de escribirse, así que la segunda vez D1 ya no dice que sí y decide Supabase. Si Supabase dice que no, o no contesta, el archivo se borra y la persona recibe ese no. Nunca se guarda dos veces.
3. **Subir no es enviar.** Mandar el mensaje vuelve a revisar todo (secciones 13 y 16), y un archivo sin mensaje solo lo abre quien lo subió.

### Lo que puede quedar guardado

Sin mensaje, y sin que lo vea la otra persona:

- Si la conversación se cambió **fuera del sitio** (la consola), hasta 3 minutos después. También si la otra cuenta se terminó de eliminar en ese instante y la copia no lo sabe todavía.
- Si el borrado falla dos veces, o el Worker se corta entre guardar y volver a preguntar.
- Si un bloqueo espera en el objeto porque Supabase no lo tiene: contesta Supabase, como hoy.

Se limpia como cualquier archivo subido y no enviado hoy: las fotos, al eliminar la cuenta de quien las subió; una nota de voz sin mensaje no tiene limpieza propia, ni antes ni ahora.

### Encender y regresar

1. Aplicar la 0060 (deja `upload` en `off`) y desplegar.
2. `update message_object_state set v='compare' where k='upload'`: contesta Supabase y se cuentan `subida_igual` y `dif_subida` (D1 dice que sí y Supabase que no, también 2 segundos después), con la conversación y sin la persona. Un no de D1 no se cuenta.
3. Con días sin `dif_subida`, `v='on'`.

**Regresar:** `v='off'`, desde el siguiente pedido y sin desplegar; o `docs/infra/rollback/d1_0060_message_uploads.sql`.

Prueba: `node --test tests/direct-chat/subir-d1.test.mjs`: otra cuenta, sin sesión, cuenta cerrada o eliminada, otra conversación, bloqueada antes y mientras se guarda, y D1, R2, Storage y Supabase caídos. **Sin comprobar:** la D1, el R2 y el Storage alojados, cuánto agregan las dos preguntas, y teléfonos.

## 21. El chat se copia a D1 una sola vez (2026-12-27)

Sin interruptor nuevo: solo cambia lo que ya pasa por el objeto (sección 12). Con eso apagado, las consultas son las de antes.

Cada mensaje copiaba el chat dos veces, una al entregar lo del objeto y otra al terminar la ruta. Pedidos a Supabase con las rutas reales (`MEDIR=1`), con las sesiones en Supabase:

| Acción | Antes | Ahora | Ahora, con `check` encendido |
|---|---|---|---|
| Texto, foto o voz | 5 | 4 | 3 (antes 4) |
| Editar, eliminar, ocultar | 6 | 5 | 3 (antes 4) |
| Archivar, quitar | 5 | 4 | 3 (antes 4) |
| Bloquear | 8 | 7 | 6 (antes 7) |

- **Quién copia:** quien entrega, apenas Supabase guarda, y ya no después de los avisos. La nota de "le va a cambiar el número" (`sin-leer-d1.md`) la deja la ruta y la quita esa copia, para las dos personas.
- **Al editar, eliminar, archivar o bloquear,** la copia se hace antes de contestar. Después solo se confirma en D1 que empezó cuando Supabase ya lo tenía, y se quita la nota. Si no consta, se copia otra vez.
- **Si algo falla:** sin respuesta de Supabase se copia igual, porque puede tenerlo; si copiar falla, la copia queda detenida y contesta Supabase; si el objeto no contesta, el mensaje va directo y copia la ruta; si no se pudo dejar la nota, siempre se copia. Al bloquear quedan dos copias porque son dos escrituras.

Prueba: `node --test tests/direct-chat/mensajes-cambios-do.test.mjs`. **Sin comprobar:** la D1 alojada. Regresar: revertir el commit; no se movió ningún dato.

## 22. La lista y el contador, con lo que espera; y quitar un mensaje que no se envió (2026-12-27)

**Apagado** (`list` en D1) y nada aplicado. Sin variable nueva. Necesita la sección 13 encendida y la copia del chat (`CHAT_D1_READ`): con ella la ruta ya revisó el segundo factor.

| Mientras Supabase no lo tiene | Antes | Encendido |
|---|---|---|
| Un mensaje propio, en la lista | sale el anterior | sale el suyo, con su hora y en su lugar |
| Ese mensaje, para la otra persona | nada | nada |
| Eliminado para todos | la lista sigue con el texto, para los dos | "Se eliminó este mensaje" para los dos, y ya no cuenta como nuevo |
| Bloqueada | sigue en las dos listas | sale de las dos; quien bloqueó la ve en Bloqueados |
| Conversación quitada | sigue en su lista | sale, solo de su lado |
| Abierta, o marcada como leída o no leída | el número de antes | el suyo |
| Editado | el texto de antes | el nuevo, solo para quien lo escribió |
| "No se envió" | se va en 7 días | además, el botón "Quitar" |

### Pedidos, con las rutas reales (`MEDIR=1` en la prueba)

Sesiones en Supabase. "Con algo" es un mensaje propio en espera; en objetos, 1 por cada conversación con algo en espera, 50 como máximo.

| Lectura | Supabase antes | Supabase ahora, sin nada o con algo | D1 antes | D1 ahora | Objetos, sin nada | con algo |
|---|---|---|---|---|---|---|
| Lista o archivadas, desde D1 | 2 | 2 | 1 | 2 | 0 | 1 |
| Lista, desde Supabase | 5 | 5 | 0 | 1 | 0 | 1 |
| Bloqueados | 3 | 3 | 0 | 1 | 0 | 1 |
| Contador, desde D1 | 2 | 2 | 1 | 2 | 0 | 1 |
| Contador, desde Supabase | 3 | 3 | 0 | 1 | 0 | 1 |
| Primera pintura, desde D1 | 0 | 0 | 1 | 2 | 0 | 1 |

Supabase recibe un pedido más solo en dos casos: Bloqueados mientras un bloqueo propio espera (y los nombres de esa fila), y una lista de 50 cuando se escribió en una conversación más abajo. **La lectura de más en D1 se hace también con `list` en `off`**, si `MENSAJES_DO_WRITE` y la copia del chat están encendidas; no cambia la respuesta.

### Cómo decide

1. Primero pregunta a D1 qué conversaciones de la persona tienen algo en espera, y a cada objeto qué le toca ver. **Después** lee la lista: lo que llegue en medio está en uno de los dos lados.
2. Si Supabase ya tiene algo más nuevo, vale lo de Supabase.
3. Si D1 (0,5 s) o un objeto (0,8 s) no contestan, esa parte sale como hoy.
4. **Quitar** solo vale para un mensaje rechazado. Uno que todavía puede llegar no se quita. Si se rechazó por un bloqueo que aún espera, desaparece ya, y sus archivos se borran cuando Supabase confirma. Si resulta que Supabase sí lo tenía, vuelve como un mensaje normal.

### Permisos

La persona sale de la sesión; D1 dice cuáles conversaciones son suyas y el objeto lo revisa otra vez. De la otra persona solo sale que eliminó o bloqueó, sin texto ni archivos. Quitar: solo quien lo escribió, sin llamar al objeto si la conversación no es suya. Nada nuevo se guarda en D1, y en el objeto solo la hora del mensaje que se cambia y si ya se había leído.

### Encender y regresar

1. Aplicar la 0062 (deja `list` en `off`) y desplegar: **primero el Worker de mensajes**, después el sitio. Al revés no falla: sale lo de hoy hasta que esté.
2. `update message_object_state set v='compare' where k='list'`: contesta Supabase. A los 2 segundos se mira lo que ya llegó y se cuentan `lista_igual` y `dif_lista` en `message_shadow`; la diferencia guarda la conversación, sin texto ni persona. No se cuenta lo que sigue esperando, lo rechazado ni lo que cambió después. Se comparan el texto, el bloqueo y si se quitó; el número de nuevos no.
3. Con días sin `dif_lista`, `v='on'`. El botón "Quitar" solo sale con `on`.

**Regresar:** `v='off'`, desde el siguiente pedido y sin desplegar; o `docs/infra/rollback/d1_0062_message_list.sql`. Nada queda esperando. Lo que ya se quitó no vuelve.

### Límites conocidos

- Archivar mientras Supabase está caído: al recargar, la conversación sigue en la lista de antes hasta que llegue.
- La lista tiene que poder leerse: con Supabase caído del todo hace falta que salga de D1 (`lista-mensajes-d1.md`).
- Una eliminación que ya esperaba al publicar este código no sale en la lista hasta que llegue: no lleva la hora del mensaje.
- Si una eliminación llega a Supabase justo entre las dos lecturas, el número puede salir uno menos hasta la lectura siguiente.
- El aviso de la campana sigue con lo de antes: nace en Supabase.

### Pruebas

`node --test tests/direct-chat/lista-en-espera-d1.test.mjs`: 17 pruebas con el objeto real en workerd, las rutas y el SQL reales, con la lista desde D1 y desde Supabase. Otra cuenta, sin sesión, cuenta cerrada, sin segundo paso y bloqueada no reciben texto, número ni señal. Se quitaron 26 condiciones una por una: 25 hacen fallar una prueba; la otra repite lo que ya hace el bloqueo. **Sin comprobar:** la D1 y el objeto alojados, cuánto tarda de más, y el botón en navegadores y teléfonos.

## 23. La conversación abierta sin nada nuevo: una lectura completa por hora (2026-12-27)

**Apagado** (`renew` en D1; usa la variable de la sección 16, `CHAT_CHECK_D1`) y nada aplicado. Sin variable nueva y sin SQL en Supabase. Necesita la sección 11 encendida, la copia del chat y las notas de `sin-leer-d1.md` (`CHAT_UNREAD_D1`).

### Qué eran las 15 por hora, y por qué seguían

Lo que guarda el objeto valía 10 minutos. Al vencer, la ruta volvía a leer todo de Supabase: la conversación, sus mensajes y quién confirma lecturas, **3 consultas cada 10 minutos**. Ningún otro interruptor las quita: `open` solo contesta si hay algo sin leer, y `check` es para escribir.

El vencimiento está por los cambios que no pasan por el sitio (la consola, un disparador). Los demás se le avisan al objeto antes de escribirlos.

Pedidos a Supabase en una hora, un repaso cada 2 minutos, con las rutas reales y los interruptores como están en test (`MEDIR=1` en la prueba; las sesiones en D1 son supuestas):

| | Antes | `compare` | `on` |
|---|---|---|---|
| Conversación, mensajes y quién confirma lecturas | 18 | 18 | **3** |

Las 15 de antes eran la cuenta del código para la primera hora: la que empieza con el objeto recién lleno. Seguida, son 18. Sin las sesiones en D1 se suman 2 por repaso, la revisión de la cuenta, antes y después. Sin la copia `propia` (`ficha-propia-d1.md`) en `all`, quedan 8 en vez de 3.

### Cómo decide

1. Al vencer los 10 minutos, la copia de D1 dice qué tiene de esa conversación. Se calcula una **huella** de todo lo que decide qué ve cada quien, y se compara con la de lo guardado. Iguales: no pasó nada, y vale 10 minutos más. Distintas, aunque sea en un dato: Supabase, como siempre.
2. Los 10 minutos cuentan **desde lo que la copia sabía**, no desde que se preguntó: un cambio por fuera del sitio se ve igual de rápido que antes.
3. No sirve una copia de más de 3 minutos, detenida o con un cambio de esa persona en camino.
4. El objeto acepta solo si nada cambió mientras se comparaba (el mismo sello de la sección 11), sin nada esperando.
5. **Quién confirma lecturas** no está en D1. La marca de cada cuenta (`propia`) dice si algo suyo cambió; si cambió, o no se sabe, se pregunta solo eso.
6. **El repaso completo a Supabase queda como respaldo, una vez por hora,** diga lo que diga la copia. Por eso el texto sigue sin quedarse más de una hora en el objeto.

Un mensaje nuevo no pasa por aquí: suelta lo guardado antes de escribirse, como en la sección 11.

### Permisos

No cambian: la sesión, la cuenta y el segundo factor antes; D1 dice de quién es la conversación, la copia se pide con la persona, y el objeto lo revisa otra vez. Al objeto no viaja ningún texto, solo la huella. Una conversación ajena contesta igual que una que no existe, sin llamar al objeto.

### Encender y regresar

1. Aplicar la 0068 en `contratacr-datos-test` (deja `renew` en `off`) y desplegar: **primero el Worker de mensajes**, después el sitio. Al revés no falla: contesta Supabase.
2. `update message_object_state set v='compare' where k='renew'`: contesta Supabase y en `message_shadow` se cuentan `renovar_igual`, `renovar_tarde` (la copia iba atrás) y `dif_renovar` (sigue distinta ya puesta al día).
3. Con conversaciones abiertas más de 10 minutos y sin `dif_renovar`, `v='on'`.

**Regresar:** `v='off'`, desde el siguiente pedido y sin desplegar; o `docs/infra/rollback/d1_0068_message_renew.sql`. Nada queda esperando.

Prueba: `node --test tests/direct-chat/conversacion-abierta-d1.test.mjs`, 13 pruebas: lo que lee cada persona contra lo que tiene la base, al reconectar, con el objeto o D1 caídos y con cada llamada cortada; otra cuenta, sin sesión, cerrada, sin segundo paso, bloqueada y eliminada. **Sin comprobar:** la D1 y el objeto alojados (en especial, que las fechas de la copia y las de Supabase salgan escritas igual: eso lo dice `compare`), navegadores y teléfonos.

## 24. Quién confirma lecturas, si no se sabe: no se muestra (2026-12-27)

Corrección de privacidad, sin interruptor. Antes, si fallaba la consulta de quién confirma lecturas, la ruta lo tomaba como "sí".

- Ahora, sin saberlo de **las dos** personas, nadie ve "Visto" ni se marca como leído para la otra: al abrir, en la lista, al enviar, desde el objeto y desde la copia de D1. La conversación abre igual.
- El objeto no guarda esa falla como respuesta: solo acepta los dos valores conocidos, y la siguiente vez se pregunta otra vez.
- La pantalla empieza sin "Visto" y lo muestra solo cuando el servidor lo confirma.

Prueba: `node --test tests/direct-chat/visto-sin-saber.test.mjs` y `mensajes-hilo-do.test.mjs`.
