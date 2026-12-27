# Preguntas, visitas y reportes en Cloudflare D1

Fecha: 2026-12-24. Quinto grupo del paso 2 de `salida-de-supabase.md`. **Apagado por defecto.** Mismo diseño que `resenas-d1.md`; aquí solo está lo que cambia. Se enciende con `encender-d1-en-test.md`.

## 1. Qué entra

| | Ahora puede contestar la copia | Escribe |
|---|---|---|
| Preguntas y respuestas de la ficha | `GET /api/lugar/[slug]/preguntas` | la misma ruta: `dir_question_ask`, `dir_answer_post`; ocultar, en `/api/admin/directorio` |
| "Estoy aquí" | `GET /api/lugar/[slug]/checkin` | la misma ruta: `dir_place_checkin` |
| Contadores del panel (cada pestaña abierta los pide cada minuto) y Salud | reportes abiertos, reseñas reportadas y fotos por aprobar | resolver, en `/api/admin/directorio` |

**Tablas copiadas** (área `preguntas`): `dir_questions`, `dir_answers`, `dir_place_checkins`, `dir_reports` y `dir_review_flags`. **No salen de Supabase:** quién preguntó, respondió o reportó, el texto y el contacto de un reporte, ni los motivos de moderación.

**Siguen en Supabase, a propósito:** a qué lugar pertenece una pregunta antes de responderla o reportarla (decide una escritura), y las colas del equipo, que tienen su propia área (`colas-d1.md`).

La respuesta del negocio puede guardarse primero en D1, con `QUESTIONS_D1_WRITE`: `lo-del-dueno-primero-d1.md`, sección 9. También las preguntas, las respuestas de los demás y las visitas, con su interruptor en D1: `comunidad-primero-d1.md`.

Enviar un reporte no espera a la copia: quien reporta no ve ese dato, y el contador del equipo lo recibe en el minuto siguiente. Cuando el equipo lo resuelve, el contador baja en la misma acción.

Necesita `REVIEWS_D1_SYNC=1` (los negocios salen de ahí). Va en la base **privada**: lleva quién visitó cada lugar.

## 2. Piezas

Puerta: `src/lib/directory/d1/questions.ts`. Lecturas: `questions-copy.ts`. Tablas de D1: `cloudflare/d1/datos/migrations/0006_questions.sql`. SQL: la 813 (`negocio-d1.md`). No agrega preguntas por minuto a Supabase: entra en la misma de todas las áreas.

## 3. Permisos

Pruebas en `tests/direct-chat/preguntas-d1.test.mjs`.

| Regla | Dónde | Prueba |
|---|---|---|
| Lugar no público; pregunta o respuesta oculta; quién la escribió | `questions` | "a place that is not public, a hidden question…" |
| Visitas: solo las de la persona de la sesión | `visits` | "the visits are only those of the session…" |
| Sin sesión no se escribe; el negocio no se visita a sí mismo; un encargado inactivo no responde como negocio | rutas y funciones SQL | "nobody without a session writes…" |
| Contadores: solo administración | rutas | la misma |
| Funciones y tablas | solo la llave de servicio | "an account that is deleted…" |

## 4. Regresar

`QUESTIONS_D1_READ=0` y desplegar. De inmediato: `update copy_state set v='apagada' where area='preguntas' and k='schema'` en D1; vuelve con `v='1'`. Apagado total: `QUESTIONS_D1_SYNC=0`; si no se va a volver a usar, vaciar las cinco tablas.

## 5. Consumo (estimación)

En una D1 local, un lugar con 60 preguntas de 5 respuestas lee 513 filas, y las visitas de una persona, 69. Por cada 100 000 fichas así, 58 millones de filas al mes, de 25 000 millones incluidos en Workers Paid. Cada 1 000 preguntas, respuestas o visitas escriben unas 10 000 filas, de 50 millones.

## 6. Pruebas

`node --test tests/direct-chat/preguntas-d1.test.mjs` y `node scripts/data-d1/compare.mjs --bench` (2026-12-24: 0 diferencias; con `--spoil`, 1).

**Sin comprobar:** la D1 real y sus tiempos; la 813 en el Postgres alojado; las pantallas en un navegador; responder como empleado de un negocio desde Pro.
