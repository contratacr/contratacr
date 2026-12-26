# Mensajes directos en Durable Objects, en sombra

Fecha: 2026-12-25; la lectura (sección 11), 2026-12-26. Primera etapa del paso 6 de `escrituras-d1.md`, sección 11. **Apagado por defecto** (`MENSAJES_DO`) y, encendido, **por conversación**. Sin SQL en Supabase; una migración de D1 (`0029`). Que el objeto guarde primero un mensaje de texto: sección 12, aparte y también apagado.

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

Siguen por el camino de hoy: fotos, notas de voz, tarjetas, editar, eliminar, marcar leído y los envíos sin llave (páginas y apps de antes).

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

**Regresar al instante, sin publicar:** `update message_object_state set v = 'off' where k = 'write';`. Vale desde el siguiente mensaje; lo que esperaba sale antes que él. Para quitarlo del todo: esperar a que la consulta de arriba dé 0, la variable en `0`, publicar y después la reversa de la 854. Mientras esté el objeto (`MENSAJES_DO=1`), la tarea de cada minuto entrega lo pendiente aunque la variable esté en `0`.

### Costo

Por mensaje: 2 pedidos más al objeto y unas 6 filas escritas en él, y en D1 2 viajes y unas 4 filas. **Cuánto tarda de más no se midió.**

### Límites conocidos

- Si Supabase no contesta desde el principio, la ruta no puede leer la conversación y rechaza como hoy. El tramo cubre la caída o lentitud **al guardar**.
- Mientras espera, la lista de conversaciones no muestra ese mensaje al recargar; la conversación sí.
- Si fallan a la vez D1 y el objeto, nadie sabe si hay algo en espera y el envío se rechaza, aunque Supabase esté bien.
- Un mensaje rechazado no se puede quitar de la pantalla: se va solo en 7 días, o al volver a enviarlo.
- El primer contacto de un cliente que llega tarde, sin su petición, no se cuenta en las estadísticas: no se sabe si aceptó que se midiera.

### Pruebas

`node --test tests/direct-chat/mensajes-buzon-do.test.mjs`: 14 pruebas con el objeto real en workerd, las rutas y el SQL reales. Lo que queda en Supabase se compara con lo de hoy: mensaje, conversación, aviso, push, correo y conteo. 72 mensajes de dos personas a la vez con las llamadas fallando al azar: cada uno una vez y en su orden. También cada llamada cortada antes, después, tarde o que llega cuando ya nadie espera, D1 o el objeto caídos, el objeto reiniciado, bloqueo con mensajes en espera, 200 en espera a la vez y "otra cuenta no puede" en cada entrada. Se quitaron 58 condiciones una por una y en las 58 una prueba falla.

**Sin comprobar:** Cloudflare de verdad, varias conexiones reales a la vez en Postgres, el tiempo que agrega, navegadores y teléfonos.

## 13. Lo que sigue, en este orden

1. **Aceptar con Supabase caído desde el principio:** el objeto ya guarda quiénes participan; le falta saber si está bloqueada, y las sesiones y cuentas en D1.
2. **Que la lista y el contador muestren lo que espera** a quien lo escribió, y poder quitar uno rechazado.
3. **Fotos y notas de voz:** el archivo se sube antes, como hoy; el objeto guarda la ruta. Borrarlo solo cuando el mensaje está eliminado en los dos lados.
4. **Editar, eliminar, leído, bloquear:** primero en el objeto, con la misma cola. Un bloqueo tiene que valer en los dos lados al momento.
5. **Que mande el objeto:** cuando cuentas y avisos se escriban en Cloudflare. El aviso, el push y los no leídos nacen hoy en la transacción de Supabase; hasta entonces la otra persona espera a que Supabase lo tenga. Falta mudar cada conversación con su historial.
