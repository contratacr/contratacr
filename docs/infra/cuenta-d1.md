# Estadísticas, cotizaciones y soporte de cada cuenta, en Cloudflare D1

Fecha: 2026-12-25. Es el décimo de `lo-que-queda-en-supabase.md`. **Apagado por defecto** y sin nada aplicado: sin las variables, todo se consulta como antes. Mismo diseño que `areas-d1.md`: Supabase sigue mandando y D1 es una copia para leer, en la base privada `contratacr-datos(-test)`.

## 1. Qué entra

| Área | Variables | Tablas en D1 | Lee de la copia |
|---|---|---|---|
| `estadisticas` | `STATS_D1_SYNC`, `STATS_D1_READ` | `own_offer_rows`: el título de cada promoción, en cualquier estado | Mi panel → Estadísticas (`/api/dashboard/activity`), lo que contesta `get_account_activity`. Las visitas, solicitudes y empleos ya se copian: **necesita `ACTIVITY_D1_SYNC`, `REQUESTS_D1_SYNC` y `JOBS_D1_SYNC` en `1`** |
| `cotizaciones` | `QUOTES_D1_SYNC`, `QUOTES_D1_READ` | `quote_rows`: las que no están borradas | hechas y recibidas (`/api/quotes` GET), también las de una solicitud y la del asistente |
| `soporte` | `SUPPORT_D1_SYNC`, `SUPPORT_D1_READ` | `support_case_rows`, `support_message_rows` | Mi panel → Soporte: la lista y cada conversación (`/api/support` GET) |

Código: `src/lib/account/copia.ts`. SQL: `supabase/migrations/834_account_copies.sql` (después de la 814, la 822, la 826 y la 828); reversa en `docs/infra/rollback`. D1: `cloudflare/d1/datos/migrations/0022_account.sql`, con cuatro índices nuevos sobre las visitas.

**Escribe:** en Supabase primero, como antes. Las rutas que tocan cotizaciones o casos copian antes de contestar, y las del equipo antes de avisarle a la persona. Lo que cambia por SQL, y las visitas, llegan en la corrida del minuto.

## 2. Qué no se copia

| Dato | Cómo lo recibe la pantalla |
|---|---|
| Cédula del cliente en una cotización | en vivo, solo de las cotizaciones que la tienen |
| Código del enlace público de una cotización | es una llave: en vivo, si la cotización no tiene número o si Pro está encendido y es propia |
| Archivos de soporte, sus rutas y nombres | la copia solo sabe si hay. Una conversación con archivos la contesta Supabase entera |
| Revisión de identidad (casos con documentos o apelación) | la copia solo sabe que existe. Quien tiene una recibe su lista y esa conversación de Supabase |
| Casos escritos sin cuenta | Supabase; pasan a la copia cuando la cuenta de ese correo los recibe |
| Correo del caso, quién lo atiende, notas de origen | ninguna pantalla de la persona los muestra; con la copia tampoco viajan en la respuesta |

**Sí se copian, porque la pantalla los muestra:** nombre, teléfono y correo del cliente en la cotización (salen en el documento), y el texto de los casos.

## 3. Qué sigue en Supabase, y por qué

Crear, contestar, aceptar, retirar o borrar, y lo que se comprueba antes; quién abre un archivo (`lib/files/access.ts`); la página pública de una cotización y el caso abierto desde el correo, que entran con una llave; si una cotización da acceso a una solicitud; los documentos de verificación; Pro; el panel del equipo. Una cuenta **sin casos** se pregunta siempre a Supabase: puede tener uno escrito antes de registrarse.

## 4. Permisos

La copia no tiene RLS: cada consulta lleva a su dueño, que sale de la sesión, y la ficha profesional de la cuenta se lee en vivo. Con la lectura encendida, además, la cuenta se comprueba en vivo; si no se puede, 503.

| Regla | Prueba (`tests/direct-chat/cuenta-d1.test.mjs`) |
|---|---|
| Otra cuenta, el profesional que no participa y quien no tiene sesión no ven ni cambian nada, apagado y encendido | "whoever does not take part…", "another account, a guest's case and nobody…" |
| Cuenta cerrada: 401; falta el segundo factor: 403 | "a closed account…" |
| Lo que no se copia no está en D1 | "files, identity reviews, guests…" |
| Cuenta eliminada: sale de las tres copias | "an account that is deleted…" |
| Las mismas cifras que `get_account_activity`, por persona y periodo | "the figures are the same…" |

Si la copia, o una que necesita, está vieja, incompleta o falla, contesta Supabase. **Con todo apagado sigue como antes:** estas rutas no preguntan si la cuenta está cerrada.

## 5. Encender, en test

1. Los pasos 1 a 4 de `encender-d1-en-test.md`; la base `datos` debe tener la 0022 y Supabase la 834. La 0022 antes de copiar `actividad`: con esa tabla ya llena, crear los índices tarda más.
2. Una por una: su `_SYNC` en `1`, desplegar, esperar `complete = 1`.
3. `node scripts/data-d1/compare.mjs --project=<ref> --areas=estadisticas,cotizaciones,soporte` debe dar `0 differences`.
4. Su `_READ` en `1`, desplegar y revisar (`docs/testing-notes.md`).

## 6. Regresar

- Con despliegue: su `_READ` en `0`.
- De inmediato: `update copy_state set v='apagada' where area='<área>' and k='schema'` en D1; vuelve con `v='1'`.
- Quitar el SQL: las seis variables en `0` y desplegado, la reversa de la 834 **antes** que las demás.

No se mueve ningún dato: Supabase siempre está completo. Si un área no se va a volver a usar, vaciar sus tablas.

## 7. Medido y sin comprobar

Ensayo local (`compare.mjs --bench`: 300 promociones, 972 cotizaciones, 496 casos, 1 716 mensajes): 0 diferencias. Filas leídas en D1: Estadísticas de una cuenta con cientos de publicaciones y 4 200 visitas, 11 694; 100 cotizaciones, 113; una lista de casos, 43; una conversación, 26.

**Cuánto ahorra, contado en el código:** Estadísticas cambia la función más pesada por una lectura corta. Soporte pasa de unas siete consultas por conversación a tres, más la comprobación de la cuenta. Cotizaciones cambia una consulta por la comprobación de la cuenta: alivia lo que se lee, no la cantidad de preguntas.

**Sin comprobar:** la 834 en el Postgres alojado, la D1 real, tiempos y ahorro reales, el tamaño del Worker, navegadores y teléfonos.

## 8. Soporte guardado primero en D1: revisado el 2026-12-25, no se hizo

**No es seguro con el patrón de `escrituras-d1.md`.** Ese patrón repite filas, y sirve cuando una sola persona escribe lo suyo. Un caso lo escriben la persona, el equipo y una tarea programada, y cada escritura produce correos y avisos en Supabase. Solo se hizo el inventario; no hay variable nueva.

### Quién escribe

| Quién | Qué cambia | Qué más produce |
|---|---|---|
| Abrir un caso, `/api/contact` (con cuenta o sin ella; también el asistente) | caso y sus dos primeros mensajes | número de caso (secuencia de la base), correo a la persona, auditoría, aviso al panel (disparador de la 257). Con archivos, el correo al buzón es lo único que los lleva |
| Contestar, confirmar o reabrir, `/api/support` POST | mensaje, y estado y última respuesta del caso | auditoría, aviso al panel; los archivos ya están subidos, y un mensaje es lo que da permiso para abrirlos |
| Contestar desde el correo, sin cuenta, `/api/support/guest/[id]` | lo mismo, si el caso sigue sin cuenta | auditoría, aviso al panel |
| Equipo: contestar, cambiar de estado, cerrar, borrar, `/api/admin/support` | mensaje, estado, quién atiende | correo, aviso y push a la persona |
| Cierre por silencio, `lib/support/cierre-por-silencio.ts` | cierra lo que lleva 7 días sin respuesta de la persona | mensaje, correo, aviso y push |
| Verificación de identidad y apelaciones | casos y mensajes con documentos | deciden el estado de la verificación |
| Aclaración de un servicio sugerido (265) | caso y pregunta, una sola vez por pedido | aviso |
| Al entrar: los casos escritos sin cuenta con ese correo pasan a ella; el correo del caso se pone al día | dueño y correo | — |
| Eliminar la cuenta (166) | borra el contenido y deja el caso sin dueño | — |

Leen Supabase para decidir: el panel y sus contadores, el cierre por silencio, quién abre un archivo (`lib/files/access.ts`), los reportes y la verificación.

### Por qué no

1. **Se cerraría un caso ya contestado.** El cierre por silencio mira en Supabase quién habló de último. Una respuesta que espera en la cola no está ahí: el caso se cerraría, y la persona recibiría un correo y un aviso que no corresponden. Un correo no se recoge.
2. **El equipo no la vería** ni recibiría su aviso, mientras Supabase no conteste: justo cuando la gente escribe a soporte.
3. **Dos partes cambian la misma fila.** La persona reabre y el equipo cierra, y "gana el último en llegar" borra una de las dos cosas. No hay número de revisión que lo detecte.
4. **Los mensajes no llevaban una llave del envío.** Ya la tienen (844, por aplicar: `envio-una-vez.md`, sección 7).
5. **El número de caso** lo da una secuencia de Supabase, y va en el correo que sale enseguida.
6. **Es poco volumen:** aun con todo bien, ahorraría muy poco.

### Qué haría falta antes

- Una llave por envío, creada en el navegador y única en la base, para que repetir no duplique: **hecha**, 844 por aplicar.
- Número de revisión en el caso, y estados que solo avanzan con la revisión que se leyó.
- Que el panel, el cierre por silencio y el permiso de los archivos lean del mismo lugar donde se guarda.
- Colas de correo, avisos y push en Cloudflare (`escrituras-d1.md`, sección 11), con el efecto anotado en la misma transacción que el mensaje.

Con eso, soporte es una conversación entre dos partes: conviene mudarlo **con los mensajes**, no antes.

**2026-12-27:** lo único que no lleva texto ni datos de contacto, el estado de un caso ("sí se resolvió" y "sigue el problema") y el de una cotización, ya se puede guardar primero en D1: `estados-primero-d1.md`, apagado. Todo lo demás de esta sección sigue igual.
