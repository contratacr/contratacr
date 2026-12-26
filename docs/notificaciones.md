# Notificaciones: qué se avisa, qué dice y qué abre

Inventario al 2026-12-24. Regla: **todo aviso del teléfono es una fila de Notificaciones, con el mismo título, texto y destino.**

## Cómo funciona

1. Cualquier fila nueva en `notifications` entra a la cola `notification_push_outbox` (trigger de la migración 167). Con `data.push_suppressed: true` queda solo en la app.
2. La cola se vacía apenas se responde en los chats, los mensajes a negocios y las postulaciones; lo demás, en la siguiente ronda programada (`wrangler.jsonc`). Lo que espera más de 6 horas no se envía.
3. `src/lib/push/worker.ts` arma título y texto con `localizedNotificationCopy`, igual que la lista, en el idioma de cada teléfono (`user_push_tokens.locale`, migración 807; sin dato, español). Un mensaje que ya se leyó en el chat no suena.
4. El destino sale siempre de `src/lib/notification-link.ts`: `notificationHref` para la app y `notificationPushHref` para el teléfono. **Si una pantalla cambia de lugar, se cambia ahí.** Los avisos viejos y los de `/es/…` pasan por la misma función.

### El toque

| Estado | Qué pasa |
|---|---|
| Web (campana, lista o aviso flotante) | Abre el destino. Los avisos de una línea (`NOTICES_IN_A_CARD`) abren una tarjeta en la lista |
| App en primer plano o en segundo plano | `push-token-manager.tsx` abre el destino. Si Mensajes, Soporte o la bandeja del negocio ya estaban abiertos, cambian a lo pedido |
| App cerrada | El toque se entrega al arrancar; se espera la sesión y se abre una sola vez |
| Sin sesión | La pantalla pide iniciar sesión y vuelve al destino. Si el inicio de sesión llevó a otra parte, se abre después (hasta 10 minutos) |
| Android entrega otra vez el mismo toque | Se ignora (número del envío) |

La flecha de una conversación abierta así lleva a la lista de Mensajes.

### Mensajes: un aviso por conversación (migración 806)

- El título es quien escribió: el nombre del negocio o, si no tiene, el de la persona. En los negocios del directorio, el negocio ve solo el primer nombre del cliente.
- El texto es el mensaje; sin texto, "Foto", "2 fotos", "Archivo", "2 archivos" o "Nota de voz (0:23)".
- Otro mensaje actualiza el aviso y vuelve a sonar. Leer el chat lo marca leído. Eliminar la conversación lo quita.
- El contador de Notificaciones cuenta conversaciones con mensajes sin leer; el de Mensajes, los mensajes.

## Inventario

"Push" = llega al teléfono. Todos tienen su fila en Notificaciones.

| Aviso (`type`) | Lo origina | Recibe | Título | Texto | Destino | Push |
|---|---|---|---|---|---|---|
| `direct_message` | Trigger de `direct_messages` (806) | La otra persona del chat | Quien escribió | El mensaje | `/mensajes?conversation=ID` | Sí |
| `dir_message_received` (al negocio) | `dir_place_thread_notify` (806) | Administradores del negocio | "Ana · Negocio" | El mensaje | `/dashboard/negocio/mensajes?conversacion=ID` | Sí |
| `dir_message_received` (al cliente) | Igual | Cliente | El negocio | El mensaje | `/mis-mensajes?conversacion=ID`, que abre `/mensajes` | Sí |
| `dir_quote_received` | Igual | Administradores del negocio | Nueva solicitud de cotización | Quién, a qué negocio y qué pide | `/dashboard/negocio/mensajes?conversacion=ID` | Sí |
| `new_project` | `api/projects` | Profesionales de la categoría | Nueva solicitud | Título y categoría | `/solicitudes/ID` | Sí |
| `proposal_received`, `proposal_updated` | `api/projects/proposals` | Cliente | Nueva propuesta / Propuesta actualizada | Quién y para qué solicitud | `/solicitudes/…` | Sí |
| `project_proposal_accepted` | Igual | Profesional elegido | Le eligieron | Solicitud | `/solicitudes/…` | Sí |
| `project_proposal_declined` | Igual | Los demás | Solicitud cerrada | Solicitud | `/solicitudes/…` | Sí |
| `project_cancelled` (por el cliente) | `api/projects` | Quien envió propuesta | El cliente cerró la solicitud | Solicitud | `/solicitudes/ID` | Sí |
| `project_cancelled` (por inactividad) | `api/projects` | Cliente | Cerramos su solicitud | Solicitud | Mis solicitudes, en esa | Sí |
| `new_job` | `lib/jobs/aviso-de-vacante` | Profesionales de la categoría | Nueva vacante | Puesto y categoría | `/empleos/ID` | Sí |
| `job_application` | Trigger (775) | Quien publicó | Nueva postulación | Quién y a qué puesto | Empleos, en ese postulante | Sí |
| `job_application_status` | Trigger (775) | Postulante | Postulación enviada / Actualización | Puesto y estado | `/empleos/ID/postular` | Sí |
| `job_application_status` (retiro) | Trigger (775) | Quien publicó | Postulación retirada | Quién y puesto | Empleos, en ese postulante | Sí |
| `job_application_status` (cierre, revisión) | `lib/jobs/aviso-de-cierre` | Postulantes / quien publicó | El empleo ya se cerró / Su empleo ya está publicado / Su empleo no se publicó | Puesto y motivo | La postulación / Mis empleos, en ese | Sí |
| `review_received` | `api/reviews` | Profesional | Nueva reseña recibida | Quién y estrellas | Reseñas de su perfil | Sí |
| `dir_review_received` | `lib/directory/owner-notices` | Administradores | Nueva reseña de su negocio | Negocio | Reseñas de ese negocio | Sí |
| `dir_review_replied` | Igual | Autor | El negocio respondió su reseña | Negocio | Reseñas de la ficha | Sí |
| `dir_reservation_received` | Igual | Administradores | Nueva reserva de mesa / Nueva persona en la lista de espera | Personas, día y hora | Reservas | Sí |
| `dir_listing_request_received` | `listing-request-notice` | Dueño del anuncio | Solicitud de visita, de prueba de manejo o interés | Anuncio | Inventario | Sí |
| `place_request_published`, `place_request_rejected` | `place-request-notice` | Quien lo pidió | Su negocio ya está en ContrataCR / Solicitud de negocio no aprobada | Negocio | La ficha / Notificaciones | Sí |
| `support_reply` | `api/admin/support`, `cierre-por-silencio` | Quien abrió el caso | Respuesta de soporte / Caso de soporte cerrado | Asunto | Soporte, en ese caso | Sí |
| `support_reply` (aclaración) | `request_service_clarification` (266) | Quien sugirió el servicio | Cuéntenos más sobre su servicio | Servicio | Soporte, en ese caso | Sí |
| `suggestion_approved`, `suggestion_rejected` | `api/admin/categories` | Quien sugirió | El servicio que sugirió ya está disponible / Sugerencia rechazada | Servicio y motivo | Tarjeta en Notificaciones | Sí |
| `verification_approved`, `verification_pending` | `lib/verification-notify` | Profesional | ¡Su identidad fue verificada! / Su verificación está en revisión | Detalle | Tarjeta en Notificaciones | Sí |
| `verification_rejected`, `verification_reverted`, `verification_outreach` | Igual | Profesional | No fue aprobada / Fue actualizada / Terminemos su verificación | Motivo | Verificación | Sí |
| `verification_appeal_received` | Igual | Administradores | Nueva apelación de verificación | Quién | `/admin/proveedores/ID` | Sí |
| `admin_attention` | `notify_admin_attention` (257) | Administradores | Según el caso | Texto general | La sección de administración | Sí |
| `counterparty_account_deleted` | `lib/account-deletion/counterparties` | La otra persona | Cuenta eliminada | Quién | Tarjeta en Notificaciones | Sí |
| `followed_professional_activity` | `aviso-de-promocion`, función de la 161 | Cercanos o seguidores | Nueva promoción cerca de usted / Nueva publicación de… | Título | `/promociones/ID` o la publicación | Sí |
| `invita_proyecto` | `invitacion-a-publicar` | Cuenta nueva | ¿Necesita a alguien? | Invitación | `/publicar-solicitud` | Sí |
| `completa_perfil`, `pide_resenas`, `agrega_precio` | `invitacion-a-publicar`, `empujones-del-perfil` | Profesional | Complete su perfil / Pida sus primeras reseñas / Agregue un precio de referencia | Qué falta | Pasos del perfil | Sí |
| `resena_google` | `invitacion-resena-google` | Cuenta con uso | ¿Nos deja una reseña? | Invitación | Tarjeta en Notificaciones | Sí |
| `pro_appointment_provider`, `pro_appointment_client` | Citas de Pro (294) | Las dos partes | Según el cambio | Detalle | La cita | No |
| `pro_appointment_reminder_*` | Recordatorio de 24 h (772) | Las dos partes | Recordatorio | Día y hora | La cita | Sí |
| `pro_payment_plan_client` | Plan de pagos (309) | Cliente | Cuota próxima a vencer / Cuota vencida | Fecha | El proyecto | No |

Una solicitud enviada a un profesional en particular y su propuesta llegan como mensaje de esa conversación (`direct_message`), no como otro aviso. Los correos (`avisarPorCorreoSinApp`) van aparte y solo a quien no tiene la app.

## Foto de quien escribe

| Dónde | Hoy | Con una versión nueva de la app |
|---|---|---|
| Notificaciones y campana | Foto, o iniciales si no tiene | |
| Android, app cerrada o en segundo plano | Firebase la muestra como ícono grande; al abrir el aviso, como imagen | Foto redonda y estilo de conversación (`MessagingStyle`) |
| Android, app en primer plano | Sin foto: ese aviso lo dibuja el complemento de Capacitor | Dibujarlo con la foto |
| iPhone | Sin foto. Nombre, texto, sonido y agrupación por conversación sí | Extensión "Notification Service" y aviso de comunicación (`INSendMessageIntent`), con su permiso en Apple |

El envío ya lleva la imagen y `mutable-content`; la versión nueva solo tiene que leerlos.

## Orden de publicación

1. Aplicar la 806 **antes** de publicar la aplicación: sin ella, los mensajes salen en Notificaciones sin nombre y no se marcan leídos al abrir el chat.
2. La 807, en cualquier momento.
3. Reversa: `docs/infra/rollback/806_…sql` y `807_…sql`, con la aplicación anterior publicada.

Pruebas: `tests/direct-chat/avisos-del-telefono.test.mjs` y `un-aviso-por-conversacion.test.mjs`. Ninguna envía avisos.
