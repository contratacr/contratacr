# Empleos y postulaciones de cada persona en Cloudflare D1

Fecha: 2026-12-25. Parte del paso 7 de `salida-de-supabase.md`. **Apagado por defecto** y sin nada aplicado: sin las variables, las pantallas hacen las mismas consultas de antes. Mismo diseño que `solicitudes-d1.md`: Supabase sigue mandando y D1 es una copia para leer. Lo público (el tablero) ya tenía la suya: `tableros-d1.md`.

## 1. Qué entra

| | |
|---|---|
| Área | `empleos`: `job_posts` en cualquier estado y `job_applications`, en la base privada `contratacr-datos(-test)` |
| Variables | `JOBS_D1_SYNC` copia, `JOBS_D1_READ` lee (hacen falta las dos; solo `1` enciende) |
| SQL | `docs/infra/por-aplicar/828_job_copies.sql` (después de la 809; usa columnas de la 660 y la 775); reversa en `docs/infra/rollback` |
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
| Postularse, retirarse, cambiar el estado, publicar, editar, eliminar, y lo que se comprueba antes | un dato atrasado permitiría o negaría algo por error |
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
