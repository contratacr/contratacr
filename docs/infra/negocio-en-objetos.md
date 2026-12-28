# Administrar mi negocio en objetos de Cloudflare

Fecha: 2026-12-28. **Apagado y sin conectar:** ninguna ruta lo llama, ningún flujo lo despliega y no hay nada creado en Cloudflare.

## 1. Qué es

Un Durable Object con SQLite por negocio, en un Worker propio (`cloudflare-worker-negocio.js`, `wrangler.negocio.jsonc`) sin dirección pública: solo lo alcanza el enlace `NEGOCIO`. El código está en `src/lib/pro/core/`.

| Archivo | Qué hace |
|---|---|
| `core.ts` | La única entrada de una persona, `ask`: quién es, qué puede, si ya se hizo, hacerlo |
| `permissions.ts` | La matriz de roles, igual a `pro_team_route_authorize` |
| `commands.ts` | La lista de comandos. Cada uno dice con qué ruta de hoy se juzga; sin eso no compila |
| `team.ts`, `clients.ts` | Equipo y permisos; clientes |
| `opportunity.ts`, `leads.ts`, `pipeline.ts`, `leadwork.ts`, `origins.ts` | Solicitudes, las que escribe el negocio y las que llegan de ContrataCR: etapas, seguimientos, asignación, notas, llamadas, etiquetas, tareas, archivos y origen |
| `hours.ts`, `appointments.ts`, `requests.ts`, `jobs.ts` | Citas: horas libres, lo que pide la gente, cambio de hora, preparación de la visita y la agenda |
| `receipts.ts` | Qué respondió un cambio, por su llave |
| `migrations.ts`, `store.ts` | Tablas por versiones y acceso a ellas |
| `session.ts`, `session-today.ts` | Quién pregunta. **Lo único que se cambia cuando se muden las cuentas** es `session-today.ts` |
| `client.ts` | Cómo llega una ruta, con el interruptor `PRO_NEGOCIO_DO` |

## 2. Reglas

- **Un comando es todo o nada** (`transactionSync`), con una sola hora para todo. La única pausa es antes de leer.
- **La llave (`id`) evita repetir:** la misma persona con la misma llave recibe la misma respuesta con `replayed`; con otros datos, `22023`. El permiso se revisa antes que la llave: quien salió del equipo no recupera una respuesta vieja.
- **El permiso se decide adentro, en cada pedido.** Las cuentas (suspendida, cerrada, Pro vigente) llegan leídas para ese pedido y valen un minuto; el equipo está en el objeto. Falta un dato: no pasa.
- **Quien pide una cita no es del equipo.** Sus comandos (`bookings.*`) piden solo una cuenta abierta y buscan únicamente lo suyo. Las horas libres (`booking.*`) se ven sin iniciar sesión y no dicen quién las ocupa.
- **Solo la persona dueña abre un negocio.** Preguntar por uno que no existe no deja nada.
- **Dinero en céntimos enteros.** Las tablas rechazan decimales, aplicar más de lo pagado o de lo cobrado, y cambiar un monto escrito.
- **Una versión de tablas publicada no se cambia;** la siguiente solo agrega, para poder volver a un Worker anterior.
- **El registro** dice comando, resultado y filas leídas y escritas. Ni persona, ni negocio, ni texto.
- **`outbox`:** lo que el índice de afuera tiene que saber (quién trabaja aquí, qué códigos esperan) se escribe con el cambio y se entrega después.
- **Cuenta eliminada:** `accountDeleted`. Si es la dueña, se borra todo y por una hora un pedido viejo no lo vuelve a abrir.

## 3. Pruebas

Sin red: Postgres en memoria con las migraciones reales y el Worker real en `workerd`.

Todo: `node --test tests/pro-core/*.test.mjs`. Por partes, un archivo a la vez y con `PARTE=scenes` (lo que debe dar igual) o `PARTE=mistakes` (errores puestos adrede que el comparador tiene que notar).

| Archivo | Qué revisa | Segundos: iguales + errores |
|---|---|---|
| `base.test.mjs` | Versiones, repetidos, simultáneos, cortados a la mitad, reloj, registro, borrado, interruptor | 1 |
| `permisos.test.mjs` | Todas las rutas de `/api/pro` por método y tipo de persona, contra `pro_team_route_authorize`; cada comando pedido por quien no puede. Un comando nuevo entra solo | 17 |
| `equipo.test.mjs` | Equipo, roles, invitaciones, y quien salió con otro correo en su cuenta | 6 + 12 |
| `solicitudes.test.mjs` | Clientes y solicitudes que escribe el negocio | 9 + 13 |
| `citas.test.mjs` | Citas, agenda, cambio de hora, preparación; dos personas por la misma hora | 12 + 19 |
| `comercial.test.mjs` | Etapas, notas, tareas, archivos, origen, historia del cliente, recibos | 19 + 37 |

**Para el flujo** (`regression-tests.yml`, junto a `tests/direct-chat/*.test.mjs`): agregar `tests/pro-core/*.test.mjs`. Si conviene dividir: `base` y `permisos` siempre; los otros cuatro con `PARTE=scenes` en cada cambio y `PARTE=mistakes` solo cuando cambie `src/lib/pro/core/` o `tests/pro-core/`. Los que empiezan con `_` no son pruebas.

Para otra porción: un archivo como `_citas.mjs` con la función de hoy de cada comando y las filas de los dos lados.

## 4. Diferencias con la base

Queridas, y descritas en el comparador:

| | Base | Objeto |
|---|---|---|
| Quién hizo un cambio de equipo, si administra otra persona | anota a la dueña | anota a esa persona |
| Nota de actividad de quien trabaja en un negocio ajeno | también si el cambio falló o era repetido, y no en roles propios ni permisos por módulo | solo si algo cambió, y en todos |
| Pro vencido | la dueña todavía cambia roles o quita gente | nada, hasta que vuelva a estar vigente |
| Texto de la invitación | comillas angulares y "empresa" | comillas rectas y "negocio" |
| Orden por nombre | el de la base | alfabético en español |
| Llave de un cambio | una por módulo | una por persona para todo |
| Guardar varios clientes a la vez | sin llave: repetir da `40001` | con llave: repetir da la misma respuesta |
| Llave de un cliente usada con otros datos | `40001` | `22023`, como en lo demás |
| Quién convirtió una solicitud en trabajo | anota a la dueña | anota a quien lo hizo |
| Borrar una solicitud ya convertida | lo impide la ruta | lo impide el objeto y también la tabla |
| Primer trabajo de un negocio que nunca guardó nada, al confirmar o tomar una cita | falla con `23514`: `pro_workspace_core` no admite revisión 0 | se guarda |
| Invitación anterior a la salida de una persona, para un correo que el negocio nunca le vio | la deja entrar | no: hace falta una invitación nueva |
| Crear una solicitud con su origen | dos llaves | una |
| Preferencias de visita mal formadas | `40001` | `22023` |
| Volver a agregar o quitar una etiqueta | sin llave | con llave |

**Quien sale del equipo:** se cancelan las invitaciones a su correo del equipo y al que tenía su cuenta la última vez que entró. Si después cambia a otro correo, una invitación de antes tampoco la deja entrar.

**Todavía en Supabase:** cotizaciones (y por eso las etapas automáticas "cotización enviada" y "ganada", y su parte en la historia del cliente), trabajos con plan, contrato y presupuesto, permisos por proyecto (929), métricas de origen, recordatorios de citas, invitaciones de clientes a un trabajo (`work-client-invitations`) y la ruta anterior `reservations`. Un trabajo guardado con `quoteId` se rechaza.

## 5. Cómo convive con lo que usa gente de verdad

Hay tablas `pro_` que se usan fuera de "Administrar mi negocio". No se mueven y el objeto no las escribe.

| Pieza | Quién la usa | Relación con el objeto |
|---|---|---|
| `pro_appointment_schedules`, con fechas especiales (740) | Horario de atención del perfil: `/api/horario-de-atencion`, `src/lib/work-hours.ts`, y su copia en `professionals.work_hours` | Sigue siendo la única fuente. `session-today.ts` la lee en el mismo pedido y el objeto la recibe como un dato, solo para citas. Se guarda por su ruta de hoy. Si no llega, lo que depende del horario se rechaza |
| `pro_menu_*` | Menú del perfil: `/api/negocio/menu`, `/api/pro/menu`, `src/lib/directory/`, copia en D1 | Ninguna |
| `pro_review_*` | Reseñas y votos, en D1 | Ninguna |
| `pro_work_tracking*` | Página `/seguimiento/[token]` y `/api/pro/work-tracking` | Lee el trabajo de `pro_work`. **Cuando los trabajos vivan en el objeto, hay que conectarla antes de encender,** o mostrará datos viejos |
| Cotizaciones | Enlace público y aceptación | No se tocaron |

## 6. Lo que falta para encenderlo

Nada de esto está hecho:

1. **Flujo de despliegue:** publicar este Worker antes que los otros y poner el enlace `NEGOCIO` y `PRO_NEGOCIO_DO=1` en main, Pro y aux, con un script como `messages-binding.mjs`.
2. **`src/middleware.ts`** (por `workspace-gate.ts` y `request-gate.ts`): con el interruptor, preguntar `team.authorize` al objeto en vez de `pro_team_route_authorize`.
3. **Índice en D1:** persona a negocios y código de invitación a negocio, llenado desde `outbox`. Sin él no se sabe a qué objeto llevar un código.
4. **Eliminar cuenta:** llamar `accountDeleted` en su negocio, en cada uno donde trabaja y en cada uno al que le pidió algo.
5. **Pruebas en el flujo:** sección 3.
6. **Rutas:** cada una llama `askCore` cuando está encendido. Sin respuesta dice que no se pudo; no regresa a Supabase. Las de citas piden `{ hours: true }`, y las horas libres además `{ anybody: true }`.
7. **Lista de quien pide citas:** cruza negocios. Se arma en D1 con el tema `request` de `outbox` (cuenta y estado, sin texto), y ahí se cuenta el máximo de cien al día entre todos los negocios.
8. **Avisos de citas:** tema `notice` de `outbox`. Los recordatorios siguen por hacer.
9. **Archivos de solicitudes:** la ruta sube a R2 en `<dueña>/<solicitud>/<id>` antes de `leadfiles.add`, y borra lo que diga el tema `file`.
