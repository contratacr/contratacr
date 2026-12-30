# Solicitudes, empleos, promociones, cotizaciones, currículum y seguimientos por la puerta de datos

Es la parte de `puerta-de-datos.md` (sección 7) de estas áreas. Nada está encendido.

## 1. Cómo va

| Área | Tablas | Estado |
|---|---|---|
| `curriculum` | `cv_documents` `professional_cv_files` `job_application_drafts` | Lista, menos lo del motor (sección 5) |
| `seguimientos` | `whatsapp_contact_followups` `trabajos_reportados` | Lista, menos lo del motor |
| `rondas` | `publication_rules` `publication_round_log` | Lista, menos lo del motor |
| Promociones | `professional_offers` | Espera al motor |
| Empleos | `job_posts` `job_applications` `employer_profiles` | Espera al motor |
| Solicitudes | `projects` `proposals` `request_whatsapp_backup` | Espera al motor |
| Cotizaciones | `quotes` `quote_answers` | Pasa junto con Pro (sección 3) |

`dismissed_opportunities` no la usa el sitio. De `professional_follows` el sitio solo lee cuántos son: va con la ficha profesional.

D1: 0100 a 0102. Supabase: 992, con su reversa.

## 2. Qué pasa junto

- **Currículum:** guardar, el tope de 20 y cuál es el público son un solo paso. En `datos_cv_documents` no hay índice de "uno público": lo cuida el motor, y Supabase lo conserva.
- **Seguimientos:** contactar, preguntar y contestar. La reseña que cierra un contacto es de otra área: hoy son dos llamadas y así siguen.
- **Rondas:** cada cosa se toma antes de hacerla. Los avisos salen después, como hoy.
- **Empleos:** la postulación, su conversación y el aviso a quien publicó. El borrador se borra después; si falla, solo queda guardado.
- **Solicitudes:** elegir una propuesta cambia la solicitud y todas sus propuestas en un paso, con sus avisos.
- **Promociones:** se puede pasar sola.

## 3. Cotizaciones: por qué no pasa sola

La escriben 9 funciones y otras 46, casi todas de Pro, la leen. Cinco triggers la vigilan, cuatro de ellos de Pro. Cuatro tablas de Pro tienen llave hacia `quotes`, y `quote_answers` hacia las publicaciones de Pro. Si pasa antes que Pro, la primera escritura de Pro encuentra la tabla cerrada. `src/lib/pro` lo lleva otra persona, así que no se empezó. Los 500 casos de montos, impuestos y redondeo se hacen al pasarla.

## 4. Antes de encender

1. La ficha profesional pasa antes que `curriculum`: con el área en D1 no corren los triggers `prof_sync_note`, que avisan a la copia de los perfiles.
2. Apagar las copias `FOLLOWUPS_D1_*` antes de `seguimientos`, y el puente de empleos antes de empleos.
3. 992 aplicada. `cleanup_operational_retention` deja de borrar contactos; hoy ningún trabajo la llama.
4. Borrar una cuenta: `src/lib/account-deletion/ficha.ts` quita antes lo que cuelga de su perfil profesional.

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

## 6. Lo que falta del motor

Para terminar las tres áreas listas:

1. El carácter cero (22P05) y la media letra (PGRST102) se guardan. En un `json`, también en los nombres.
2. Un entero de más de 2147483647 debe dar 22003.
3. El `details` de un 23505 solo se le dice al sitio; a una sesión, `null`.
4. `upsert` con `ignoreDuplicates` donde todo ya estaba: 201, no 200.
5. Permisos por columna, para `professional_cv_files`.
6. `delete().select()` de una sesión contesta 501 **después** de haber borrado. Debe rechazarse antes. Estas áreas no lo usan.
7. Un choque con dos llaves a la vez: Postgres nombra la primaria y el motor la otra.

Para las que esperan:

1. Reglas que miran otra tabla: "es de mi ficha" (`professionals.profile_id`) y "no está retirado" (`content_is_held`).
2. Antes de guardar, la moderación (`enforce_moderation_write`): `moderation_holds` y `moderation_restrictions`, que siguen en Supabase.
3. Embebidos de gente:
   - `professional_offers.select("id, status, title, professionals!inner(profile_id)")`
   - `professional_offers.select("…, professionals!professional_offers_professional_id_fkey(business_name,is_banned,profiles(full_name,is_disabled))")`
   - `job_applications.select("id, status, created_at, job_posts!inner(id, title, status, application_deadline, professionals!job_posts_employer_id_fkey(business_name, profiles(full_name)), employer_profiles(…))")`
   - `projects.select("*, profiles:client_id(full_name, avatar_url)")`
   - `projects.select("client_id, client_phone_snapshot, profiles:client_id(phone)")`: el teléfono se pide aparte (`src/lib/projects/canal-elegida.ts`)
4. `job_applications` lee la misma área por dentro (`job_posts!inner`) y desde ahí a la gente: dos niveles.
