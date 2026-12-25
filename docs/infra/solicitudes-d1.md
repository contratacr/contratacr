# Solicitudes y propuestas en Cloudflare D1

Fecha: 2026-12-25. Parte del paso 7 de `salida-de-supabase.md`. **Apagado por defecto** y sin nada aplicado: sin las variables, las pantallas hacen las mismas consultas de antes. Mismo diseño que `areas-d1.md`: Supabase sigue mandando y D1 es una copia para leer. Lo público (el tablero) ya tenía la suya: `tableros-d1.md`.

## 1. Qué entra

| | |
|---|---|
| Área | `solicitudes`: `projects` y `proposals`, también las guiadas y las enviadas a un profesional, en la base privada `contratacr-datos(-test)` |
| Variables | `REQUESTS_D1_SYNC` copia, `REQUESTS_D1_READ` lee (hacen falta las dos; solo `1` enciende) |
| SQL | `docs/infra/por-aplicar/826_request_copies.sql` (después de la 809); reversa en `docs/infra/rollback` |
| D1 | `cloudflare/d1/datos/migrations/0016_requests.sql` |
| Código | `src/lib/projects/copia.ts` |

**Lee de la copia:** Mis solicitudes (`GET /api/projects?role=client`), solicitudes recibidas del profesional (`/api/projects/recibidas`), la página `/solicitudes/[id]` con sus propuestas (dueño) o la propia (profesional), los contactos del cliente (`/api/client/connections`) y la actividad de Mi panel (`/api/dashboard/activity`). También el asistente cuando consulta esas mismas listas.

**Escribe:** igual que antes, en Supabase; toda ruta que toca estas dos tablas copia antes de responder. Lo que cambia por SQL llega en la corrida del minuto.

## 2. Qué no se copia

Teléfono y correo guardados con la solicitud, datos de la persona beneficiaria, presupuesto y plazo, estado de identidad del cliente, origen de la solicitud, motivo de retiro, y nombre y correo guardados del profesional. De las fotos solo va la dirección que ya estaba en la fila. La lista de columnas está en la 826, en `tables.ts` y en la 0016; una prueba exige que sean iguales.

Con la copia, `role=client` contesta solo las columnas copiadas; la pantalla que la usa no lee ninguna de las otras.

En las recibidas, el nombre del cantón sale de la lista del sitio (la misma de "Mis solicitudes"), no de la tabla `cantones`. En las migraciones, dos cantones tienen allí su nombre anterior (hoy Sarchí y Quepos) y dos tienen otro código (Turrubares y Parrita): con la copia, una solicitud guardada con uno de esos dos códigos mostraría solo la provincia. Revisar en test antes de leer.

## 3. Qué sigue en Supabase, y por qué

| | Motivo |
|---|---|
| Toda escritura y lo que se decide antes (dueño, estado, propuesta existente, cierre por inactividad) | un dato atrasado permitiría o negaría algo por error |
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

## 11. Siguiente tramo: empleos (no empezado)

Lo público ya está en `tableros`. Falta lo privado:

| | Dónde se lee |
|---|---|
| Postulaciones enviadas y recibidas (`job_applications`) | `api/jobs/applications/route.ts`, `applications/[id]/documento`, `empleos/mis-empleos`, `empleos/[id]/postular`, `lib/jobs/aviso-de-cierre.ts`, `lib/jobs/candidato-server.ts` |
| Mis empleos publicados (`job_posts`) | `lib/marketplace/own-publications-server.ts`, `lib/jobs/empleador-server.ts`, `empleos/[id]/editar` |
| Borradores (`job_application_drafts`) | se escriben seguido y los lee solo su dueño: conviene dejarlos en Supabase |

Escriben `api/jobs/posts`, `api/jobs/applications`, el panel y "convertir en empleo". El currículum y los datos de contacto de quien se postula no deben entrar en la copia más allá de lo que muestra la lista; el documento se sigue leyendo en vivo.
