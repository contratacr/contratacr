# Registro de cobertura frente a Yelp (directorio y herramientas para negocios)

> **Totales (2026-11-29, sin la sección Verticales):** 41 filas. Antes de esta ronda: 20 V, 11 P, 10 F, 0 E. Ahora: **28 V, 10 P, 3 F, 0 E**. Pasaron a V con la ejecución [46206755468](https://github.com/contratacr/contratacr/actions/runs/46206755468): Y04, Y06, Y20, Y21 y Y33. Con [46231614215](https://github.com/contratacr/contratacr/actions/runs/46231614215): Y08, Y11 y Y36. Las filas marcadas "pendiente CI" tienen código y prueba E2E. Las F que quedan (Y12, Y13, Y39) y Y15 esperan una decisión del dueño. La sección Verticales no entra en estos totales.

Revisión: 2026-11-28, contra el código de la rama `test` (commit `47111b26a`). Registro local de seguimiento; no autoriza despliegues, cobros, comunicaciones reales (correo, SMS, push) ni accesos externos nuevos. Todo lo descrito vive detrás de `DIR_ENABLED` y no está en producción.

Referencia pública usada para el desglose (puede cambiar por país, plan y plataforma): [Yelp for Business](https://business.yelp.com/), [métricas de la página del negocio](https://blog.yelp.com/businesses/understanding-your-business-metrics-on-yelp), [Request a Quote](https://searchengineland.com/yelps-updated-request-a-quote-and-new-nearby-jobs-provide-lead-gen-for-smbs-339368), [Yelp Waitlist y soluciones para restaurantes](https://www.yelp-ir.com/news/press-releases/news-release-details/2019/Yelp-Announces-New-Restaurant-Solutions-To-Better-Reach-Diners-and-Save-Consumers-Time/default.aspx), [pautas de contenido de Yelp](https://www.yelp.com/guidelines), [aplicación Yelp for Business](https://apps.apple.com/app/id936983378). Es un desglose de seguimiento, no una copia del catálogo ni de la interfaz de Yelp (regla: nada de copia visual de Yelp).

Estados (mismas reglas que el [registro de Houzz](houzz-parity-register-local.md)): **V** verificado para el alcance indicado, con una prueba E2E que pasó en CI; **P** parcial (existe código o un recorrido menor, o falta prueba que lo demuestre); **F** falta implementación equivalente; **E** depende además de proveedor, autorización, servicio, dispositivo o validación externa. Un V solo se marca con una ejecución verde citada. Las pruebas `tests/e2e/pro-dir-*.spec.ts` corren solo en **Pro Local Regression** (`playwright.pro-local.config.ts`, `DIR_ENABLED=true`); la ejecución de referencia es la completa [46170673728](https://github.com/contratacr/contratacr/actions/runs/46170673728) (12 fragmentos verdes, commit `6b9d9c071`, 2026-11-28), en Chromium escritorio y Chromium móvil.

## Fuera de alcance por decisión de producto

- **Publicidad pagada, resultados patrocinados y orden comprado** (Yelp Ads, "Upgrades", anuncios en la ficha de la competencia): excluidos. El orden nunca depende del pago (`src/lib/directory/ranking.ts`, `scripts/pro/verify-directory-ranking-neutrality.mjs`, página `/como-ordenamos`, prueba `pro-dir-search` "F0: featured flag never changes the professional order"). No se cuentan como F.
- **Envío de solicitudes a la competencia sin que la persona lo elija**: Yelp reparte la cotización a otros negocios salvo que se desmarque. Aquí la persona elige explícitamente cada negocio adicional.

## Consumidor: búsqueda, mapa y ficha

| ID | Capacidad | Estado | Evidencia / brecha |
|---|---|---|---|
| Y01 | Búsqueda por texto, sección y ubicación (provincia, cantón, distrito, punto y radio) | V | `src/app/api/directorio/search/route.ts`, `src/lib/directory/search-schemas.ts`, migraciones 275, 544, 546; UI `search-section.tsx`, `place-results.tsx`. CI 46170673728: `pro-dir-search` "F6: section pages, filters and pharmacy licence status [es/en]", "F6: search and facets APIs expose public data only". |
| Y02 | Filtros (abierto ahora, 24 h, por sección, precio, distancia, calificación) | P | Abierto ahora, 24 h, filtros por sección (cocina, marca, reservas, cajero, tipo) y rango de precio: `search-filters.tsx`, `section-filters.ts`; CI 46170673728 `pro-dir-filters` (5 pruebas) y `pro-dir-price-filters` (3). Faltan: filtro de calificación mínima, nivel de precio tipo "$$", selector visible de distancia (solo `radiusKm` en la API) y atributos genéricos (wifi, terraza) fuera de cada sección. |
| Y03 | Orden neutral y explicado | V | Órdenes relevancia, mejor calificados, distancia, precio, recientes; `ranking.ts` sin señales de pago, `/como-ordenamos`. CI 46170673728 `pro-dir-search` "F0: public «Cómo ordenamos» page [es/en]" y "F0: featured flag never changes the professional order". |
| Y04 | Mapa de resultados y mapa de la ficha | V | `places-map.tsx`, `place-map-dialog.tsx`, `places-section-home.tsx`. CI [46206755468](https://github.com/contratacr/contratacr/actions/runs/46206755468) `pro-dir-place-extras` (Chromium escritorio y móvil, ES/EN): mapa de "Ubicación" con vista previa, mapa grande y cierre con Escape, y mapa de la lista de una sección (solo lugares publicados). |
| Y05 | Ficha: horario con estado abierto/cerrado, contacto, dirección, cómo llegar (Waze, Google Maps), atributos, redes | V | `place-page.tsx`, `open-status.ts`, `place-directions-menu.tsx`, `place-social-links.tsx`, `place-amenities.ts`. CI 46170673728 `pro-dir-places` "F1/F2: place page, attribution, report and removal [es/en]", "place header pixel-stable from first paint; social icons from real data only"; `pro-dir-hours` "F2 extras ... «Abierto ahora» [es/en]". |
| Y06 | Compartir, negocios similares, sucursales y página de marca | V | Marca y sucursales: CI 46170673728 `pro-dir-brands`. Similares y Compartir: CI [46206755468](https://github.com/contratacr/contratacr/actions/runs/46206755468) `pro-dir-place-extras` (misma sección, el más cercano primero, solo publicados; hoja de Compartir). |
| Y07 | Fotos del dueño y de clientes, con categorías y aprobación del equipo | V | `src/app/api/lugar/[slug]/fotos/route.ts` (recodifica, sin EXIF), `fotos-lugar/[id]`, migraciones 289, 538, 547. Solo fotos reales del negocio; la vista de calle (Mapillary, 543) está apagada en la interfaz por decisión del dueño. CI 46170673728 `pro-dir-photos` "place photos: owner publishes, customer pending → staff approves → visible", `pro-dir-user-photos` "customer photos + Ver menú fallback". |
| Y08 | Reportar una foto | V | "Reportar foto" en el visor de la ficha, también sin sesión (`place-photo-gallery.tsx`), y el negocio reporta una foto de un cliente (`business-photo-actions.tsx`). Tabla `dir_place_media_flags`. CI [46231614215](https://github.com/contratacr/contratacr/actions/runs/46231614215) `pro-dir-owner-extras` [es/en], escritorio y móvil. |
| Y09 | Menú público con precio final | V | `negocios/[slug]/menu/page.tsx`, `place-menu.tsx`, migración 280. CI 46170673728 `pro-dir-menu` "P2: menu editor, drafts hidden until published, final price public". |

## Consumidor: reseñas, preguntas y comunidad

| ID | Capacidad | Estado | Evidencia / brecha |
|---|---|---|---|
| Y10 | Reseña con estrellas, una por persona y lugar, editable; sin cuenta solo tras contactar al negocio | V | `src/app/api/lugar/[slug]/resenas/route.ts`, `place-reviews.tsx`, migración 274 (índice único `dir_reviews_person_place`, `dir_review_submit` con revisión). CI 46170673728 `pro-dir-claims-reviews` "F5: reviews with account, and guest only after contacting [es/en]". |
| Y11 | Reglas de reseñas visibles (pautas) | V | Página pública `/pautas-de-resenas` (solo con el directorio encendido), enlazada desde "Reportar reseña" y desde "Mi negocio › Reseñas". CI [46231614215](https://github.com/contratacr/contratacr/actions/runs/46231614215) `pro-dir-owner-extras`. |
| Y12 | Votos "útil" en reseñas | F | No hay tabla ni interfaz. La pestaña Reseñas debe verse igual que la del perfil profesional (decisión del dueño, 2026-11-27): agregar votos pide aprobarlo también para los profesionales. |
| Y13 | Ordenar y filtrar reseñas (recientes, mejor, peor) | F | `place-reviews.tsx` muestra un único orden. Tiene la misma limitación de diseño que Y12. El dueño ya filtra "Sin responder" en su bandeja (Y32). |
| Y14 | Reportar una reseña y cola de moderación del equipo | V | `src/app/api/lugar/[slug]/resenas/reporte/route.ts`, `admin-directory-queue.tsx`, migraciones 277 y 535. CI 46170673728 `pro-dir-replies` "M1: ... review report [es/en]", `pro-dir-admin` "M1: admin directory queue end to end [es/en]". |
| Y15 | Preguntas y respuestas | P | API y SQL completos (`src/app/api/lugar/[slug]/preguntas/route.ts`, migración 285); CI 46170673728 `pro-dir-questions` "Q&A API: ask, business answer first, community answer, report → staff queue, caps; no Q&A on the page". Oculto en la ficha por decisión del dueño (la prueba exige que no aparezca). |
| Y16 | Preguntas cortas de la comunidad sobre atributos ("¿Sabe si este lugar...?") | V | `place-attribute-question.tsx`, `src/app/api/lugar/[slug]/atributos/route.ts`, migración 548. CI 46170673728 `pro-dir-user-photos` "«¿Sabe si este lugar…?»: one question at a time...". |
| Y17 | Listas y colecciones (privadas, enlace para compartir) | V | `save-to-list.tsx`, `/listas`, `/lista/[token]`, `src/app/api/listas/route.ts`, migración 286. CI 46170673728 `pro-dir-lists` "saved lists: save from the place page, private by default, share link without ids, CAS and isolation". Sin directorio público de colecciones (no es objetivo). |
| Y18 | Check-in / "He estado" | P | "He estado" y "Quiero ir" son listas del sistema (`my-lists-tabs.tsx`), cubiertas por `pro-dir-lists`. No hay check-in con hora ni comprobación de ubicación. |
| Y19 | Perfil "Yo" (mis reseñas, fotos, listas) | P | `src/app/[locale]/yo/page.tsx` con conteos de reseñas y fotos y las listas. `directory-app-me-lists.spec.ts` corre en Regression Tests, que no enciende el directorio y se salta; no hay evidencia verde. Falta la lista de mis reseñas. |

## Consumidor: contacto, cotización, reservas y pedidos

| ID | Capacidad | Estado | Evidencia / brecha |
|---|---|---|---|
| Y20 | Enviar un mensaje al negocio dentro de ContrataCR | V | Migración 581, `place-message-box.tsx`, `/api/lugar/[slug]/mensajes`, `/api/mis-mensajes`, `/mis-mensajes`, "Mi negocio › Mensajes". Avisos solo dentro de la aplicación. CI [46206755468](https://github.com/contratacr/contratacr/actions/runs/46206755468) `pro-dir-messages` [es/en], escritorio y móvil. Hay entradas en "Yo" y en "Mi panel"; la prueba de esas entradas está en `pro-dir-owner-extras`, pendiente de CI. |
| Y21 | Solicitud de cotización a varios negocios a la vez | V | `dir_place_quote_candidates` y `dir_place_message_send` (migración 581): la persona marca hasta 4 negocios más, nunca ordenados por pago; cada negocio ve solo su conversación. CI [46206755468](https://github.com/contratacr/contratacr/actions/runs/46206755468) `pro-dir-messages`. |
| Y22 | Reservas de mesa (disponibilidad, cupo, decisiones del negocio, enlace privado, "Mis reservas") | V | `src/app/api/lugar/[slug]/reservas/route.ts`, `reserva/[token]`, `mis-reservas`, migración 284. CI 46170673728 `pro-dir-reservations` "reservations: opt-in, booking + waitlist, capacity, owner decisions with mock notices, team roles". Los avisos al cliente son simulados (sin envío real). |
| Y23 | Lista de espera del día con "su mesa está lista" | V | `dir_waitlist_join` en la misma migración 284 y la misma prueba `pro-dir-reservations`. |
| Y24 | Pedir comida o productos | P | Botón "Pedir" que enlaza al canal del negocio (WhatsApp, web o teléfono), editable por el dueño; CI 46170673728 `pro-dir-events` "events + «Pedir»: ... link-out only". Un pedido con pago dentro del producto dependería de un proveedor de pagos (no previsto). |
| Y25 | Eventos del negocio y página `/eventos` | V | `place-events.tsx`, `/eventos`, migración 287. CI 46170673728 `pro-dir-events`. |
| Y26 | Notificaciones dentro de la aplicación para el cliente | P | Hay avisos de la solicitud "Agregar mi empresa" (migración 545). Las reservas usan avisos simulados; no hay aviso dentro de la aplicación cuando el negocio responde una reseña. |
| Y27 | Español e inglés | V | Toda la superficie con `t('es','en')` y prefijo `/en`; las pruebas citadas corren `[es]` y `[en]`. |

## Yelp for Business: herramientas del dueño ("Mi negocio")

| ID | Capacidad | Estado | Evidencia / brecha |
|---|---|---|---|
| Y28 | Reclamar la ficha y verificarla (correo de la ficha, dominio, Hacienda, documentos con revisión del equipo) | V | `negocios/[slug]/reclamar`, `src/app/api/lugar/[slug]/reclamo`, `src/app/api/reclamos/[id]/*`, migraciones 272 y 273. CI 46170673728 `pro-dir-claims-reviews` "F3: claim by the e-mail on the place, code from the mock outbox [es/en]", "F3: without e-mail nor website only staff review is offered"; `pro-dir-admin`. El código por SMS está apagado (`DIR_CLAIM_SMS_ENABLED`) y depende de proveedor (E aparte). |
| Y29 | Panel "Mi negocio" gratuito, sin Pro | V | `src/app/[locale]/dashboard/negocio/page.tsx`, `business-access.ts`. CI 46170673728 `pro-dir-business-tools` "Mi negocio without Pro: profile, hours, menu, reservations, events, reply [es/en]". |
| Y30 | Estadísticas del negocio: visitas a la ficha, llamadas, WhatsApp, sitio web, cómo llegar | P (pendiente CI) | Migración 580 (`dir_place_activity_daily`, deduplicado por dispositivo y día, sin las visitas del dueño). `place-activity-beacon.tsx`, `/api/lugar/[slug]/actividad`, `/dashboard/negocio/estadisticas` (7, 30 o 90 días contra el período anterior, día por día, reseñas). No alimenta la búsqueda ni el orden. Prueba `pro-dir-owner-insights`. No cuenta las apariciones en búsqueda. |
| Y31 | Respuesta pública del negocio a una reseña, con historial de ediciones | V | `place-review-actions.tsx` (`OwnerReplyEditor`), `src/app/api/negocio/respuestas/route.ts`, migración 277 (`dir_review_reply_history`). CI 46170673728 `pro-dir-replies` "M1: owner reply with edit history, team role gate and review report [es/en]". |
| Y32 | Bandeja de reseñas en el panel (todas las reseñas, cuáles faltan por responder) | P (pendiente CI) | `/dashboard/negocio/resenas` con los filtros "Todas" y "Sin responder". Reutiliza `OwnerReplyEditor` y `/api/negocio/respuestas`. Prueba `pro-dir-owner-insights`. |
| Y33 | Mensaje privado del negocio al autor de una reseña | V | `dir_place_message_to_reviewer` (migración 581): un mensaje hasta que la persona responda. CI [46206755468](https://github.com/contratacr/contratacr/actions/runs/46206755468) `pro-dir-messages`. |
| Y34 | Editar contacto y horario | V | `/dashboard/negocio/perfil`, `business-profile-editor.tsx`, `src/app/api/negocio/perfil/route.ts`, migración 283 (CAS por revisión, acción idempotente). CI 46170673728 `pro-dir-business-tools`. |
| Y35 | Editar la descripción ("Sobre el negocio") y los servicios o atributos | P (pendiente CI) | Descripción: `dir_place_about` (migración 581). Comodidades: `dir_owner_place_attributes_read/write` (migración 582), con Sí, No o Sin indicar para las claves de la sección. El valor del dueño gana sobre las respuestas de los clientes. CAS por revisión y procedencia del dueño. `business-about-editor.tsx` y `business-attributes-editor.tsx`. Pruebas `pro-dir-owner-insights` y `pro-dir-owner-extras`. |
| Y36 | Gestor de fotos del dueño en el panel | V | `/dashboard/negocio/fotos`: subir fotos reales (se publican al instante), quitar las propias, ver aparte las de los clientes, que solo se pueden reportar. Sin fotos de archivo ni vista de calle. CI [46231614215](https://github.com/contratacr/contratacr/actions/runs/46231614215) `pro-dir-owner-extras`. |
| Y37 | Editar menú, eventos, "Pedir" y reservas | V | `/dashboard/negocio/menu`, `/lugar`, `/reservas`. CI 46170673728 `pro-dir-business-tools`, `pro-dir-menu`, `pro-dir-events`, `pro-dir-reservations`. |
| Y38 | Administradores del negocio y roles del equipo | V | `dir_place_managers` (dueño y administrador), roles de equipo Pro con `dir_business_allows`. CI 46170673728 `pro-dir-replies` (rol "member" rechazado, "manager" aceptado) y `pro-dir-business-tools` (desconocido rechazado). |
| Y39 | Ofertas y ofertas por check-in | F | `/promociones` y `/api/offers` son del mercado de profesionales, no de lugares. No hay check-in (Y18). Hace falta una decisión de producto, porque las ofertas nunca pueden afectar el orden. |
| Y40 | Notificaciones dentro de la aplicación para el dueño (reseña nueva, mensaje, reserva) | P (pendiente CI) | Reseña nueva, mensaje y cotización (migración 580) y reserva o lista de espera nueva (`dir_reservation_received`, migración 582) llegan solo dentro de la aplicación, con el envío push suprimido (`owner-notices.ts`). Pruebas `pro-dir-owner-insights`, `pro-dir-messages` y `pro-dir-owner-extras`. |
| Y41 | Reportar un problema o sugerir un cambio en la ficha | V | `src/app/api/lugar/[slug]/reporte/route.ts`, `place-report-form.tsx`. CI 46170673728 `pro-dir-places` "F1/F2: place page, attribution, report and removal". |

## Verticales

Detalle, banderas y razones de cada E: [verticales-estado-local.md](verticales-estado-local.md) (revisión 2026-11-28). No entran todavía en los totales de arriba: los "P (pendiente CI)" pasan a V cuando la CI Pro con `DIRECTORY_LISTINGS_ENABLED` y `DIR_ASSISTANT_TOOLS_ENABLED` encendidas quede verde.

| ID | Capacidad | Estado | Evidencia / brecha |
|---|---|---|---|
| YV1 | Vehículos: anuncios, catálogo de marcas y modelos, inventario Pro Autos (V1, V2) | P | Migración 310; `/vehiculos`, `/dashboard/pro/inventario/vehiculos`. Encendido en test desde 2026-11-28 (antes la API estaba bloqueada a desarrollo). `pro-dir-listings` pendiente de CI con la bandera encendida. Falta enlace desde el panel Pro. |
| YV2 | Fotos de anuncios con antifraude (V3) | P | Antes F (sin carga ni lector público: nada podía publicarse). `listing-photos.tsx`, `/api/anuncios/foto/<id>`. Pendiente de CI. |
| YV3 | Páginas públicas de vehículos e inmuebles (V4, R1) | P | Galería real, placa/VIN/plano/folio nunca públicos, ubicación difuminada. Pendiente de CI. |
| YV4 | Solicitudes: me interesa, prueba de manejo, visita (V5) | P | Antes F (los botones daban 404). Migración 590, `…/solicitar`, bandeja en el inventario. Sin aviso por correo al vendedor. Pendiente de CI. |
| YV5 | Particulares (V6, R3) | P + E | El SQL los admite (tope 2); no hay editor fuera del inventario Pro. Avisos antiestafa: E (abogado). |
| YV6 | Calculadora de cuota y métricas por anuncio (V7) | P + E | Calculadora con financiamiento declarado; sin pantalla para declararlo ni métricas. Texto: E (abogado). |
| YV7 | Inventario Pro inmobiliaria con agentes (R2) | P | `/dashboard/pro/inventario/inmuebles`, asignar agente; sin prueba E2E del agente. |
| YV8 | Combustibles con precio nacional ARESEP (P1) | V + E | CI 46170673728 `pro-dir-price-filters` (gasolineras). En test: RE-0059-IE-2026. Licencia ARESEP: E. |
| YV9 | Menús con precio final (P2) | V | CI 46170673728 `pro-dir-menu`. |
| YV10 | Comparador por GTIN en farmacias y supermercados (P3) | V + E | CI 46170673728 `pro-dir-prices-compare`. Datos reales MEIC, GS1 y precios de venta libre: E. Nunca medicamentos con receta. |
| YV11 | Reportes de precio de usuarios (P4) | V | CI 46170673728 `pro-dir-prices-report`. |
| YV12 | Asistente con herramientas del directorio (A1, A2) | P + E | Antes solo en desarrollo; ahora `DIR_ASSISTANT_TOOLS_ENABLED` (test sí, producción no). Pendiente de CI; límite de frecuencia en base de datos antes de producción; texto de salud: E. |

## Cómo se mantiene

Cada fila que cambie de estado cita el archivo, la prueba y la ejecución de CI verde. Los cambios visibles se anotan también en `docs/testing-notes.md`.
