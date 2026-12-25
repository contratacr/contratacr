# Estadísticas, cotizaciones y soporte de cada cuenta, en Cloudflare D1

Fecha: 2026-12-25. Es el décimo de `lo-que-queda-en-supabase.md`. **Apagado por defecto** y sin nada aplicado: sin las variables, todo se consulta como antes. Mismo diseño que `areas-d1.md`: Supabase sigue mandando y D1 es una copia para leer, en la base privada `contratacr-datos(-test)`.

## 1. Qué entra

| Área | Variables | Tablas en D1 | Lee de la copia |
|---|---|---|---|
| `estadisticas` | `STATS_D1_SYNC`, `STATS_D1_READ` | `own_offer_rows`: el título de cada promoción, en cualquier estado | Mi panel → Estadísticas (`/api/dashboard/activity`), lo que contesta `get_account_activity`. Las visitas, solicitudes y empleos ya se copian: **necesita `ACTIVITY_D1_SYNC`, `REQUESTS_D1_SYNC` y `JOBS_D1_SYNC` en `1`** |
| `cotizaciones` | `QUOTES_D1_SYNC`, `QUOTES_D1_READ` | `quote_rows`: las que no están borradas | hechas y recibidas (`/api/quotes` GET), también las de una solicitud y la del asistente |
| `soporte` | `SUPPORT_D1_SYNC`, `SUPPORT_D1_READ` | `support_case_rows`, `support_message_rows` | Mi panel → Soporte: la lista y cada conversación (`/api/support` GET) |

Código: `src/lib/account/copia.ts`. SQL: `docs/infra/por-aplicar/834_account_copies.sql` (después de la 814, la 822, la 826 y la 828); reversa en `docs/infra/rollback`. D1: `cloudflare/d1/datos/migrations/0022_account.sql`, con cuatro índices nuevos sobre las visitas.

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
