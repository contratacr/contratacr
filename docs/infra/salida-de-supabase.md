# Salir de Supabase: qué queda y en qué orden

Fecha: 2026-12-22. Conteos leídos del código (`src/`) y de las migraciones, no de la base: el número real de tablas y funciones vivas hay que sacarlo de test antes de empezar. El directorio de negocios se mueve aparte (`directorio-d1.md`). Lo que falta por pantalla, y lo que sigue, está en `lo-que-queda-en-supabase.md`.

## Resumen: qué falta para la noche del cambio (2026-12-27)

Casi todo lo que se puede copiar o guardar primero en Cloudflare está construido y apagado, y el cambio completo se ensayó en local, ida y regreso. **Todavía no se puede apagar Supabase:** faltan tres mudanzas (datos de contacto, cuentas y Pro), y las tres esperan una decisión. Las noches de producción y la lista de lo que falta, al 2026-12-30: `encender-en-produccion-por-noches.md`, secciones 2 y 7.

**En orden**

| # | Qué falta | Espera a Isaac | Tamaño |
|---|---|---|---|
| 1 | Aplicar en test el SQL y las tablas de D1 que falten, encender lo construido y medirlo (`encender-d1-en-test.md`) | no | S |
| 2 | Archivos a R2: escribir en los dos lados, copiar, comparar, leer de R2 (`archivos-r2.md`, sección 4) | no | S |
| 3 | Lo mismo en producción, por partes y de noche (`produccion-por-partes.md`: seis partes, la primera ensayada) | no | S |
| 4 | Lugar para teléfonos, correos y demás datos de contacto. Sin eso no se mudan publicar, cotizaciones, soporte, reclamos, reservas ni correo. Decidido; construido y apagado, solo para test: solicitudes, empleos, promociones, perfil y ficha profesional (931 y 932), y el contacto del cliente en las cotizaciones (953). Las reservas y soporte tienen su camino cifrado, apagado (`reservas-primero-d1.md`, `soporte-primero-d1.md`), y las reseñas sin cuenta también (`resenas-sin-cuenta-primero-d1.md`) | no | M |
| 5 | Cuentas: **conectadas en el código y apagadas**; falta encender en test y probar cada forma de entrar (`cuentas-d1.md`, sección 12) | en parte: pasos en sus paneles | L |
| 6 | Pro a otro Postgres. La pieza de conexión se puede hacer antes | **sí, decisión 2** | M |
| 7 | Lo que hoy decide la base: panel del equipo, permisos, consentimientos, y los avisos y correos que nacen en SQL | no; va con 4 y 5 | M |
| 8 | Que D1 mande sola, sin preguntarle a Supabase (sección 10, punto 8) | no; después de 4 a 7 | M |
| 9 | Restaurar un respaldo de verdad, con sus archivos, y repetir el ensayo con tamaños y tiempos alojados | no | S |
| 10 | La noche: mantenimiento, última copia, comparar, encender, probar, abrir. Supabase sigue 14 días de respaldo | **sí: la fecha** | S |

Del 1 al 3 se puede avanzar ya. También la conexión de Pro contra un Postgres local y el punto 9 con lo que ya esté encendido.

**Lo que decide Isaac**

1. **Dónde viven los datos de contacto.** Decidido el 2026-12-27: una base aparte en Cloudflare, en clave (`datos-de-contacto.md`).
2. **Dónde vive Pro.** Recomendación: otro Postgres, gratis mientras no se abra al público (`pro-a-cloudflare.md`, sección 5). Hay que abrir la cuenta.
3. **Pasos en sus paneles, para las cuentas:** cinco ratos cortos, escritos uno por uno (`cuentas-d1.md`, sección 12, "Los pasos del dueño").
4. **La noche y las horas de mantenimiento.** Lo local tarda minutos; lo alojado no se ha medido.

**No se hace esa noche si** falta algo de la sección 5: permisos entre cuentas, respaldo restaurado, 0 diferencias y cada forma de entrar probada en un teléfono.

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
| Directorio | 26 tablas `dir_*` en código (74 en migraciones) | 119 / 5 | público, dueños, panel | D1 (lectura en curso; inventario en `resenas-d1.md`, sección 7) |
| Pro | 39 tablas `pro_*` en código (614 en migraciones) | 118 / 36 | equipo de cada negocio | A o B |

## 3. Lo que no son tablas

| Uso | Cuánto | Pasa a |
|---|---|---|
| **Cuentas** (Auth): correo y clave, Google, Apple, códigos por correo, enlace de cuentas, doble factor | 97 `getUser`, 45 usos de administrador de cuentas | Sesiones propias en el Worker (cookie firmada + tabla en D1). Se exportan las claves cifradas (bcrypt) y los factores TOTP: nadie cambia la clave ni vuelve a entrar: las sesiones abiertas siguen (ensayado en local, `cuentas-d1.md`) |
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
| 2 | Terminar el directorio en D1, también sus escrituras. **Código listo y apagado:** búsqueda y ficha sin sesión (`directorio-d1.md`) y, con su escritura doble, las reseñas (`resenas-d1.md`; las de quien tiene cuenta, además, primero en D1: `votos-d1.md`, sección 6), los guardados y listas (`guardados-d1.md`), el resto de la ficha pública (`ficha-d1.md`), los datos del negocio (`negocio-d1.md`), las preguntas y visitas (`preguntas-d1.md`), las colas del panel (`colas-d1.md`), las reservas y mensajes al negocio (`contactos-d1.md`) los reclamos y encargados (`reclamos-d1.md`), los anuncios públicos (`anuncios-d1.md`) y los precios de la ficha con su cola (`precios-d1.md`). Se enciende con `encender-d1-en-test.md`. Lo que falta, en orden, está en la sección 7 de `resenas-d1.md`; y los contadores de visitas (`contadores-do.md`, apagados) | L | `DIRECTORY_D1_READ=0`; reseñas, `REVIEWS_D1_READ=0`; guardados, `SAVED_D1_READ=0`; ficha, `PLACE_D1_READ=0`; negocio, `BUSINESS_D1_READ=0`; preguntas, `QUESTIONS_D1_READ=0`; colas, `QUEUES_D1_READ=0`; reservas y mensajes, `CONTACTS_D1_READ=0`; reclamos, `CLAIMS_D1_READ=0`; anuncios, `LISTINGS_D1_READ=0`; precios, `PRICES_D1_READ=0`; comparador, `scope` en `off` |
| 3 | Archivos a R2: se copia, se escribe en los dos, se lee de R2 con respaldo en Supabase. Código listo y apagado: `archivos-r2.md` | M | leer otra vez de Supabase; siguen los dos al día |
| 4 | Quitar las lecturas y escrituras directas del navegador ● (todo por el servidor). **Hecho en código:** avisos, favoritos, currículums, borrador de postulación, cuentas y fichas profesionales (sección 8) | M | revertir el commit; no se movieron datos |
| 5 | Catálogo, eventos, correo y auditoría a D1. Código listo y apagado para el catálogo completo, `client_errors`, `email_bajas` y `user_action_audit`: `areas-d1.md`. Los eventos de uso y medición, el estado de los envíos y los costos, también listos y apagados: `actividad-d1.md`. La cola y el cupo de correo se mudan la noche del cambio (ahí se explica) | M | Supabase sigue mandando y completo; variable de lectura por área |
| 6 | Tiempo real a Durable Objects. Código listo y apagado para mensajes y avisos: `tiempo-real-do.md`. De los avisos que solo escribe SQL, las respuestas de soporte, los de Pro y el del correo de verificación ya avisan al instante (inventario en su sección 7) | M | variable: vuelve el canal de Supabase; el sondeo cubre el cambio |
| 7 | Profesionales (la lectura pública ya tiene copia, `profesionales-d1.md`), solicitudes, empleos y promociones (lo público ya tiene copia, apagada: `tableros-d1.md`), reseñas, avisos y chat a D1. Avisos: copia lista y apagada, `avisos-d1.md`. Chat: copia para leer lista y apagada, `chat-d1.md`; escribir sigue en Supabase. Solicitudes y propuestas de cada persona: copia para leer lista y apagada, `solicitudes-d1.md`. Empleos y postulaciones de cada persona: copia para leer lista y apagada, `empleos-d1.md`. Lo que cada persona guarda: copia para leer, `favoritos-d1.md`, y escritura primero en D1, `escrituras-d1.md`, listas y apagadas. Contactos por confirmar: copia para leer, y el contacto nuevo primero en D1, listas y apagadas, `seguimientos-d1.md`. Votos y reseñas: copia para leer y escritura primero en D1, listas y apagadas, `votos-d1.md`. Cerrar y corregir lo propio, primero en D1: `publicaciones-primero-d1.md`. Estadísticas, cotizaciones y soporte: copia para leer lista y apagada, `cuenta-d1.md`. Direcciones antiguas y enlaces con negocios: lista y apagada, `enlaces-d1.md`. Archivos que retiene el equipo: copia lista y apagada, `archivos-retenidos-d1.md` | L | escritura doble con comparación cada minuto; variable por área |
| 8 | Pro (camino A o B). Inventario, costos y recomendación, B con un plan gratis mientras no esté abierto: `pro-a-cloudflare.md`. Cuánto pide cada pantalla y el orden por porciones: `pro-en-supabase.md` | L (B: M) | A: por módulo; B: volver a apuntar la conexión |
| 8b | Puerta única de sesión y verificación local del token. **Hecho en código**; la verificación local está apagada (sección 7) | S | variable apagada; la puerta, revirtiendo el commit |
| 9 | Cuentas: importar personas, claves, proveedores y factores; probar cada forma de entrar. **Conectado de punta a punta en local, ida y regreso, y apagado:** `cuentas-d1.md`, sección 12 | L | seguir aceptando la sesión de Supabase durante el ensayo |
| 10 | **La noche del cambio:** mantenimiento, última copia, comparar conteos y sumas por tabla, encender, probar, abrir | S | ver abajo |

### Cómo va cada paso (27 de diciembre de 2026)

Producción no se revisó para esta tabla. "En test" es lo confirmado al escribir esta página; lo demás dice "sin confirmar". "Comparando" quiere decir que Supabase sigue decidiendo y D1 solo se revisa.

| # | Hecho | En test | Falta | Peso de lo que falta |
|---|---|---|---|---|
| 0 | restaurar el respaldo, ensayado en local (sección 9) | — | hacerlo con el de verdad, y con los archivos | S |
| 1 | código | sin confirmar | encender y medir | S |
| 2 | copias para leer; reseñas con cuenta y votos (`votos-d1.md`, sección 6), el menú de un negocio (`menu-primero-d1.md`) y sus ofertas, eventos, descripción, respuestas a reseñas y a preguntas, horario y servicios (`lo-del-dueno-primero-d1.md`), primero en D1 | reseñas primero en D1, apagado: faltan la 905, la 0044 y la 0045. Votos (`votos`): `leads` en 1 y `scope` en `off`; comparaciones iguales, 12 con 12 y 0 con 0. Menú, apagado: faltan la 909, la 0047 y la 0051. Ofertas, eventos y descripción, apagados: 910 a 912 y 0048 a 0050. Respuestas a reseñas, horario y servicios, apagados: 913 y 914, 0052 y 0053. Respuestas a preguntas, apagadas: 916, 917 y 0055. `comparador`, comparando | encender. Reclamos, reservas, reseñas sin cuenta y contacto del negocio llevan datos de contacto: primero hay que decidir dónde viven (`datos-de-contacto.md`), y está **detenido hasta esa decisión** | L |
| 3 | código | sin confirmar | encender | S |
| 4 | código | — | — | — |
| 5 | copias; eventos y visitas en grupo | las visitas en grupo (`visit_state` en `on`, `visitas-en-grupo.md`); lo demás, sin confirmar | encender; la cola de correo, la noche del cambio | M |
| 6 | código | la cola de avisos al teléfono (`push`), comparando; lo demás, sin confirmar | pasar `push` a encendido | S |
| 7 | copias de todas las áreas; primero en D1: favoritos, propuestas, postulaciones, cerrar y corregir | encendido: favoritos, propuestas, postulaciones, cerrar y corregir (900 a 904 aplicadas), sanciones, alcance, los avisos de postulaciones y del equipo dados por el sitio, y los archivos retenidos (`retenidos` en `all`). Cotizaciones y soporte (`estados`), comparando: 7 cotizaciones y 4 casos con acciones reales, 11 iguales y 0 distintas | pasar `estados` a encendido; mensajes completos; publicar, junto con las cuentas (revisado otra vez: `publicaciones-primero-d1.md`, sección 10) | L |
| 8 | inventario y plan; el permiso en una sola pregunta, apagado (851 y 927, `pro-permiso-una-pregunta.md`): de 4 a 5 consultas por lectura a 3, y de 6 a 7 por escritura a 3 más el límite de uso | sin confirmar | encender eso; después, todo Pro a la base nueva: sus tablas siguen en Supabase | L (B: M) |
| 8b | la puerta, completa; la verificación local y las últimas rutas (`sesion-en-d1.md`, sección 8; 0063 en D1), en código | `sesiones` en `all`; la verificación local, sin confirmar | encender lo que falte | S |
| 9 | plan y ensayo local | la ficha y el perfil propios (`propia`), en `all` | conectar y probar cada forma de entrar. **Es lo que más pesa** en lo que se repite: sesión. La ficha y el perfil propios no se copian (llevan datos de contacto y no bajaría nada: de 3 pedidos a 3); en su lugar, no se vuelven a pedir si no cambiaron: de 3 a 0 al volver a la pestaña, 918 y 0061 (`ficha-propia-d1.md`) | L |
| 10 | ensayo local completo, ida y regreso, en un solo guion con reloj, con todas las cuentas y un cambio en cada área (sección 9); los archivos, ida y regreso; el comparador por tabla de esa noche | — | que D1 mande siempre, y la noche del cambio | M y S |

**Cuánto baja la carga:** con las copias encendidas, una visita sin sesión pide casi 0 y una de diez minutos con sesión pasa de unas 35 consultas a unas 4. El piso son las tareas programadas: en un día sin nadie, 1 170 con `more` y `quiet`, ya encendidos en test, y 967 con `hour`, construido y apagado (`tareas-con-una-pregunta.md`, sección 11). Guardar primero en D1 baja propuestas, cierres y correcciones; en reseñas y en cerrar un empleo **no baja**, solo evita perderlas si Supabase falla. Son cuentas en el código, no tráfico medido: `lo-que-queda-en-supabase.md`.

**Regreso la misma noche:** Supabase queda intacto y sin escrituras nuevas. Mientras el sitio esté en mantenimiento, volver es cambiar las variables y desplegar. Después de abrir, lo escrito en Cloudflare no está en Supabase: por eso la escritura doble (de Cloudflare hacia Supabase) sigue 14 días, y solo al terminar se borra el proyecto.

### Solicitudes, empleos, reseñas, avisos y chat (31 de diciembre de 2026)

Revisado contra el código. "Lista" quiere decir: D1 puede mandar por la puerta de datos (`puerta-de-datos.md`), con comparador en 0, apagada y con regreso. Reemplaza lo que dice de estas áreas la tabla de arriba. Nada está encendido.

| Qué | Estado | Qué falta de verdad |
|---|---|---|
| Solicitudes y propuestas | Lista (239 llamadas, 0 distintas) | Encender. Se corrigió "Solicitudes recibidas", que habría contestado error al pasar |
| Empleos y postulaciones | Lista (448, 0 distintas) | Encender; antes, la 802 (`puerta-de-datos-publicaciones.md`, sección 4) |
| Promociones; reseñas de negocios del directorio | Listas (138 y 242, 0 distintas) | Encender |
| Cotizaciones | No empezada a propósito | Pasa con Mi negocio (`puerta-de-datos-publicaciones.md`, sección 3) |
| Reseñas de perfiles (`reviews`, `review_photos`, `review_helpful_votes`, `review_reactions`) | **Sin área en la puerta** | Todo: tablas y reglas; las funciones de fotos, votos y reacciones (`review_reactions` guarda también las de reseñas de negocios); el promedio en `professionals`, que sigue en Supabase; retirar con moderación, que hoy no conoce las reseñas; borrado de cuenta; apagar antes la cola `votos`. Ver abajo |
| Avisos (`notifications`) | Sin área en la puerta | Los escriben unas 20 funciones de Postgres, triggers de chat y postulaciones y recordatorios de Pro. Las áreas de la puerta los dan con `avisar()`, que escribe en Supabase. D1 no puede mandar mientras sigan esos escritores |
| Chat (`direct_*`) | Sin área en la puerta | El camino por objetos está construido y apagado (`mensajes-do.md`), con Supabase como dueño |

Lo guardado (promociones, empleos, solicitudes y profesionales) tiene área desde el 31 de diciembre (`favoritos`, apagada). Con ella la 991 queda usada.

**Antes de construir las reseñas de perfiles hay que decidir cómo se numera su SQL.** De 987 a 999 ya no queda ninguna libre (la 991, que además corría antes que la 993 y no podía cambiar `moderation_marks`, que no acepta reseñas, ni `moderate_content_once`, es de `favoritos`). Un `1000_` se ordena antes que `987_`, y `only` del flujo de migraciones solo acepta tres cifras (`scripts/ci/keep-only-migrations.mjs`).

## 5. No avanzar si

- las pruebas de permisos entre cuentas no pasan en test contra la capa nueva;
- el ensayo de restaurar el respaldo no se hizo;
- la comparación de una área muestra diferencias, aunque sean pocas;
- alguna forma de entrar (correo, Google, Apple, app de iPhone y Android, doble factor) no se probó con una cuenta real de prueba.

## 6. Límites de Cloudflare que hay que confirmar antes

D1: 10 GB por base en el plan pagado (5 GB incluidos en total; lo demás se cobra) y una sola escritura a la vez por base; conviene una base por área. El precio y los límites de Durable Objects están en `docs/pro/rate-limits.md`; los de Hyperdrive, en `pro-a-cloudflare.md`; los de Queues y Analytics Engine no se verificaron.

## 7. Puerta de sesión (2026-12-23)

Las cuentas siguen en Supabase. El servidor pregunta quién es la persona en un solo lugar: `src/lib/session/`.

| Función | Qué hace | Para qué |
|---|---|---|
| `livePerson` (`safeGetUser` es la misma) | pregunta a Supabase en cada petición; ve al momento una cuenta bloqueada o una sesión cerrada | todo lo que no esté en la lista de lectura |
| `liveSession` | persona, rol y doble factor, en vivo | `getSessionMfa` |
| `readingPerson` | con la variable encendida revisa el token en el Worker; devuelve solo el id | lecturas no sensibles |
| `cookie.ts` | nombre y formato de la cookie `sb-…-auth-token` | navegador y servidor |

**Regla:** la revisión local solo puede decir "sí". Token vencido, alterado, de otro emisor o audiencia, llave desconocida, firma simétrica o llaves caídas: se pregunta a Supabase como siempre. Por eso no puede sacar a nadie. No se guarda ningún resultado entre peticiones, solo las llaves públicas (10 minutos). Dentro de una misma página, la respuesta en vivo se reutiliza solo para el mismo token completo.

**Lo que se acepta al encenderla:** en las lecturas de la lista, una cuenta bloqueada o una sesión cerrada en otro aparato se sigue reconociendo hasta que vence el token (1 hora según `supabase/config.toml`; el valor del proyecto alojado no se comprobó).

**Con revisión local**
- Middleware: portada, profesionales, negocios y sus secciones, empleos, promociones, solicitudes, guías y páginas informativas, si al token le quedan más de 2 minutos. La renovación sigue en el camino de siempre. No entran publicar, editar, postular, reclamar ni "mis-…".
- Páginas: `listas`, `mis-reservas`, `herramientas`, `continuar-perfil`, `contratacr-pro`, `marca/[slug]`, listas de `promociones`, `solicitudes` y `empleos`, `mis-promociones`, `mis-empleos`, empleo cerrado; cuentas en las secciones del directorio y el bloque que dice si hay chat.
- API, solo GET: `marketplace/results`, `listas`, `reviews`, `reviews/votos`, `review-reactions`, `lugar/[slug]/resenas`, `lugar/[slug]/checkin`, `anuncios/guardados`, `anuncios/[code]/guardar`, `jobs/posts` (conteo).

**Siempre en vivo:** el armazón de cada página y el doble factor, panel y Mi panel, Pro, pagos, cuenta, seguridad, registro, eliminación, documentos de identidad, reclamos, archivos, mensajes, datos de contacto, cotizaciones, reservas y toda escritura.

**Llamadas a Supabase Auth por visita** (middleware y ayudantes reales con un servidor inventado, `tests/direct-chat/puerta-de-sesion.test.mjs`; el armazón y la página se imitan con sus mismas llamadas):

| Visita con sesión | Antes | Ahora, apagada | Ahora, encendida |
|---|---|---|---|
| Página pública de la lista, abierta | 4 | 2 | 1 |
| La misma, desde un enlace interno | 2 | 2 | 0 |
| Mi panel, abierto | 4 | 2 | 2 |
| API de lectura | 1 | 1 | 0 |
| API sensible | 1 | 1 | 1 |

Aparte, cada instancia del Worker descarga las llaves públicas cada 10 minutos.

**Encender en test:** `SESSION_LOCAL_VERIFY=1` como secreto en `contratacr-preview`, `contratacr-pro-preview` y `contratacr-aux-preview` (`npx wrangler secret put SESSION_LOCAL_VERIFY --name <worker>`). **Apagar:** el mismo comando con `0`, o borrar el secreto. No hace falta publicar código.

**Llaves:** el proyecto de test publica una llave ES256. Que esté publicada no prueba que sea la que firma: puede estar en espera. Si en Supabase, "JWT Keys", la llave actual sigue siendo la secreta heredada (HS256), nada falla, pero no se ahorra ninguna llamada; el dueño tendría que rotar para que la ES256 sea la actual. Producción no se revisó.

**Puerta terminada (2026-12-27).** El asistente, `ai-assistant` y la página de `buscar` ya pasaban. Ahora también los resultados de `buscar`, `contact`, `dashboard/activity`, `categories/suggest` y lo que el asistente guarda sin necesitar el correo, con interruptor propio y apagado: `sesion-en-d1.md`, sección 8. `privacy/choices` pasa por la puerta y pregunta siempre en vivo. **Se queda fuera a propósito** el regreso de inicio de sesión: ahí nace la sesión y se muda con las cuentas. Lo que el asistente escribe con el correo de la cuenta (currículum, carta) también pregunta en vivo: el correo no va a D1.

**El paso siguiente** (2026-12-25, apagado): con lo que un token no dice en D1, ninguna página ni API corriente llama a Supabase para saber quién es, y un cierre se ve en minutos y no en una hora. `sesion-en-d1.md`.

## 8. Del navegador al servidor (2026-12-23)

El navegador ya no consulta estas tablas. Pide a una ruta, y la ruta saca a la persona de la sesión (`src/lib/session/own-rows.ts`). Del lado del navegador, `ownFetch` (`src/lib/session/own-fetch.ts`) contesta `null` si algo falla y la pantalla se queda como estaba.

| Tabla | Ruta | Lo que permite RLS | Lo que permite la ruta |
|---|---|---|---|
| `notifications` | `/api/notifications` GET, PATCH, DELETE | ver, cambiar (cualquier columna) y borrar lo propio; `admin_attention` solo lo ve un administrador activo | ver y borrar lo propio; cambiar solo `read` a verdadero |
| `saved_items` | `/api/saved` GET, POST, DELETE | ver, crear, cambiar y borrar lo propio | lo mismo; columnas `item_type`, `item_id`, `snapshot` |
| `saved_professionals` | `/api/saved` GET, POST, DELETE | ver, crear y borrar lo propio; **no** cambiar | lo mismo: repetir uno ya guardado no lo cambia ni da error |
| `cv_documents` | `/api/cv/documento` GET, PUT, PATCH, DELETE; uno solo, `/api/cv/documento/<id>?datos=1` | ver, crear, cambiar y borrar lo propio | crear y cambiar solo `tipo`, `titulo`, `datos`; `publico` solo con `set_public_cv_document` |
| `job_application_drafts` | `/api/jobs/applications` PUT | ver, crear, cambiar y borrar lo propio | crear y cambiar `datos`; lo leen y borran la página y el envío, ya en el servidor |

**Reglas de estas rutas**
- La persona nunca viene del navegador. Cada consulta filtra por dueño, aunque RLS también lo haga.
- Usan la sesión de la persona, no la llave de servicio: RLS y `enforce_session_mfa` siguen siendo el segundo candado. El primero del doble factor es el middleware (`enforceApiMfa`, toda `/api`).
- Todo se confirma en vivo (`livePerson`), menos leer favoritos (`readingPerson`).
- Escrituras: mismo origen, tamaño máximo y 120 por minuto por cuenta y ruta. Las lecturas no cuentan en el limitador, igual que `/api/direct-chat`: contarlas escribiría en la base en cada visita.
- Respuestas `private, no-store`.
- `ownFetch` no pregunta si en el navegador ya entró otra cuenta.

**Cuando estas tablas pasen a D1** ya no habrá RLS debajo. Hay que escribir en la ruta lo que hoy pone la base: que `admin_attention` exija administrador activo, los límites de `cv_documents` (20 por persona, 300 KB, un solo público, `updated_at`) y el tamaño del borrador (8 KB).

**Regreso:** revertir el commit. RLS, permisos y la función siguen iguales, así que una página abierta con la versión anterior sigue funcionando.

### Cuentas y fichas (2026-12-24)

| Dato | Ruta | Lo que permite la base al navegador | Lo que permite la ruta |
|---|---|---|---|
| Fila propia de `profiles` | `/api/me/profile` GET, PATCH | leer la propia (`get_my_profile`); cambiar `full_name`, `avatar_url`, `phone`, `cedula`, `confirmaciones_de_lectura` (la cédula, una sola vez) | lo mismo; la foto sola con `?campos=avatar` |
| Fila propia de `professionals` | `/api/me/professional` GET, PATCH | leer la propia (`get_my_professional`); cambiar el contenido de la ficha (migración 780) | cambiar solo las columnas que editan las pantallas, todas dentro de las de la 780; `?campos=resumen` da `id`, `business_name`, `verification_status` |
| Foto junto a cada aviso | `/api/me/actor-photos` POST | columnas públicas de `profiles` y `professionals`; las propuestas que la base deja ver | devuelve solo direcciones de foto |
| Estado actual de los profesionales guardados | `/api/saved?tipo=profesionales` | columnas públicas | `business_name`, `videoconsulta`, `coverage_country` |
| Promociones y empleos de una ficha | `/api/professionals/<slug>?publicaciones=1` | las publicadas | lo mismo (`publicacionesDelProfesional`) |

El navegador ya no escribe ni lee ninguna tabla directo. Queda el tiempo real (`src/lib/supabase/shared-channel.ts` y la bandeja), hasta encender el paso 6, y las cuentas (Auth), paso 9.

Al pasar `profiles` y `professionals` a D1, la ruta tiene que poner lo que hoy pone la base: la cédula una sola vez, el nombre oficial de una cuenta verificada, la cédula sin repetir, la moderación de textos (`enforce_moderation_write`) y la lista de columnas.

La lista de aseguradoras pasó a `/api/aseguradoras` (2026-12-24, `areas-d1.md`).

### Cuentas cerradas y suspendidas (2026-12-27)

La regla, para toda ruta nueva: antes de escribir en nombre de una cuenta, o de darle un teléfono o un archivo de otra persona, la ruta revisa que la cuenta esté abierta. Se hace con `refuseClosed` (`src/lib/session/closed.ts`) o con la puerta que ya trae la parte: `ownWriter`, `businessContext`, `cuentaNoPuedeEscribir`, `proActor`. Contesta 403 (en Mensajes y Guardados, 401); si no se puede saber, 503 y no se guarda nada.

| Qué | Cuenta cerrada | Profesional suspendido |
|---|---|---|
| Teléfono del cliente (`contact/project-lead`, `contact/whatsapp-link`) | no | no en `project-lead`; en `whatsapp-link` manda la propuesta aceptada |
| Cotizaciones (traen el contacto del cliente) | no | lee las suyas; con Pro no envía |
| Currículum y carta de quien se postuló | no | no; cada persona sigue viendo los suyos |
| Teléfono y correo en la ficha de un profesional | como una visita sin cuenta | igual que cualquiera |
| **Los suyos,** para los demás: ficha, WhatsApp, correo, empleos y promociones | no se ven ni se entregan; vuelven al reactivarla (SQL 934 y 935) | no se ven ni se entregan |
| **Sus solicitudes** en el tablero | no se ven; vuelven al reactivarla | siguen |
| Archivos de Mensajes y notas de voz | no | igual que cualquiera |
| Publicar o cambiar promociones y empleos | no | no publica; sí puede detener o eliminar |
| Publicar o cambiar solicitudes y propuestas | no | no envía propuestas |
| Reseñas, votos, reacciones, listas, guardados, reservas, reclamos, fotos, "Mi negocio", ficha y perfil propios, currículum, subir archivos, Instagram, registrar el teléfono | no | igual que cualquiera |
| Pro y panel | no (`proActor`, `getAdminAccess`) | según cada módulo |

Una cuenta cerrada sí puede: volver a abrirse, eliminarse, escribir a soporte, apelar, elegir sobre sus datos, quitar su Instagram, y lo que hace cualquiera sin cuenta. La lista, con su motivo, está en `tests/direct-chat/cuentas-sin-acceso.test.mjs`: la prueba recorre todas las rutas y falla si aparece una que escribe y no revisa.

**Lo que cuesta:** una pregunta corta a Supabase por escritura mientras las sesiones no estén en D1. Con ellas en D1, ninguna en las rutas que usan `knownPerson`; las que confirman la cuenta en vivo (solicitudes, cotizaciones, reclamos, identidad) la siguen haciendo.

Donde la ruta también necesita algo de esa misma fila, las dos cosas van en una sola pregunta: `openAccount(persona, req, "columnas")` da el rechazo y, si se pide, el perfil. Si D1 ya dijo que está abierta, no pregunta nada hasta pedir el perfil. Lecturas de la fila propia (`profiles` o `professionals`), medidas con las rutas de verdad en `tests/direct-chat/cuenta-y-perfil.test.mjs` (`COUNT=1` da las cifras). Contestan lo mismo que antes:

| Ruta | Antes | Ahora |
|---|---|---|
| Publicar una solicitud | 4 | 3 |
| Pedir una cotización a un profesional | 2 | 1 |
| Ver y enviar cotizaciones, un profesional | 2 | 1 |
| Reseñar un lugar, con `REVIEW_VOTES_D1_WRITE` apagado | 2 | 1 |
| Cambiar el estado de una postulación, si publicó un profesional | 2 | 1 |
| Agregar la identificación | 3 | 2 |

Siguen aparte, a propósito: la suspensión que `projects/proposals` vuelve a mirar justo antes de guardar, y la verificación que se relee después de consultar el padrón. Reseñar a un profesional lee el perfil con la sesión de la persona y no con la llave de servicio: juntarlas cambiaría lo que contesta.

## 9. Ensayo de la noche del cambio (2026-12-27, solo en local)

```
node scripts/cambio/ensayo.mjs [--extra=20000] [--detail] [--break=copia|buscador|cuentas|archivos]
```

Un solo guion, de principio a fin y con reloj. Lee una vez la Supabase local, con un respaldo de un solo momento, y trabaja en copias propias que borra al final: Postgres, su API, el almacén de archivos, y una D1 y un R2 locales. **Se detiene solo en la primera diferencia y dice en qué paso.** Con `--break` se le pone un error a propósito: se detuvo en el paso esperado las cuatro veces.

**No corre contra producción ni contra ninguna base alojada.** Se niega antes de empezar si ve su dirección en lo que se le pide o en el entorno, y no recibe llaves. `--production` está reservada: hoy solo contesta que esa noche se hace a mano, con esta lista.

Resultado: **completo, ida y regreso, 0 diferencias, en unos 3 minutos.**

| Paso | Tiempo | Resultado | A mano esa noche |
|---|---|---|---|
| Respaldo completo y restaurarlo en otra base | 42 s (de 24 a 88) | 823 tablas y 99 951 filas, iguales. No aplicó una orden, de una función del proveedor que el sitio no usa | guardar el respaldo fuera de Supabase |
| Aplicar el SQL que falta, y crear las tablas en D1 | 3 s | 855 a 859 y 900 a 930; 77 archivos de D1 | días antes |
| **Días antes:** primera copia, con el sitio abierto | 7 s | 39 áreas, 436 llamadas | días antes |
| **Días antes:** archivos escritos en los dos lados, copiados y comparados | 17 s (hasta 44) | 19 depósitos, 1 791 archivos; cortada y seguida, mismas huellas SHA-256 | `archivos-r2.md`, pasos 1 a 5 |
| Tres errores puestos en los archivos, encontrados y corregidos | 10 s | uno cambiado, uno perdido, uno de más | no se hace |
| **Mantenimiento** y colas de D1 vacías | 0 s | nadie entra, el equipo sí; 0 en cola | `MAINTENANCE=1` en los tres Workers, y ver la pantalla en un teléfono |
| Última copia, solo lo que cambió | 4 s | 190 llamadas | — |
| Comparador, `--areas=todas` | 3 s | 108 tablas, 24 438 filas, 116 sumas, 0 diferencias | leerlo |
| Comparar el directorio | 8 s | 868 negocios: cada ficha, sus tarjetas y 598 búsquedas | leerlo |
| Comparar los profesionales | 1 s | 20 fichas y 20 búsquedas | leerlo |
| Un error puesto a propósito, encontrado y corregido | 4 s | 1 fila | no se hace |
| Encender la lectura, área por área | 0 s | contestan las 37 | `D1_SWITCHES` y desplegar |
| **Pruebas cortas: leer** | 22 s | 3 811 lecturas de 56 cuentas, de lo propio y de lo ajeno: iguales con D1 y sin D1 | las cuentas de prueba, en el teléfono |
| Encender que D1 guarde primero | 0 s | 12 áreas | `D1_SWITCHES` y desplegar |
| **Pruebas cortas: cambiar algo** | 12 s | 24 cambios en las 12 áreas, con cliente y con profesional (solicitudes, solo cliente; empleos, solo profesional). Otra cuenta, una cerrada y sin sesión, rechazadas donde corresponde. Todo pasó por D1 y llegó a Supabase | las mismas cuentas |
| Archivos: comparar otra vez, y leer de R2 con respaldo | 8 s | 0 diferencias | `FILES_R2_READ` en los tres Workers |
| **Pruebas cortas: archivos, también los de Pro** | 23 s | subir, ver, borrar y negar lo ajeno (`archivos-r2.md`, sección 7) | una foto y un PDF en Mensajes y Soporte, un CV |
| **Abrir** | 0 s | entra todo el mundo | quitar `MAINTENANCE` y desplegar |
| Escribir con Supabase caída | 0 s | 25 guardadas en D1 y en cola | no se hace |
| **Regresar:** vaciar colas y devolver el mando | 0 s | las 25 llegaron a Supabase, 0 en cola | variables en `0` y desplegar |
| Regresar: apagar la lectura con un valor en D1 | 0 s | contesta Supabase | un `update` en D1 |
| Regresar: archivos de Supabase, y todo apagado | 30 s | las mismas pruebas, 0 diferencias | quitar `FILES_R2_READ`, dejar `FILES_R2_WRITE` |
| Comparar otra vez, y otra vez las lecturas de todos | 29 s | 0 diferencias; 3 808 lecturas iguales | leerlo |

**Cuánto tardaría de verdad: no se sabe.** Aquí todo está en la misma computadora. Pesan la cantidad de llamadas, el respaldo y, sobre todo, lo que es a mano: cada despliegue de los tres Workers y las pruebas en el teléfono. Conviene medirlo en test. La primera copia no ocurre esa noche, y la última crece con lo que cambió, no con el total.

**Las pruebas cortas son las rutas de verdad**, con los permisos de la base de cada cuenta. Lo que no es real: quién entró lo dice el ensayo, no el servidor de cuentas; no hay cachés, navegador ni topes de uso. En la copia se agregan un negocio y una cotización a dos cuentas, y se publican los negocios, que en la base local están ocultos. La solicitud propia sale de D1 sin presupuesto, plazo ni identidad, a propósito (`solicitudes-d1.md`).

**Lo que encontró:** la copia del directorio se detenía si un negocio cambiaba otra vez antes de copiar su ficha. Corregido con la 0004 del directorio (`directorio-d1.md`, sección 10): **hay que aplicarla donde esa copia esté encendida, antes que nada de esto.**

**Qué falta por área.** De las 39, 27 solo se leen de D1 y en 12 D1 guarda primero **una parte**. En ninguna manda sola: todo termina en Supabase, y sin ella el sitio no podría publicar, reclamar, reservar ni entrar. Las tablas de Supabase, contadas en ese respaldo:

| Grupo | Completas en D1 | En parte | Sin copia | De ellas, con filas |
|---|---|---|---|---|
| Cuentas y perfiles | 0 | 7 | 30 | 9 |
| Pro | 0 | 5 | 620 | 400 |
| Directorio | 3 | 37 | 33 | 23 |
| Precios | 0 | 5 | 6 | 5 |
| Panel y moderación | 2 | 3 | 9 | 2 |
| Avisos y correo | 2 | 2 | 7 | 3 |
| Mensajes, soporte y cotizaciones | 2 | 2 | 5 | 1 |
| Otras | 9 | 11 | 18 | 5 |

"En parte" es a propósito casi siempre: la copia no lleva datos de contacto ni privados. Esas columnas necesitan un lugar antes de apagar Supabase.

**El comparador de esa noche.** Solo lee, y dice qué tabla difiere, en qué filas y en qué columnas, sin mostrar lo que dicen:

```
node scripts/data-d1/compare.mjs --project=<ref> --areas=todas [--max=50]
```

- Por tabla: cuántas filas hay en cada lado, cuántas son iguales, y la suma de cada columna de números o de sí y no, hecha por cada base. Al final nombra las tablas que difieren, y termina con error si hay alguna.
- De cada fila que difiere: su id y el nombre de las columnas. Un id que no es un código, un número o una fecha (una dirección de perfil lleva el nombre de alguien) sale como una marca, igual en cada corrida.
- Lo que difiere se lee otra vez a los 70 segundos. Lo que espera en la cola de D1 sale aparte. Con filas en cola o que difieren, la suma de esa tabla no se compara: ya lo dicen las filas. Esa noche, con las colas vacías y el sitio cerrado, se comparan todas.
- Solo acepta un `select` en D1 y las dos lecturas de Supabase; cualquier otra cosa la rechaza antes de mandarla.
- **Lo que no cubre:** el directorio y el buscador de profesionales tienen su propio comparador (abajo), las conversaciones viven en sus objetos, y las tablas sin copia, casi todo Pro, no tienen con qué compararse.

Probado en local, con los motores de verdad (`--bench`): 105 tablas, 74 821 filas y 112 sumas, 0 diferencias. Con diferencias puestas a propósito (`--bench --break`): una fila de menos, una de más y dos cambiadas; encontró las cuatro, con su tabla, su id y sus columnas. También `tests/direct-chat/comparar-cambio.test.mjs`.

**No ensayado:** Pro en sus pantallas, claves y formas de entrar, el Worker y las pantallas de verdad, los mensajes en sus objetos, tráfico durante el cambio, y tamaños y tiempos alojados. El directorio y los profesionales se comparan aquí con los datos locales; con datos inventados y muchos más filtros, con `scripts/directory/d1/compare.mjs` y `scripts/professionals/d1/compare.mjs`.

### Qué escritura todavía no manda D1 (2026-12-27)

La lista completa y al día, con una prueba que la cuida: `lo-que-queda-en-supabase.md`, "Escrituras sin camino a Cloudflare".

Leído en el código. "Contacto": la fila lleva teléfono, correo o datos de otra persona, y por decisión no van a D1. "Permiso": quién puede, o el registro de quién lo hizo, se decide dentro de la base. "SQL": la función cuenta topes o cambia varias tablas a la vez. Con todo encendido, lo demás (favoritos, listas sin compartir, avisos, propuestas, postulaciones, votos, preguntas, menú, ofertas, eventos, horario) ya se guarda primero en D1.

| Área | Lo que sigue yendo primero a Supabase | Por qué |
|---|---|---|
| Cuentas | entrar, registrarse, perfil, ficha profesional, identidad, eliminar la cuenta | contacto, permiso, archivos |
| Solicitudes, empleos y promociones | crear, volver a publicar, eliminar; editar empleos y promociones | contacto |
| Seguimientos | contestar "¿lo contrató?", pasar lo anónimo a la cuenta | SQL: cierra también otros contactos |
| Reseñas | sus fotos. Listo y apagado: sin cuenta (`resenas-sin-cuenta-primero-d1.md`) | archivos |
| Mensajes | con `MENSAJES_DO_WRITE`, ninguno común; el reporte de un bloqueo | contacto |
| Soporte y cotizaciones | crear una cotización o cambiarla; abrir un caso con archivos, y lo que escribe el equipo. Listo y apagado: abrir un caso y escribir en él (`soporte-primero-d1.md`) | contacto, archivos |
| Directorio | mensajes a un negocio, reclamos con código y de una marca, lista de espera. Listos y apagados: su contacto, crear uno, los reclamos que revisa el equipo (`negocio-primero-d1.md`) y reservar una mesa (`reservas-primero-d1.md`) | contacto, permiso |
| Directorio | fotos; "¿Sabe si este lugar...?"; reportes de reseñas, fotos y preguntas | archivos; SQL; permiso |
| Guardados | compartir una lista; guardar un vehículo o inmueble | permiso: el enlace muere al instante, y nadie guarda lo propio |
| Anuncios | agente, financiamiento, interesados y guardar uno. Listo y apagado: todo lo demás del vendedor, con sus fotos (`anuncios-primero-d1.md`) | contacto |
| Precios | cargar, reportar, decidir | permiso, SQL |
| Servicios sugeridos | sugerir y aprobar | SQL: cambia el catálogo |
| Teléfonos con la aplicación | anotar y quitar | el código del teléfono identifica a la persona |
| Privacidad y consentimientos | todo | permiso: es un registro legal |
| Currículums | todo | contacto, archivos |
| Correo | cola, cupo y resultados | contacto |
| Panel del equipo | moderar, sancionar, reportes, identidad, permisos | permiso (`estados-primero-d1.md`, sección 9) |
| Pro | todo | SQL: necesita otro Postgres |

**No queda ninguna que D1 pueda mandar, sin contacto ni Postgres, y que baje la carga.** Las que se podrían (compartir una lista, sugerir un servicio, el dato de un lugar) son raras, y Supabase recibiría la misma escritura un momento después.

Lo que sí se repetía era una escritura **de más**: la aplicación anotaba su teléfono en cada arranque. Construido y apagado (`push-directo.md`, sección 8; 0073 en D1): una por día y teléfono.

## 10. Lo que falta para apagar Supabase, sin contar cuentas ni Pro

En orden. Publicar solicitudes, empleos y promociones no está en la lista: se muda con las cuentas. Sus datos de contacto ya tienen dónde ir, la base cifrada (`datos-de-contacto.md`), construida y apagada.

| # | Qué | Tamaño |
|---|---|---|
| 1 | **Encender lo construido** y medirlo: 905 y 906 en Supabase, 0044 y 0045 en D1, `scope` de `votos`; lo que quede de `encender-d1-en-test.md`; después, producción | S |
| 2 | **Archivos a R2** (`archivos-r2.md`): encender; revisado contra el código el 2026-12-26, todos los depósitos y rutas pasan por la capa. No depende de los demás | S |
| 3 | **Mensajes completos.** **Código listo y apagado:** texto, fotos, voz, editar, eliminar, leído, archivar y bloquear se guardan primero en el objeto (`mensajes-do.md`, secciones 12 y 13; 854, 907 y 908 en Supabase, 0040 y 0046 en D1). De quién es la conversación se lee de D1 antes de escribir, también apagado (sección 16; `CHAT_CHECK_D1`, 0056 en D1): de 6 pedidos por mensaje a 4, y 3 con las sesiones en D1. También la invitación a dejar reseña, abrir con algo nuevo y oír, abrir o subir archivos (secciones 17 a 20; 0057 a 0060 en D1), y cada envío copia el chat a D1 una sola vez (sección 21). Supabase sigue siendo quien los tiene. Falta que mande el objeto: con las cuentas y los avisos. El reporte de un bloqueo se queda en Supabase, porque lleva un correo y datos de otra persona. De soporte y cotizaciones, solo el **estado** (aceptar, rechazar, retirar, quitar, eliminar, confirmar y reabrir) se guarda primero en D1, apagado (`estados-primero-d1.md`; 925 en Supabase, 0070 en D1). Su contenido lleva datos de contacto y texto libre: espera a que se decida dónde viven | M |
| 4 | **Escrituras del directorio.** **Código listo y apagado:** el menú de un negocio (`menu-primero-d1.md`; 909 en Supabase, 0047 y 0051 en D1) y sus ofertas, eventos, descripción, respuestas a reseñas y a preguntas, horario y servicios (`lo-del-dueno-primero-d1.md`; 910 a 914, 916 y 917, 0048 a 0053 y 0055). También lo que cualquier persona deja en la ficha: preguntas, respuestas y "Estoy aquí" (`comunidad-primero-d1.md`; 920 y 921, 0065). Reclamos que revisa el equipo, reservas, reseñas sin cuenta, contacto del negocio y anuncios propios también están listos y apagados, en la base cifrada (`negocio-primero-d1.md` y los que nombra). **Faltan** mensajes con negocios, reclamos con código, reportes, fotos y lista de espera | L |
| 5 | **Comparador de precios.** **Código listo y apagado** (`comparador-d1.md`; 919 en Supabase, 0064 en D1): portada, búsqueda, producto, historial, lista, menú y asistente leen de D1. De las 9 tablas se copian 3; las otras 6 no las lee ninguna pantalla. Falta encender. Cargar, reportar y decidir precios sigue en Supabase, y también el filtro "Precio de un producto" de la búsqueda de negocios | S |
| 6 | **Colas.** **Código listo y apagado:** el aviso al teléfono de lo que avisa el sitio va de D1 a su objeto (`push-directo.md`; 923, 0066). **Falta:** el correo y su cupo, con las cuentas (`correo-do.md`); los avisos de mensajes, con los mensajes; los de soporte, servicios sugeridos y correo de verificación, con su escritura | M |
| 7 | **Panel del equipo:** moderar, sancionar, reportes y retenciones. Inventario hecho (`estados-primero-d1.md`, sección 9) | M |
| 8 | **Que D1 mande sola:** hoy, si su copia se atrasa, decide Supabase, y toda escritura termina allá. Hay que quitar esa salida por área y dejar a Supabase de respaldo | M |
| 9 | **Repetir el ensayo con tamaños y tiempos alojados, la noche del cambio y 14 días de escritura doble** | S |

Del 3 al 7 pueden avanzar a la vez. El 8 necesita todos los anteriores **y las cuentas**; el 9, además, que Pro esté mudado o conectado a otro Postgres. El 1 no quita dependencia: confirma que lo demás se puede construir encima.
