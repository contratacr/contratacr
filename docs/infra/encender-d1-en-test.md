# Encender en test todo lo que ya está en D1

Fecha: 2026-12-24. Es la única lista de pasos; los documentos de cada grupo explican qué hace cada uno. Todo está apagado hasta el paso 5. Producción, igual y de noche, con sus propias bases (`contratacr-directorio`, `contratacr-datos`).

**No empezar** si la base de test no está estable.


**Desde el 2026-12-27:** el ambiente `test` de GitHub ya tiene las 100 variables que admite. Los interruptores nuevos no llevan variable propia: van juntos en `D1_SWITCHES`, así: `COMPARE_D1_SYNC=1 COMPARE_D1_READ=1`. Si un nombre no existe, el despliegue se detiene y lo dice.

## 1. Bases de Cloudflare

```
npx wrangler d1 create contratacr-directorio-test
npx wrangler d1 create contratacr-datos-test
```

Poner cada id en `cloudflare/d1/directorio/wrangler.jsonc` y `cloudflare/d1/datos/wrangler.jsonc`, en lugar del de relleno. Si una ya existe, usar esa.

## 2. Tablas de D1

```
npx wrangler d1 migrations apply contratacr-directorio-test --remote -c cloudflare/d1/directorio/wrangler.jsonc
npx wrangler d1 migrations apply contratacr-datos-test --remote -c cloudflare/d1/datos/wrangler.jsonc
```

La primera aplica `0001` a `0004` (la `0004` corrige una copia que se detenía: `directorio-d1.md`, sección 10); la segunda, **todas las que falten, de una vez**, hasta la `0073`: no se puede parar a la mitad para aplicar un SQL. La `0071` borra columnas: la 926 y el código que la conoce van antes. La `0024`, la `0025` y la `0026` solo con el código que las conoce ya desplegado (`escrituras-d1.md`). La `0056` (`check` en `off`) no necesita SQL: va después de la `0029` y la `0040`, y se enciende al final, con la 907 y `changes` ya funcionando (`mensajes-do.md`, sección 16). La `0057` (`invite` en `off`) tampoco necesita SQL; solo la `0029` (sección 17). La `0058` (`open` en `off`), igual que la `0056` y con `CHAT_UNREAD_D1` (sección 18). La `0059` (`hear` en `off`) solo la `0029` y la copia del chat (sección 19). La `0060` (`upload` en `off`), además la `0040` (sección 20). La `0062` (`list` en `off`), igual que la `0056`, sin SQL y con el Worker de mensajes desplegado antes que el sitio (sección 22). La `0063` (`doors` en `off`), después de la `0031` y, para comparar, la `0029`; sin SQL (`sesion-en-d1.md`, sección 8). La `0064` (`scope` en `off`), después de la `0018` y la `0029`, con la 919 (`comparador-d1.md`). La `0065` (`asks` y `visits` en `0`), después de la `0055`; se encienden con la 920 (`comunidad-primero-d1.md`). La `0066` (`push` en `0`), después de la `0030`, con la 923 (`push-directo.md`).

## 3. SQL de Supabase

Se aplican con el flujo de siempre. La 808 a la 814 están en `supabase/migrations`:

| Número | Trae |
|---|---|
| 808 | catálogo, eventos, correo y auditoría |
| 809 | reseñas |
| 810 | guardados y listas |
| 812 | resto de la ficha pública |
| 813 | datos del negocio, preguntas y visitas, y la pregunta única de cada minuto |
| 814 | colas del panel, reservas y mensajes al negocio (después de la 813) |
| 815 | reservas y reportes de una cuenta eliminada (`contactos-d1.md`, sección 7). En `supabase/migrations`; no enciende nada y va después de la 814 |
| 816 | reclamos y encargados (`reclamos-d1.md`). Va después de la 814 y no depende de la 815 |
| 817 | reclamos, permisos, reseñas y preguntas de una cuenta eliminada (`reclamos-d1.md`, sección 7). En `supabase/migrations`; no enciende nada y va después de la 815 |
| 818 | anuncios de vehículos e inmuebles (`anuncios-d1.md`). En `supabase/migrations`; va después de la 814 y no depende de la 815, la 816 ni la 817 |
| 819 | anuncios, solicitudes de compradores, reportes, fotos y borradores de una cuenta eliminada (`cuenta-eliminada.md`). En `docs/infra/por-aplicar`; no enciende nada, va después de la 817 y del código que la usa |
| 820 | empleos, promociones y solicitudes que están en su tablero (`tableros-d1.md`). En `docs/infra/por-aplicar`; va después de la 814 y no depende de la 815 a la 819 |

| 821 | las funciones que cuentan visitas contestan cuál ficha o anuncio (`contadores-do.md`). En `docs/infra/por-aplicar`; no enciende nada |
| 822 | actividad, envíos de correo y costos (`actividad-d1.md`). En `docs/infra/por-aplicar`; va después de la 809 |
| 823 | avisos de cada persona (`avisos-d1.md`). En `supabase/migrations`; va después de la 808 |
| 824 | mensajes directos y bloqueos (`chat-d1.md`). En `supabase/migrations`; va después de la 808 |
| 826 | solicitudes y propuestas (`solicitudes-d1.md`). En `supabase/migrations`; va después de la 809. La 825 y la 827 son de otro tema |
| 828 | empleos y postulaciones de cada persona (`empleos-d1.md`). En `supabase/migrations`; va después de la 809 |
| 829 | precios de la ficha y cola de precios (`precios-d1.md`). En `supabase/migrations`; va después de la 814 |
| 830 | reportes de precios de una cuenta eliminada (`precios-d1.md`, sección 6). En `supabase/migrations`; no enciende nada y va después de la 819 y la 829 |
| 831 | lo que cada persona guarda (`favoritos-d1.md`). En `supabase/migrations`; va después de la 814 |
| 832 | contactos por confirmar (`seguimientos-d1.md`). En `supabase/migrations`; va después de la 814 |
| 833 | votos de las reseñas de profesionales (`votos-d1.md`). En `supabase/migrations`; va después de la 814 |
| 834 | estadísticas, cotizaciones y soporte de cada cuenta (`cuenta-d1.md`). En `docs/infra/por-aplicar`; va después de la 814, la 822, la 826 y la 828 |
| 835 | direcciones antiguas y fichas que pasaron a negocio (`enlaces-d1.md`). En `docs/infra/por-aplicar`; va después de la 814 |
| 836 | repetir en Supabase los favoritos que D1 guardó primero (`escrituras-d1.md`). En `docs/infra/por-aplicar`; va después de la 831 y no enciende nada |
| 837 | repetir en Supabase los contactos que D1 guardó primero, y la función que comparten las áreas siguientes (`seguimientos-d1.md`, sección 6). En `docs/infra/por-aplicar`; va después de la 832 y no enciende nada |
| 838 | lo mismo para votos y reacciones (`votos-d1.md`, sección 5). En `docs/infra/por-aplicar`; va después de la 833 y la 837 |
| 843 | un candado por área para las copias y los envíos (`escrituras-d1.md`, sección 11). En `docs/infra/por-aplicar`; va después de la 842 y no enciende nada |
| 846 | sesiones abiertas y cuentas activas (`sesion-en-d1.md`), con la 0031 de D1. En `supabase/migrations`; va después de la 814 y la 843. Si el proyecto no deja vigilar las tablas de cuentas se detiene sin cambiar nada |
| 847 | una sola pregunta por minuto para las tareas programadas (`tareas-con-una-pregunta.md`), con la 0032 de D1. Va después de la 813; no enciende nada |
| 848 | foto y negocio de la barra (`barra-d1.md`), con la 0033 de D1. Va después de la 813 y sube a 60 el máximo de áreas |
| 849 | la limpieza de conversiones ya no reescribe las que están limpias (`tareas-con-una-pregunta.md`, sección 8). Sin D1 y sin interruptor |
| 850 | qué profesional tiene la aplicación (`alcance-d1.md`), con la 0034 de D1. Va después de la 848; sin ella se detiene |
| 853 | a quién se muestra en la lista de Mensajes (`lista-mensajes-d1.md`), con la 0039 de D1. Va después de la 848; sin ella se detiene |
| 854 | que Supabase reciba los mensajes que guardó primero su objeto (`mensajes-do.md`, sección 12), con la 0040 de D1. Necesita la 806 y la 840 |
| 855 | que Supabase reciba las propuestas, y la elección de una, que D1 guardó primero (`solicitudes-d1.md`, sección 12), con la 0041 de D1. Necesita la 826, la 837 y la 843 |
| 856 | sanciones (`sanciones-d1.md`), con la 0042 de D1. Va después de la 848; sin ella se detiene |
| 857 | que el sitio dé los avisos de postulaciones y del equipo (`avisos-del-sitio.md`). Sin D1; necesita la 847 y no enciende nada |
| 858 | que Supabase reciba las postulaciones que D1 guardó primero (`empleos-d1.md`, sección 11), con la 0043 de D1. Necesita la 268, la 775, la 828, la 837 y la 843 |
| 859 | la regla de las restricciones de cuenta (261) también al enviar o corregir una propuesta y al postularse, para el sitio y para lo que D1 guardó primero. Sin D1 y sin interruptor. Va después de la 855 |
| 900 | que Supabase reciba los cierres, pausas y archivados propios que D1 guardó primero (`publicaciones-primero-d1.md`, sección 7). Sin D1. Va después de la 859 y, con `REQUESTS_D1_WRITE` o `JOBS_D1_WRITE` en 1, antes de desplegar el código |
| 901 | que Supabase reciba la corrección de una solicitud que D1 guardó primero (`publicaciones-primero-d1.md`, sección 8). Sin D1. Va después de la 900 y, con `REQUESTS_D1_WRITE` en 1, antes de desplegar el código |
| 902 | encender o apagar cada grupo de avisos con la llave de servicio (`avisos-del-sitio.md`, sección 4). Sin D1. Va después de la 857 |
| 903 | que la pregunta del minuto conteste también por las citas y el resumen de Pro (`tareas-con-una-pregunta.md`, sección 9). Va después de la 849 y la 857; no enciende nada |
| 904 | que un rechazo sin código propio salga de la cola de lo guardado primero en D1 (`escrituras-d1.md`, sección 3). Sin D1, sin interruptor. Va después de la 843 y la 859 |
| 905 | que Supabase reciba las reseñas, y los votos y reacciones de negocios, que D1 guardó primero (`votos-d1.md`, sección 6), con la 0044 y la 0045 de D1. Va después de la 838 y la 904; no enciende nada |
| 906 | que una cuenta suspendida no pueda reseñar un negocio ni corregir la reseña (`votos-d1.md`, sección 6). Sin D1 y **sin interruptor: rige al aplicarla**. Necesita la 261 y la 274 |
| 907 | que Supabase reciba también las fotos, la voz y los cambios que guardó primero el objeto de una conversación (`mensajes-do.md`, sección 13), con la 0046 de D1. Después de la 854 y **antes** de `write` en D1; no enciende nada |
| 908 | desbloquear en un solo paso (misma sección). Sin D1 y sin orden con las demás. El código la usa en cuanto existe |
| 909 | que Supabase reciba el menú de un negocio que D1 guardó primero (`menu-primero-d1.md`). Va **después** de la 0047 y la 0051 en D1 y de desplegar el código: el anterior dejaría de copiar `ficha`. `ficha` se compara entera una vez |
| 910 | que Supabase reciba las ofertas de un negocio que D1 guardó primero (`lo-del-dueno-primero-d1.md`). Después de la 909 y de la 0048 en D1. Luego, `offers` en `1` |
| 911 | lo mismo con los eventos. Después de la 910, de la 0049 y de desplegar el código. `ficha` se compara entera una vez; luego, `events` en `1` |
| 912 | lo mismo con la descripción. Después de la 910, de la 0050 y de desplegar el código. `ficha` se compara entera una vez; luego, `about` en `1` |
| 913 | las respuestas del negocio a sus reseñas en su propia cola (`lo-del-dueno-primero-d1.md`, sección 7). Después del código y **antes** de la 0052 en D1. Luego, `replies` en `1` |
| 914 | el horario y los servicios en su propia cola, sin el contacto (sección 8). Después del código y **antes** de la 0053 en D1. Luego, `hours` y `attributes` en `1` |
| 915 | qué archivos retiene el equipo (`archivos-retenidos-d1.md`), con la 0054 de D1. Va después de la 848; sin ella se detiene |
| 916 | que Supabase reciba las respuestas del negocio a las preguntas de su ficha que D1 guardó primero (`lo-del-dueno-primero-d1.md`, sección 9), con la 0055 de D1. Después de la 904 y del código; no enciende nada. Luego, con la 917, `QUESTIONS_D1_WRITE` y `answers` en `1` |
| 917 | que Supabase rechace la respuesta de una cuenta deshabilitada que D1 guardó primero (misma sección). Sin D1. Después de la 916 y **antes** de `answers` en `1`; no enciende nada |
| 919 | el comparador de precios (`comparador-d1.md`), con la 0064 de D1. Va después de la 829 y la 848; sin ellas se detiene. No enciende nada |
| 920 | que Supabase reciba lo que cualquier persona deja en la ficha de un negocio y D1 guardó primero: preguntas, respuestas y "Estoy aquí" (`comunidad-primero-d1.md`), con la 0065 de D1. Después de la 917; no enciende nada. Luego, `asks` y `visits` en `compare` y en `1` |
| 921 | que una cuenta deshabilitada no marque "Estoy aquí", como ya pasa al preguntar. Sin D1 y **sin interruptor: rige al aplicarla**. Sin orden con la 920 |
| 923 | que el push de un aviso que D1 guardó primero sea de su objeto sin pasar por la cola (`push-directo.md`), con la 0066 de D1. Va después de la 845 y la 848; sin la 807 o la 848 se detiene. No enciende nada |
| 924 | que Supabase reciba en grupo las visitas a negocios y anuncios que D1 recibió primero (`visitas-en-grupo.md`), con la 0067 de D1. Necesita la 580 y la 599. No enciende nada; luego `VISITS_D1_WRITE=1`, `mode` en `compare` y en `on`, y `profiles` en `on` |
| 926 | las copias con menos: sin datos de contacto ni nombres de terceros (`datos-personales-en-d1.md`, sección 5). Va después del código, y **enseguida** la 0071 de D1, que borra lo ya copiado. Necesita la 808, la 809 y la 843 |
| 927 | el permiso de Pro en una pregunta desde el middleware (`pro-permiso-una-pregunta.md`, sección 9). Sin D1. Va después de la 404 y la 851. No enciende nada; luego `PRO_PERMISSION_GATE=1` y `scope` en `gate` |
| 929 | quien sale de una empresa pierde también sus invitaciones a trabajos sueltos de ella (`docs/pro/team-roles-local.md`). Sin D1 ni interruptor: vale al aplicarla. Va después de la 307 y la 842. |
| 930 | y pierde las invitaciones a la misma empresa que tenía sin aceptar. Sin D1 ni interruptor: vale al aplicarla. Va después de la 307 y la 842 |
| 931 | qué solicitudes cambiaron de contacto, para la base cifrada (`datos-de-contacto.md`, que trae sus propios pasos: otra base, una llave y `CONTACT_D1=1`). No enciende nada y se quita en cualquier momento, con `mode` en `off` en esa base |
| 932 | lo mismo para empleos, promociones, perfil y ficha profesional, y las tablas `0002` de esa base. Va después de la 931. No enciende nada: cada clase tiene su interruptor (`datos-de-contacto.md`, "Después, empleos, promociones, perfil y ficha") |
| 933 | la página para seguir un trabajo da el WhatsApp del negocio con la misma regla que los demás botones (`datos-de-contacto.md`). Sin D1 ni interruptor: vale al aplicarla. Va después de la 773; no depende de la 931 ni de la 932 |
| 934 | que los empleos, promociones y solicitudes de una cuenta deshabilitada salgan de la copia de los tableros y vuelvan al reactivarla (`tableros-d1.md`). Va después de la 820; no depende de ninguna otra. Con el área `tableros` encendida, lo que ya estaba copiado sale en el minuto siguiente |
| 935 | lo de la 933, también con la cuenta deshabilitada. Sin D1 ni interruptor. Va después de la 773; si falta la 933, la incluye |

**De la 905 a la 917, en este orden:** código desplegado, D1 de la `0044` a la `0056`, y después el SQL por número. La 913, la 914 y la 915 deberían ir antes de la `0052`, la `0053` y la `0054`, pero wrangler las aplica juntas. Con las `_SYNC` de esas áreas encendidas, `respuestas`, `horarios` y `retenidos` no se copian hasta que llega su SQL (`area_sync_changes 400` en los registros); luego se completan solas y las demás áreas siguen. Mejor aplicar ese SQL el mismo rato.

Ensayado el 2026-12-26 en una base local propia, creada con todas las migraciones hasta la 904 y filas inventadas: las 13 entran, las 37 áreas se copian, y el regreso en orden inverso deja la base idéntica después de cada una (funciones, permisos, tablas, vistas, disparadores, índices y reglas). Aplicadas otra vez, quedan igual que la primera. Repetir una ya aplicada se detiene sin cambiar nada (la 906 y la 917 pasan). **No ensayado:** datos y tamaños de test, la copia de una respuesta a una reseña, tráfico durante el cambio y el código desplegado.

La 802 de `supabase/migrations` es de otro tema: no moverla. Si falta alguna (menos la 815, la 817, la 819 y la 830), el código no copia las áreas a las que les falte una columna, y contesta Supabase.

## 4. Conectar, sin copiar

En el ambiente `test` de GitHub crear `DIRECTORY_D1_DATABASE_ID`, `DIRECTORY_D1_DATABASE_NAME=contratacr-directorio-test` y `DATA_D1_DATABASE_ID`. Desplegar. Nada debe cambiar.

En el Worker, todas las variables de estas copias van juntas en una sola, `DATOS_D1_INTERRUPTORES` (`scripts/cloudflare/data-d1-binding.mjs`), porque Cloudflare acepta 128 valores de texto por Worker, secretos incluidos. En GitHub siguen siendo una por una. Los tres Workers la abren al recibir cada pedido (`src/lib/cloudflare/interruptores.ts`): una variable nueva solo se agrega en ese guion y en el flujo.

## 5. Copiar, y después leer

Una fila a la vez: poner sus `_SYNC` en `1`, desplegar, comparar, poner su `_READ` en `1`, desplegar y revisar las pantallas (`docs/testing-notes.md`). Las `_SYNC` ya encendidas se quedan encendidas.

| Orden | Copiar | Leer | `--areas=` |
|---|---|---|---|
| 1 | `DIRECTORY_D1_SYNC` | `DIRECTORY_D1_READ` | (abajo) |
| 2 | `PROFESSIONALS_D1_SYNC` | `PROFESSIONALS_D1_READ` | (abajo) |
| 3 | `CATALOG_D1_SYNC` | `CATALOG_D1_READ` | `catalogo` |
| 4 | `REVIEWS_D1_SYNC` | `REVIEWS_D1_READ` | `resenas` |
| 5 | `SAVED_D1_SYNC` | `SAVED_D1_READ` | `guardados` |
| 6 | `PLACE_D1_SYNC` | `PLACE_D1_READ` | `ficha` |
| 7 | `BUSINESS_D1_SYNC` | `BUSINESS_D1_READ` | `negocio` |
| 8 | `QUESTIONS_D1_SYNC` | `QUESTIONS_D1_READ` | `preguntas` |
| 9 | `QUEUES_D1_SYNC` | `QUEUES_D1_READ` | `colas` |
| 10 | `CONTACTS_D1_SYNC` | `CONTACTS_D1_READ` | `contactos` |
| 11 | `CLAIMS_D1_SYNC` | `CLAIMS_D1_READ` | `reclamos` |
| 12 | `EVENTS_D1_SYNC` | `EVENTS_D1_READ` | `eventos` |
| 15 | `LISTINGS_D1_SYNC` | `LISTINGS_D1_READ` | `anuncios` |
| 16 | `BOARDS_D1_SYNC` | `BOARDS_D1_READ` | `tableros` |
| 17 | `COSTS_D1_SYNC` | `COSTS_D1_READ` | `costos` |
| 18 | `SENDS_D1_SYNC` | `SENDS_D1_READ` | `envios` |
| 19 | `ACTIVITY_D1_SYNC` | `ACTIVITY_D1_READ` | `actividad` |
| 20 | `NOTICES_D1_SYNC` | `NOTICES_D1_READ` | `avisos` |
| 21 | `CHAT_D1_SYNC` | `CHAT_D1_READ` | `chat` |
| 22 | `REQUESTS_D1_SYNC` | `REQUESTS_D1_READ` | `solicitudes` |
| 23 | `JOBS_D1_SYNC` | `JOBS_D1_READ` | `empleos` |
| 24 | `PRICES_D1_SYNC` | `PRICES_D1_READ` | `precios` |
| 25 | `FAVORITES_D1_SYNC` | `FAVORITES_D1_READ` | `favoritos` |
| 26 | `FOLLOWUPS_D1_SYNC` | `FOLLOWUPS_D1_READ` | `seguimientos` |
| 27 | `REVIEW_VOTES_D1_SYNC` | `REVIEW_VOTES_D1_READ` | `votos` (necesita `resenas`) |
| 28 | `STATS_D1_SYNC` | `STATS_D1_READ` | `estadisticas` (necesita `actividad`, `solicitudes` y `empleos`) |
| 31 | `LINKS_D1_SYNC` | `LINKS_D1_READ` | `enlaces` (necesita `resenas`) |
| 32 | `SESSIONS_D1_SYNC` | `SESSIONS_D1_READ` y `scope`='all' | `sesiones` (`sesion-en-d1.md`, sección 5): de última y sola |
| 33 | `BAR_D1_SYNC` | `BAR_D1_READ` y `scope`='all' | `barra` (`barra-d1.md`, sección 5): solo con la 848 |
| 34 | `REACH_D1_SYNC` | `REACH_D1_READ` y `scope`='all' | `alcance` (`alcance-d1.md`, sección 5; necesita `chat`): solo con la 850 |
| 35 | `PEOPLE_D1_SYNC` | `PEOPLE_D1_READ` y `scope`='all' | `personas` (`lista-mensajes-d1.md`, sección 5; necesita `chat`, `solicitudes` y `CHAT_UNREAD_D1`): solo con la 853 |
| 36 | `SANCTIONS_D1_SYNC` | `SANCTIONS_D1_READ` y `scope`='all' | `sanciones` (`sanciones-d1.md`, sección 5): solo con la 856, y antes que `REQUESTS_D1_WRITE` |
| 37 | `HELD_FILES_D1_SYNC` | `HELD_FILES_D1_READ` y `scope`='all' | `retenidos` (`archivos-retenidos-d1.md`, sección 6): solo con la 915 |
| 38 | `OWN_ROWS_D1_SYNC` | `OWN_ROWS_D1_READ` y `scope`='all' | `propia` (`ficha-propia-d1.md`, sección 5): solo con la 918 y después de la 32 |
| 39 | `COMPARE_D1_SYNC` | `COMPARE_D1_READ` y `scope`='compare', luego 'all' | `comparador` (`comparador-d1.md`, sección 6; necesita `precios`): solo con la 919 |
| 40 | `APP_PHONES_D1_SYNC` | `APP_PHONES_D1_READ` y `push` de `avisos`='compare', luego '1' | `aparatos` (`push-directo.md`, sección 5; necesita `NOTICES_D1_WRITE` y `PUSH_COLA_DO`): solo con la 923 |
| 41 | `PHONE_SEEN_D1` | `scope`='on' en `phone_seen_state` | anotar el teléfono una vez al día (`push-directo.md`, sección 8): solo con la 0073. No es un área y no se compara |

- Las filas 5, 6 y 8 necesitan `REVIEWS_D1_SYNC`; la 7, además `PLACE_D1_SYNC`; la 9, las `_SYNC` de las filas 4, 6, 7 y 8; la 10 y la 11, las de la 4 y la 6; la 24, las de la 4 y la 7; la 27, la de la 4; la 28, las de la 19, la 22 y la 23; la 31, la de la 4; la 39, las de la 4, la 7 y la 24. No necesitan sus `_READ`. De la 15 a la 23, la 25, la 26, la 29, la 30, la 32, la 37, la 38 y la 40 no necesitan ninguna y pueden ir en cualquier momento; la 19 descarga tablas grandes: sola.
- Antes de la 14, limpiar la auditoría de más de 90 días: la primera copia la descarga entera.
- Para cargar menos la base, no encender dos copias el mismo rato.

**Comparar** las filas 3 a 40. Con una cantidad pequeña de datos la carga tarda pocos minutos; `complete` debe ser 1:

```
npx wrangler d1 execute contratacr-datos-test --remote -c cloudflare/d1/datos/wrangler.jsonc --command "select area,k,v from copy_state where k='complete' or k like 'compared_%'"
node scripts/data-d1/compare.mjs --project=<ref de test> --areas=<área>
```

El segundo debe terminar en `0 differences`. Pide `NEXT_PUBLIC_SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY` y `CLOUDFLARE_API_TOKEN`, y solo muestra cantidades. **Si hay diferencias, no encender la lectura.**

Las filas 1 y 2 no tienen comparación fila por fila contra una base alojada. Se revisa que `complete` sea 1:

```
npx wrangler d1 execute contratacr-directorio-test --remote -c cloudflare/d1/directorio/wrangler.jsonc --command "select k,v from state where k in('complete','fresh_at'); select count(*) from page_todo; select k,v from pro_state where k in('complete','hold')"
```

`page_todo` debe llegar a 0 y `hold` ser 0.

## 6. Después de encender

Con todo encendido y sin cambios, Supabase recibe **3 preguntas cortas por minuto**: una por todas las áreas de `contratacr-datos-test`, una por el directorio y una por los profesionales. Con `CRON_ONE_QUESTION` es **una sola** para las tres y la cola de avisos (`tareas-con-una-pregunta.md`). Las filas `more`, `quiet` y `hour` de `cron_state` la bajan más, en ese orden (secciones 9 a 11; `hour` necesita la 0072 y las áreas `envios` y `actividad` copiándose). Mirar durante un día el consumo de la base y los avisos `[areas-d1]`, `[directorio-d1]` y de profesionales en los registros del Worker. Esa pregunta única admite 60 áreas como máximo con la 848, y 30 sin ella (`area_sync_pending`): con más, ninguna se actualiza.

## 7. Regresar

Supabase siempre está completo: volver no pierde nada.

| Qué | Cómo |
|---|---|
| Una lectura, con despliegue | su `_READ` en `0`; dejar `_SYNC` en `1` |
| Una de las filas 3 a 31, de inmediato | en `contratacr-datos-test`: `update copy_state set v='apagada' where area='<área>' and k='schema'`. Vuelve con `v='1'` |
| Profesionales, de inmediato | en `contratacr-directorio-test`: `update pro_state set v='apagada' where k='schema'`. Vuelve con `v='1'` |
| Directorio, de inmediato | en `contratacr-directorio-test`: `update state set v='0' where k='complete'`, y desplegar `DIRECTORY_D1_READ=0` antes de las 2 a. m. (`directorio-d1.md`, sección 8) |
| Dejar de copiar | `_SYNC` en `0`. Apagar `REVIEWS_D1_SYNC` devuelve también las filas 5 a 11, la 24 y la 39; apagar `PLACE_D1_SYNC`, la 7, la 9, la 10 y la 11; apagar `BUSINESS_D1_SYNC`, la 9, la 24 y la 39; apagar `PRICES_D1_SYNC`, la 39; apagar `QUESTIONS_D1_SYNC`, la 9 |
| Quitar el SQL | con todas las `_SYNC` de las filas 3 a 40 y `CRON_ONE_QUESTION` en `0` y desplegado, los archivos de `docs/infra/rollback` en este orden: 935 (en cualquier momento), 934 (antes que la 820), 930, 929, 927 (en cualquier momento, antes que la 851), 926, 924 (`mode` en `off` y `visit_queue` vacía), 923 (`push` en `0`, `push_dues` vacía y 6 horas después), 921 (en cualquier momento), 920 (`asks` y `visits` en `0` y `preguntas` sin cola), 919 (en cualquier momento antes de la 848 y la 829), 917 y 916 (`preguntas` sin cola), 915 (en cualquier momento), 914 y 913 (`horarios` y `respuestas` sin cola y con `schema` en `0`), 912, 911, 910 y 909 (`PLACE_D1_WRITE` en `0` y `ficha` sin cola), 908 (en cualquier momento), 907 (`files` y `changes` en `off` y `message_outbox` sin `waits`), 906 (en cualquier momento), 905 (`votos` sin cola), 904, 903 (sin `more` en `cron_state`), 902, 901 (`solicitudes` sin cola), 900 (`solicitudes` y `empleos` sin cola), 859, 858 (`empleos` sin cola), 857 (sin avisos anotados), 856, 855 (`solicitudes` sin cola), 854 (`write` en `off` y sin cola), 853, 850, 849, 848, 847, 846 (`sesiones` apagada) y 845 (`avisos` sin cola), 843, 839, 838, 837 y 836 (cada una con su cola vacía), 835, 834, 833, 832, 831, 829, 828, 826, 824, 823, 822, 820, 818, 816, 814, 813, 812, 810, 809, 808. La 830 va antes que todas. La 819, la 817 y la 815 no son de la copia: solo si hace falta, y en ese orden |

Si un área no se va a volver a usar, vaciar sus tablas en D1: llevan datos de cuentas.

## 8. Qué sigue comparando o apagado, y qué falta (2026-12-27)

El estado de verdad lo dice esta consulta. Solo lee y no muestra texto ni personas. Da cinco tablas: cada interruptor (apagado, comparando o encendido), otros interruptores, cada copia con sus minutos de atraso, lo que contaron las comparaciones y las colas:

```
npx wrangler d1 execute contratacr-datos-test --remote -c cloudflare/d1/datos/wrangler.jsonc --command "$(grep -v '^--' scripts/data-d1/estado.sql)"
gh variable list --env test --limit 100
```

La segunda dice qué `_SYNC`, `_READ` y `_WRITE` hay, porque D1 no las conoce. La columna "Estado" de abajo es lo último anotado en estos documentos, **sin mirar la base**. En todas: su copia con `completa` en 1 y pocos minutos, y `compare.mjs` de sus áreas en `0 differences`.

**No se espera el uso real: lo hace un guion** (2026-12-30). Tres cuentas desechables usan el sitio de test, un pedido a la vez (la lista de mensajes, hasta seis); comparan sus filas en las dos bases, prueban que otra cuenta y nadie no pueden, y se eliminan solas. No enciende nada: escribe el comando.

```
node scripts/cambio/uso-real-en-test.mjs --env=<archivo con las llaves de test> --areas=preguntas,votos
node scripts/cambio/uso-real-en-test.mjs --env=<archivo> --ver
node scripts/cambio/uso-real-en-test.mjs --env=<archivo> --copias=todas
```

Áreas: `preguntas`, `votos`, `push`, `estados`, `mensajes`, `sesiones`; dos o tres por corrida, de 2 a 6 minutos. Las preguntas y respuestas no se pueden borrar con la llave del servidor: quedan ocultas y sin texto ni nombre, como las de quien elimina su cuenta. `--copias` es `compare.mjs` con esas llaves; usa la sesión de `wrangler`, así que `CLOUDFLARE_API_TOKEN` no hace falta.

| Interruptor (2026-12-30) | Iguales | Distintas | Se puede encender en test |
|---|---|---|---|
| `preguntas.visits` | 19 | 0 | sí, `1` |
| `preguntas.asks` | 18 | 0 | sí, `1` |
| `avisos.push` | 12 | 0 | sí, `1`; después, un aviso a un teléfono de verdad |
| `sesiones.doors` | 49 | 0 | sí, `on` |
| `mensajes.list` | 1 | 0 | no todavía. Solo compara si se abre la lista en la fracción de segundo en que un mensaje espera a Supabase: 48 mensajes dieron 1. Lo cubren las 17 pruebas de `mensajes-do.md`, sección 22 |
| `estados.quotes`, `estados.cases` | 14 y 4, de antes | 0 | ya encendidos; el guion los usó y las filas quedaron iguales |
| `votos.scope` | no compara | — | sus tres tablas, iguales; se decide con `votos-d1.md`, sección 6 |
| `tareas.hour` | 0 | 0 | no: solo cuenta con las tareas programadas, que no corren contra test |

`--copias=todas`: 107 de 108 tablas iguales, 11 371 filas. La otra es `client_errors` (1 313), que en test no se copia: no tiene `EVENTS_D1_SYNC`.

**Comparando**

| Interruptor | Encender si | Con qué se enciende |
|---|---|---|
| `avisos.push` | `push_other` en 0, y `push_only_db` y `push_only_d1` muy pocas frente a `push_same` | `v='1'`, y un aviso a un teléfono: suena una vez (`push-directo.md`, sección 5) |

**`comparador.scope`: encendido en test (`all`) el 2026-12-29.** Antes del cambio: 195 respuestas iguales y ninguna `dif_comparador…` en sus siete partes, del 27 al 29; las mismas líneas y los productos en el mismo orden en seis pantallas de `/precios` antes y después (solo cambia de lugar el bloque de filtros en el HTML). No se corrió `compare.mjs`, que el paso 5 pide antes de encender: `CLOUDFLARE_API_TOKEN` no está en el `.env.test` revisado. Apagar al instante, sin desplegar (`compare` en vez de `off` para volver a comparar):

```
npx wrangler d1 execute contratacr-datos-test --remote -c cloudflare/d1/datos/wrangler.jsonc --command "update copy_state set v='off' where area='comparador' and k='scope'"
```

**`estados`: `cases` y `quotes` encendidos en test (`1`); `quotes`, el 2026-12-29.** Antes: `quotes_same` 14 y `cases_same` 4, ninguna `_db_no` ni `_d1_no`, cola en 0 y, en el conteo diario, 8 cotizaciones y 13 casos iguales en las dos bases; el código llevaba más de un día desplegado. No se corrió `compare.mjs` (falta `CLOUDFLARE_API_TOKEN`). Apagar al instante, sin desplegar (`compare` en vez de `0` para volver a comparar):

```
npx wrangler d1 execute contratacr-datos-test --remote -c cloudflare/d1/datos/wrangler.jsonc --command "update copy_state set v='0' where area='estados' and k='quotes'"
```

**Apagados**

| Interruptor | Estado | Falta antes | Encender si |
|---|---|---|---|
| `votos.scope` (reseñas con cuenta) | apagado; `votos.leads` en 1 | 905, 906, 0044 y 0045 | cola `cambios.votos` en 0. No tiene modo comparar. `resenas.leads` en 0 es normal |
| `ficha.leads` (menú) | apagado | 909, 0047 y 0051; `PLACE_D1_WRITE=1` lo pone en 1 solo | área `ficha` en 0 diferencias |
| `ficha.offers`, `ficha.events`, `ficha.about` | apagados | el menú; 910 y 0048, 911 y 0049, 912 y 0050 | igual, uno por uno |
| `respuestas.replies` | apagado | 913 y después 0052 | áreas `resenas` y `respuestas` en 0 diferencias |
| `horarios.hours`, `horarios.attributes` | apagados | 914 y después 0053 | área `horarios` en 0 diferencias |
| `preguntas.answers` | apagado | 916, 917 y 0055; `QUESTIONS_D1_WRITE=1` | área `preguntas` en 0 diferencias |
| `preguntas.visits` y `preguntas.asks` | sin confirmar | 0065, 920 y 921 | en `compare`: `visits_other` en 0; `_db_no` solo por lo que dice `comunidad-primero-d1.md`, sección 5 |
| `tareas.hour` | sin confirmar; `more` y `quiet`, encendidos | 0072; copias `envios` y `actividad` | en `compare` un día: `hour:wrong` en 0 o suelta |
| `sesiones.doors` | sin confirmar | 0063 y `SESSION_DOORS_D1=1` | en `compare`: sin `dif_puerta`, o solo por sesiones cerradas fuera del sitio |
| `telefonos.una_vez_al_dia` | sin confirmar | 0073 y `PHONE_SEEN_D1=1` | no se compara; probar con un teléfono |
| `mensajes.relectura`, `mensajes.sin_leer` | sin confirmar | `CHAT_LEAN_REREAD=1`, `CHAT_UNREAD_D1=1` | `chat` en 0 diferencias |
| `mensajes.scope`, `mensajes.read` | sin confirmar | `MENSAJES_DO=1`, 840; 0038 y `MENSAJES_DO_READ=1` | con `chosen` en una conversación de prueba: sin `sombra.dif_…` |
| `mensajes.write`, después `files` y `changes` | sin confirmar | 854, **907 antes de `write`**, 0040 y 0046; `MENSAJES_DO_WRITE=1` | cola `mensajes` en 0 y sin `dif_entrega` |
| `mensajes.check`, `invite`, `open`, `hear`, `upload`, `list`, `renew` | sin confirmar | 0056 a 0060, 0062 y 0068; `CHAT_CHECK_D1=1` y `REVIEW_INVITE_D1=1` | en `compare`, días sin su `dif_`: `copia`, `invitacion`, `abrir`, `archivo`, `subida`, `lista` y `renovar` (`mensajes-do.md`, secciones 16 a 23) |
| Permiso de Pro en una pregunta | sin confirmar | 851, 927, `PRO_PERMISSION_ONE_QUESTION=1` y `PRO_PERMISSION_GATE=1` | es de Supabase: `select k,v from public.pro_permission_state` (`pro-permiso-una-pregunta.md`, sección 9) |
| Archivos en R2 | sin confirmar | el depósito, `FILES_R2=1` y dos secretos | `archivos-r2.md`, sección 4 |

**Orden sugerido:** los que comparan; `votos.scope`; el menú y lo del dueño; `asks`, `visits`, `hour` y `doors` en `compare`; archivos; mensajes al final y de uno en uno. No encender dos el mismo rato: si algo sale distinto, no se sabe cuál fue. Cada uno se devuelve con el mismo `update` y su valor de antes, sin desplegar.
