# Contadores de visitas: propuesta

**Actualización 2026-12-24:** se hizo la opción del Durable Object, apagada. Ver `contadores-do.md`.

Fecha: 2026-12-24. Grupo 8 de `resenas-d1.md`. Hoy cada visita o clic en una ficha o un anuncio escribe hasta dos filas en Supabase (`dir_place_activity_*`, `dir_listing_activity_*`): una para no contar dos veces el mismo aparato el mismo día y otra con el total del día. Las leen el dueño ("Estadísticas") y el panel. No hay código escrito.

| | Analytics Engine | Durable Object, uno por negocio, con SQLite |
|---|---|---|
| Incluido al mes en Workers de pago | 10 millones de datos escritos y 1 millón de consultas [1] | 1 millón de solicitudes, 400 000 GB-s, 50 millones de filas escritas, 25 000 millones leídas y 5 GB, para toda la cuenta [4] |
| Después | $0,25 por millón escrito y $1,00 por millón de consultas. Cloudflare indica que por ahora no lo cobra [1] | $0,15 por millón de solicitudes, $12,50 por millón de GB-s, $1,00 por millón de filas escritas [4] |
| Límites | 250 datos por visita; un solo índice de 96 bytes; **guarda tres meses** [2] | 10 GB y unas 1 000 solicitudes por segundo por objeto; sin tope de objetos [5] |
| Exactitud | aproximada: puede tomar muestras al escribir y al consultar; el conteo de únicos solo es exacto sobre el índice [3] | exacta, y un aparato cuenta una vez al día, como hoy |
| Qué se pierde | la regla de una vez por aparato y día, y el historial de más de tres meses. "Estadísticas" compara 90 días con los 90 anteriores: no alcanza | nada en las cifras del dueño. No se puede consultar a todos los negocios juntos: el panel necesita un resumen diario en D1 |
| Trabajo | poco: un `writeDataPoint` | medio: el objeto, el resumen diario y pasar los totales de hoy |

**Costo estimado** (cálculo; no se midieron las visitas): con 300 000 visitas al mes, las dos opciones caben en lo incluido. En el objeto serían unas 300 000 solicitudes y cerca de 1 millón de filas escritas, sumadas a lo que ya usan los otros objetos de la cuenta (`tiempo-real-do.md`, límites y en vivo). No hay que subir el presupuesto.

**Recomendación:** Durable Object. Conserva las cifras y la regla de hoy; Analytics Engine sirve para tendencias internas, no para números que ve un cliente.

**Cómo se haría y cómo se regresa**
1. Con una variable apagada por defecto, escribir en los dos lados. Supabase sigue mandando.
2. Comparar los totales por negocio y día durante una semana.
3. Leer del objeto, con otra variable. Para volver, apagarla: Supabase está completo mientras siga la escritura doble.
4. Quitar la escritura en Supabase al final. Desde ahí, volver exige devolver los totales diarios desde el resumen en D1; por eso el resumen se guarda siempre, sin aparatos ni personas.

**Falta decidir:** cuánto historial guardar y si los contadores de una cuenta o negocio eliminado se borran. La huella del aparato se borraría a los tres días, como hoy.

Fuentes, leídas el 2026-12-24 (volver a revisar precios antes de decidir; la página de Durable Objects anunciaba el cobro del almacenamiento SQLite desde enero de 2026):
[1] https://developers.cloudflare.com/analytics/analytics-engine/pricing/ ·
[2] https://developers.cloudflare.com/analytics/analytics-engine/limits/ ·
[3] https://developers.cloudflare.com/analytics/analytics-engine/sampling/ ·
[4] https://developers.cloudflare.com/durable-objects/platform/pricing/ ·
[5] https://developers.cloudflare.com/durable-objects/platform/limits/
