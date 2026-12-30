# Solicitudes, empleos, promociones, cotizaciones, currículum y seguimientos por la puerta de datos

Es la parte de `puerta-de-datos.md` (sección 7) de estas áreas. Nada está encendido.

## 1. Cómo va

| Área | Tablas | Estado |
|---|---|---|
| `curriculum` | `cv_documents` `professional_cv_files` `job_application_drafts` | Cerrada: 139 llamadas, 0 distintas |
| `seguimientos` | `whatsapp_contact_followups` `trabajos_reportados` | Cerrada: 69 llamadas, 0 distintas |
| `rondas` | `publication_rules` `publication_round_log` | Cerrada: 44 llamadas, 0 distintas |
| Promociones | `professional_offers` | Espera (sección 6) |
| Empleos | `job_posts` `job_applications` `employer_profiles` | Espera (sección 6) |
| Solicitudes | `projects` `proposals` `request_whatsapp_backup` | Espera (sección 6) |
| Cotizaciones | `quotes` `quote_answers` | Pasa junto con Pro (sección 3) |

`dismissed_opportunities` no la usa el sitio. De `professional_follows` el sitio solo lee cuántos son: va con la ficha profesional.

D1: 0100 a 0102. Supabase: 992, con su reversa.

## 2. Qué pasa junto

- **Currículum:** guardar, el tope de 20 y cuál es el público son un solo paso. En `datos_cv_documents` no hay índice de "uno público": lo cuida el motor, y Supabase lo conserva.
- **Seguimientos:** contactar, preguntar y contestar. La reseña que cierra un contacto es de otra área: hoy son dos llamadas y así siguen.
- **Rondas:** cada cosa se toma antes de hacerla. Los avisos salen después, como hoy.
- **Empleos:** la postulación, su conversación y el aviso a quien publicó. El borrador se borra después; si falla, solo queda guardado.
- **Solicitudes:** elegir una propuesta cambia la solicitud y todas sus propuestas en un paso, con sus avisos.
- **Promociones:** se puede pasar sola, menos la moderación, que comparte con empleos (sección 6).

## 3. Cotizaciones: pasa con Mi negocio

Si pasa antes, la primera escritura de Mi negocio encuentra la tabla cerrada. Para esa tanda:

- **La escriben (9):** `apply_quote_states` `pro_direct_project_quote_create` `pro_estimate_business_answer` `pro_estimate_link_answer` `pro_quote_choice_mutate` `pro_request_quote_create` `pro_request_quote_respond` `quote_business_answer` `quote_link_answer`
- **La leen (46):** `area_sync_note_maker` `contact_copy_page_kind` `contact_copy_rows_of` `pro_client_finances_client_read` `pro_client_history` `pro_client_history_page` `pro_client_pending_page` `pro_client_pending_work_page` `pro_client_project_overview` `pro_client_timeline_sources` `pro_contact_merge_transfer` `pro_contacts_mutate` `pro_edition_default_modules` `pro_estimate_link_read` `pro_invoice_draft_page` `pro_invoice_draft_save` `pro_invoice_management_page` `pro_invoice_source` `pro_lead_center_sources` `pro_lead_manual_quote_evidence` `pro_manual_lead_quote_authorize` `pro_manual_lead_quote_list` `pro_notifications_sync` `pro_patch_core` `pro_private_estimate_sales_page` `pro_private_lead_quote_authorize` `pro_private_lead_quote_list` `pro_project_estimate_rows` `pro_quote_change_mutate` `pro_quote_change_read` `pro_quote_change_snapshot` `pro_quote_choice_client` `pro_quote_choice_detail` `pro_quote_choice_page` `pro_quote_record_acceptance` `pro_quotes_page` `pro_request_pipeline_auto` `pro_request_pipeline_read` `pro_request_quote_detail` `pro_request_quote_link_work` `pro_role_route_capability` `pro_save_workspace` `pro_store_panels` `pro_upsert_panels` `pro_work_account` `quote_accepted_guard`
- **Triggers que la vigilan:** `pro_manual_lead_quote_guard` `pro_quote_change_recipient_guard` `pro_quote_choice_guard` `pro_request_quote_sync` `quote_accepted_guard`. Además, tres de `area_sync_state` y dos de `contact_copy_quote`, que avisan a las copias.
- **Llaves hacia `quotes`:** `pro_manual_lead_quotes` `pro_quote_choices` `pro_quote_change_state` `pro_request_quotes` `quote_answers`. Y `quote_answers.publication_id` apunta a `pro_private_estimate_publications`.
- **Dinero:** `subtotal`, `tax_amount` y `total` son enteros. Los 500 casos de impuestos y redondeo se hacen ahí.
- **Cifrado:** `client_name` `client_phone` `client_email` `client_cedula` `notes` `public_code`, y de `quote_answers`, `name` y `snapshot`.
- **Quién la llama en el sitio:** `node scripts/datos/dependencias.mjs quotes,quote_answers`.

## 4. Antes de encender

1. 992 aplicada. `cleanup_operational_retention` deja de borrar contactos; hoy ningún trabajo la llama. La reversa se niega si un área sigue en D1.
2. Apagar las copias `FOLLOWUPS_D1_*` antes de `seguimientos`, y el puente de empleos antes de empleos.
3. `curriculum` no espera a la ficha profesional: los triggers que avisan a la copia de los perfiles siguen corriendo con el espejo (`siguen`, en la 992).
4. Al borrar una cuenta, cada área pregunta a Supabase cuáles son sus fichas (`antesDeOlvidar`). Cuentan todas, también una retirada por moderación: por eso no usa `misFichas`.

## 5. Permisos y llaves contra repetidos

Los permisos salen de las migraciones, no de la base local, que está más abierta.

| Tabla | anon | authenticated | Migración |
|---|---|---|---|
| `cv_documents` | nada | sus filas: leer, crear, cambiar, borrar | 268 |
| `professional_cv_files` | leer `professional_id` y `visible`, solo visibles | igual | 263 |
| `job_application_drafts` | nada | sus filas: leer, crear, cambiar, borrar | 660 |
| `whatsapp_contact_followups`, `trabajos_reportados` | ninguna fila | ninguna fila | 134, 234 |
| `publication_rules`, `publication_round_log` | nada | nada | 936, 937 |
| `job_applications` | nada | leer | 660 |
| `employer_profiles` | leer sin `whatsapp` | leer sin `whatsapp`; crear y cambiar sus columnas | 775 |
| `projects` | nada | leer las columnas de 941; no escribe | 941, 942 |
| `quote_answers` | nada | nada | 950 |

A `publication_rules` ni el sitio le escribe directo: solo `publication_rule_set`.

Si la respuesta se pierde después de guardar, repetir la llamada da lo siguiente:

| Llamada | Al repetirla |
|---|---|
| `set_public_cv_document`, `publication_rule_set` | Queda igual; `since` no cambia |
| Guardar un documento | Su id viene del navegador: 23505, y queda uno |
| Contacto | La ruta busca primero el mismo contacto |
| Semana y ronda | `ignoreDuplicates`: no se repite, pero quien repite recibe una lista vacía y **no manda** ese correo. Con Supabase pasa lo mismo |
| Documento creado por el asistente | **Sin llave:** `redactar_cv.ts` y `redactar_carta.ts` no mandan id y quedarían dos. Falta que manden uno |

## 6. Lo que espera promociones, empleos y solicitudes

### Qué políticas ven una ficha retirada

Una política que busca en `professionals` lo hace con los permisos de quien pregunta, y `moderation_visibility` le esconde las retiradas. Una función `security definer` sí las ve.

| Regla | ¿Ve la ficha retirada? |
|---|---|
| Promociones: leer la propia sin publicar, crear, cambiar y borrar | No |
| Empleos de un profesional: lo mismo | No |
| Solicitud directa: la lee el profesional al que va dirigida | No |
| Propuestas: el profesional lee las suyas | No |
| Postulaciones: las lee quien publicó como profesional | No. Tampoco ve las de un empleo retirado: la regla lee `job_posts` con sus propias reglas |
| Empleos de un cliente (`is_my_employer_profile`) | No pasa por la ficha |
| Moderación al guardar (`enforce_moderation_write`): de quién es la ficha | **Sí** |
| Borrar una cuenta | **Sí** |

La regla de postulaciones mezcla una columna (`applicant_id`) con `$o` y `$hay`, y su `$hay` necesita la regla `lee` de `job_posts`. La de propuestas necesita la de `projects`.

### Moderación: falta decidir cómo

`moderate_content` y `admin_publication_state` cambian la publicación, la retención y el historial en un solo paso de Postgres. Con la publicación en D1, encuentran la tabla cerrada: **un administrador no podría retirar nada**. Propuesta para promociones, empleos y solicitudes, que siempre falla hacia "escondido":

- **Retirar:** leer el estado en D1; Supabase guarda la retención, ese estado y el historial; después D1 la pausa. Si lo último falla, ya nadie la ve, y se repite.
- **Restaurar:** D1 devuelve el estado; después Supabase quita la retención. Si lo último falla, sigue escondida, y se repite.
- `moderate_content` queda igual para reseñas, perfiles y cuentas.

**Restricciones.** `enforce_moderation_write` rechaza a una cuenta restringida o una publicación retirada en el mismo paso. Lo que se pregunta a Supabase antes de decidir es una foto: entre la pregunta y el guardado puede entrar una restricción. Hace falta que el motor lo cierre, o aceptar esos milisegundos por escrito.

`admin_moderation_signals`, `is_own_marketplace_interaction` y `get_account_activity` leen las tres tablas juntas: seguirían con el espejo, unos segundos atrás.

### Pantallas

Los embebidos traen cuentas cerradas y bloqueadas. Hoy piden `is_banned` y `profiles(is_disabled)` y las esconden: el sitemap, la ficha y la imagen de una promoción, y las listas de promociones y empleos. Al pasar cada área se compara con una cuenta de cada tipo.

El teléfono de quien pidió (`src/lib/projects/canal-elegida.ts`, `profiles:client_id(phone)`) se pide aparte.
