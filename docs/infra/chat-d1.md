# Chat en Cloudflare D1

Fecha: 2026-12-24. Parte del paso 7 de `salida-de-supabase.md`. **Apagado por defecto** y sin nada aplicado: sin las variables, el chat hace las mismas consultas de antes. Mismo diseño que `areas-d1.md`: Supabase sigue mandando y D1 es una copia para leer.

## 1. Qué entra

| | |
|---|---|
| Área | `chat`: `direct_conversations`, `direct_messages`, `user_blocks`, en la base privada `contratacr-datos(-test)` |
| Variables | `CHAT_D1_SYNC` copia, `CHAT_D1_READ` lee (hacen falta las dos; solo `1` enciende) |
| SQL | `supabase/migrations/824_chat_copies.sql` (después de la 808); reversa en `docs/infra/rollback` |
| D1 | `cloudflare/d1/datos/migrations/0015_chat.sql` |
| Lee de la copia | en `/api/direct-chat` GET: la bandeja (abiertas y archivadas) y el historial que no tiene nada pendiente (`src/lib/direct-chat/copia.ts`) |
| Escribe | igual que antes, en Supabase. Editar, eliminar, archivar, bloquear y desbloquear copian antes de responder (editar y eliminar para todos copian también el aviso de ese mensaje, si el área `avisos` está encendida); un envío, justo después; lo demás, en la corrida del minuto |

**No entran los archivos.** De un adjunto o una nota de voz solo va la ruta que ya estaba en la fila.

## 2. Qué sigue en Supabase, y por qué

| | Motivo |
|---|---|
| Enviar (texto, adjunto, voz; una sola vez: `envio-una-vez.md`) | la transacción única pone mensaje y contadores, y sus triggers crean el aviso y el push. Escribir dos veces desde la ruta podría perder o repetir |
| Marcar recibido y leído, y el contador de no leídos (`conteo=1`) | un número atrasado haría reaparecer o perder pendientes |
| Abrir un hilo con algo por marcar | se escribiría sobre mensajes que la copia quizá no mostró |
| Permiso de cada conversación, y las decisiones antes de escribir | la fila se lee en vivo |
| Bandeja de bloqueados, notas de voz, adjuntos (`files/access.ts`) | permisos sobre archivos |
| `GET /api/block`, avisos, push, cola de correo | no son parte de esta copia |

`user_blocks` se copia para la mudanza; hoy ninguna pantalla la lee de D1.

## 3. Cuándo contesta la copia

La copia va hasta un minuto atrás (si la corrida falla, se acepta con hasta 10 minutos). El navegador la permite con `copia=1` (`src/lib/direct-chat/copia-cliente.ts`) solo si en los últimos dos minutos no abrió ni volvió a mirar la página, no llegó ninguna señal y la persona no hizo nada. Toda recarga silenciosa (señal, repaso, reanudar) pregunta a Supabase. Una página abierta con la versión anterior nunca pide la copia.

El historial, además, sale de la copia solo si el mensaje más nuevo que tiene es el que nombra la conversación en vivo, no hay ninguna marca de recibido o leído pendiente de ninguno de los dos lados y son 1000 mensajes o menos.

**Límite conocido:** si una señal se pierde, la bandeja puede ir un minuto atrás (10 si la corrida falla); y una tarjeta o una cita que se agrega justo después del mensaje puede tardar lo mismo.

## 4. Permisos

La copia no tiene RLS: cada consulta lleva a la persona. Con `CHAT_D1_READ` encendida, `GET /api/direct-chat` comprueba la cuenta en vivo antes de contestar la bandeja, el historial, el conteo y los bloqueados.

| Regla | Prueba (`tests/direct-chat/chat-d1.test.mjs`) |
|---|---|
| Solo participantes leen, escriben, cambian o borran; sin sesión, nada | "another account cannot…" (apagado y encendido) |
| Cuenta cerrada o sin segundo factor no lee | "with the copy on, a closed account…" |
| Quien queda bloqueado pierde la conversación al instante | "a block is in the copy at once…" |
| Lo eliminado "para mí" y la conversación eliminada no vuelven | "editing, deleting and hiding…", "archiving, deleting…" |
| Un archivo retirado por moderación no tiene dirección | "a file removed by moderation…" |

Los envíos y demás escrituras, y las rutas de adjuntos, voz y `GET /api/block`, se validan igual que antes.

## 5. Cuenta eliminada

Sus conversaciones, mensajes y bloqueos se borran en Supabase (cascada y migración 166), los triggers lo anotan y `process.ts` copia antes de terminar (`refreshAreas()`). **Con el área apagada no se copia nada:** si se apaga y no se va a volver a usar, vaciar las tres tablas en `contratacr-datos`.

## 6. Encender, en test

1. Los pasos 1 a 4 de `encender-d1-en-test.md`; la base `datos` debe tener la 0015 y Supabase la 824.
2. `CHAT_D1_SYNC=1` en el ambiente de GitHub, desplegar. Esperar `complete = 1` del área `chat`.
3. `node scripts/data-d1/compare.mjs --project=<ref> --areas=chat` debe dar `0 differences`. Los no leídos por conversación son columnas comparadas una a una.
4. `CHAT_D1_READ=1`, desplegar, revisar (`docs/testing-notes.md`).

## 7. Regresar

- Con despliegue: `CHAT_D1_READ=0`.
- De inmediato: `update copy_state set v='apagada' where area='chat' and k='schema'` en D1; vuelve con `v='1'`.
- Quitar el SQL: las dos variables en `0` y desplegado, la reversa de la 824 **antes** que la de la 808.

No se mueve ningún dato: Supabase siempre está completo.

## 8. Lo que falta

Empezado solo en sombra y apagado: `mensajes-do.md`.

**Escritura en Cloudflare**, solo cuando avisos, push y cuentas puedan escribirse allí: un Durable Object por conversación ordena los envíos, guarda primero en su almacenamiento y luego en D1; cada envío con una llave del cliente. La noche del cambio: última copia, comparar, escribir en Cloudflare con respaldo a Supabase 14 días. Adjuntos y voz pasan antes por `archivos-r2.md`. Falta decidir cuánto historial guarda el objeto y si la búsqueda en mensajes se hace en D1.

## 9. Sin comprobar

La 824 en el Postgres alojado, la D1 real, el tamaño y tiempo de la primera copia, navegadores y teléfonos.
