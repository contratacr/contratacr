# Lo que el sitio todavía pide a Supabase

Fecha: 2026-12-25; puntos 3, 4 y 8 al 2026-12-26. Contado en el código, no en la base ni en el tráfico: dice **qué se pide, en qué pantalla y cada cuánto lo repite el código**, no el tráfico real. Supone todas las áreas de copia encendidas (`areas-d1.md`, `directorio-d1.md`, `profesionales-d1.md`) y al día. Fuera de la lista: cuentas y sesión, Pro (contado aparte en `pro-en-supabase.md`), los scripts y el panel del equipo.

Fuera de esas partes hay 1 026 llamadas a tablas o funciones por su nombre (`.from("…")` y `.rpc("…")`), 243 de ellas escrituras directas sobre una tabla. Una llamada que ya tiene copia sigue escrita en el código, porque Supabase es la fuente y el respaldo.

**Copia:** Sí = se lee de D1 con el área encendida. A propósito no = decide un permiso o tiene que ser del momento. No = le falta.

## Lo que queda, por peso

Con **todo** lo construido encendido: copias, sesiones, barra, avisos primero en D1, mensajes y avisos al momento por Durable Objects, límites, eventos en grupo y tareas con una pregunta. "Por hora" es una hora de esa pantalla visible, por persona. Es lectura del código: el orden cambia si el tráfico real es otro.

| # | Qué sigue pidiendo | Cuándo | Consultas | Qué hacer |
|---|---|---|---|---|
| 1 | Tareas programadas | siempre, sin visitas | 2 408 al día | Es el piso (`tareas-con-una-pregunta.md`) |
| 2 | **Mensajes o WhatsApp en el botón** (`?conApp=`) | cada minuto con un botón de escribir en pantalla: resultados, ficha, empleos, promociones; más 2 o 3 al abrirla | unas 170 por hora | **Construido y apagado:** `alcance-d1.md`. Queda en 0 |
| 3 | Mensajes abiertos: permiso, nombre y foto de la otra persona, leídos | cada 2 minutos la lista y la conversación | 390 a 480 por hora, vuelto a contar con las escrituras; muy pocas personas a la vez | **Construido y apagado:** `mensajes-relectura.md`, queda en 240 a 300; y desde su objeto, `mensajes-do.md` sección 11, la conversación baja otra vez a la mitad, o a una sexta parte con las sesiones en D1. La lista, `lista-mensajes-d1.md`: de 7 por repaso a 2, o a 0 con las sesiones en D1 |
| 4 | Mensajes directos sin leer | toda pantalla con sesión: 1 al cargar completa y cada 2 o 3 minutos (cada 30 s sin el canal al momento). Con algo sin leer, además una escritura cada vez para marcar «recibido» | 24 por hora, 48 con algo sin leer | **Construido y apagado:** `sin-leer-d1.md`. Queda en 0 y sigue siendo del momento |
| 5 | Cuenta completa para la barra (`get_my_profile`) | cada 5 minutos de navegar | 2 cada vez | Cuentas. La barra solo usa el rol: bastaría pedir eso |
| 6 | Permiso del canal al momento (`/api/tiempo-real`) | cada carga completa, cada 30 minutos y al volver a la pestaña | 2 cada vez | Cuentas |
| 7 | Ficha y perfil propios por adelantado | una vez por pestaña y cada vez que se abre Mi panel | 4 cada vez | Cuentas |
| 8 | Medición de uso (`record_app_usage`) | cada pantalla, solo quien aceptó estadísticas, también sin sesión | 1, y 1 más con sesión, por el rol | **Construido y apagado:** `eventos-en-grupo.md`, sección 8. Queda en 0; en total, un grupo por minuto |
| 9 | Comparador con precios o no | guardado 10 minutos para todos | hasta 288 al día | Pesa poco |
| 10 | Escribir de verdad | mensajes, publicaciones, cuentas | tabla de abajo | Es la mudanza (`salida-de-supabase.md`, sección 4) |

Sin sesión y sin medición, una visita pide casi 0. Una visita de diez minutos con sesión, la mitad viendo profesionales, pide unas 35: cerca de 18 son del punto 2 y 4 o 5 del 4. Con los dos encendidos quedan unas 12, casi todas de cuentas (5, 6 y 7).

**Por acción,** sin contar la sesión:

| Acción | Consultas | Nota |
|---|---|---|
| Página sin sesión, buscar, abrir un negocio | 0 | más la medición, si la aceptó |
| Carga completa de una página con sesión | 5, o 9 si es la primera de la pestaña | 1 del punto 4, 2 del 5, 2 del 6 y, la primera vez, 4 del 7. Con el 4 encendido: 4 u 8, todas de cuentas |
| Buscar con sesión | 2 | 0 con `alcance`. Los siguientes 20 resultados confirman además la sesión en Supabase |
| Abrir la ficha de un profesional con sesión | 4 | 1 con `alcance`: los teléfonos, a propósito |
| Abrir Mensajes / una conversación | 4 / 9 a 10 | |
| Mandar un mensaje | 6 | |
| Publicar un empleo o una promoción | 3 a 5 | `publicaciones-primero-d1.md` |
| Publicar una solicitud / cerrarla | 4 / 7 | |
| Enviar una propuesta / elegirla / postularse | 6 / 9 / 11 | |
| Registrarse como profesional | unas 10 | una vez por persona; cuentas |
| Un mensaje al asistente, con sesión | 2, y unas 3 más si maneja un negocio | sin las de cada herramienta |
| Contratacr Pro | 4 a 5 por lectura, 6 a 7 por escritura | solo el equipo hoy; pantalla por pantalla en `pro-en-supabase.md` |

**Conclusión:** con los puntos 2, 3, 4 y 8 encendidos, fuera de cuentas nada se repite solo salvo las tareas programadas (1). El resto son acciones sueltas: lo que sigue es la mudanza de las escrituras, y su orden está en `publicaciones-primero-d1.md`.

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
| Comparador encendido o no | `public_price_overview`, `price_offers_comparable` | Parte, `precios` |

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
| Seguidores | `professional_follows` | No |
| Teléfonos para quien tiene sesión | `professionals` | A propósito no: datos de contacto |
| "Me sirvió" y reacciones | `review_helpful_state`, `review_reaction_counts` | Lista y apagada, `votos` |
| Si recibe mensajes en la aplicación | `user_push_tokens`, `direct_conversations` | Lista y apagada, `alcance` (`alcance-d1.md`) |
| Currículum público | `cv_documents`, `professional_cv_files` | No; es un documento |

### Ficha de negocio

Página, fotos, menú, eventos, ofertas, reseñas, preguntas, horarios y precios: Sí (`directorio`, `resenas`, `ficha`, `negocio`, `preguntas`, `precios`). A propósito no: `dir_claim_options` (decide con qué se reclama un negocio) y `dir_reservation_by_access` (enlace de una reserva: es una llave). `dir_place_street_view` ya no se consulta: está apagada en el código (`enlaces-d1.md`).

### Mi panel

| Qué | Tabla o función | Copia |
|---|---|---|
| Ficha y perfil propios, estado del registro | `get_my_professional`, `get_my_profile` | No |
| Actividad de la cuenta | `get_account_activity` | Lista y apagada, `estadisticas` |
| Favoritos | `saved_items`, `saved_professionals` | Lista y apagada, `favoritos` |
| Datos de hoy de los profesionales guardados | `professionals` | No |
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
| Mi negocio: ofertas, eventos y descripción para editar | `dir_owner_offers_read`, `dir_events_owner_list`, `dir_owner_place_about_read` | No; las tablas ya están copiadas |
| Mi negocio: estadísticas | `dir_owner_place_stats` | No; `contadores-do.md` |
| Mis vehículos y propiedades | `dir_listing_owner_list`, `dir_listing_request_owner_list`, `dir_listing_owner_metrics` | No; solo lo público |

### Mensajes

| Qué | Tabla o función | Copia |
|---|---|---|
| Bandeja e historial | `direct_conversations`, `direct_messages` | Sí, `chat`; la conversación abierta, además desde su objeto, y mandar un texto con el objeto primero, todo apagado (`mensajes-do.md`, secciones 11 y 12) |
| Conversaciones con negocios | `dir_place_threads_list` | Sí, `contactos` |
| Nombre y foto de la otra persona | `professionals`, `profiles` | Lista y apagada, `personas` (`lista-mensajes-d1.md`) |
| Permiso para escribir, bloqueos, leídos | `direct_conversations`, `user_blocks` | A propósito no |
| Si le llegan avisos al teléfono | `user_push_tokens` | En la lista, `personas`; al enviar, no |

### Lo demás

| Qué | Tabla o función | Copia |
|---|---|---|
| Comparador de precios | `public_price_search`, `public_price_compare`, `public_price_history`, `price_offers_current` | No |
| Vehículos de la versión anterior | `public_vehicle_listings` | No |
| Archivos: a quién pertenecen | `user_media_assets`, `moderation_files` | A propósito no |
| Correos y avisos al teléfono: colas | `claim_email_delivery`, `claim_notification_push_outbox` | A propósito no: se toman una sola vez |
| Límites de uso | `app_rate_limit_take` | Durable Objects, `docs/pro/rate-limits.md` |

## Escrituras

**Todas van primero a Supabase**, por diseño; con un área encendida, la copia se actualiza antes de contestar. Las excepciones: los favoritos, encendidos en test con `FAVORITES_D1_WRITE` (`escrituras-d1.md`); y, listos y apagados, el contacto nuevo (`FOLLOWUPS_D1_WRITE`), los votos y reacciones de reseñas de profesionales (`REVIEW_VOTES_D1_WRITE`), las listas de negocios sin compartir (`SAVED_D1_WRITE`) y los avisos, por persona (`NOTICES_D1_WRITE`). Lo que más se escribe:

| Qué | Tabla o función | Alcanza una copia |
|---|---|---|
| Mensajes | `send_direct_message_atomic`, `direct_conversations`, `direct_messages` | Sí |
| Avisos | `notifications` | Sí |
| Eventos de uso | `interaction_events`, `app_journey_events`, `record_app_usage` | Sí, los dos primeros. Los tres entran primero en D1 y llegan en grupo con `USAGE_EVENTS_D1_WRITE` y, el último, `USAGE_SCREENS_D1_WRITE` (`eventos-en-grupo.md`) |
| Vistas y contactos de negocios | `dir_place_activity_record`, `dir_place_contact_record`, `dir_listing_activity_record` | Contadores aparte, `contadores-do.md` |
| Guardar y quitar de favoritos | `saved_items`, `saved_professionals` | Sí, `favoritos`. Primero en D1 con `FAVORITES_D1_WRITE` |
| Contactos por confirmar | `whatsapp_contact_followups` | Sí, `seguimientos`. El contacto nuevo, primero en D1 con `FOLLOWUPS_D1_WRITE`; contestar, en Supabase |
| Perfil y ficha profesional | `profiles`, `professionals` | Solo lo público |
| Solicitudes, propuestas, empleos, postulaciones | sus tablas | Sí |
| Reseñas de profesionales y votos | `reviews`, `review_helpful_vote`, `review_react` | Sí; los votos, `votos`, y primero en D1 con `REVIEW_VOTES_D1_WRITE` |
| Soporte y cotizaciones | sus tablas | Sí, `soporte` y `cotizaciones`. Soporte no pasa a D1 primero hasta mudar los mensajes: `cuenta-d1.md`, sección 8 |
| Reportes y currículums | sus tablas | No |

Mudar las escrituras es la noche del cambio (`salida-de-supabase.md`, sección 4), no un paso de esta lista.

## Por qué los guardados primero

Son 2 de las 6 consultas del armazón que se hacen en cada página con sesión, no deciden ningún permiso y no llevan datos de contacto. Las otras cuatro son la foto y el negocio, que después se agregaron en `barra-d1.md`, y dos números, de los que el de avisos ya tiene camino (`avisos-primero-d1.md`).

## Cómo se volvió a contar

`grep -rnE "\.(from|rpc)\(" src`, sin `Array.from` ni `Buffer.from`, sin las carpetas de Pro, panel del equipo, cuentas ni las copias; cada tabla contra `src/lib/data-d1/areas.ts`, y a mano las pantallas de arriba. **No comprobado:** el tráfico real de cada consulta. Antes de decidir por cantidad y no por pantalla, mire las consultas más frecuentes del proyecto de Supabase.

## Qué falta para que Supabase quede solo con cuentas y Pro

Estimado el 2026-12-25, leyendo el código. Tamaños como en `salida-de-supabase.md`: S = una sesión de trabajo, M = varias, L = semanas con revisión.

**En una línea:** la parte de leer está casi escrita y sin estrenar; la de escribir tiene hechas cinco áreas (favoritos, contacto nuevo, votos, listas, avisos), y es la grande. Con todo lo de esta lista encendido, Supabase seguiría recibiendo cada escritura.

| # | Qué falta | Tamaño | Estado |
|---|---|---|---|
| 1 | Aplicar, encender y comparar en test las 33 áreas, el directorio y los profesionales; después, en producción | M | Código listo. Nada probado con una base alojada |
| 2 | Lecturas que aún no tienen copia: seguidores, mis promociones y reseñas, horario de atención, empresa que publica empleos, ofertas y eventos para editar, mis vehículos y propiedades, vehículos de la versión anterior, comparador de precios, reportes | M | Sin empezar. Dos son grandes: comparador y anuncios propios |
| 3 | **Escrituras:** que D1 mande. Cada regla que hoy pone la base (permisos por fila, disparadores, bloqueos, topes, mensajes que se envían una sola vez) pasa al servidor, con sus pruebas | L | Sin empezar. Fuera de Pro y del panel, el código nombra 147 funciones y 87 tablas; unas 240 escrituras son directas |
| 4 | Colas de correos y avisos al teléfono, y las limpiezas programadas | M | Sin empezar |
| 5 | El panel del equipo, que lee y escribe las mismas tablas | M | Las colas tienen copia; el resto, no |
| 6 | Archivos a R2 y tiempo real a Durable Objects | S | Código listo y apagado. En tiempo real faltan los avisos que solo escribe SQL |
| 7 | Separar lo que se queda: `profiles` lleva cuenta y datos de perfil en la misma fila, y Pro lee clientes, cotizaciones y fichas | M | Sin empezar. Hay que decidirlo antes del punto 3 |
| 8 | Ensayo de respaldo, la noche del cambio y 14 días de escritura doble hacia Supabase | S | Sin empezar |

- **Lo que cambia pronto:** solo el punto 1. Quita lecturas y tráfico de salida; no quita Supabase.
- **Lo que no se sabe:** cuánto baja el uso real, si el plan gratis alcanza mientras tanto, y si D1 aguanta las escrituras de mensajes y eventos. Se mide en el punto 1.
- **Lo que no conviene:** seguir sumando copias pequeñas. La pregunta única de cada minuto admite 60 áreas con la 848 y ya hay 33 (`area_sync_pending`); y lo que queda del punto 2 pesa poco, salvo el comparador.
- **Lo siguiente:** el punto 1. Después, ver las escrituras de favoritos funcionando en test (`escrituras-d1.md`), encender las de contactos y votos, y con lo medido ahí decidir la siguiente área.
