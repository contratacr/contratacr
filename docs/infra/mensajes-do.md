# Mensajes directos en Durable Objects, en sombra

Fecha: 2026-12-25. Primera etapa del paso 6 de `escrituras-d1.md`, sección 11. **Apagado por defecto** (`MENSAJES_DO`) y, encendido, **por conversación**. Sin SQL en Supabase; una migración de D1 (`0029`).

## 1. Qué hace y qué no

Supabase sigue guardando, ordenando y contestando. Hay un objeto por conversación que recibe el mismo envío **al mismo tiempo**, le pone su número y anota la llave. Cuando Supabase contesta, se le cuenta qué quedó guardado y dice si es distinto. **Nadie lee mensajes del objeto y nadie lo espera:** si falla o tarda, el mensaje sale igual.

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

**El objeto guarda** quién, la llave, la hora, el identificador y una huella del contenido. **Nunca el texto, ni el nombre de un archivo.** Se borra a los 7 días. Los archivos y las notas de voz siguen donde están, con sus permisos de siempre.

## 4. Permisos

- Las rutas revisan primero, igual que hoy. El objeto **vuelve a revisar** en cada entrada: solo las dos personas de la conversación, que salen de la fila y no del pedido, y no se pueden cambiar después.
- Escribir y editar, solo con la conversación abierta. Editar y eliminar, solo quien lo escribió. Desbloquear, solo quien bloqueó. Eliminado gana a editado.
- Ninguna entrada devuelve lo guardado. Soporte y administración no tienen entrada.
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
