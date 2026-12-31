# Tiempo real en Durable Objects

Fecha: 2026-12-24. Paso 6 de `salida-de-supabase.md`. **Apagado por defecto**: sin las variables de abajo, mensajes y avisos siguen en Supabase Realtime con las mismas consultas. Nada está creado en Cloudflare.

## 1. Qué usa hoy tiempo real

| Canal del navegador | Escucha | Quién lo provoca | Respaldo |
|---|---|---|---|
| Avisos (`notifications-live.ts`): campana, aviso flotante, `/notificaciones`, contador | filas propias de `notifications` | unas 20 rutas del servidor, triggers (mensaje, postulación, seguir, conversación con un negocio) y funciones de Pro | sondeo: 30 s sin canal, 2 min con canal |
| Globo de Mensajes (`use-direct-message-unread.ts`) | conversaciones propias, por sus dos lados | `/api/direct-chat` y las tarjetas de solicitudes y postulaciones | el mismo sondeo |
| Bandeja y conversación abierta (`direct-chat-inbox.tsx`) | conversaciones propias y mensajes de la abierta: nuevo, editado, eliminado, recibido, visto | lo mismo, `/api/direct-chat/mensaje`, `/api/block` | leer al unirse, al reconectar y al volver a la app |

**No usan tiempo real:** "escribiendo" y presencia (no existen en la aplicación), solicitudes, cotizaciones y empleos (llegan como aviso), conversaciones con negocios (aviso y lectura), Pro (sondeo o lectura al abrir; sus avisos entran por la campana) y "personas en vivo" del panel (`EN_VIVO`, sondeo).

## 2. Diseño

Un Durable Object **por persona** con las conexiones de todas sus pestañas, y un solo WebSocket por pestaña para todas las áreas. El servidor escribe en Supabase y después avisa al objeto de cada persona afectada. El objeto no guarda nada y duerme con las conexiones abiertas (hibernación).

| Pieza | Archivo |
|---|---|
| Objeto `CanalDePersona`, en su propio Worker | `cloudflare-worker-tiempo-real.js`, `wrangler.tiempo-real.jsonc` |
| Puerta del WebSocket, en el Worker principal | `src/lib/realtime/puerta.ts` |
| Permiso | `src/app/api/tiempo-real/route.ts` |
| Quién avisa a quién | `src/lib/realtime/emitir.ts`, `observar.ts` |
| Señales posibles | `src/lib/realtime/senales.ts` |
| Navegador | `src/lib/realtime/canal.ts`, `src/hooks/use-mensajes-por-canal.ts`, `shared-channel.ts` |
| Enlace al desplegar | `scripts/cloudflare/realtime-binding.mjs` |

- **Qué viaja:** solo qué cambió (`mensaje`, `hilo`, `bandeja`, `visto`, `recibido`, `nuevo`, `cambio`), el id de la conversación y una hora. Nunca un texto: el navegador vuelve a pedir a las rutas de siempre. Por eso una señal repetida no duplica un mensaje. Hoy Supabase manda la fila entera.
- **Avisos:** el cliente de servicio de la base se observa (`conAvisos`): toda escritura en `notifications` que sale bien avisa a su dueño, sin una llamada en cada ruta.
- **Si falla:** a los dos intentos fallidos abre el canal de Supabase y sigue probando a 1 s, 4 s, 15 s, 1, 5 y 10 min (±25 %). Cuando funciona, cierra el de Supabase. Una conexión que dura menos de 30 s cuenta como falla: no hay bucle.
- **Al dormir y volver:** oculta menos de 2 min, conserva la conexión; más, la cierra. Al volver comprueba que responda y lee una vez lo que pudo faltar.
- **Si se pierde una señal:** el globo se confirma cada 2 min, los avisos cada minuto, y con Mensajes abierto la lista y la conversación se leen cada 2 min.

## 3. Permisos

| Regla | Dónde está | Prueba (`tests/direct-chat/`) |
|---|---|---|
| Otra página web no puede abrirlo | `puerta.ts` y la ruta: `Origin` exacto | `tiempo-real-do`: "a page of another site…" |
| Sesión viva, cuenta activa y doble factor, **antes** de aceptar | ruta: `knownSession` (con las sesiones en D1, un "sí" claro no se pregunta otra vez: `cuenta-sin-repetir.md`); middleware: `enforceApiMfa` | "without a live session…" |
| Solo el canal propio: la persona sale de la sesión, no hay parámetro | ruta y `puerta.ts` | "asking for another person's channel…" |
| De una conversación solo se enteran sus dos personas, que salen de la fila escrita | `emitir.ts` | "a third account hears nothing…"; `tiempo-real-emision`: "somebody who is not in the conversation…" |
| El navegador no emite: lo que mande corta su canal | objeto, `webSocketMessage` | "a browser cannot speak…" |
| El permiso dura lo que el token, máximo 30 min | ruta y objeto (`alarm`, y otra vez al enviar) | "the channel ends with its token…" |
| Cerrar o desactivar la cuenta corta los canales | `cerrarCanales` | "closing the account…" |
| 10 conexiones por cuenta y 30 aperturas por minuto | objeto | "ten channels per account…" |

No hay suscripción por conversación: el permiso no se decide una vez al entrar, sino en cada señal. **Lo que se acepta:** una sesión cerrada desde otro aparato sigue recibiendo señales (sin contenido) hasta 30 min; hoy, hasta que vence el token. Lo que pida después ya no se le contesta.

## 4. Encender (primero test; producción, de noche)

1. GitHub, *Settings* → *Environments* → `test` → *Environment variables*: `TIEMPO_REAL_AVISOS=1`. Después, por separado, `TIEMPO_REAL_CHAT=1`.
2. Desplegar esa rama. El paso "Realtime: deploy the Durable Object Worker" crea `contratacr-tiempo-real-preview` (producción: `contratacr-tiempo-real`) con su migración `v1`, y cada Worker debe decir `realtime: … bound`. Usa la llave de Cloudflare que ya existe.
3. Comprobar: en el navegador, *Red* → *WS*, una sola conexión a `/api/tiempo-real` con código 101 y ninguna a `supabase.co/realtime`.

La migración vive solo en el Worker nuevo: el principal, Pro y auxiliar llevan un enlace y pueden volver a una versión anterior. Sin variables, el próximo despliegue no crea ni cambia nada de esto. Solo cuando cambia el código del objeto se vuelve a desplegar, y ese despliegue desconecta a todos: se reconectan solos.

**Si el paso 2 no logra desplegar el objeto,** avisa con una advertencia y los tres siguen en Supabase.

## 5. Regresar

- Variable en `0` (o borrarla) y desplegar. De inmediato: Cloudflare → cada uno de los tres Workers → *Deployments* → la versión anterior → *Rollback*.
- Las páginas ya abiertas conservan su conexión, sin señales, hasta 30 min; mientras tanto las cubre la lectura cada 1 o 2 min. Al recargar usan Supabase.
- No se movieron datos. La publicación `supabase_realtime` queda igual y no debe quitarse mientras Supabase sea el respaldo.

## 6. Consumo (estimación, no medido)

Precios de Cloudflare leídos el 2026-12-24, Workers Paid, para toda la cuenta y por mes: 1 millón de pedidos a objetos (después 0,15 USD por millón), 400 000 GB-s (después 12,50 USD por millón) y 50 millones de filas escritas. Los mensajes que entran cuentan 20 a 1; los que salen, nada; dormido no se cobra duración. Lo comparten el contador en vivo y los límites de uso.

Supuesto por persona activa al día: 10 aperturas con su alarma, 36 latidos y 40 señales, o sea unos 62 pedidos y 10 filas. La duración depende de cuánto tarda el objeto en dormirse, y eso no se midió: el caso alto supone 10 s despierto en cada evento.

| Personas con sesión por día | Pedidos | GB-s, caso alto | Costo extra |
|---|---|---|---|
| 100 | 0,2 millones | 225 000 | 0 |
| 1 000 | 1,9 millones | 2,3 millones | de 0,15 a 23 USD |
| 5 000 | 9,3 millones | 11 millones | de 1,25 a 137 USD |

Si el caso alto fuera el real, lo primero es no avisar a quien no tiene conexión abierta.

**En Supabase:** se van los canales. Cada apertura hace tres llamadas (cuenta, perfil y doble factor); los avisos se sondean cada minuto en vez de cada dos; un aviso nuevo se lee una vez más para mostrar su texto.

## 7. Qué falta

- **Avisos que solo escribe SQL** (inventario del 2026-12-26; la lista de funciones, en `puerta-de-avisos.md`, sección 3). Los que no emiten señal aparecen con el sondeo, cerca de un minuto después.

| Aviso | ¿Llega al instante con `TIEMPO_REAL_AVISOS=1`? |
|---|---|
| Mensajes directos y conversaciones con un negocio | Sí, lo dice la ruta que envía |
| Postulaciones | Sí, a quien publicó y, con `NOTICES_FROM_SITE=1`, a todas las personas que toca |
| Pregunta sobre un servicio sugerido (`avisarAclaracion`) | Sí. La función dice cuántas personas, no cuáles: se consultan después de responder. Si una ya tenía esa pregunta, recibe una señal de más, sin contenido |
| **Respuesta de soporte** (`support_reply_once`) | **Sí, desde el 2026-12-26.** La persona sale del caso guardado, no del pedido; sin consultas nuevas y sin esperar al correo. Pedida otra vez, se señala otra vez y el aviso sigue siendo uno |
| Atención al equipo (`notify_admin_attention`) | Solo con `NOTICES_FROM_SITE=1` |
| Correo de verificación enviado (`finish_email_delivery`) | **Sí, desde el 2026-12-31.** La persona sale del correo reservado; sin consultas nuevas. Si el envío quedó en duda y lo confirma el aviso del proveedor (`record_email_delivery_event`), lo encuentra el sondeo |
| Citas, recordatorios y cuotas de Pro | **Sí, desde el 2026-12-31.** La función no dice a quién avisó: después de ella (las de `RECIBOS`, `avisar-escritura.ts`) se leen los recibos escritos desde que empezó, una consulta más, después de responder. Sin recibos nuevos no se avisa a nadie; las de recordatorios y cuotas dicen cuántos crearon y con cero no se consulta. La consulta es por hora: quien reciba un recibo en esos mismos segundos por otra operación recibe una señal de más, sin contenido. Con los negocios en sus objetos, el aviso ya pasa por la puerta de avisos. Un recordatorio que se invalida (cambia, no es nuevo) lo encuentra el sondeo |

  Si una función nueva de SQL llega a escribir un aviso de Pro, va en `RECIBOS`.

  Se eligió soporte primero por ser el que puede recibir cualquier cuenta y porque ya se sabe de quién es el caso. No lleva variable propia: apagar `TIEMPO_REAL_AVISOS` lo devuelve al sondeo. Seguir a un profesional y actividad publicada ya no avisan (210).
- Una promoción a más de 300 personas avisa en vivo a las primeras 300.
- Los mensajes siguen guardados en Supabase: pasarlos a D1 es el paso 7.
- "Escribiendo" y presencia no existen y no se agregaron.

## 8. Pruebas

- `tiempo-real-do.test.mjs`: Workers de verdad (workerd local) con la puerta, la ruta, la sesión y el objeto reales; solo el servidor de cuentas es inventado.
- `tiempo-real-emision.test.mjs`: rutas reales del chat y los avisos con una base inventada. Con `TIEMPO_REAL_ROOT=<otra copia>` imprime las consultas con todo apagado, para compararlas con una versión anterior: son iguales a las de `09e74780`.
- `tiempo-real-navegador.test.mjs`: conexión, respaldo, esperas, dormir y volver, con reloj y WebSocket falsos.

**Sin comprobar:** navegadores e iPhone o Android de verdad; el despliegue y la migración en Cloudflare; el WebSocket a través del Worker compilado con OpenNext; Supabase Realtime real como respaldo; el tamaño final del Worker principal; el consumo.

## Reparto entre Workers (2026-12-24)

`/api/tiempo-real`, `/api/archivos/*`, `/api/aseguradoras`, `/logos-negocio/*` y `/api/support/guest/<id>/archivo` corren en el Worker auxiliar (`AUX_PATH` y `select-worker-routes.mjs`): cada ruta nueva lleva su propia copia de las bibliotecas (unos 200 KB) y el principal pasaba de su tope. El WebSocket lo sigue abriendo el principal, que pide el permiso al auxiliar.
