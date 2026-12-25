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
| Soporte | No entra aquí: usa otras tablas |
| Pro | No usa esta función |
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
