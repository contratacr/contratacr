# Chat en Cloudflare: plan (sin código)

Fecha: 2026-12-24. Parte del paso 7 de `salida-de-supabase.md`. Nada de esto está hecho.

## 1. Lo que pone hoy la base

| Pieza | Qué hace |
|---|---|
| `direct_conversations`, `direct_messages`, `user_blocks` | datos |
| `send_direct_message_atomic`, `send_direct_voice_message_atomic` | insertan el mensaje y los contadores de la conversación en una sola transacción |
| Trigger `direct_message_recipient_notification` | crea o actualiza el aviso (uno por conversación), y de ahí nace el push |
| Trigger `trg_sync_direct_message_notice` | marca leído o quita el aviso al leer o borrar la conversación |
| Trigger `moderation_messages` | revisa el texto antes de guardar |
| RLS | cada quien, sus conversaciones |

## 2. Orden

1. **Copia de lectura**, como `avisos-d1.md`: área `chat` con las tres tablas, SQL de notas y D1 privada. Leen de ella la bandeja y el historial; enviar, editar, eliminar, marcar y bloquear siguen en Supabase. Regla de `fresco` obligatoria después de cada señal. Permiso en una sola función: participa en la conversación, no la borró, cuenta activa y doble factor.
2. **Escritura en Cloudflare**, solo cuando los avisos, el push y las cuentas ya puedan escribirse allí. Un Durable Object por conversación ordena los envíos (reemplaza la transacción), guarda primero en su almacenamiento y luego en D1.
3. **La noche del cambio:** última copia, comparar, escribir en Cloudflare con escritura de respaldo a Supabase 14 días.

No pasar a escribir en D1 con escritura doble desde la ruta: si una de las dos falla, se pierde o repite un mensaje, y los triggers de Supabase mandarían un segundo push.

## 3. Lo que no puede fallar

- Cada envío lleva una llave del cliente: repetirlo no duplica mensaje, aviso ni push.
- Contadores de no leídos iguales antes y después (comparar por conversación).
- "Otra cuenta no puede" leer, escribir, adjuntar ni borrar; bloqueados y cuentas cerradas tampoco.
- Al eliminar una cuenta: lo mismo que hoy (migración 166 y `direct-chat/voz-r2.ts`), también en el objeto y en D1.
- Adjuntos y voz: pasan por `archivos-r2.md` antes.

**Pendiente de decidir:** cuánto historial guarda el objeto y si la búsqueda en mensajes se hace en D1.
