# Qué datos de las personas hay en Cloudflare D1

Fecha: 2026-12-27. Regla: **teléfonos, correos, cédulas, direcciones, nombres de terceros y enlaces con código de una persona no van a D1.** Lo que un negocio o un profesional publica en su ficha es público y sí puede ir.

La lista sale de D1 y lo privado se lee de Supabase solo cuando la pantalla lo muestra. Si sin eso la copia no sirve, el área no existe.

## 1. Qué no se copia (926 y 0071)

| Área | Qué no se copia | De dónde sale |
|---|---|---|
| `cotizaciones` | **el área entera** (`quote_rows`): la lista muestra nombre, teléfono y correo del cliente, y texto libre | Supabase, siempre. Los estados siguen en `estados`, que no llevan nada de eso |
| `soporte` | **el área entera** (`support_case_rows`, `support_message_rows`): nombres y texto de los casos | igual |
| `correo` | **el área entera** (`email_bajas`): solo eran correos | Supabase |
| `auditoria` | **el área entera** (`user_action_audit`): datos anteriores de cada cuenta y direcciones de red | Supabase: el historial en el panel |
| `envios` | tablas `email_delivery_suppressions` y `admin_campaign_sends`; de `email_deliveries`, destinatario, llave del envío, número del proveedor y último error | campañas lee Supabase; Salud solo cuenta por estado, desde D1 |
| `eventos` | de `client_errors`, mensaje, pila, ruta y navegador | Salud solo cuenta, desde D1 |
| `contactos` | de las reservas, nombre, teléfono, correo y nota; de las conversaciones con negocios, el nombre del cliente | el negocio lee Supabase si el día tiene reservas o si tiene conversaciones. El cliente, los campos libres y **todos los conteos**, desde D1 |
| `colas` | lo que dice cada reporte y el correo de quien reporta | la cola que tiene un reporte se lee entera de Supabase; las demás, desde D1 |
| `personas` | nombre completo y WhatsApp de quien está en una conversación | se leen aparte en Supabase, en paralelo, solo de esas personas; la lista sigue saliendo de D1 |
| `guardados` | el código del enlace de una lista compartida; queda solo si se comparte | su dueño lo recibe de Supabase aparte; quien tiene el enlace, siempre de Supabase |
| `chat` | el motivo de un bloqueo | nadie lo leía de D1 |
| `solicitudes` | el nombre guardado del cliente | Supabase, y solo si su cuenta no tiene nombre |

Los interruptores `QUOTES_D1_*`, `SUPPORT_D1_*`, `EMAIL_D1_*` y `AUDIT_D1_*` ya no hacen nada. El despliegue los sigue aceptando para no fallar con los que estén puestos; se pueden borrar después.

## 2. El texto que la gente escribe

El dueño pidió mudar solicitudes, empleos, reseñas, avisos y chat (2026-12-24). El texto que las personas escriben ahí se queda en D1 por ese pedido: mensajes directos, avisos, solicitudes, propuestas, postulaciones y tarjetas guardadas (la tarjeta es la que mandó el navegador, entera). Es la columna "texto de la gente" de las tablas 3 y 4.

**No es permiso para copiar columnas de contacto.** Teléfonos, correos, cédulas, direcciones y nombres de terceros siguen fuera de D1 hasta que tengan su lugar en la base cifrada, la única para ellos (`datos-de-contacto.md`), también en esas cinco partes. Una columna nueva de contacto no se acepta por estar en una tabla de esta lista.

También caen ahí las colas de lo que D1 guarda primero (tabla 4): llevan lo mismo mientras Supabase lo recibe, y se borran solas.

`board_requests.page` lleva el nombre del cliente de una solicitud pública: es lo que cualquiera ve en el tablero, y sale de D1 cuando la solicitud se cierra.

Otras bases: `directorio` solo tiene lo publicado por negocios y profesionales. `cuentas` (correos y claves para entrar) es otro proyecto, apagado: `cuentas-d1.md`.

## 3. Columnas de texto de cada área

Solo las que pueden decir algo: se omiten las de valores fijos (estado, tipo, moneda), fechas, números e identificadores. **Esta tabla es la lista de permitidas**: la prueba la lee y falla si una tabla lleva una columna de texto que no está aquí, o un dato de contacto fuera de "público".

| Área | Tabla | Público | Texto de la gente | Sin datos de una persona |
|---|---|---|---|---|
| catalogo | `provincias` | `name` | — | `id` |
| catalogo | `cantones` | `name` | — | `id` |
| catalogo | `categories` | `name` `name_en` | — | `id` |
| catalogo | `category_groups` | `label` `label_en` | — | `id` |
| catalogo | `category_suggestions` | — | `label` `suggested_name` `review_reason` | `id` `resolved_category_id` |
| catalogo | `service_suggestion_requests` | — | — | `suggestion_id` |
| catalogo | `insurers` | `label` | `suggested_name` | `id` |
| eventos | `client_errors` | — | — | `origen` `app_environment` |
| resenas | `dir_reviews` | `author_name_snapshot` `comment` `owner_reply` | `moderation_reason` | — |
| resenas | `dir_places` | `name` `locality` `admin_area_1` `admin_area_2` | — | — |
| resenas | `dir_verticals` | `name_es` `name_en` `path_es` `path_en` | — | `id` |
| guardados | `dir_saved_lists` | — | `name` | — |
| guardados | `dir_listings` | `public_code` `title` | — | — |
| ficha | `dir_place_media` | `url` `caption` `attribution` `alt_es` `alt_en` | — | `origin` `path_1600` `path_800` `path_320` |
| ficha | `dir_brands` | `name` `website` `description_es` `description_en` | — | — |
| ficha | `dir_reservation_settings` | `slots` | — | — |
| ficha | `dir_events` | `title` `price_text` `description` | `moderation_reason` | — |
| ficha | `dir_place_offers` | `title` `terms` | — | — |
| ficha | `dir_place_about` | `about` | — | — |
| ficha | `dir_place_order_links` | `value` | — | — |
| horarios | `dir_place_facts` | `hours` `attributes` | — | — |
| respuestas | `dir_place_replies` | `reply` | — | — |
| ficha | `pro_menu_sections` | `name_es` `name_en` `description_es` `description_en` | — | — |
| ficha | `pro_menu_items` | `name_es` `name_en` `description_es` `description_en` `dietary` `photo_url` `photo_alt_es` `photo_alt_en` | — | `availability` `origin` |
| negocio | `dir_place_details` | `name_normalized` `admin_area_3` `address_line` `phone` `website` `email` `attributes` `hours` `sources` | — | `country_code` `location_precision` |
| negocio | `dir_place_attribute_answers` | — | — | `key` `answer` |
| negocio | `dir_data_sources` | `name` `license` `attribution` `url` | — | `id` |
| preguntas | `dir_questions` | `author_name_snapshot` `body` | — | — |
| preguntas | `dir_answers` | `author_name_snapshot` `body` | — | — |
| colas | `dir_open_review_flags` | — | — | `reason` |
| colas | `dir_open_photo_flags` | — | — | `reason` |
| colas | `dir_open_qa_flags` | — | — | `reason` |
| colas | `dir_question_details` | — | `moderation_reason` | — |
| colas | `dir_answer_details` | — | `moderation_reason` | — |
| colas | `dir_event_details` | — | `moderation_reason` | — |
| colas | `dir_brand_details` | `name_normalized` | — | `wikidata` |
| colas | `dir_moderation_log` | — | `reason` | — |
| contactos | `dir_reservation_book` | — | — | `reference` |
| contactos | `dir_place_inbox` | — | `subject` `last_body` | — |
| reclamos | `dir_claim_states` | — | — | `method` |
| reclamos | `dir_claimed_brands` | — | — | `wikidata` |
| anuncios | `dir_listing_pages` | `code` `place_slug` `make_slug` `make_name` `page` | — | — |
| anuncios | `dir_listing_photo_files` | — | — | `path_1600` `path_800` `path_320` |
| inventario | `listing_states` | — | — | `code` `seller_kind` `operation` |
| inventario | `listing_photo_states` | — | — | `sha256` |
| tableros | `board_jobs` | `page` | — | `ends_on` |
| tableros | `board_offers` | `page` | — | `ends_on` |
| tableros | `board_requests` | `page` | — | — |
| actividad | `interaction_events` | — | `metadata` | `visitor_hash` `legacy_source` |
| actividad | `app_journey_events` | — | — | `visitor_hash` |
| actividad | `growth_conversion_events` | — | — | `event_id` `actor_hash` `attribution` |
| envios | `email_deliveries` | — | — | `campaign` |
| envios | `email_cuota_diaria` | — | — | `nivel` |
| costos | `admin_cost_services` | — | `usage_note` `notes` | `service_id` |
| costos | `admin_cost_entries` | — | `vendor` `description` `notes` | `service_id` |
| avisos | `notifications` | — | `title` `message` `data` | — |
| barra | `bar_accounts` | `business_name` | `avatar_url` | — |
| personas | `chat_people` | `business_name` | `avatar_url` | — |
| retenidos | `held_files` | — | — | `id` |
| propia | `own_row_stamps` | — | — | `rev` |
| chat | `direct_conversations` | — | `subject` `last_message` `contexts` | — |
| chat | `direct_messages` | — | `body` `attachment_urls` `card` | `hidden_for` `voice_key` |
| solicitudes | `projects` | — | `title` `description` `photo_urls` `guided_answers` | — |
| solicitudes | `proposals` | — | `message` | `start_when` |
| empleos | `job_posts` | — | `title` `description` `responsibilities` `requirements` `benefits` `location_label` `screening_questions` `review_note` | `duration_label` `experience_level` `employment_type` `workplace_type` `salary_period` |
| empleos | `job_applications` | — | `note` `answers` | `cv_source` `letter_source` |
| precios | `price_items` | `name` `presentation` | — | `gtin` `official_code` |
| precios | `price_published` | — | — | `source_id` `source_ref` |
| precios | `price_report_queue` | — | — | `reporter_mark` |
| comparador | `price_catalog` | `brand` `search_norm` | — | — |
| comparador | `price_stores` | `name` | — | `id` |
| comparador | `price_offers_current` | `source_url` | — | `store_id` |
| favoritos | `saved_item_rows` | — | `snapshot` | — |
| favoritos | `saved_professional_rows` | — | `snapshot` | — |
| seguimientos | `contact_followup_rows` | `professional_name` `service_name` | — | `visitor_hash` |
| estadisticas | `own_offer_rows` | `title` | — | — |
| enlaces | `profile_address_rows` | `address` `tail` | — | — |
| enlaces | `moved_profile_rows` | `legacy_slug` | — | — |

## 4. Tablas de D1 que no son copias

| Tabla | Público | Texto de la gente | Sin datos de una persona |
|---|---|---|---|
| `copy_gone` | — | — | `tbl` `k` |
| `copy_state` | — | — | `area` `k` `v` |
| `activity_daily` | — | — | `item` `day` `metric` |
| `activity_state` | — | — | `k` `v` |
| `activity_diff` | — | — | `day` `item` `metric` `at` |
| `pending_writes` | — | — | `area` `k` `owner` `n` `taken` `acts` |
| `first_actions` | — | `input` `result` | `area` `owner` `n` |
| `event_queue` | — | `events` | `n` `viewer` |
| `event_state` | — | — | `k` `v` |
| `message_objects` | — | — | `mode` |
| `message_object_state` | — | — | `k` `v` |
| `message_shadow` | — | — | `day` `what` |
| `message_shadow_differences` | — | — | `what` |
| `cron_state` | — | — | `k` `v` |
| `chat_reread_state` | — | — | `k` `v` |
| `screen_queue` | — | `events` | `n` `viewer` |
| `chat_unread_state` | — | — | `k` `v` |
| `chat_unread_marks` | — | — | `person` `token` |
| `pro_place` | — | — | `owner` `place` `token` |
| `pro_place_people` | — | — | `person` `owner` |
| `message_outbox` | — | — | `v` |
| `proposal_tells` | — | `data` | — |
| `application_tells` | — | `data` | — |
| `review_tells` | — | `data` | `owner` |
| `refused_votes` | — | — | `owner` `k` |
| `refused_changes` | — | — | `actor` `part` |
| `own_row_checks` | — | — | `day` `what` |
| `push_dues` | — | — | `envio` `aviso` `persona` `k` `mode` |
| `visit_queue` | — | — | `k` `item` `metric` `visitor` `actor` `day` |
| `visit_state` | — | — | `k` `v` |
| `phone_seen` | — | — | `t` `u` `s` `day` |
| `phone_seen_state` | — | — | `k` `v` |
| `pro_index` | — | — | `key` `owner` `person` |
| `pro_index_closed` | — | — | `owner` |
| `pro_tasks` | — | — | `owner` `topic` `key` `value` |
| `datos_areas` | — | — | `area` `estado` `paso` `aviso` `turno` |
| `datos_espejo` | — | — | `tabla` `clave` `de` `motivo` |
| `datos_apartadas` | — | `fila` | `tabla` `clave` `refs` `motivo` |
| `datos_sobras` | — | — | `ref` |
| `datos_avisos` | — | — | `cuerpo` |
| `datos_numeros` | — | — | `tabla` |
| `datos_dir_saved_lists` | — | `name` | — |
| `datos_dir_place_actions` | — | `input` | — |
| `datos_cv_documents` | — | — | `tipo` |
| `datos_professional_cv_files` | — | — | `path` `mime` |
| `datos_job_application_drafts` | — | — | — |
| `datos_whatsapp_contact_followups` | `professional_name` `service_name` | — | `status` `contact_method` |
| `datos_trabajos_reportados` | — | — | `semana` |
| `datos_publication_rules` | — | — | `rule` `state` |
| `datos_publication_round_log` | — | — | `rule` `action` `episode` `via` |
| `datos_moderation_marks` | — | — | `kind` `que` `estado` |
| `datos_reviews` | `client_name_snapshot` `comment` `job_title` (salen en la reseña) | `moderation_reason` | `created_source_host` `created_app_environment` `created_supabase_project_ref` `moderation_status` |
| `datos_review_photos` | `path_1600` `path_800` `path_320` | `moderation_reason` | `status` `sha256` |
| `datos_review_helpful_votes` | — | — | — |
| `datos_client_errors` | — | — | `origen` `app_environment` |
| `datos_saved_items` | — | — | `item_type` |
| `datos_saved_professionals` | — | — | — |
| `datos_instagram_connections` | — | — | `provider` |
| `datos_instagram_media_imports` | `result_ref` | — | `target_kind` |
| `datos_admin_cost_services` | — | — | `usage_note` `notes` |
| `datos_admin_cost_entries` | — | — | `kind` `vendor` `description` `currency` `notes` |
| `datos_pro_appointment_schedules` | — | — | `weekly` `closed_dates` `special_hours` |
| `datos_pro_appointment_schedule_actions` | — | — | `input` `result` |
| `datos_price_item_groups` | `name` | — | `slug` `category` `unit_base` |
| `datos_price_items` | `name` `presentation` | — | `slug` `kind` `gtin` `official_code` `unit_base` `country_code` |
| `datos_price_catalog` | `brand` `search_norm` `aliases` | — | `category` |
| `datos_price_offers_current` | `source_url` | — | `currency` `store_sku` `source_kind` |
| `datos_price_observations` | — | `moderation_note` | `country_code` `currency` `source_kind` `source_ref` `evidence_sha256` `moderation_status` `confidence` |
| `datos_price_actions` | — | `input` `result` | — |
| `datos_price_moderation_events` | — | `note` | `reason` `from_status` `to_status` `from_confidence` `to_confidence` |
| `datos_price_import_batches` | `source_url` | — | `survey_ref` `file_name` `file_sha256` `file_format` `license_note` |
| `datos_price_import_rows` | `product_label` `establishment` | — | `status` `region` `reason` |
| `datos_service_price_observations` | `evidence_url` | `evidence_note` | `source` `kind` `service` `variant` `region` `unit` `currency` |
| `datos_dir_place_actions_precios` | — | `input` `result` | — |
| `datos_dir_moderation_log_precios` | — | `reason` `before` `after` | `kind` `decision` |
| `datos_user_action_audit` | — | — | `actor_role` `action` `entity_table` `request_method` `request_host` `app_environment` `supabase_project_ref` `source` |
| `datos_dir_import_batches` | — | — | `file_name` `file_sha256` |
| `datos_dir_import_rows` | `name` `address_line` `attributes` `name_normalized` (ficha de un negocio de una fuente pública) | — | `source_ref` `admin_area_1` `admin_area_2` `admin_area_3` `locality` `location_precision` `reason` |
| `datos_dir_import_extra_batches` | — | — | `file_name` `file_sha256` |
| `datos_dir_import_extra_rows` | `hours_raw` `hours` `website_raw` `website` | — | `source_ref` `hours_status` `website_status` `email_status` |
| `datos_professional_offers` | — | — | `title` `description` `offer_type` `service_label` `image_urls` `currency` `price_unit` `location_label` `status` |
| `datos_job_posts` | — | `title` `description` `responsibilities` `requirements` `benefits` `location_label` `screening_questions` `review_note` | `duration_label` `experience_level` `employment_type` `workplace_type` `salary_period` `currency` `status` |
| `datos_job_applications` | — | — | `status` `cv_source` `cv_file_mime` `letter_source` `letter_file_mime` |
| `datos_projects` | `allow_phone_contact` | `title` `description` `timeline` `photo_urls` `guided_answers` | `client_identity_status` `contact_mode` `status` `created_source_host` `created_app_environment` `created_supabase_project_ref` |
| `datos_proposals` | — | `message` `withdraw_reason` | `start_when` `status` `created_source_host` `created_app_environment` `created_supabase_project_ref` |
| `datos_request_whatsapp_backup` | — | — | — |
| `datos_dir_questions` | `author_name_snapshot` `body` | `moderation_reason` | `status` |
| `datos_dir_answers` | `author_name_snapshot` `body` | `moderation_reason` | `status` |
| `datos_dir_qa_flags` | — | — | `target_kind` `reason` `message` `status` |
| `datos_dir_place_actions_preguntas` | — | `input` | `result` |
| `datos_dir_moderation_log_preguntas` | — | `reason` | `kind` `decision` `before` `after` |
| `datos_dir_place_attribute_answers` | — | — | `key` `answer` |
| `datos_dir_reviews` | `author_name_snapshot` `comment` `owner_reply` | `moderation_reason` | `guest_visitor_hash` `moderation_status` `owner_reply_status` |
| `datos_dir_review_flags` | — | `input_hash` | `visitor_hash` `reason` `message` `status` |
| `datos_dir_review_reply_history` | `reply` | — | — |
| `datos_dir_place_actions_resenas` | — | `input` | `result` |
| `datos_dir_moderation_log_resenas` | — | `reason` | `kind` `decision` `before` `after` |
| `datos_dir_place_offers` | `title` `terms` | — | `status` |
| `datos_dir_place_about` | `about` | — | — |
| `datos_dir_events` | `title` `price_text` `description` | `moderation_reason` | `status` `moderation_status` |
| `datos_dir_event_history` | — | `snapshot` | `action` |
| `datos_dir_place_actions_vitrina` | — | `input` | `result` |
| `datos_dir_moderation_log_vitrina` | — | `reason` | `kind` `decision` `before` `after` |
| `datos_dir_place_media` | `caption` `alt_es` `alt_en` `attribution` | `moderation_reason` | `status` `origin` `url` `sha256` `path_1600` `path_800` `path_320` |
| `datos_dir_place_media_flags` | — | `input_hash` `message` (cifrado) | `reason` `status` `visitor_hash` |
| `datos_dir_claim_uploads` | — | — | `path` `mime` `sha256` |
| `datos_dir_place_claims` | — | `decision_reason` | `method` |
| `datos_dir_place_claim_events` | — | — | `event` `from_status` `to_status` |
| `datos_dir_places` | `name` `address_line` `website` `attributes` (lo que el negocio publica; `name_normalized` y `search_haystack` salen de eso) | `phone` `email` | `slug` `locality` `admin_area_1` `admin_area_2` `admin_area_3` `country_code` `location_precision` |
| `datos_dir_place_hours` | — | — | `opens` `closes` |
| `datos_dir_place_history` | — | `before` `after` | `action` |
| `datos_dir_place_managers` | — | — | `role` `status` `revoke_reason` |
| `datos_dir_reports_negocios` | — | `message` `contact_email` `resolution_note` (cifrados), `input_hash` | `kind` `status` |
| `datos_dir_field_provenance_negocios` | `source_ref` | — | `field` |
| `datos_dir_place_actions_negocios` | — | `input` `result` | — |
| `datos_dir_moderation_log_negocios` | — | `reason` | `kind` `decision` `before` `after` |
| `datos_dir_place_permits` | `permit_number` (sale en la ficha) | `authority` `evidence` | — |
| `datos_dir_reservation_settings` | `slots` | — | — |
| `datos_dir_reservation_settings_history` | `snapshot` | — | — |
| `datos_dir_reservations` | — | `name` `phone` `email` `note` (cifrados) | `day` `slot_time` `kind` `status` `reference` `visitor_hash` `access_hash` (cifrado) `access_hash_h` |
| `datos_dir_reservation_events` | — | — | `action` `from_status` `to_status` |
| `datos_dir_reservation_notices` | — | — | `kind` `channel` `sender` |
| `datos_dir_place_actions_reservas` | — | `input` `result` (cifrados) | — |
| `datos_dir_place_threads` | — | `subject` (cifrado) | `kind` `created_by` |
| `datos_dir_place_thread_messages` | — | `body` (cifrado) | `sender` |
| `datos_dir_listings` | `title` `description` `admin_area_1` `admin_area_2` `admin_area_3` `locality` (salen en el anuncio) | `lat` `lng` (cifrados) | `vertical` `seller_kind` `status` `moderation_status` `currency` `country_code` `public_code` |
| `datos_dir_listing_vehicle` | `version` `color` | `plate_private` `vin_private` (cifrados) | `vehicle_type` `condition` `transmission` `fuel` `drivetrain` |
| `datos_dir_listing_property` | `amenities` | `cadastral_plan_private` `folio_real_private` (cifrados) | `operation` `property_type` |
| `datos_dir_listing_media` | `path_1600` `path_800` `path_320` `alt_es` `alt_en` | `sha256` | `status` |
| `datos_dir_listing_history` | — | `before` `after` (cifrados) | `action` |
| `datos_dir_listing_actions` | — | `input` `result` (cifrados) | — |
| `datos_dir_listing_flags` | — | `detail` | `kind` `key` |
| `datos_dir_listing_requests` | — | `name` `phone` `email` `message` (cifrados) | `kind` `preferred_slot` `status` |
| `datos_dir_listing_saves` | — | — | — |
| `datos_dir_listing_sellers` | — | `note` | — |
| `datos_dir_listing_limits` | — | — | `key` |
| `datos_dir_listing_financing` | `provider_name` | — | `status` `provider_kind` |
| `datos_dir_listing_activity_daily` | — | — | `metric` |
| `datos_dir_listing_activity_seen` | — | — | `metric` `visitor_hash` |
| `datos_dir_reports_anuncios` | — | `message` `contact_email` `resolution_note` (cifrados), `input_hash` | `kind` `status` |

`input_hash` de `datos_dir_review_flags` es la huella de lo que se denunció: no lo muestra, pero quien ya adivina el texto exacto podría confirmarlo. Se borra con la cuenta.

Las tablas `datos_…` son del motor (`puerta-de-datos.md`). Lo que un área declara en `selladas` está en la base cifrada: aquí solo queda una referencia al azar, y en `_h` la marca de un código al azar. `cuerpo` de `datos_avisos` también es una referencia. El `titulo` y los `datos` de un currículum o una carta, y lo escrito en una postulación, van siempre cifrados. `path` es la dirección de un archivo en un depósito privado: ids, sin nombre. `datos_apartadas` guarda las filas que Supabase no aceptó al regresar un área, con lo cifrado como referencia; se borran a mano o al borrar la cuenta.

En `phone_seen`, `t`, `u` y `s` son marcas que solo el servidor puede calcular: de ellas no se saca el código del teléfono ni la cuenta. Se borran a los dos días.

## 5. Aplicar en test

En este orden. Cada paso funciona sin el siguiente.

1. Publicar el código, con todos sus Workers. Desde ahí D1 bota lo retirado aunque Supabase lo siga mandando.
2. En D1: `select count(*) from pending_writes where area='guardados'` debe dar `0`.
3. Supabase: `supabase/migrations/926_copies_with_less.sql`. Desde ahí tampoco sale de la base.
4. **Enseguida**, D1: `cloudflare/d1/datos/migrations/0071_copies_with_less.sql`. **Borra lo ya copiado.** Entre los dos, las listas guardadas las contesta Supabase.
5. Comprobar: `select name from sqlite_master where name in('quote_rows','support_case_rows','support_message_rows','email_bajas','user_action_audit','email_delivery_suppressions','admin_campaign_sends')` no devuelve nada, y `select count(*) from pragma_table_info('dir_reservation_book') where name in('name','phone','email','note')` da `0`. Las listas vuelven a D1 en uno o dos minutos; lo demás se compara entero esa madrugada.
6. **Copias de seguridad:** Time Travel de D1 conserva lo anterior hasta 30 días (7 en el plan gratis) y no se puede acortar. Restaurar a un momento anterior al paso 4 lo devuelve: después hay que repetir la 0071.

En producción, lo mismo.

## 6. Regresar

El código anterior funciona sin nada más: lo que la copia no tiene lo lee de Supabase. **No hace falta devolver las tablas.** Solo para tener otra vez esas copias, con los datos: código anterior, `docs/infra/rollback/926_copies_with_less.sql` y `docs/infra/rollback/d1_0071_copies_with_less.sql`. Para deshacer la 834, la 822 o la 808 después de esto, primero se deshace la 926.

## 7. Qué cuesta

| Consultas a Supabase | Antes de la 926 | Con la 926 |
|---|---|---|
| Lista de Mensajes, 30 repasos | 60 consultas a Supabase | 62 (sin copia: 210): los nombres, solo al abrirla o si cambia alguien (`lista-mensajes-d1.md`, sección 1) |
| Abrir una conversación con algo nuevo | ninguna del chat | dos cortas, a la vez |
| Listas guardadas | ninguna | una, solo si la persona comparte alguna |
| Cotizaciones y soporte, abrir la lista | 0 o 1 | las de siempre |
| Bandeja de quien tiene un negocio con conversaciones, y un día con reservas | ninguna | las de siempre |

Contado en las pruebas con las rutas reales. Nada parpadea: el servidor junta las dos partes antes de contestar.

**Una tabla nueva:** si una columna no cabe en "público" ni en "sin datos", no se copia. `tests/direct-chat/datos-personales-d1.test.mjs`.

**Sin comprobar:** las bases alojadas, tiempos reales, navegadores y teléfonos.
