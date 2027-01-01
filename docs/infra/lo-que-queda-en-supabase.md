# Lo que el sitio todavía pide a Supabase

Fecha: 2026-12-26. Contado en el código, no en la base ni en el tráfico: dice **qué se pide, en qué pantalla y cada cuánto lo repite el código**, no el tráfico real. Supone todas las áreas de copia encendidas (`areas-d1.md`, `directorio-d1.md`, `profesionales-d1.md`) y al día. Fuera de la lista: cuentas y sesión, Pro (contado aparte en `pro-en-supabase.md`), los scripts y el panel del equipo.

Fuera de esas partes hay 1 026 llamadas a tablas o funciones por su nombre (`.from("…")` y `.rpc("…")`), 243 de ellas escrituras directas sobre una tabla. Una llamada que ya tiene copia sigue escrita en el código, porque Supabase es la fuente y el respaldo.

**Copia:** Sí = se lee de D1 con el área encendida. A propósito no = decide un permiso o tiene que ser del momento. No = le falta.

## En corto

- **Construido y apagado:** casi todas las lecturas de quien visita o usa el sitio, y las escrituras de la tabla "Lo que D1 guarda primero".
- **Con todo eso encendido,** una visita sin sesión pide casi 0. Con sesión, lo único que se repite solo es lo de cuentas. Las tareas programadas piden 967 al día aunque no entre nadie.
- **Supabase no se puede apagar todavía.** Con todo encendido sigue recibiendo **cada** escritura, también las que D1 guarda primero, y sigue siendo donde viven las cuentas y Pro.
- **Falta, en orden:** encender y medir, cuentas, escrituras por grupos, colas, Pro, y la noche del cambio (al final de esta página).

## Lo que queda, por peso

Con **todo** lo construido encendido: copias, sesiones, barra, alcance, lista de Mensajes, avisos primero en D1, mensajes y avisos al momento por Durable Objects, límites, eventos y pantallas en grupo y tareas con una pregunta. "Por hora" es una hora de esa pantalla visible, por persona. Es lectura del código: el orden cambia si el tráfico real es otro.

| # | Qué sigue pidiendo | Cuándo | Consultas | De qué depende |
|---|---|---|---|---|
| 1 | Tareas programadas | siempre, sin visitas | 967 al día con `hour` (1 170 con `quiet`; 1 816 con `more`; 2 408 sin ninguno) | Es el piso mientras Supabase guarde algo (`tareas-con-una-pregunta.md`) |
| 2 | Conversación abierta | cada 2 minutos y con cada mensaje | 3 por hora sin nada nuevo con `renew`; 18 sin él (medido; antes decía 15). Las 30 más de las que tienen fotos ya tienen copia, apagada (`archivos-retenidos-d1.md`). Hoy, con la lista, de 390 a 480 | Es el repaso de respaldo, una vez por hora (`mensajes-do.md`, sección 23) |
| 3 | Rol y negocio para la barra | cada 5 minutos de navegar; al cargar una página, ya no | 0 (4 sin encender nada) | Resuelto: `cuenta-sin-repetir.md`. El equipo sigue preguntando |
| 4 | Permiso del canal al momento (`/api/tiempo-real`) | cada carga completa, cada 30 minutos y al volver a la pestaña | 0 (3 sin las sesiones en D1) | Resuelto: `cuenta-sin-repetir.md` |
| 5 | Ficha y perfil propios, completos | una vez por pestaña, y al abrir o volver a Mi panel | 3 la primera vez y después de un cambio; las demás, 0 | Llevan datos de contacto y no van a D1. No volver a pedirlos si no cambiaron: listo y apagado, `ficha-propia-d1.md` |
| 6 | Renovar la sesión | cada hora por persona, y el primer minuto después de entrar | 2 a 3 | Cuentas (`sesion-en-d1.md`) |
| 7 | Comparador con precios o no | guardado 10 minutos para todos | hasta 288 al día | Pesa poco |
| 8 | Escribir de verdad | cada acción | tabla de abajo | Es la mudanza |
| 9 | Contratacr Pro | cada pantalla del equipo | 4 a 5 por lectura, 6 a 7 por escritura | otra rama: `pro-en-supabase.md` |
| 10 | Visitas a negocios, anuncios y profesionales | cada visita, también sin sesión | 1 por visita (faltaba en esta lista). Encendido, 0, y un grupo cada 10 minutos | Resuelto y apagado: `visitas-en-grupo.md` |

**Lo que ya no se repite,** encendido: el botón de Mensajes o WhatsApp (unas 170 por hora), los mensajes sin leer (24 a 48 por hora), la lista de Mensajes (210 por hora) y la medición de pantallas, todos en 0.

Una visita de diez minutos con sesión, la mitad viendo profesionales, pedía unas 35. Encendido quedaban unas 12, casi todas de cuentas (3, 4 y 5); sin las repetidas quedan **unas 4** (leído en el código).

**Por acción,** sin contar la sesión. "Encendido" supone todo lo construido:

| Acción | Sin lo último | Encendido | Nota |
|---|---|---|---|
| Página sin sesión, buscar, abrir un negocio | 0, y 1 por contar la visita | 0 | `visitas-en-grupo.md` |
| Carga completa de una página con sesión | 5, o 9 la primera de la pestaña | 0, o 3 la primera | la ficha y el perfil completos |
| Buscar con sesión | 2 | 0 | |
| Abrir la ficha de un profesional con sesión | 4 | 1 | los teléfonos, a propósito |
| Un repaso de la lista de Mensajes | 7 | 0 | con las sesiones en D1; 2 sin ellas |
| Mandar un mensaje | 6 | 6 | con el objeto primero no baja: deja de perderse si Supabase falla |
| Enviar una propuesta | 6 | **2** | `REQUESTS_D1_WRITE`, `solicitudes-d1.md`, sección 12 |
| Elegir una propuesta | 9 | **4** | lo mismo; cuenta abrir la conversación |
| Postularse a un empleo, sin carta | 11 | **8** | `JOBS_D1_WRITE`, `empleos-d1.md`, sección 11. Los documentos nunca pasan por D1 |
| Publicar un empleo o una promoción | 3 a 5 | igual | se muda con las cuentas: `publicaciones-primero-d1.md`, sección 9 |
| Publicar una solicitud | 4 | igual | se muda con las cuentas: lleva datos de contacto |
| Cerrar una solicitud con una propuesta / archivarla | 6 / 3 | **3** / **1** | `REQUESTS_D1_WRITE`, `publicaciones-primero-d1.md`, sección 7 |
| Corregir una solicitud | 4 | **1** | lo mismo, sección 8 |
| Cerrar o pausar un empleo | 4 | 4 | `JOBS_D1_WRITE`; no baja, deja de perderse si Supabase falla |
| Reseñar un negocio / a un profesional | 10 / 9 | 10 / 9 | `REVIEW_VOTES_D1_WRITE` y `scope`, `votos-d1.md`, sección 6; tampoco baja |
| "Me sirvió" o reacción en un negocio | 2 | 3 | lo mismo; se agrega revisar la cuenta |
| Avisar a una persona con la aplicación / sin ella, hasta que suena | 10 / 7 | **2** / **1** | `push` en D1, `push-directo.md`; "sin lo último" es con la cola en objetos |
| Preguntar en la ficha de un negocio / contestar / "Estoy aquí" | 4 / 6 / 3 | **1** / **1** / **1** | `QUESTIONS_D1_WRITE`, `comunidad-primero-d1.md` |
| Registrarse como profesional | unas 10 | igual | una vez por persona; cuentas |
| Un mensaje al asistente, con sesión | 2, y unas 3 más si maneja un negocio | igual | sin las de cada herramienta |

**Conclusión:** ya no hay lecturas repetidas que valga la pena copiar. Lo que sigue pesando es de cuentas, y lo que impide apagar Supabase son las escrituras.

## Lecturas por pantalla

### Todas las páginas

| Qué | Tabla o función | Copia |
|---|---|---|
| Oficios, provincias, cantones | catálogo | Sí, `catalogo` |
| Persona, rol, cuenta cerrada, doble factor | `profiles` y cuentas | Lista y apagada, `sesiones` (`sesion-en-d1.md`); nunca para el equipo, la cuenta y sus claves, pagos ni Pro |
| Guardados | `saved_items`, `saved_professionals` | Lista y apagada, `favoritos` |
| Foto y negocio propios | `profiles`, `professionals` | Lista y apagada, `barra` (`barra-d1.md`) |
| Avisos sin leer en el armazón | `notifications` | Con `NOTICES_D1_WRITE`, apagado (`avisos-primero-d1.md`) |
| Lista de avisos de la campana | `notifications` | Sí, `avisos` |
| Mensajes directos sin leer | `direct_conversations` | Lista y apagada, `chat` con `CHAT_UNREAD_D1` (`sin-leer-d1.md`) |
| Mensajes sin leer con negocios | `dir_place_threads_list` | Sí, `contactos` |
| Contactos por confirmar | `whatsapp_contact_followups` | Lista y apagada, `seguimientos` |
| Comparador encendido o no | `public_price_overview`, `price_offers_comparable` | Sí, `comparador` (apagada) |

### Portada

| Qué | Tabla o función | Copia |
|---|---|---|
| Mejor calificados: profesionales | `professionals`, `reviews` | Sí, `profesionales-d1.md` |
| Mejor calificados: negocios | `dir_search` y extras de tarjeta | Sí, `directorio-d1.md` |
| Conteo por oficio y provincia | `professionals` | Sí, `profesionales-d1.md` |

### Buscador

| Qué | Tabla o función | Copia |
|---|---|---|
| Lista de profesionales, horario | `professionals`, `reviews` | Sí |
| Lista de negocios, tarjetas, cercanos | `dir_search`, `dir_places`, fotos, horarios | Sí |
| Negocios por su nombre entre los profesionales | `dir_places`, `dir_place_brands`, `dir_brands` | Sí, `negocio` |
| Si la sección tiene precios | `price_places_count` | Sí, `precios` |
| Enlaces entre ficha y negocio | `dir_place_legacy_links` | Lista y apagada, `enlaces` |
| Empleos, promociones, solicitudes | tableros | Sí, `tableros` |
| Personas bloqueadas | `user_blocks` | A propósito no |

### Ficha profesional

| Qué | Tabla o función | Copia |
|---|---|---|
| La ficha y sus reseñas | `professionals`, `profiles`, `reviews` | Sí |
| Direcciones antiguas | `professional_slug_aliases` | Lista y apagada, `enlaces` |
| Seguidores | `professional_follows` | Sí, dentro de la copia de profesionales |
| Teléfonos para quien tiene sesión | `professionals` | A propósito no: datos de contacto |
| "Me sirvió" y reacciones | `review_helpful_state`, `review_reaction_counts` | Lista y apagada, `votos` |
| Si recibe mensajes en la aplicación | `user_push_tokens`, `direct_conversations` | Lista y apagada, `alcance` (`alcance-d1.md`) |
| Currículum público | `cv_documents`, `professional_cv_files` | No; es un documento |

### Ficha de negocio

Página, fotos, menú, eventos, ofertas, reseñas, preguntas, horarios y precios: Sí (`directorio`, `resenas`, `ficha`, `negocio`, `preguntas`, `precios`). A propósito no: `dir_claim_options` (decide con qué se reclama un negocio) y `dir_reservation_by_access` (enlace de una reserva: es una llave). `dir_place_street_view` ya no se consulta: está apagada en el código (`enlaces-d1.md`).

### Mi panel

| Qué | Tabla o función | Copia |
|---|---|---|
| Ficha y perfil propios, estado del registro | `get_my_professional`, `get_my_profile` | No, llevan datos de contacto; D1 solo dice si cambiaron, apagado (`ficha-propia-d1.md`) |
| Actividad de la cuenta | `get_account_activity` | Lista y apagada, `estadisticas` |
| Favoritos | `saved_items`, `saved_professionals` | Lista y apagada, `favoritos` |
| Datos de hoy de los profesionales guardados | `professionals` | Sí, `PROFESSIONALS_D1_READ`; Supabase solo por quien ya no es público |
| Listas de negocios | `dir_saved_lists_mine` | Sí, `guardados` |
| Mis solicitudes y propuestas | `projects`, `proposals` | Sí, `solicitudes` |
| Mis empleos y postulaciones | `job_posts`, `job_applications` | Sí, `empleos` |
| Mis promociones | `professional_offers` | No; solo las públicas |
| Mis contactos | `whatsapp_contact_followups`, `interaction_events`, `professionals` | Parte |
| Cotizaciones | `quotes` | Lista y apagada, `cotizaciones` |
| Soporte | `support_tickets`, `support_ticket_messages` | Lista y apagada, `soporte` |
| Mis reseñas | `reviews` | No |
| Horario de atención | `pro_appointment_schedules` | No |
| Currículum y borrador de postulación | `cv_documents`, `job_application_drafts` | A propósito no |
| Verificación, decisiones, privacidad | `provider_verification_log`, `my_moderation_decisions`, `privacy_choices` | A propósito no |
| Empresa que publica empleos | `my_employer_profile`, `employer_profiles` | No |
| Mi negocio: datos, fotos, reseñas, mensajes, reservas | áreas del directorio | Sí |
| Mi negocio: ofertas, eventos y descripción para editar | `dir_owner_offers_read`, `dir_events_owner_list`, `dir_owner_place_about_read` | Sí, cuando D1 las guarda primero (`lo-del-dueno-primero-d1.md`); apagado |
| Mi negocio: estadísticas | `dir_owner_place_stats` | No; `contadores-do.md` |
| Mis vehículos y propiedades | `dir_listing_owner_list`, `dir_listing_request_owner_list`, `dir_listing_owner_metrics` | No; solo lo público |

### Mensajes

| Qué | Tabla o función | Copia |
|---|---|---|
| Bandeja e historial | `direct_conversations`, `direct_messages` | Sí, `chat`; la conversación abierta, además desde su objeto, y mandar, editar, eliminar, leer y bloquear con el objeto primero, todo apagado (`mensajes-do.md`, secciones 11 a 13); abrir con algo nuevo y de quién es cada archivo, también al subirlo (18 a 20) |
| Conversaciones con negocios | `dir_place_threads_list` | Sí, `contactos` |
| Nombre y foto de la otra persona | `professionals`, `profiles` | Lista y apagada, `personas` (`lista-mensajes-d1.md`) |
| Permiso para escribir, bloqueos, leídos | `direct_conversations`, `user_blocks` | A propósito no |
| Si le llegan avisos al teléfono | `user_push_tokens` | En la lista, `personas`; al enviar, no |

### Lo demás

| Qué | Tabla o función | Copia |
|---|---|---|
| Comparador de precios | `public_price_search`, `public_price_compare`, `public_price_history`, `price_offers_current` | Lista y apagada, `comparador` (`comparador-d1.md`) |
| Vehículos de la versión anterior | `public_vehicle_listings` | No |
| Archivos: a quién pertenecen | `user_media_assets` | A propósito no |
| Archivos que retiene el equipo | `moderation_files` | Lista y apagada, `retenidos` (`archivos-retenidos-d1.md`) |
| Correos y avisos al teléfono: colas | `claim_email_delivery`, `claim_notification_push_outbox` | A propósito no: se toman una sola vez. El push de un aviso que D1 guarda primero ya no pasa por la cola, apagado (`push-directo.md`) |
| Límites de uso | `app_rate_limit_take` | Durable Objects, `docs/pro/rate-limits.md` |

## Escrituras sin camino a Cloudflare (2026-12-30)

**170 escrituras en 29 grupos no tienen camino**: si Supabase no contesta, se pierden y la persona tiene que repetir. "Escritura" es una tabla o función en un archivo. Aparte están 58 de cuentas y verificación (`cuentas-d1.md`), 7 del asistente dentro de Mi negocio y todo Mi negocio, que va a objetos. Ya tienen camino 67; otras 21 son la propia cola y 36 solo leen.

La lista completa, archivo por archivo, es `scripts/cambio/escrituras.json`; `node scripts/cambio/escrituras.mjs` dice qué cambió. La prueba `tests/direct-chat/escrituras-a-supabase.test.mjs` falla con una escritura nueva que no esté ahí, también si es una más en un archivo ya anotado. Se lee el código, no el tráfico: "qué pesa" es cuántas veces lo hace una persona. Una escritura con camino puede tener una parte sin él: compartir una lista, un caso con archivos o volver a publicar una solicitud siguen yendo directo.

| Qué es | Escrituras | Tablas y funciones | Archivos | Qué pesa | Qué falta |
|---|---|---|---|---|---|
| Otras decisiones del equipo sobre negocios | 4 | `dir_admin_photo_moderate`, `dir_admin_place_create`, `dir_place_mutate` | `app/api/admin/directorio/route.ts` | Una por decisión | Fotos, precios, preguntas, eventos, marcas, permisos y negocios que agrega el equipo: la misma puerta 986 que ya reciben reclamos, reseñas y reportes (`equipo-primero-d1.md`) |
| Reportes, sanciones y moderación | 12 | `admin_chat_test_account`, `admin_case_update`, `admin_chat_review`, `admin_portfolio_action`, `moderate_content`, `moderate_content_once`, `moderate_reported_file`, `review_photo_moderate`, `job_posts`, `projects` | `app/api/admin/reports/route.ts`, `app/api/admin/conversaciones/route.ts`, `app/api/admin/providers/[id]/moderate/route.ts` y 6 más | Una por decisión | Lo mismo; además retira contenido y archivos |
| Soporte contestado por el equipo | 3 | `support_ticket_messages`, `support_tickets` | `app/api/admin/support/route.ts` | Una por respuesta | Puerta con el rol; la respuesta avisa por correo |
| Ajustes del panel | 18 | `admin_set_staff`, `request_service_clarification`, `admin_campaign_sends`, `admin_cost_entries`, `admin_cost_services`, `categories`, `category_groups`, `category_suggestions`, `employer_profiles`, `insurers`, `job_posts`, `projects` | `app/api/admin/permisos/route.ts`, `app/api/admin/categories/clarification/route.ts`, `app/api/admin/campanas/recuperar/route.ts` y 5 más | Pocas al mes | Bajo: permisos, costos, aseguradoras, catálogo y correcciones de publicaciones Costos (sus dos tablas): listos y apagados, por la puerta de datos. |
| Correos de campaña | 6 | `claim_outreach_email`, `registrar_envio_de_correo`, `admin_campaign_sends` | `lib/email/campaign-delivery.ts`, `lib/email/cuota.ts`, `app/api/webhooks/brevo/route.ts` | Solo cuando hay campaña | Es una cola que se toma una vez; se muda entera |
| Respuesta del proveedor de correo y bajas | 2 | `record_email_delivery_event`, `email_bajas` | `app/api/webhooks/brevo/route.ts` | Una por correo devuelto o baja | El aviso del proveedor lo repite él si no se anota; la baja del enlace ya espera cifrada (`correo-do.md`, sección 8) |
| Reclamar con código, documentos o marca | 8 | `dir_brand_claim_open`, `dir_claim_open`, `dir_claim_send_code`, `dir_claim_upload_record`, `dir_claim_verify_code`, `dir_owner_phone_send_code`, `dir_owner_phone_verify` | `app/api/marca/[slug]/reclamo/route.ts`, `app/api/lugar/[slug]/reclamo/route.ts`, `app/api/reclamos/[id]/codigo/route.ts` y 5 más | Pocas al día; de 1 a 3 llamadas cada una | El código lo crea y lo compara Supabase; los documentos son privados |
| Mensajes con negocios | 5 | `dir_place_message_reply`, `dir_place_message_send`, `dir_place_message_to_reviewer`, `dir_place_thread_read` | `app/api/mis-mensajes/route.ts`, `app/api/lugar/[slug]/mensajes/route.ts`, `app/api/preguntar-a-negocios/route.ts` y 1 más | Una por mensaje | Un objeto por conversación, como en los mensajes directos |
| Lista de espera, ajustes y cancelar una reserva | 3 | `dir_reservation_customer_cancel`, `dir_reservation_settings_mutate`, `dir_waitlist_join` | `app/api/reservas/[token]/route.ts`, `app/api/negocio/reservas/route.ts`, `app/api/lugar/[slug]/reservas/route.ts` | Pocas al día | Cancelar comparte la revisión con decidir: misma puerta que 960 |
| Reportar contenido | 7 | `dir_place_photo_flag_create`, `dir_qa_flag_create`, `dir_report_create`, `dir_review_flag_create`, `reports` | `app/api/fotos-lugar/[id]/route.ts`, `app/api/lugar/[slug]/preguntas/route.ts`, `app/api/lugar/[slug]/reporte/route.ts` y 4 más | Pocas al día, también sin cuenta | Puerta propia; el tope por aparato se cuenta en Supabase |
| Fotos de un negocio y de reseñas | 8 | `dir_mod_log`, `dir_field_provenance`, `dir_place_photo_add`, `dir_place_photo_remove`, `review_photo_add`, `review_photo_remove`, `dir_place_media` | `lib/directory/place-photo-add.ts`, `app/api/lugar/[slug]/fotos/route.ts`, `app/api/reviews/fotos/route.ts` y 1 más | Una por foto, además del archivo | El archivo va antes que la fila: si espera, hay que mostrarla y poder borrarla |
| Interesados, guardar, agente y financiamiento de un anuncio | 5 | `dir_listing_assign_agent`, `dir_listing_financing_set`, `dir_listing_request_create`, `dir_listing_request_set_status`, `dir_listing_save_set` | `lib/directory/inventory-route.ts`, `app/api/pro/dir-listing-financing/route.ts`, `app/api/anuncios/[code]/solicitud/route.ts` y 2 más | Una por acción | Un interesado lleva datos de contacto: solo por la base cifrada |
| Datos de un negocio que da la gente | 4 | `dir_order_link_mutate`, `dir_place_attribute_answer`, `price_observation_record`, `dir_place_street_view` | `app/api/negocio/lugar/route.ts`, `app/api/lugar/[slug]/atributos/route.ts`, `app/api/lugar/[slug]/precios/reporte/route.ts` y 1 más | Pocas al día | Precios vistos, características y enlaces de pedido |
| Publicar, corregir y borrar promociones | 3 | `professional_offers` | `app/api/offers/route.ts` | 3 a 5 por publicación | Va con las cuentas: lee la ficha del profesional |
| Publicar y corregir empleos | 6 | `employer_profiles`, `job_application_drafts`, `job_posts` | `app/api/jobs/posts/route.ts`, `app/api/jobs/applications/route.ts` | 3 a 5 por publicación | Va con las cuentas: empresa que publica |
| Publicar y borrar solicitudes | 4 | `projects`, `proposals`, `request_whatsapp_backup` | `app/api/projects/route.ts`, `lib/projects/respaldo-whatsapp.ts` | 4 por publicación | Va con las cuentas: lleva datos de contacto |
| Cotizaciones: crear, corregir y contestar | 5 | `pro_request_quote_create`, `pro_request_quote_respond`, `quote_business_answer`, `quote_link_answer`, `quotes` | `app/api/quotes/route.ts`, `app/api/quotes/own-answer/route.ts`, `lib/quote-answers.ts` | 2 a 4 por cotización | Montos y datos de contacto: solo por la base cifrada |
| Abrir una conversación y dejar de usarla | 8 | `direct_conversations`, `direct_messages` | `app/api/direct-chat/route.ts`, `lib/projects/project-conversation.ts`, `app/api/block/route.ts` y 2 más | 1 a 3 por conversación nueva | Que el objeto pueda crear la conversación sin la fila |
| Soporte sin cuenta, con archivos o por silencio | 5 | `support_ticket_messages`, `support_tickets` | `app/api/support/guest/[id]/route.ts`, `lib/support/cierre-por-silencio.ts`, `lib/support/claim-guest-tickets.ts` | Pocas al día | Falta el enlace del visitante y los archivos |
| Seguimiento contestado | 3 | `whatsapp_contact_followups` | `app/api/contact/follow-up/route.ts`, `app/api/reviews/route.ts`, `lib/contact/seguimientos-escritura.ts` | Una por respuesta | Pasa a la misma cola que el contacto nuevo |
| Apelar una decisión | 1 | `request_moderation_appeal` | `app/api/moderation/decisions/route.ts` | Muy pocas | Va con las sanciones del equipo |
| Currículum | 9 | `set_public_cv_document`, `cv_documents`, `professional_cv_files` | `app/api/cv/documento/route.ts`, `app/api/professional-cv/route.ts`, `lib/asistente/flujos/documentos/servidor.ts` | 2 por documento, además del archivo | Datos personales y archivo: base cifrada o R2 |
| Sugerir un servicio | 6 | `categories`, `category_suggestions`, `service_suggestion_requests` | `app/api/categories/suggest/route.ts`, `app/api/categories/requests/route.ts` | Pocas al día | Va con el catálogo y con soporte: `request_service_clarification` escribe en la misma operación las solicitudes de sugerencia y los casos de soporte |
| Teléfono con la aplicación | 6 | `deactivate_user_push_token`, `register_user_push_token`, `user_push_tokens` | `app/api/push/register/route.ts`, `lib/push/send.ts`, `lib/push/worker.ts` | Una vez al día por teléfono con `PHONE_SEEN_D1` | El código del teléfono es una llave: base cifrada |
| Privacidad y publicidad | 6 | `claim_growth_conversions`, `expire_growth_conversion_payloads`, `record_privacy_choice`, `growth_conversion_events` | `app/api/internal/meta/drain/route.ts`, `app/api/privacy/choices/route.ts`, `lib/analytics/growth-server.ts` y 1 más | Una por decisión; la conversión, una por evento | La decisión de privacidad debe quedar siempre |
| Errores y registro de acciones | 5 | `client_errors`, `user_action_audit`, `record_arrival`, `record_arrival` (conteo de llegadas, todavía sin camino) | `app/api/client-error/route.ts`, `lib/errors/report-server-error.ts`, `lib/audit/user-action.ts` | Una por error o acción | Listo y apagado: por la puerta de datos, área `registros` (990 en Supabase, 0107 en D1) |
| Instagram y archivos de la persona | 5 | `instagram_connections`, `instagram_media_imports`, `user_media_assets` | `lib/integrations/instagram/server.ts`, `lib/cloudinary-ownership.ts` | Pocas | Conexión e importaciones: listas y apagadas, por la puerta de datos, área `instagram` (991 en Supabase, 0109 en D1), con la llave cifrada. `user_media_assets`, sin camino: la lee la eliminación de cuenta |
| Horario de atención | 2 | `pro_appointment_schedules` | `app/api/horario-de-atencion/route.ts` | Muy pocas | Un dato propio sin riesgo: el más fácil de esta lista |
| Lo que dejan las tareas programadas | 12 | `exclude_admin_analytics`, `notice_dues_take`, `job_posts`, `notice_dues`, `projects`, `trabajos_reportados` | `lib/analytics/event-store.ts`, `lib/notifications/del-sitio.ts`, `lib/publications/ronda-empleos.ts` y 4 más | Lo escribe la tarea, no una persona | Se mudan con la tarea que las usa |

## Escrituras

**Van primero a Supabase**, por diseño, salvo las de esta tabla; con un área encendida, la copia se actualiza antes de contestar. En todas, Supabase lo recibe un momento después: ninguna deja de escribirle. Lo encendido en producción no se revisó para esta página.

**Lo que D1 guarda primero**

| Qué | Interruptor | En test |
|---|---|---|
| Favoritos | `FAVORITES_D1_WRITE` | encendido |
| Enviar y elegir propuestas; cerrar, archivar y corregir una solicitud | `REQUESTS_D1_WRITE` | encendido, con la 900 y la 901 aplicadas |
| Postularse; cerrar y pausar un empleo | `JOBS_D1_WRITE` | encendido, con la 900 aplicada |
| Votos y reacciones en reseñas de profesionales | `REVIEW_VOTES_D1_WRITE` | sin confirmar |
| Reseñas con cuenta; votos y reacciones en negocios | la misma, y `scope` de `votos` en D1 | apagado: faltan la 905, la 0044 y la 0045 |
| Listas de negocios sin compartir | `SAVED_D1_WRITE` | sin confirmar |
| Menú de un negocio, desde Mi negocio (`menu-primero-d1.md`) | `PLACE_D1_WRITE` | apagado: faltan la 909 y la 0047 |
| Ofertas, eventos y descripción de un negocio (`lo-del-dueno-primero-d1.md`) | `PLACE_D1_WRITE` y su interruptor en D1 | apagado: faltan 910 a 912 y 0048 a 0050 |
| Preguntar, contestar sin ser el negocio y "Estoy aquí" (`comunidad-primero-d1.md`) | `QUESTIONS_D1_WRITE`, y `asks` y `visits` en D1 | apagado: faltan la 920, la 921 y la 0065 |
| Contacto nuevo | `FOLLOWUPS_D1_WRITE` | sin confirmar |
| Avisos, por persona | `NOTICES_D1_WRITE` | sin confirmar |
| Anuncios propios y sus fotos (`anuncios-primero-d1.md`) | `LISTINGS_D1_WRITE` y `first:listings` | apagado: faltan la 985, la 0076 y la 0009 de la base cifrada |
| Decisiones del equipo sobre reclamos, reseñas y reportes (`equipo-primero-d1.md`) | `TEAM_D1_WRITE` y `first:team` | apagado: faltan la 986 y la 0010 de la base cifrada |
| Mensaje de texto, en el objeto de su conversación | `MENSAJES_DO_WRITE` | sin confirmar |

"Sin confirmar": está construido y nace apagado; esta página no revisó la variable en test. Si Supabase rechaza después una reseña o un cierre, la persona recibe un aviso (`escrituras-d1.md`, sección 12).

Lo que más se escribe:

| Qué | Tabla o función | Alcanza una copia |
|---|---|---|
| Mensajes | `send_direct_message_atomic`, `direct_conversations`, `direct_messages` | Sí |
| Avisos | `notifications` | Sí |
| Eventos de uso | `interaction_events`, `app_journey_events`, `record_app_usage` | Sí, los dos primeros. Los tres entran primero en D1 y llegan en grupo con `USAGE_EVENTS_D1_WRITE` y, el último, `USAGE_SCREENS_D1_WRITE` (`eventos-en-grupo.md`) |
| Vistas y contactos de negocios | `dir_place_activity_record`, `dir_place_contact_record`, `dir_listing_activity_record` | Contadores aparte, `contadores-do.md`. Las visitas entran primero en D1 y llegan en grupo con `VISITS_D1_WRITE`, apagado (`visitas-en-grupo.md`) |
| Guardar y quitar de favoritos | `saved_items`, `saved_professionals` | Sí, `favoritos`. Primero en D1 con `FAVORITES_D1_WRITE` |
| Contactos por confirmar | `whatsapp_contact_followups` | Sí, `seguimientos`. El contacto nuevo, primero en D1 con `FOLLOWUPS_D1_WRITE`; contestar, en Supabase |
| Perfil y ficha profesional | `profiles`, `professionals` | Solo lo público |
| Solicitudes, propuestas, empleos, postulaciones | sus tablas | Sí. Primero en D1: propuestas, cerrar y corregir con `REQUESTS_D1_WRITE`; postularse, cerrar y pausar con `JOBS_D1_WRITE`. Publicar, en Supabase |
| Reseñas, votos y reacciones, de profesionales y de negocios | `reviews`, `dir_review_submit`, `review_helpful_vote`, `review_react` | Sí, `resenas` y `votos`. Primero en D1 con `REVIEW_VOTES_D1_WRITE` y `scope`; sin cuenta, por la cola cifrada (`resenas-sin-cuenta-primero-d1.md`, apagado) |
| Soporte y cotizaciones | sus tablas | Sí, `soporte` y `cotizaciones`. Abrir un caso y escribir en él pasan primero por la cola cifrada (`soporte-primero-d1.md`, apagado); las filas siguen en Supabase |
| Reportes y currículums | sus tablas | No |
| Teléfono con la aplicación, en cada arranque | `register_user_push_token` | No: el código del teléfono se queda allá. Con `PHONE_SEEN_D1`, una vez al día (`push-directo.md`, sección 8) |

Mudar las escrituras es la noche del cambio (`salida-de-supabase.md`, sección 4), no un paso de esta lista.

## Por qué los guardados primero

Son 2 de las 6 consultas del armazón que se hacen en cada página con sesión, no deciden ningún permiso y no llevan datos de contacto. Las otras cuatro son la foto y el negocio, que después se agregaron en `barra-d1.md`, y dos números, de los que el de avisos ya tiene camino (`avisos-primero-d1.md`).

## Cómo se volvió a contar

`grep -rnE "\.(from|rpc)\(" src`, sin `Array.from` ni `Buffer.from`, sin las carpetas de Pro, panel del equipo, cuentas ni las copias; cada tabla contra `src/lib/data-d1/areas.ts`, y a mano las pantallas de arriba. **No comprobado:** el tráfico real de cada consulta. Antes de decidir por cantidad y no por pantalla, mire las consultas más frecuentes del proyecto de Supabase.

## Qué falta para poder apagarlo, en orden

La lista corta, sin cuentas ni Pro: `salida-de-supabase.md`, sección 10. El ensayo local de la noche del cambio: sección 9.

Tamaños como en `salida-de-supabase.md`: S = una sesión de trabajo, M = varias, L = semanas con revisión. Cada paso necesita el anterior, salvo donde dice.

| # | Paso | Tamaño | Estado |
|---|---|---|---|
| 1 | **Encender en test lo construido y comparar:** las 34 áreas, el directorio, los profesionales, los objetos y las escrituras sueltas (`encender-d1-en-test.md`). Medir ahí tiempos y tráfico; después, producción | M | Código listo. En test: ver "Lo que D1 guarda primero"; sanciones y alcance, comparadas en 0 y encendidas. El resto no se revisa en esta página |
| 2 | **Archivos a R2** (`archivos-r2.md`). No depende de los demás | S | Código listo y apagado |
| 3 | **Cuentas:** entrar, claves, sesiones, rol y cierre de cuenta. Hay que separar `profiles`, que lleva cuenta y perfil en la misma fila | L | Plan y ensayo local (`cuentas-d1.md`); va en su propia rama |
| 4 | **Sanciones y retenciones en D1** (`enforce_moderation_write`, 261). Sin esto no se puede publicar ni editar sin preguntar a Supabase | S | **Hecho y encendido en test** (`sanciones-d1.md`). Producción, sin revisar |
| 5 | **Avisos que nacen por disparador** (postulaciones, 660 y 775, y los demás), a la puerta de avisos. **Y las colas** de correo y teléfono | M | La puerta y la cola de avisos al teléfono, listas y apagadas. Los de postulaciones y del equipo los da el sitio con la 857, encendidos en test (`avisos-del-sitio.md`); los de mensajes van con los mensajes. El correo, sin empezar |
| 6 | **Escrituras, por grupos.** Orden: publicar, editar y cerrar lo propio; mensajes completos (fotos, voz, editar, borrar, leído, bloquear); reseñas; directorio (dueños, reclamos, reservas); cotizaciones y soporte | L | **Hecho:** cerrar y corregir lo propio, reseñas con cuenta, y preguntas, respuestas y visitas en la ficha de un negocio (`comunidad-primero-d1.md`). **Falta:** publicar (con las cuentas), mensajes completos, reseñas sin cuenta y respuestas del dueño, directorio, cotizaciones y soporte. Fuera de Pro y del panel, el código nombra 147 funciones y 87 tablas, y unas 240 escrituras son directas |
| 7 | **Lecturas sin copia,** cada una junto con su escritura: mis promociones y reseñas, horario de atención, empresa que publica empleos, ofertas y eventos para editar, anuncios propios, vehículos de la versión anterior, comparador, reportes | M | Sin empezar. Los grandes son el comparador y los anuncios propios |
| 8 | **El panel del equipo,** que lee y escribe las mismas tablas | M | Las colas tienen copia; el resto, no |
| 9 | **Pro:** por Hyperdrive a otro Postgres o por módulos (`pro-a-cloudflare.md`) | L o M | Va en su propia rama. Puede quedarse de último |
| 10 | **Voltear la dirección:** hoy todo termina en Supabase. Falta que D1 mande siempre, no solo con la copia al día, y que cada `apply_*` pase a ser un respaldo | M | Sin empezar |
| 11 | **Respaldo ensayado, la noche del cambio y 14 días de escritura doble.** Después, cerrar el proyecto | S | Ensayado en local, ida y regreso; falta con tamaños de verdad |

- **Cuándo baja la carga:** con los pasos 1 y 3. Los demás no quitan consultas que se repitan; quitan la dependencia.
- **Cuándo se puede apagar:** al terminar el 11. Antes, cualquier paso se puede dejar encendido por su cuenta y se regresa solo.
- **Lo que no se sabe:** el tráfico real, si el plan gratis alcanza mientras tanto, y si D1 aguanta las escrituras de mensajes y eventos. Se mide en el paso 1.
- **Lo que no conviene:** más copias pequeñas de lectura. La pregunta única de cada minuto admite 60 áreas con la 848 y ya hay 34, y lo que queda del paso 7 pesa poco.
- **Lo siguiente sin esperar a cuentas:** con las preguntas y visitas ya hechas (2026-12-27), nada más de lo propio: cerrar, pausar, archivar, corregir una solicitud y reseñar ya están; publicar se muda junto con las cuentas, porque los datos de contacto no van a D1 (`publicaciones-primero-d1.md`, sección 9).
