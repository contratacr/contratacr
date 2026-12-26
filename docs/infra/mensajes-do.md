# Mensajes directos en Durable Objects, en sombra

Fecha: 2026-12-25; la lectura (sección 11), 2026-12-26. Primera etapa del paso 6 de `escrituras-d1.md`, sección 11. **Apagado por defecto** (`MENSAJES_DO`) y, encendido, **por conversación**. Sin SQL en Supabase; una migración de D1 (`0029`).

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

Quedan una lectura completa cada 10 minutos y la revisión de la cuenta. **La lista de conversaciones no cambia:** 4 o 5 consultas por repaso, y ahora es lo que más pesa en Mensajes. Un objeto solo conoce su conversación.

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

## 12. Lo que sigue: que el objeto guarde primero

No se hizo: el aviso, el push, los no leídos, el correo y la lista salen hoy de la misma transacción que guarda el mensaje en Supabase. En este orden:

1. **Requisitos:** cuentas y avisos escribiéndose en Cloudflare, y dos semanas de sombra con las `dif_` en cero o explicadas.
2. **Una conversación manda desde su objeto** cuando tiene su historial completo. El objeto pone `id`, hora (siempre mayor que la anterior) y llave, y contesta. Una sola condición dice quién manda, como `leads` en `escrituras-d1.md`.
3. **La cola vive en el objeto**, en la misma transacción del mensaje, y sale en orden: el siguiente no se envía hasta que Supabase confirme el anterior. En Supabase, una función que recibe `id`, hora y llave y no repite.
4. **Bloqueo y cuenta cerrada:** el bloqueo se escribe primero en el objeto; la cuenta se revisa en cada envío. Lo que Supabase rechace no se quita en silencio: se le dice a quien lo escribió.
5. **Lista y contador**, que hoy leen de `direct_conversations`: el objeto actualiza la copia de D1 con cada mensaje. Sin esto, el mensaje existiría y la lista no lo mostraría.
6. **Fotos y notas de voz:** el archivo se sube antes, como hoy; el objeto guarda la ruta. Borrarlo solo cuando el mensaje está eliminado en los dos lados.
7. **Regreso:** la conversación deja de aceptar en el objeto, se envía lo pendiente y Supabase vuelve a mandar. Mientras quede algo por enviar, no se puede devolver.

La sección 11 ya dejó hecho lo primero de esa lista: el objeto guarda la conversación, sabe a quién dársela y se entera de cada cambio antes de que se escriba.
