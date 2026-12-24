# Colas del panel en Cloudflare D1

Fecha: 2026-12-24. Sexto grupo del paso 2 de `salida-de-supabase.md`. **Apagado por defecto.** Mismo diseño que `resenas-d1.md`; aquí solo está lo que cambia. Se enciende con `encender-d1-en-test.md`.

## 1. Qué entra

| | Ahora puede contestar la copia | Escribe |
|---|---|---|
| Colas de `GET /api/admin/directorio` | reseñas, reportes, fotos, preguntas y respuestas, eventos, marcas, farmacias y registro de moderación | la misma ruta: sus cinco escrituras refrescan esta copia en la misma acción |
| Solicitudes de los dueños (negocio nuevo o cambios) | la misma ruta, con `placeRequestQueue` | `/api/negocio/solicitud` |

**Datos copiados** (área `colas`, 13 tablas): doce vistas con solo lo que muestran las colas y `dir_moderation_log` sin el antes ni el después. De los reportes van **solo los abiertos**: el texto, el correo de contacto que dejó la persona y si tenía sesión. Al resolverlo, el reporte sale de la copia con su texto y su correo.

**No salen de Supabase:** la cuenta y el equipo de quien reporta, quién resolvió y su nota, los recibos de idempotencia de otras acciones, y el nombre y correo de quien pide un negocio (se leen de `profiles` como hoy).

**Siguen en Supabase, a propósito:** las colas de reclamos y de reclamos de marca (documentos: grupo 7), los precios (comparador: grupo 11) y lo que decide una escritura.

**Cuándo se ve un cambio.** Lo que decide el equipo se ve de inmediato en todas las colas. Un reporte nuevo o una solicitud de un dueño llega en el minuto siguiente: esas personas no ven la cola, y así nadie de afuera puede detener la copia del panel. Decidir sobre algo que ya cambió da el mismo 409 de hoy, y la lectura siguiente ya es la nueva.

Necesita `REVIEWS_D1_SYNC`, `PLACE_D1_SYNC`, `BUSINESS_D1_SYNC` y `QUESTIONS_D1_SYNC` en `1`: toma de ahí negocios, reseñas, fotos y preguntas. Va en la base **privada**.

**Diferencia conocida:** de una marca con más de 40 locales se listan 40; cuáles, puede variar. La función SQL tampoco fija un orden.

## 2. Piezas

Puerta: `src/lib/directory/d1/queues.ts`. Lecturas: `queues-copy.ts`. Tablas de D1: `cloudflare/d1/datos/migrations/0007_queues.sql`. SQL: `docs/infra/por-aplicar/814_queue_contact_copies.sql`; reversa, en `docs/infra/rollback`. No agrega preguntas por minuto a Supabase: entra en la misma de todas las áreas. Sin la 814 o la 0007, esta área no copia y contesta Supabase; las demás siguen igual.

La 814 crea un índice sobre `dir_place_actions`: recorre la tabla una vez y detiene sus escrituras mientras tanto. El mismo archivo trae las reservas y los mensajes (`contactos-d1.md`). Aplicarla en un rato tranquilo.

## 3. Permisos

Pruebas en `tests/direct-chat/colas-d1.test.mjs`, con la comprobación real de administrador.

| Regla | Dónde | Prueba |
|---|---|---|
| Sin sesión, persona corriente, cuenta cerrada o administrador sin su segundo paso: ni cola ni decisión, y la copia no se abre | `requireAdmin`, en la ruta | "no queue and no decision for anyone but an administrator…" |
| La puerta no abre sin administrador, y solo la usa la ruta que lo comprueba | `readQueues`, `placeRequestsFromCopy` | "the door itself refuses to open…" |
| Lo resuelto, quién reporta y los recibos no salen | vistas de la 814 | "the lists of tables and columns are the same…" |
| Vistas y tablas | solo la llave de servicio | "the browser roles cannot read any of this…" |

## 4. Regresar

`QUEUES_D1_READ=0` y desplegar. De inmediato: `update copy_state set v='apagada' where area='colas' and k='schema'` en D1; vuelve con `v='1'`. Apagado total: `QUEUES_D1_SYNC=0`; si no se va a volver a usar, vaciar las 13 tablas, que llevan textos y correos de reportes. La reversa de la 814 va antes que la de la 813 y quita también las reservas y los mensajes.

## 5. Consumo (estimación)

Medido en una D1 local con 3 000 fotos: abrir una cola lee entre 90 y 9 500 filas (la de preguntas es la mayor). Con 200 aperturas al día serían como mucho 60 millones de filas al mes, de 25 000 millones incluidos en Workers Paid. La primera copia tomó 95 consultas y 2,3 MB de Supabase. Un minuto sin cambios, las diez áreas: 1 pregunta y 2 bytes.

## 6. Pruebas

`node --test tests/direct-chat/colas-d1.test.mjs` y `node scripts/data-d1/compare.mjs --bench` (2026-12-24: 0 diferencias; con `--spoil`, 1).

**Sin comprobar:** la D1 real y sus tiempos; la 814 en el Postgres alojado y cuánto tarda su índice; el panel en un navegador.
