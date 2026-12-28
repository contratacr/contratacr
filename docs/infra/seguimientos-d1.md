# Contactos por confirmar, en Cloudflare D1

Fecha: 2026-12-25. Es el cuarto de `lo-que-queda-en-supabase.md`. **Apagado por defecto** y sin nada aplicado: sin las variables, todo se consulta como antes. Mismo diseño que `areas-d1.md`: Supabase sigue mandando y D1 es una copia para leer. La sección 6 trae el paso siguiente: que un contacto nuevo se guarde primero en D1.

## 1. Qué entra

| | |
|---|---|
| Área | `seguimientos`: a quién contactó cada persona y si se le pregunta cómo le fue (`contact_followup_rows`), en la base privada `contratacr-datos(-test)` |
| Variables | `FOLLOWUPS_D1_SYNC` copia, `FOLLOWUPS_D1_READ` lee (hacen falta las dos; solo `1` enciende) |
| SQL | `supabase/migrations/832_contact_followup_copies.sql` (después de la 814); reversa en `docs/infra/rollback` |
| D1 | `cloudflare/d1/datos/migrations/0020_followups.sql` |
| Lee de la copia | la pregunta "¿Llegó a contratarlo?" (`/api/contact/follow-up` GET, a lo sumo cada minuto por navegador) y los contactos de Mis contactos (`/api/client/connections`), en `src/lib/contact/seguimientos-copia.ts` |
| Escribe | en Supabase primero, como antes (con `FOLLOWUPS_D1_WRITE`, sección 6). Contestar la pregunta y dejar una reseña copian antes de contestar; un contacto nuevo se copia después, para no atrasar WhatsApp: su pregunta sale en tres días |

**No se copia:** ningún teléfono (la tabla no tiene), cuándo contestó, ni el nombre y el servicio de una pregunta ya cerrada. La huella del navegador solo va mientras el contacto no tiene cuenta.

**Sigue en Supabase, a propósito:** todo lo que decide una escritura o un envío: a quién pertenece la pregunta que se contesta, la reseña sin cuenta, las reglas de quien no responde (`no-response-server.ts`), el resumen semanal, los correos y los reportes del equipo.

**Una escritura menos:** al entrar, los contactos de ese navegador pasan a la cuenta. Antes se intentaba en cada pregunta; con la copia, solo si hay algo que pasar.

## 2. Permisos

La copia no tiene RLS. Con la lectura encendida se comprueba en vivo, antes de contestar:

| Regla | Prueba (`tests/direct-chat/seguimientos-d1.test.mjs`) |
|---|---|
| Cada cuenta ve y contesta solo lo suyo | "another account…" (apagado y encendido) |
| Un visitante, solo lo de su cookie y mientras no tenga cuenta | "another account…", "what a visitor contacted…" |
| Una cuenta cerrada no lee ni contesta; falta el segundo factor, tampoco lee | "a closed account…" |
| Cuenta eliminada: sus contactos, y los de otros con ella, salen de la copia | "an account that is deleted…" |

Si la copia está vieja, incompleta, lenta o falla, contesta Supabase con los mismos filtros. Si no se puede comprobar la cuenta, la ruta contesta 503 y esa visita no pregunta.

**Con todo apagado sigue como antes:** estas rutas no preguntan si la cuenta está cerrada.

## 3. Encender, en test

1. Los pasos 1 a 4 de `encender-d1-en-test.md`; la base `datos` debe tener la 0020 y Supabase la 832.
2. `FOLLOWUPS_D1_SYNC=1` en el ambiente de GitHub, desplegar. Esperar `complete = 1` del área `seguimientos`.
3. `node scripts/data-d1/compare.mjs --project=<ref> --areas=seguimientos` debe dar `0 differences`.
4. `FOLLOWUPS_D1_READ=1`, desplegar, revisar (`docs/testing-notes.md`).

## 4. Regresar

- Con despliegue: `FOLLOWUPS_D1_READ=0`.
- De inmediato: `update copy_state set v='apagada' where area='seguimientos' and k='schema'` en D1; vuelve con `v='1'`.
- Quitar el SQL: las dos variables en `0` y desplegado, la reversa de la 832 **antes** que la de la 814.

No se mueve ningún dato: Supabase siempre está completo.

## 5. Medido y sin comprobar

Ensayo local (`compare.mjs --bench`, 1 160 contactos): 0 diferencias. La pregunta de una cuenta lee 46 filas de D1, la de un visitante 31 y Mis contactos 40.

**Sin comprobar:** la 832 y la 837 en el Postgres alojado, la D1 real, el tiempo de la primera copia, cuántas consultas ahorra de verdad, navegadores y teléfonos.

## 6. Guardar primero en D1: solo el contacto nuevo

`FOLLOWUPS_D1_WRITE=1` (apagada por defecto; exige `_SYNC` y `_READ`). El mecanismo es el de `escrituras-d1.md`; el código, `src/lib/contact/seguimientos-escritura.ts`; el SQL, la 837; la migración de D1, la `0025`.

**Contestar la pregunta no pasa a D1 primero, a propósito.** La cola repite filas, no efectos, y contestar tiene efectos en Supabase: la regla de quien no responde (cuenta, pausa y un correo por periodo), la reseña que nombra al contacto y el correo que la pide. Si la respuesta esperara en la cola, el efecto se perdería o saldría después de contestada. Para mudarla hacen falta antes `reviews`, `professional_response_state` y esos correos.

### Quién la escribe y la lee

| Quién | Qué hace | Con la variable |
|---|---|---|
| `/api/contact/whatsapp-link` y `/api/contact/follow-up/record` (botones de contacto, y el asistente al pedir una cotización; la app móvil abre el mismo sitio) | un contacto nuevo, o el mismo de los últimos 7 días: su pregunta vuelve a salir en 3 días | **D1 primero** |
| `/api/contact/follow-up` PATCH | contesta; "Aún no" además corre las otras pendientes; "No me respondió" activa la regla y el correo | Supabase, después de enviar lo pendiente de esa persona |
| `/api/contact/follow-up` GET | lo que contactó el navegador pasa a la cuenta | igual |
| `/api/reviews` POST | revisa de quién es, crea la reseña (llave foránea al contacto) y lo marca | igual |
| Regla de quien no responde, correo que pide la reseña (7 a 30 días), resumen semanal, invitación diaria, reporte del panel | leen Supabase | igual; un contacto llega un momento después |
| Eliminar la cuenta (166, 168 y cascadas) | borra los suyos y los de su perfil | `olvidarContactos` los quita también de D1 y de la cola, antes y después |
| Limpieza (172) | borra cerrados de más de 180 días | Supabase, y la copia lo trae |
| Copia de producción a test, pruebas e2e | directo en Supabase | apagar la variable antes de recargar test |
| Navegador directo, auditoría, disparadores con efectos | nada: RLS sin permisos, y los únicos disparadores son los de la copia | — |

### Qué regla pone la base y dónde queda

| Regla | Hoy | Con D1 primero |
|---|---|---|
| De quién es | la ruta: sesión, o huella de la cookie | igual, nunca del pedido |
| Cuenta cerrada, eliminada o sin segundo factor | esta ruta no lo revisaba | 401 o 403 en vivo. El enlace de WhatsApp se entrega igual, sin dejar contacto |
| El profesional y la cuenta existen | llave foránea | la ruta lo pregunta; si desaparece después, Supabase lo rechaza y sale de D1 |
| Un contacto por profesional, servicio y medio en 7 días | buscar y después insertar: dos toques a la vez podían dejar dos | una sola transacción de D1: queda uno |
| Estados válidos | `check` | la 837 solo escribe `contacted`, solo sobre uno abierto. Nunca reabre uno contestado, cambia su dueño ni borra |
| Texto que la base no acepta | error | se manda a Supabase, que da su mismo error |

**El enlace de WhatsApp y una cuenta cerrada.** El número de un profesional se entrega con la misma regla que a una visita sin cuenta: por eso responde 200, también con todo apagado. El número de un cliente no: solo lo recibe el profesional que el cliente eligió y con la cuenta abierta; cerrada, 403.

**Los recordatorios** salen de la fila, no de la cola. El contacto repetido usa la misma fila, y un envío repetido no cambia nada: la pregunta no se duplica. Si Supabase no responde, el contacto espera en la cola y sale después: no se pierde. El correo mira contactos de 7 días o más.

**D1 decide solo con la copia completa y de menos de 10 minutos**, porque Supabase también escribe aquí (`shared` en `tables.ts`). Si no, se envía lo pendiente y guarda Supabase, como siempre.

### Encender y regresar

1. Las lecturas del área encendidas y `compare.mjs --areas=seguimientos` en `0 differences`.
2. Desplegar este código, apagado. Después la `0025` en D1 (necesita la `0024`) y la 837 en Supabase (necesita la 832).
3. `FOLLOWUPS_D1_WRITE=1` y desplegar. En uno o dos minutos `leads` del área es `1`.

Con D1 caída no se guarda un contacto nuevo ni la respuesta a uno (503): un contacto anterior en la cola cambiaría después la fecha de la pregunta. El enlace de WhatsApp y las reseñas no esperan a D1.

Regresar: `FOLLOWUPS_D1_WRITE=0` (en `0`, sin borrarla hasta que la cola esté vacía) y desplegar, con `_SYNC` y `_READ` en `1` hasta que la cola del área esté vacía. De inmediato, `schema='apagada'` como en la sección 4; lo pendiente se envía igual. La reversa de la 837, solo con la cola vacía, después de la reversa de la 838 y antes que la de la 832.

**Costo por contacto, contado en las pruebas:** hoy, con la copia encendida, 4 llamadas a Supabase (3 antes de contestar); con D1 primero, 3 (2 antes de contestar). No se midieron tiempos ni filas de D1.
