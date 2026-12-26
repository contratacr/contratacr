# Solicitudes y propuestas en Cloudflare D1

Fecha: 2026-12-25. Parte del paso 7 de `salida-de-supabase.md`. **Apagado por defecto** y sin nada aplicado: sin las variables, las pantallas hacen las mismas consultas de antes. Mismo diseño que `areas-d1.md`: Supabase sigue mandando y D1 es una copia para leer; la excepción, también apagada, es la sección 12. Lo público (el tablero) ya tenía la suya: `tableros-d1.md`.

## 1. Qué entra

| | |
|---|---|
| Área | `solicitudes`: `projects` y `proposals`, también las guiadas y las enviadas a un profesional, en la base privada `contratacr-datos(-test)` |
| Variables | `REQUESTS_D1_SYNC` copia, `REQUESTS_D1_READ` lee (hacen falta las dos; solo `1` enciende) |
| SQL | `supabase/migrations/826_request_copies.sql` (después de la 809); reversa en `docs/infra/rollback` |
| D1 | `cloudflare/d1/datos/migrations/0016_requests.sql` |
| Código | `src/lib/projects/copia.ts` |

**Lee de la copia:** Mis solicitudes (`GET /api/projects?role=client`), solicitudes recibidas del profesional (`/api/projects/recibidas`), la página `/solicitudes/[id]` con sus propuestas (dueño) o la propia (profesional), los contactos del cliente (`/api/client/connections`) y la actividad de Mi panel (`/api/dashboard/activity`). También el asistente cuando consulta esas mismas listas.

**Escribe:** igual que antes, en Supabase (con `REQUESTS_D1_WRITE`, enviar y elegir propuestas van primero a D1: sección 12); toda ruta que toca estas dos tablas copia antes de responder. Lo que cambia por SQL llega en la corrida del minuto.

## 2. Qué no se copia

Teléfono y correo guardados con la solicitud, datos de la persona beneficiaria, presupuesto y plazo, estado de identidad del cliente, origen de la solicitud, motivo de retiro, y nombre y correo guardados del profesional. De las fotos solo va la dirección que ya estaba en la fila. La lista de columnas está en la 826, en `tables.ts` y en la 0016; una prueba exige que sean iguales.

Con la copia, `role=client` contesta solo las columnas copiadas; la pantalla que la usa no lee ninguna de las otras.

En las recibidas, el nombre del cantón sale de la lista del sitio (la misma de "Mis solicitudes"), no de la tabla `cantones`. En las migraciones, dos cantones tienen allí su nombre anterior (hoy Sarchí y Quepos) y dos tienen otro código (Turrubares y Parrita): con la copia, una solicitud guardada con uno de esos dos códigos mostraría solo la provincia. Revisar en test antes de leer.

## 3. Qué sigue en Supabase, y por qué

| | Motivo |
|---|---|
| Toda escritura y lo que se decide antes (dueño, estado, propuesta existente, cierre por inactividad), menos lo de la sección 12 | un dato atrasado permitiría o negaría algo por error |
| `GET /api/projects` sin `role=client` (lista para profesionales) | usa presupuesto y plazo, que no se copian |
| Teléfonos (`contact/project-lead`, `contact/whatsapp-link`) | dato de contacto |
| Título y estado dentro de un chat | van con la escritura del chat |
| Panel del equipo, correos del ciclo de vida, `get_account_activity` | otras tablas unidas o funciones SQL |
| Nombre, foto y suspensión del profesional; bloqueos | se leen en vivo |

## 4. Cuándo contesta la copia

Las reglas de siempre: completa, de la misma base, con 10 minutos o menos y sin una escritura propia que no se pudo copiar. Si no, o si falla, contesta Supabase. Además, una solicitud que no está en la copia se busca en Supabase antes de decir que no existe.

## 5. Permisos

La copia no tiene RLS: cada consulta lleva a la persona. Con la lectura encendida, además, la cuenta se comprueba en vivo; si no se puede comprobar, no se contesta.

| Regla | Prueba (`tests/direct-chat/solicitudes-d1.test.mjs`) |
|---|---|
| Otro cliente, un profesional que no participa o alguien sin sesión no ven lo ajeno ni lo cambian; el suspendido solo ve lo suyo y no puede enviar | "another account sees nothing…" (apagado y encendido) |
| Quien bloqueó no abre la solicitud del otro | "whoever blocked a client…" |
| Cuenta cerrada o sin segundo factor no lee | "on: a closed account…" |
| Todas las personas ven lo mismo que sin la copia | "on: every person sees the same…" |

Igual que hoy: la lista de recibidas no oculta las de un cliente bloqueado (la página sí), y el profesional suspendido conserva las suyas.

## 6. Cuenta eliminada

Las solicitudes y propuestas se borran en Supabase en cascada, los triggers lo anotan y la eliminación copia antes de terminar. **Con el área apagada no se copia nada:** si no se va a volver a usar, vaciar las dos tablas en `contratacr-datos`.

## 7. Encender, en test

1. Los pasos 1 a 4 de `encender-d1-en-test.md`; la base `datos` debe tener la 0016 y Supabase la 826.
2. `REQUESTS_D1_SYNC=1` en el ambiente de GitHub y desplegar. Esperar `complete = 1` del área `solicitudes`.
3. `node scripts/data-d1/compare.mjs --project=<ref> --areas=solicitudes` debe dar `0 differences`.
4. `REQUESTS_D1_READ=1`, desplegar y revisar (`docs/testing-notes.md`).

## 8. Regresar

- Con despliegue: `REQUESTS_D1_READ=0`.
- De inmediato: `update copy_state set v='apagada' where area='solicitudes' and k='schema'` en D1; vuelve con `v='1'`.
- Quitar el SQL: las dos variables en `0` y desplegado, la reversa de la 826 **antes** que la de la 809.

## 9. Consumo, en la base local

668 solicitudes y 380 propuestas inventadas: primera carga en 18 llamadas y 1,77 MB; un minuto sin cambios no agrega preguntas (una sola para las veinte áreas). Filas leídas en D1: 302 para un cliente con 300 solicitudes, 25 las recibidas, 14 una solicitud, 34 sus propuestas.

## 10. Sin comprobar

La 826 en el Postgres alojado, la D1 real, el tamaño y tiempo de la primera copia, navegadores y teléfonos.

## 11. Empleos

Los empleos y postulaciones de cada persona tienen su propia área: `empleos-d1.md`.

## 12. Enviar una propuesta y elegirla, primero en D1

Fecha: 2026-12-26. **Apagado** (`REQUESTS_D1_WRITE`) y nada aplicado. Usa la cola de `escrituras-d1.md`.

### Qué cambia

Consultas a Supabase, contadas al correr las rutas reales. Sin la sesión.

| Acción | Hoy | Encendido | Lo que queda |
|---|---|---|---|
| Enviar o corregir una propuesta | 7 | **3** | la ficha del profesional, si tiene una restricción (las dos al momento) y el envío a Supabase |
| Elegirla | 8 | **3** | el envío, traer de vuelta las propuestas y a quién avisar |

Aparte, igual en los dos casos: la tarjeta en Mensajes o abrir la conversación, y una más al elegir con el tablero copiado (`tableros`).

Cancelar, archivar y corregir la solicitud, con la misma variable: `publicaciones-primero-d1.md`, secciones 7 y 8. Siguen por el camino de hoy: publicar, reabrir y eliminar la solicitud, y retirar o rechazar. **Postularse a un empleo no está:** `publicaciones-primero-d1.md`, sección 6.

### Quién manda

| Regla | Cómo |
|---|---|
| Una sola base a la vez | D1 decide solo con la copia completa, de 10 minutos o menos y sin nada pendiente de esa solicitud al elegir. Si no, decide Supabase |
| Supabase vuelve a decidir | `apply_proposals` y `apply_projects` (855) revisan todo otra vez, con la solicitud tomada. Lo que ya no se puede se rechaza y sale de D1; la persona recibe la respuesta de siempre |
| Quien envía o elige espera a Supabase | Si no contesta, queda guardado en D1 y llega solo |
| Los demás se enteran solo cuando Supabase lo tiene | Lo que falta contar queda en `proposal_tells`, en la misma transacción. Lo cuenta la misma llamada o la tarea de cada minuto, una vez |
| La cola es por solicitud, no por persona | Elegir, cancelar, reabrir o eliminar espera antes las propuestas que estén en camino. Si no llegan: 503 y no cambia nada |
| Restricciones y sanciones (261) | La ruta lo mira antes de enviar o corregir, con cualquier interruptor, y Supabase otra vez al guardar (859). Lo que rechazan tampoco se elige. Con `sanciones-d1.md` encendido, además, D1 no acepta nada de una cuenta o solicitud con una sanción |

`apply_projects` solo acepta una elección y, desde la 900, que su cliente la cierre, la archive o la corrija (901). Ningún otro cambio de una solicitud entra por ahí, aunque D1 lo diga.

### Si algo falla

| Caso | Qué pasa |
|---|---|
| Supabase caído | La propuesta o la elección queda en D1. Al elegir no se abre todavía la conversación ni sale el WhatsApp; los avisos salen al llegar |
| D1 caída | 503 y no se guarda en ninguna parte: no se sabe si algo quedó esperando |
| Doble toque o reintento | Una propuesta, una elección, un aviso a cada quien |
| Dos elecciones a la vez | Gana una; la otra recibe la respuesta de hoy |
| Cuenta eliminada | Sus propuestas y solicitudes salen de D1 y de la cola antes, y no vuelven |

### Encender, en test

1. Antes: `REQUESTS_D1_SYNC=1`, comparada; la 837 y la 843 aplicadas; y un secreto de tareas (`PUSH_WORKER_SECRET` o `CRON_SECRET`) en el Worker.
2. Desplegar este código, con la variable sin poner.
3. Supabase: `855_requests_from_d1.sql` y `859_same_rule_for_answers.sql`. D1 `datos`: `0041_requests_first.sql`. Todavía decide Supabase.
4. `REQUESTS_D1_WRITE=1` y desplegar. En uno o dos minutos la tarea del minuto pone `leads` en `1` (`select v from copy_state where area='solicitudes' and k='leads'`), si la copia está completa y al día. No se cambia a mano.
5. Enviar, corregir y elegir con dos cuentas (`docs/testing-notes.md`), y comparar: `0 differences`.

### Regresar

- **Al momento, sin desplegar:** `update copy_state set v='apagada' where area='solicitudes' and k='schema'` en D1. Decide y contesta Supabase, y lo que esperaba sigue llegando. Vuelve con `v='1'`.
- **Con despliegue:** `REQUESTS_D1_WRITE=0`; `leads` vuelve a `0` cuando no queda nada en espera. Dejar `REQUESTS_D1_SYNC=1` y `REQUESTS_D1_READ` como estaban hasta que `select count(*) from pending_writes where area='solicitudes'` y `select count(*) from proposal_tells` den 0.
- **Quitar el SQL:** después de eso, la reversa de la 859 y la de la 855, antes que la de la 837.

### Pruebas

`node --test tests/direct-chat/propuestas-primero-d1.test.mjs`: 30, con las rutas y el SQL reales. Apagado, copiando y encendido dan las mismas respuestas, filas, avisos, correos y auditoría. Otra cuenta no lee, no elige y no cambia, tampoco mientras espera.

**Sin comprobar:** la 855 y la 859 en el Postgres alojado, la D1 real y sus tiempos, navegadores y teléfonos.
