# Salir de Supabase: qué queda y en qué orden

Fecha: 2026-12-22. Conteos leídos del código (`src/`) y de las migraciones, no de la base: el número real de tablas y funciones vivas hay que sacarlo de test antes de empezar. El directorio de negocios se mueve aparte (`directorio-d1.md`).

## 1. Lo que hay que saber primero

- El tamaño no está en los datos, está en las **funciones SQL**: unas 1 990 en migraciones (1 586 de Pro, 259 del directorio, unas 150 del resto) y 878 se llaman desde el código (710 de Pro). D1 es SQLite: no ejecuta plpgsql, no tiene RLS, ni `select … for update`, ni transacciones abiertas (solo lotes). Cada función de esas se reescribe en TypeScript.
- Una noche alcanza para el **cambio final**, no para el trabajo previo. Cada área se copia, se compara y se enciende por separado en test y luego en producción.
- **Pro es el 80 % del trabajo.** Dos caminos, decisión del dueño:
  - **A. Todo a D1:** reescribir las 710 llamadas de Pro. Lo más barato al mes y lo más largo.
  - **B. Pro en otro Postgres**, conectado con Hyperdrive de Cloudflare; lo demás a D1 y R2. Las funciones sirven casi iguales y también se deja Supabase, pero ese Postgres se paga aparte.
  - Recomendación: B para Pro y A para lo demás. Pro todavía no está abierto al público en producción.

## 2. Tablas por área

«Lee / escribe» = lugares del código. Además, el navegador lee y escribe directo algunas tablas (marcadas ●) y ahí la única protección es RLS: esas pasan primero a una ruta del servidor.

| Área | Tablas | Lee / escribe | Quién | Pasa a |
|---|---|---|---|---|
| Catálogo | `categories`, `category_groups`, `category_suggestions`, `service_suggestion_requests`, `insurers`, `provincias`, `cantones` | 34 / 20 | todos leen (copia en R2); escribe el panel | D1 |
| Personas y profesionales ● | `profiles`, `professionals`, `professional_slug_aliases`, `professional_offers`, `professional_follows`, `saved_*`, `employer_profiles`, `reviews` | 387 / 78 | dueño de la cuenta, panel, público | D1 |
| Avisos ● | `notifications`, `notification_*`, `user_push_tokens` | 22 / 34 | dueño lee; escriben servidor y triggers | D1 + Queues |
| Chat | `direct_conversations`, `direct_messages`, `user_blocks` | 38 / 35 | los dos participantes, por el servidor | Durable Object por conversación + D1 |
| Solicitudes, cotizaciones, empleos | `projects`, `proposals`, `quotes`, `job_*`, `whatsapp_contact_followups` | 94 / 48 | cliente, profesional, panel | D1 |
| Soporte, reportes, moderación | `support_*`, `reports`, `moderation_*`, `provider_*`, `trabajos_reportados` | 60 / 39 | persona afectada, panel | D1 |
| Correo y medición | `email_*`, `growth_*`, `interaction_events`, `app_journey_events`, `client_errors`, `admin_*`, `user_action_audit`, `price_*` | resto | servidor y cron | D1; eventos a Analytics Engine |
| Directorio | 26 tablas `dir_*` en código (74 en migraciones) | 119 / 5 | público, dueños, panel | D1 (lectura en curso) |
| Pro | 39 tablas `pro_*` en código (614 en migraciones) | 118 / 36 | equipo de cada negocio | A o B |

## 3. Lo que no son tablas

| Uso | Cuánto | Pasa a |
|---|---|---|
| **Cuentas** (Auth): correo y clave, Google, Apple, códigos por correo, enlace de cuentas, doble factor | 97 `getUser`, 45 usos de administrador de cuentas | Sesiones propias en el Worker (cookie firmada + tabla en D1). Se exportan las claves cifradas (bcrypt) y los factores TOTP: nadie cambia la clave, todos vuelven a entrar una vez |
| **RLS**: 179 políticas escritas más las creadas por bucle, y `enforce_session_mfa` en cada llamada | toda la base | Una sola capa de acceso en el servidor que exige persona, permiso y doble factor. Con pruebas de «otra cuenta no puede» antes de mover cada área |
| **Tiempo real**: 3 canales (avisos, conversaciones, hilo abierto) | 3 archivos (`shared-channel.ts`, `notifications-live.ts`, la bandeja) | Durable Objects con WebSocket en hibernación |
| **Archivos** (Storage): 15 depósitos o más (chat, soporte, CV, reclamos, fotos, logos, 7 de Pro) | 80 usos | R2 privado; las direcciones firmadas pasan a una ruta del Worker que revisa el permiso |
| **Límites de uso** (`app_rate_limit_take`) | 293 rutas | Un Durable Object por clave: igual de exacto y sin escribir en la base |
| **Triggers**: 349 (266 de Pro) | avisos, contadores, auditoría | Código junto a cada escritura |
| **pg_cron**: 4 trabajos de limpieza | 4 | Cron del Worker |

## 4. Orden, tamaño y regreso

Tamaño: S = una sesión de trabajo, M = varias, L = semanas con revisión. En todos: test completo primero; producción solo después de comparar.

| # | Paso | Tamaño | Cómo se regresa |
|---|---|---|---|
| 0 | Respaldo completo (`pg_dump` y archivos) y ensayo de restaurarlo | S | — |
| 1 | Límites de uso a Durable Objects. Listo en código, apagado: `docs/pro/rate-limits.md`, "Durable Objects" | S | variable apagada: vuelve la función SQL; los contadores duran minutos |
| 2 | Terminar el directorio en D1, también sus escrituras | L | `DIRECTORY_D1_READ=0` |
| 3 | Archivos a R2: se copia, se escribe en los dos, se lee de R2 con respaldo en Supabase | M | leer otra vez de Supabase; siguen los dos al día |
| 4 | Quitar las lecturas y escrituras directas del navegador ● (todo por el servidor) | M | revertir el commit; no se movieron datos |
| 5 | Catálogo, eventos, correo y auditoría a D1 | M | escritura doble; variable de lectura a Supabase |
| 6 | Tiempo real a Durable Objects | M | variable: vuelve el canal de Supabase; el sondeo cubre el cambio |
| 7 | Profesionales (la lectura pública ya tiene copia, `profesionales-d1.md`), solicitudes, empleos, reseñas, avisos y chat a D1 | L | escritura doble con comparación cada minuto; variable por área |
| 8 | Pro (camino A o B) | L (B: M) | A: por módulo; B: volver a apuntar la conexión |
| 9 | Cuentas: importar personas, claves, proveedores y factores; probar cada forma de entrar | L | seguir aceptando la sesión de Supabase durante el ensayo |
| 10 | **La noche del cambio:** mantenimiento, última copia, comparar conteos y sumas por tabla, encender, probar, abrir | S | ver abajo |

**Regreso la misma noche:** Supabase queda intacto y sin escrituras nuevas. Mientras el sitio esté en mantenimiento, volver es cambiar las variables y desplegar. Después de abrir, lo escrito en Cloudflare no está en Supabase: por eso la escritura doble (de Cloudflare hacia Supabase) sigue 14 días, y solo al terminar se borra el proyecto.

## 5. No avanzar si

- las pruebas de permisos entre cuentas no pasan en test contra la capa nueva;
- el ensayo de restaurar el respaldo no se hizo;
- la comparación de una área muestra diferencias, aunque sean pocas;
- alguna forma de entrar (correo, Google, Apple, app de iPhone y Android, doble factor) no se probó con una cuenta real de prueba.

## 6. Límites de Cloudflare que hay que confirmar antes

D1: 10 GB por base en el plan pagado y una sola escritura a la vez por base; conviene una base por área. El precio y los límites de Durable Objects están en `docs/pro/rate-limits.md`; los de Queues, Analytics Engine y Hyperdrive no se verificaron para este documento.
