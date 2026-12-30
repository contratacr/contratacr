# Solicitudes, empleos, promociones, cotizaciones, currículum y seguimientos por la puerta de datos

Es la parte de `puerta-de-datos.md` (sección 7) de estas áreas. Nada está encendido.

## 1. Cómo va

| Área | Tablas | Estado |
|---|---|---|
| `curriculum` | `cv_documents` `professional_cv_files` `job_application_drafts` | Cerrada: 141 llamadas, 0 distintas |
| `seguimientos` | `whatsapp_contact_followups` `trabajos_reportados` | Cerrada: 69 llamadas, 0 distintas |
| `rondas` | `publication_rules` `publication_round_log` | Cerrada: 44 llamadas, 0 distintas |
| `moderacion` | `moderation_marks` | Cerrada: 23 llamadas, 0 distintas, y sus cortes (`moderacion-en-d1.md`) |
| `promociones` | `professional_offers` | Cerrada: 138 llamadas, 0 distintas |
| `empleos` | `job_posts` `job_applications` | Cerrada: 448 llamadas, 0 distintas |
| `solicitudes` | `projects` `proposals` `request_whatsapp_backup` | Cerrada: 239 llamadas, 0 distintas |
| Cotizaciones | `quotes` `quote_answers` | Pasa junto con Pro (sección 3) |

`dismissed_opportunities` no la usa el sitio. De `professional_follows` el sitio solo lee cuántos son: va con la ficha profesional.

`employer_profiles` se queda en Supabase, como `professionals`: el motor pregunta ahí de quién es.

D1: 0100 a 0106. Supabase: 992 a 995, con sus reversas.

## 2. Qué pasa junto

- **Currículum:** guardar, el tope de 20 y cuál es el público son un solo paso. En `datos_cv_documents` no hay índice de "uno público": lo cuida el motor, y Supabase lo conserva.
- **Seguimientos:** contactar, preguntar y contestar. La reseña que cierra un contacto es de otra área: hoy son dos llamadas y así siguen.
- **Rondas:** cada cosa se toma antes de hacerla. Los avisos salen después, como hoy.
- **Empleos:** la postulación, su conversación y el aviso a quien publicó. El borrador se borra después; si falla, solo queda guardado.
- **Solicitudes:** elegir una propuesta cambia la solicitud y todas sus propuestas en un paso (`request_choose`, 995; antes eran tres llamadas). Los avisos salen después, cada uno con su llave.
- **Promociones:** se puede pasar sola, después de `moderacion`.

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

5. **La 802 antes de `promociones` y de empleos** (`por-aplicar/802_…`). En D1 una sesión no lee `contact_whatsapp`; hoy, sin la 802, cualquiera puede leer esa columna en Supabase con la llave pública.
6. `src/lib/asistente/flujos/cuenta/servidor.ts` pide `select('*')` de empleos y promociones con la sesión: con la 802 o con D1 recibe un 42501 y el asistente dice que no encontró la publicación. Falta que nombre sus columnas.
7. **`empleos` antes que `curriculum`, el mismo día; al regresar, `curriculum` primero.** Con `curriculum` en D1 y los empleos en Supabase, borrar un empleo que tenga un borrador de postulación da error: el borrado en cadena toca una tabla cerrada.
8. Borrar una cuenta quita antes, en Supabase, los avisos y guardados de otras personas sobre lo que publicó (`account_deletion_refs`, 993). Después de pasar por D1 ya no se sabría cuáles eran.
9. Antes de pasar `empleos`: quitar `JOBS_D1_WRITE` y esperar a que su cola quede en 0. Después no vuelve a encenderse: `apply_job_posts` y `apply_job_applications` encuentran la tabla cerrada. Las copias que leen (`JOBS_D1_READ`, tableros) pueden seguir: se llenan con lo que trae el espejo.
10. Con `empleos` en D1, el nombre público de un cliente que publica por primera vez aparece cuando el espejo lleva su empleo a Supabase (`employer_profile_has_published_job`): segundos después, o hasta un minuto si Supabase tardó.
11. Un administrador que edite el empleo de un cliente con su propia sesión, y no con la llave del sitio, se trata como cualquier persona: el empleo vuelve a revisión. El panel ya usa la llave del sitio.
12. Antes de pasar `solicitudes`: quitar `REQUESTS_D1_WRITE`, esperar a que su cola quede en 0 y quitar `REQUESTS_D1_READ`. Con el área en D1, esa copia iría detrás: D1, espejo, Supabase, copia.
13. La conversación sigue en Supabase y apunta a la solicitud y a la propuesta, que llegan con el espejo. `ensureProjectConversation` espera hasta 1,2 segundos; si no han llegado, la guarda sin esas dos columnas y `contexts` dice cuál es.
14. Con `solicitudes` en D1 no corre `audit_user_row_change`, que copiaba la fila entera, con teléfono y correo, a `user_action_audit`. Queda el historial que escribe el sitio por cada acción.
15. Cotizar desde Mi negocio una solicitud recién publicada lee Supabase: segundos después de publicarla puede contestar que no está disponible.

## 5. Permisos y llaves contra repetidos

Los permisos salen de las migraciones, no de la base local, que está más abierta.

| Tabla | anon | authenticated | Migración |
|---|---|---|---|
| `cv_documents` | nada | sus filas: leer, crear, cambiar, borrar | 268 |
| `professional_cv_files` | leer `professional_id` y `visible`, solo visibles | igual | 263 |
| `job_application_drafts` | nada | sus filas: leer, crear, cambiar, borrar | 660 |
| `whatsapp_contact_followups`, `trabajos_reportados` | ninguna fila | ninguna fila | 134, 234 |
| `publication_rules`, `publication_round_log` | nada | nada | 936, 937 |
| `professional_offers` | leer todo menos `contact_whatsapp`; publicadas | igual, y las suyas: leer, crear, cambiar, borrar | 151, 802 |
| `moderation_marks` | nada | nada | 993 |
| `job_posts` | leer todo menos `contact_whatsapp`; publicados | igual, y los suyos: leer, crear, cambiar, borrar. Los de un cliente pasan por revisión | 149, 775, 802 |
| `job_applications` | nada | leer la suya y las de sus empleos | 660 |
| `employer_profiles` | leer sin `whatsapp` | leer sin `whatsapp`; crear y cambiar sus columnas | 775 |
| `projects` | nada | leer las columnas de 941; no escribe | 941, 942 |
| `proposals` | se detiene en `projects` | leer las suyas y las de sus solicitudes; no escribe | 011, 650 |
| `request_whatsapp_backup` | nada | nada; el sitio solo lee y agrega | 938 |
| `quote_answers` | nada | nada | 950 |

A `publication_rules` ni el sitio le escribe directo: solo `publication_rule_set`.

Si la respuesta se pierde después de guardar, repetir la llamada da lo siguiente:

| Llamada | Al repetirla |
|---|---|
| `set_public_cv_document`, `publication_rule_set` | Queda igual; `since` no cambia |
| Guardar un documento | Su id viene del navegador: 23505, y queda uno |
| Contacto | La ruta busca primero el mismo contacto |
| Publicar una promoción | **Sin llave:** el formulario no manda id. Quedarían dos, como hoy con Supabase |
| Cambiar, detener o borrar una promoción | Queda igual |
| Publicar un empleo | **Sin llave**, igual que una promoción |
| Postularse | Una por empleo y persona: 23505, y los avisos salen una vez |
| Cambiar el estado de una postulación | Mismo estado: no avisa otra vez |
| Publicar una solicitud | Dentro de una misma petición, un solo id: queda una. Si la persona vuelve a tocar "Publicar", **sin llave**: quedarían dos, como hoy |
| Pedir cotización a un profesional | Su id viene del navegador: queda una |
| Mandar una propuesta | Una por solicitud y profesional: 23505 |
| Elegir una propuesta | El sitio repite una vez si se perdió la respuesta, y recibe lo mismo que la primera. Tocar otra vez "Elegir" da 409, como hoy |
| Decidir sobre una publicación | Un número por decisión: una línea de historial |
| Semana y ronda | `ignoreDuplicates`: no se repite, pero quien repite recibe una lista vacía y **no manda** ese correo. Con Supabase pasa lo mismo |
| Documento creado por el asistente | **Sin llave:** `redactar_cv.ts` y `redactar_carta.ts` no mandan id y quedarían dos. Falta que manden uno |

## 6. Reglas de promociones, empleos y solicitudes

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

### Moderación

Resuelta en `moderacion-en-d1.md`: va antes que las tres áreas.

`admin_moderation_signals`, `is_own_marketplace_interaction` y `get_account_activity` leen las tres tablas juntas: seguirían con el espejo, unos segundos atrás.

### Pantallas

Los embebidos traen cuentas cerradas y bloqueadas. Hoy piden `is_banned` y `profiles(is_disabled)` y las esconden: el sitemap, la ficha y la imagen de una promoción, y las listas de promociones y empleos. Al pasar cada área se compara con una cuenta de cada tipo.

El teléfono, el correo y la cédula de otra persona ya no se piden dentro de una publicación, sino aparte: `contact/whatsapp-link`, `canal-elegida.ts` y `admin/projects`.

Una diferencia pequeña: un profesional restringido que guarda su propuesta **sin cambiar nada** pasa en D1 y no en Supabase. No cambia lo que dice.
