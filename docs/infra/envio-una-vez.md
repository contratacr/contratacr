# Un mensaje enviado dos veces se guarda una vez

Fecha: 2026-12-25. Paso 1 del orden de `escrituras-d1.md`, sección 11. Todo en Supabase, sin variables: funciona al aplicar la 840. **Nada aplicado todavía.**

## 1. Cómo funciona

- El teléfono o navegador crea una **llave** por mensaje (`sendKey`) y la conserva hasta saber que llegó: otro toque, un reintento o abrir de nuevo la página con el borrador usan la misma (`src/lib/direct-chat/llave-de-envio.ts`; guarda la llave y una huella, no el texto; vence al día). Otro texto, otro archivo u otra conversación es otra llave. Si la persona borra lo escrito, también.
- La base (`send_direct_message_once`, 840) la hace única por **persona y conversación**. La segunda llamada recibe el mensaje ya guardado: ni otro aviso, ni otro push, ni otro "sin leer".
- Dos a la vez: la segunda espera el candado de la conversación y encuentra lo de la primera.
- Misma llave con **otro contenido**: 409, no se da por enviado. El texto queda en el campo y sale con otra llave.
- Las llaves viven en `direct_message_sends`, dos días. No es una columna de `direct_messages`: la copia del chat en D1 no se entera.

## 2. Quién envía

| Quién | Llave |
|---|---|
| Mensajes, en la web y en la app (abre el mismo sitio): texto, archivos, primer mensaje a un profesional | Sí |
| Nota de voz | Sí. El reintento sube el audio otra vez: queda el primero y se borra el segundo. Si la base no contestó, el audio no se borra |
| "Solicitar cotización" a un profesional | Sí. La llave es además el número de la solicitud: dos toques dejan una solicitud y una tarjeta |
| Enviar o cambiar una propuesta | Sí: una tarjeta |
| Postularse a un empleo | No hace falta: una postulación por persona y empleo, y la tarjeta va después de guardarla |
| Asistente | No envía mensajes: abre WhatsApp o la pantalla |
| Mensajes con negocios (`dir_place_threads`): mensaje, cotización, respuesta, privado a quien reseñó | Ya la tenían (`actionId`). Faltaba el caso de dos a la vez, que podía abrir dos cotizaciones; la 840 lo cierra |
| Soporte: abrir un caso, contestar, reabrir; la respuesta del equipo; un caso de Pro | Sí, con otras tablas (844): sección 7 |
| Lo demás de Pro | No usa esta función |
| Página abierta desde antes, app con una versión anterior | Sin llave: igual que hoy |

## 3. Si se cortó la respuesta

La primera llamada pudo guardar el mensaje y no llegar a mandar el correo de "le escribió". El reintento lo pide otra vez con la llave del mensaje: la cola de correos no repite. WhatsApp no tiene llave y no se repite. El contacto que se cuenta en Estadísticas lleva el número del mensaje: se cuenta una vez.

## 4. Permisos

La función revisa lo mismo que el envío, y **antes** de mirar la llave: participante y conversación abierta. La llave de otra persona, o de otra conversación, no devuelve nada ajeno: es un mensaje nuevo de quien envía. Bloqueada, tampoco devuelve el que ya estaba. No dice si la otra persona lo leyó. La tabla y la función son solo para la llave de servicio.

## 5. Aplicar y regresar

El orden no importa:

- **Primero el código:** sin la función, el sitio lo nota y envía como antes. Cuesta una pregunta de más por mensaje hasta aplicar la SQL.
- **Primero la SQL:** nadie llama la función nueva; las de siempre no cambian. En los mensajes con negocios la mejora empieza de inmediato, también para páginas viejas.
- **Regresar:** `docs/infra/rollback/840_message_sent_once.sql`, con el código que sea. No toca ningún mensaje.

## 6. Probado

`chat-d1.test.mjs` y `contactos-d1.test.mjs` (rutas y SQL reales, base en memoria). Con Postgres 17 local y conexiones de verdad:

| Prueba | Resultado |
|---|---|
| 15 mensajes, 8 llamadas a la vez cada uno, con llave | 15 mensajes, 15 sin leer, 1 aviso |
| 2 llamadas a la vez sin llave | 2 mensajes, como hoy |
| 10 cotizaciones a un negocio, 5 llamadas a la vez, antes de la 840 | 48 |
| Lo mismo con la 840 | 10 |

**Sin comprobar:** la 840 en el Postgres alojado; navegadores y teléfonos.

## 7. Soporte (844)

**Sin aplicar:** `supabase/migrations/844_support_sent_once.sql`. No depende de la 843.

- **Abrir un caso** (`support_open_once`) deja el caso y sus dos primeros mensajes juntos. Repetido, devuelve el mismo caso.
- **Contestar o reabrir** (`support_reply_once`) deja el mensaje y el estado del caso juntos. Un reintento que llega tarde no vuelve a abrir un caso ya cerrado. La respuesta del equipo deja además el aviso a la persona en la misma transacción, y el push sale de ese aviso.
- **Correos:** cada uno lleva el número del caso o del mensaje. El reintento lo pide otra vez, por si la primera llamada no llegó a mandarlo, y la cola no lo repite. También el que lleva los archivos al buzón.
- **Si la base no contestó,** el servidor pregunta una vez más con la misma llave antes de seguir.
- La llave vive en la página, no en el teléfono: soporte no guarda borradores, y al recargar se ve si el mensaje llegó. Otro texto u otro archivo es otra llave.
- **Asistente:** abre casos sin llave, como antes; ya tiene su propia revisión de "Confirmar" repetido. Cerrar un caso desde el panel no lleva llave de envío, pero el correo y el aviso salen con la del caso y su última respuesta: dos toques a la vez dejan un correo y un aviso, y el cierre automático usa la misma. El mensaje del hilo también queda una vez (`correo-do.md`, sección 5).

**Permisos.** Primero se revisa de quién es el caso y después la llave. La llave cuenta por lado (cuenta, sin cuenta, equipo), por quien envía y por caso: la de otra persona no devuelve nada, es un envío nuevo o "no encontrado". Sin cuenta, la llave de abrir solo vale junto con el mismo correo y el mismo contenido, así que por sí sola no dice nada. Un caso que pasó a una cuenta ya no se contesta con el enlace privado. Los archivos siguen con su permiso de siempre, y solo se aceptan rutas de ese caso. `support_sends` guarda huellas, no textos; se borra con el caso, con la cuenta y a los dos días.

**Aplicar y regresar.** El orden con el código no importa: sin la SQL, sin llave o con una página vieja se escribe como antes. Regresar es `docs/infra/rollback/844_support_sent_once.sql`; no toca ningún caso.

| Probado con 16 conexiones de verdad | Queda |
|---|---|
| 10 casos, 8 llamadas cada uno | 10 casos, 20 mensajes |
| 10 respuestas de la persona, 8 llamadas cada una | 10 mensajes |
| 10 respuestas del equipo, 8 llamadas cada una | 10 mensajes, 10 avisos, 10 push |
| La persona y el equipo con las mismas 10 llaves | 20 mensajes, 10 avisos |
| 1 caso y 1 respuesta, 8 llamadas, con una cuenta de administración | 1 aviso del panel cada uno |

Las rutas completas, con y sin la SQL: `cuenta-d1.test.mjs`. **Sin comprobar:** la 844 en el Postgres alojado, navegadores y teléfonos, y la entrega real de los correos.
