# Empleos y postulaciones de cada persona en Cloudflare D1

Fecha: 2026-12-25. Parte del paso 7 de `salida-de-supabase.md`. **Apagado por defecto** y sin nada aplicado: sin las variables, las pantallas hacen las mismas consultas de antes. Mismo diseño que `solicitudes-d1.md`: Supabase sigue mandando y D1 es una copia para leer. Lo público (el tablero) ya tenía la suya: `tableros-d1.md`.

## 1. Qué entra

| | |
|---|---|
| Área | `empleos`: `job_posts` en cualquier estado y `job_applications`, en la base privada `contratacr-datos(-test)` |
| Variables | `JOBS_D1_SYNC` copia, `JOBS_D1_READ` lee (hacen falta las dos; solo `1` enciende) |
| SQL | `supabase/migrations/828_job_copies.sql` (después de la 809; usa columnas de la 660 y la 775); reversa en `docs/infra/rollback` |
| D1 | `cloudflare/d1/datos/migrations/0017_jobs.sql` |
| Código | `src/lib/jobs/copia.ts` |

**Lee de la copia:** los empleos del profesional con sus postulantes (`GET /api/jobs/posts?mine=1`), la página "Mis empleos" (profesional y cliente) y las postulaciones enviadas (`GET /api/jobs/applications`).

**Escribe:** igual que antes, en Supabase; las rutas que tocan estas dos tablas copian antes de responder. Lo que cambia por SQL llega en la corrida del minuto; también, si el panel cambia el WhatsApp de una cuenta, la hora de edición de sus empleos.

## 2. Qué no se copia

| Dato | Cómo lo recibe la pantalla |
|---|---|
| Currículum, carta, archivos y sus rutas | en vivo, al abrir el documento (`applications/[id]/documento`). La copia solo sabe si hay uno |
| Correo y teléfono del postulante | en vivo, solo en "Mis empleos" de un cliente, y según el estado que dice Supabase en ese momento |
| Carta escrita en las postulaciones antiguas (sin currículum) | en vivo, con la sesión; las nuevas no la tienen y no se pregunta |
| Nombre del postulante y de quien publica | en vivo |
| WhatsApp de un empleo | en vivo, para su dueño |
| Quién aprobó un empleo; teléfono, correo y enlaces guardados con una postulación | ninguna lista los usa |

**Sí se copian,** porque la lista los muestra: las respuestas a las preguntas del empleo y la nota corta. Son texto libre de quien se postula.

## 3. Qué sigue en Supabase, y por qué

| | Motivo |
|---|---|
| Postularse (con `JOBS_D1_WRITE`, sección 11), retirarse, cambiar el estado, publicar, editar, eliminar, y lo que se comprueba antes | un dato atrasado permitiría o negaría algo por error |
| `/empleos/[id]/editar` | llena un formulario: con datos atrasados se guardaría lo viejo encima de lo nuevo |
| `/empleos/[id]/postular` y `candidato-server.ts` ("ya se postuló") | deciden si se ofrece el formulario |
| Aviso de cierre a los postulantes | decide a quién se avisa |
| Borradores (`job_application_drafts`) | se escriben seguido y los lee solo su dueño |
| Panel del equipo, contador de postulaciones de una ficha con sesión, `get_account_activity` | otras tablas unidas o funciones SQL |

## 4. Cuándo contesta la copia

Las reglas de siempre: completa, de la misma base, con 10 minutos o menos y sin una escritura propia que no se pudo copiar. Si no, o si falla, se hace la consulta de antes, con la sesión y sus permisos. Los empleos y sus postulantes salen en una sola lectura, del mismo momento.

## 5. Permisos

La copia no tiene RLS: cada consulta lleva a su dueño, que sale de la sesión y se resuelve en Supabase. Con la lectura encendida, además, la cuenta se comprueba en vivo; si no se puede comprobar, no se contesta.

| Regla | Prueba (`tests/direct-chat/empleos-d1.test.mjs`) |
|---|---|
| Otro empleador, otro postulante, otra persona, la cuenta suspendida o alguien sin sesión no ven lo ajeno ni lo cambian, tampoco los documentos | "another account sees nothing…" (apagado y encendido; apagado, con las políticas reales) |
| Un bloqueo no da ni quita listas | "a block gives nobody…" |
| Cuenta cerrada, sin segundo factor o sin poder comprobarla: nada | "on: a closed account…" |
| Todas las personas ven lo mismo que sin la copia | "on: every person sees the same…" |
| Lo que decide una escritura o entrega un contacto sale de Supabase | "what decides a write…" |

Igual que hoy: el empleador sigue viendo las postulaciones de alguien a quien bloqueó, y la cuenta suspendida conserva sus listas.

## 6. Cuenta eliminada

Los empleos y postulaciones se borran en Supabase en cascada, los triggers lo anotan y la eliminación copia antes de terminar. Prueba: "an account that is deleted…". **Con el área apagada no se copia nada:** si no se va a volver a usar, vaciar las dos tablas en `contratacr-datos`.

## 7. Encender, en test

1. Los pasos 1 a 4 de `encender-d1-en-test.md`; la base `datos` debe tener la 0017 y Supabase la 828.
2. `JOBS_D1_SYNC=1` en el ambiente de GitHub y desplegar. Esperar `complete = 1` del área `empleos`.
3. `node scripts/data-d1/compare.mjs --project=<ref> --areas=empleos` debe dar `0 differences`.
4. `JOBS_D1_READ=1`, desplegar y revisar (`docs/testing-notes.md`).

## 8. Regresar

- Con despliegue: `JOBS_D1_READ=0`.
- De inmediato: `update copy_state set v='apagada' where area='empleos' and k='schema'` en D1; vuelve con `v='1'`.
- Quitar el SQL: las dos variables en `0` y desplegado, la reversa de la 828 **antes** que la de la 809.

## 9. Consumo, en la base local

680 empleos y 380 postulaciones inventadas: primera carga en 18 llamadas y 2,56 MB; un minuto sin cambios no agrega preguntas (una sola para las veintiuna áreas). Filas leídas en D1: 735 para un empleador con unos 300 empleos y 60 postulaciones, 161 las enviadas por una persona. En Supabase quedan, por lista, la comprobación de la cuenta, los nombres y los números.

## 10. Sin comprobar

La 828 en el Postgres alojado, la D1 real, el tamaño y tiempo de la primera copia, el tamaño del Worker compilado, navegadores y teléfonos.

## 11. Postularse, primero en D1

Fecha: 2026-12-26. **Apagado** (`JOBS_D1_WRITE`) y nada aplicado. SQL 858, D1 0043. Usa la cola de `escrituras-d1.md`, igual que las propuestas (`solicitudes-d1.md`, sección 12).

Consultas a Supabase, contadas al correr la ruta real, con currículum y carta de ContrataCR y sin la sesión: **de 13 a 10** (de 12 a 9 sin carta). Quedan: el estado de la cuenta, quién publicó el empleo, los dos documentos, el envío, y cuatro o cinco de la conversación. Publicar, cerrar, contestar y retirarse siguen por el camino de hoy.

### El currículum y la carta

- **Nunca entran en D1,** ni en la copia ni en la cola. `application_tells` solo los **nombra**: el número del documento o la ruta del archivo, y el título que la persona le puso. Ninguna ruta lee esa tabla para una pantalla, y la fila se va al terminar.
- Supabase toma el contenido por su cuenta al recibir la postulación (858), solo de los documentos de esa misma persona o de su carpeta de esa postulación. Lo demás se rechaza.
- Los abren las mismas dos personas de siempre, con la regla de la base.
- Mientras una postulación va en camino, el documento que nombra no se cambia ni se elimina: antes se espera a que llegue. Así queda como estaba al postularse.

### Quién manda

| Regla | Cómo |
|---|---|
| D1 acepta solo lo claro | Copia completa y reciente, empleo publicado y en plazo, las mismas preguntas que se contestaron, sin otra postulación y, con `sanciones-d1.md`, sin sanciones. Si no, decide Supabase con la respuesta de siempre |
| Restricciones de la cuenta (261) | La ruta lo mira antes de recibir la postulación, con cualquier interruptor, y Supabase otra vez al guardar (858 y 859). Retirarse se puede siempre |
| Supabase vuelve a decidir | Con el empleo tomado. Lo rechazado sale de D1 y se borran sus archivos |
| Quien se postula espera a Supabase | Si no contesta, queda guardado y llega solo. El plazo se mide con la hora en que se postuló |
| Quien publica se entera cuando Supabase la tiene | Antes no aparece en su lista, ni hay tarjeta, aviso o correo |
| Lo que falta contar | Queda en `application_tells`. Lo termina la misma llamada o la tarea del minuto, una vez; una tarjeta que nunca se acepta se deja de intentar a las seis horas, más o menos |
| Los avisos | Nacen al llegar a Supabase, por el disparador o por el sitio (`avisos-del-sitio.md`), nunca por los dos |
| La cola es por empleo | Editar, cerrar o eliminar el empleo, y contestar o retirar, esperan lo que va en camino. Si no llega, no cambia nada y se pide intentar de nuevo |

### Si algo falla

| Caso | Qué pasa |
|---|---|
| Supabase deja de contestar al enviar | Queda en D1 y llega solo |
| Supabase ya estaba caído | No se puede postular: el currículum se lee ahí. Igual que hoy |
| D1 no confirma | 503. No se escribe en otra parte ni se borran los archivos subidos, porque puede haber quedado guardada |
| Doble toque o reintento | Una postulación, una tarjeta, un aviso a cada quien |
| El equipo oculta o cierra el empleo con una en camino | Se rechaza, aunque a la persona se le haya dicho que se envió. Solo pasa con Supabase sin contestar |
| Cuenta eliminada | Sus postulaciones, y las que recibió, salen de D1 y de la cola; lo que nombraba los documentos, en el minuto siguiente, aunque ya se hubiera intentado varias veces |

### Encender, en test

1. Antes: `JOBS_D1_SYNC=1` y `JOBS_D1_READ=1`, comparada; la 837 y la 843; un secreto de tareas en el Worker. Conviene `sanciones-d1.md`.
2. Desplegar este código, con la variable sin poner.
3. Supabase: `858_applications_from_d1.sql` y `859_same_rule_for_answers.sql` (necesita la 855). D1 `datos`: `0043_applications_first.sql`.
4. `JOBS_D1_WRITE=1` y desplegar. La tarea del minuto pone `leads` en `1` (`select v from copy_state where area='empleos' and k='leads'`). No se cambia a mano.
5. Postularse con dos cuentas (`docs/testing-notes.md`) y comparar: `0 differences`.

### Regresar

- **Al momento, sin desplegar:** `update copy_state set v='apagada' where area='empleos' and k='schema'` en D1. Lo que esperaba sigue llegando.
- **Con despliegue:** `JOBS_D1_WRITE=0` (no quitarla). Dejar `JOBS_D1_SYNC=1` hasta que `select count(*) from pending_writes where area='empleos'` y `select count(*) from application_tells` den 0.
- **Quitar el SQL:** después, la reversa de la 859 y la de la 858, antes que la de la 837 y la 828.

### Pruebas y lo no comprobado

`node --test tests/direct-chat/postular-primero-d1.test.mjs`: 15, con las rutas y el SQL reales; el chat y los archivos son simulados. Sin comprobar: Supabase alojado, D1 remota, R2, dos conexiones de verdad a la vez, y teléfonos.
