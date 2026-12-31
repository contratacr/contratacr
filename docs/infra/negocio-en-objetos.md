# Administrar mi negocio en objetos de Cloudflare

Fecha: 2026-12-30. **Apagado.** Con el interruptor apagado todo hace lo de siempre, sin una consulta de más. Encendido, cada negocio está en la base o en su objeto, según su propia marca (sección 5): encenderlo no pasa a nadie. El flujo que lo despliega está escrito y apagado (sección 6).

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
| `work.ts`, `time.ts`, `costs.ts`, `jobfiles.ts` | Trabajos: lista, tareas, etapas, fechas, días laborables, horas y reloj, costos, proveedores, gastos y archivos |
| `tracking.ts`, `tracking-page.ts`, `tracking-today.ts` | El enlace de seguimiento y de dónde lee su página (sección 5) |
| `quotes.ts`, `quote-versions.ts`, `quote-jobs.ts` | Cotizaciones: lo que se escribe, versiones compartidas, respuesta de quien la recibe, aceptación que anota el negocio y paso a trabajo |
| `ledger.ts`, `charges.ts` | Lo que debe cada trabajo, sus pagos y recibos; cobros, sus líneas y qué pago cubre cuál. Sin factura electrónica |
| `notes.ts` | Notas y llamadas de un trabajo |
| `overview.ts`, `jobdetails.ts`, `hub.ts` | Las pantallas de un trabajo: encabezado y resumen; detalles, tipos y etiquetas; la lista con todo |
| `work-tracking-today.ts`, `assistant-today.ts` | `/api/pro/work-tracking` y el asistente, con el interruptor encendido (sección 5) |
| `place-today.ts`, `place-change.ts` | Dónde está cada negocio: leer su marca, y cambiarla (solo el pase) |
| `place-gate.ts`, `place-say.ts`, `gate-today.ts` | La puerta de `/api/pro` en `src/middleware.ts`, y lo que lee una persona si su negocio no se puede usar en ese momento |
| `database-mixed.ts` | El cliente de una ruta cuando unos negocios están en la base y otros en su objeto |
| `door.ts`, `database.ts`, `database-sales.ts`, `database-team.ts`, `database-tools.ts`, `lead-today.ts`, `routes.ts` | Las rutas de `/api/pro` con el interruptor encendido (sección 7) |
| `quote-code.ts`, `quote-link.ts`, `quote-link-today.ts` | El enlace de una cotización y de dónde leen su página y su respuesta (sección 5) |
| `notices.ts`, `showing.ts`, `database-notices.ts` | Los avisos de Mi negocio de cada persona, y lo que el negocio le muestra al cliente de un trabajo: qué partes y qué cobros |
| `jobfolders.ts` | En qué orden están los archivos de un trabajo: carpetas, nombres, favoritos, papelera, y las carpetas que ve su cliente |
| `job-quotes.ts` | Las cotizaciones de un trabajo, y las de su cliente que todavía no son de ninguno (solo para verlas) |
| `inbox.ts` | Las bandejas de solicitudes: posponer una, y traer una lista de contactos |
| `home.ts` | El inicio: los pasos que faltan, las sugerencias y el informe de dinero de Estadísticas |
| `taskdetail.ts` | El detalle de una tarea: comentarios, sus versiones y archivos enlazados |
| `fileversions.ts` | Las versiones de un archivo de un trabajo y lo que se dice de él, dentro del negocio y con el cliente que lo recibió |
| `md5.ts` | Las huellas que las pantallas ya usan; el objeto no tiene `node:crypto` |
| `handover.ts` | Lo que se entrega al terminar un trabajo: el informe, sus fotos y cada versión como se dio |
| `messages.ts`, `database-talks.ts` | Los mensajes de un trabajo entre el negocio y quien lo pidió, con sus archivos |
| `jobinvites.ts`, `database-invites.ts` | La cuenta del cliente en un trabajo: el código que sirve una vez, aceptarlo, quitarlo, y pedir unirse al trabajo de una cotización aceptada |
| `plans.ts`, `database-plans.ts` | El plan de pagos de un trabajo: cuotas, qué pago las cubre, su cobro, la aceptación del cliente, lo atrasado y sus recordatorios |
| `receipts.ts` | Qué respondió un cambio, por su llave |
| `migrations.ts`, `store.ts` | Tablas por versiones y acceso a ellas |
| `client-fiscal.ts` | Los datos de un cliente para sus cobros y recibos |
| `reminders.ts`, `reminders-today.ts` | Los recordatorios de citas y quién los manda |
| `session.ts`, `session-today.ts`, `accounts-today.ts` | Quién pregunta. **Lo único que se cambia cuando se muden las cuentas** es `session-today.ts`, `accounts-today.ts` y `gate-today.ts` |
| `transfer.ts`, `transfer-store.ts`, `transfer-today.ts` | El pase de un negocio completo: qué fila va a cuál, los dos extremos en el objeto y la lectura de la base (sección 8) |
| `deliver.ts`, `where-today.ts` | El índice en D1: lo que cada negocio le cuenta y a qué negocio preguntar (sección 9) |
| `tasks-today.ts` | Los avisos y los archivos por borrar que dejó cada negocio |
| `arrivals.ts`, `outside-today.ts` | Lo que deja quien no tiene cuenta: el formulario del sitio y el de contacto (sección 7) |
| `comparisons.ts`, `quote-copies.ts` | Las comparaciones de dos fotos de un trabajo; copiar una cotización a otro cliente u oportunidad |
| `folder-access.ts`, `folders.ts`, `library-today.ts`, `database-more.ts` | Quién del equipo abre cada carpeta de la biblioteca |
| `edition-now.ts`, `edition-today.ts` | Contarle al objeto la edición y los módulos que dice la base |
| `role-today.ts` | El rol de una persona en el negocio de otra, fuera de `/api/pro` |
| `client.ts`, `switch.ts` | Cómo llega una ruta, y el interruptor `PRO_NEGOCIO_DO` |

En la pantalla: `src/lib/pro/parts-by-route.ts` y `src/components/pro/use-has-route.ts` esconden lo que un negocio pasado todavía no puede usar (sección 7).

## 2. Reglas

- **Un comando es todo o nada** (`transactionSync`), con una sola hora para todo. La única pausa es antes de leer.
- **La llave (`id`) evita repetir:** la misma persona con la misma llave recibe la misma respuesta con `replayed`; con otros datos, `22023`. El permiso se revisa antes que la llave: quien salió del equipo no recupera una respuesta vieja.
- **El permiso se decide adentro, en cada pedido.** Las cuentas (suspendida, cerrada, Pro vigente) llegan leídas para ese pedido y valen un minuto; el equipo está en el objeto. Falta un dato: no pasa.
- **Quien pide una cita no es del equipo.** Sus comandos (`bookings.*`) piden solo una cuenta abierta y buscan únicamente lo suyo. Las horas libres (`booking.*`) se ven sin iniciar sesión y no dicen quién las ocupa.
- **Lo que le cuesta una hora al negocio, o una línea de una cotización,** lo ven solo la dueña, administración y gerencia. A los demás el objeto no se lo manda, y a quien recibe la cotización tampoco.
- **Una versión compartida no cambia.** Lo que se corrige es otra versión; la anterior queda reemplazada, y se contesta diciendo cuál se vio (`seen`). Solo una versión por cotización queda aceptada.
- **El enlace de una cotización** abre y contesta sin cuenta, y solo esa cotización: ni el nombre de otro cliente, ni otra versión que no se compartió.
- **Solo la persona dueña abre un negocio.** Preguntar por uno que no existe no deja nada.
- **Dinero en céntimos enteros.** Las tablas rechazan decimales, aplicar más de lo pagado o de lo cobrado, y cambiar un monto escrito.
- **Un pago no se borra ni se corrige encima:** se anula con otra línea, o se agrega una corrección de su fecha, medio o referencia. El recibo dice lo que decía el día que se hizo, y si después se anuló.
- **El saldo de un trabajo** es lo acordado (una línea del negocio, o la cotización aceptada de ese trabajo) menos lo pagado. Un trabajo con dinero no cambia de cliente.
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
| `trabajos.test.mjs` | Trabajos, tareas, plan, horas, reloj, costos, gastos, archivos y seguimiento | 33 + 68 |
| `cotizaciones.test.mjs` | Cotizaciones, versiones, respuestas con cuenta y con enlace, aceptación anotada, paso a trabajo, solicitud ganada | 25 + 45 |
| `cobros.test.mjs` | Saldo, pagos, correcciones, recibos, cobros y sus líneas, qué pago cubre cuál; veinte personas aplicando lo que queda para una | 63 + 218 |
| `asistente.test.mjs` | Un día de trabajo completo por el asistente y `/api/pro/work-tracking`, apagado y encendido: las mismas palabras, y cada uno solo en lo suyo; ajenos; sin respuesta | 5 + 12 |
| `rutas.test.mjs` | Un día de trabajo por las rutas de clientes, agenda y trabajos, apagado y encendido: el mismo estado y el mismo texto; lo que no está en el objeto se rechaza; ajenos, equipo, sin respuesta | 4 + 25 |
| `rutas-ventas.test.mjs` | Lo mismo por las rutas de solicitudes, cotizaciones y cobros, con sus archivos a medias | 5 + 28 |
| `listas.test.mjs` | Tareas de todos los trabajos, lo pendiente de un cliente, cobros de un trabajo, reporte y primeros pasos, por comando y por ruta | 5 + 12 |
| `pantallas.test.mjs` | Encabezado, resumen, detalles y lista de trabajos, por comando y por ruta; el costo no lo ve quien solo trabaja ahí | 9 + 60 |
| `carpetas.test.mjs` | Carpetas, nombres, favoritos y papelera de los archivos de un trabajo; lo que ve su cliente; por comando y por ruta | 13 + 15 |
| `entrega.test.mjs` | El informe de entrega, sus fotos y sus versiones, por comando y por ruta; lo que ve su cliente | 15 + 11 |
| `invitaciones.test.mjs` | Códigos de invitación, lo que ve la cuenta invitada, desvincular, el consentimiento de una cotización, los límites; por comando y por ruta | 33 + 22 |
| `planes.test.mjs` | Plan de pagos, su cobro, lo que ve y acepta el cliente, recordatorios y avisos de cuotas; por comando y por ruta | 6 + 5 |
| `mensajes.test.mjs` | Mensajes de un trabajo y sus archivos, por comando y por ruta; quién puede; la cuenta de quien pidió, eliminada | 21 + 26 |
| `lugar.test.mjs` | La marca, con dos negocios a la vez y una persona en ambos: nadie pasó, uno va y el otro no, falla a la mitad, no se sabe dónde está, regresa con cambios, dos pases a la vez, recordatorios, cuenta eliminada; ajenos y sin permiso | 9 + 18 |
| `pase.test.mjs` | Un negocio va, se usa allá y regresa; lo que no cabe; lo que quedaría sin su fila; la ruta de administración | 4 + 5 |
| `indice.test.mjs` | El índice en D1: qué se cuenta, repetido y fuera de orden, negocio borrado, cuenta eliminada, pase, sin tablas | 2 + 4 |
| `personas.test.mjs` | Lo que una persona pidió y recibió de varios negocios, por las rutas | 4 + 8 |
| `fuera.test.mjs` | Fotos, respuestas y página pública: el rol lo dice el objeto | 4 + 11 |
| `eliminar.test.mjs` | Una cuenta eliminada: su negocio, sus equipos y lo que pidió | 4 + 7 |
| `datos-de-cliente.test.mjs` | Datos para cobros de un cliente y la consulta de cédula, por comando y por ruta; quién puede | 5 + 0 |
| `recordatorios.test.mjs` | Recordatorios de citas: los mismos que la base, una sola vez, nunca de una invitación; cambios, pase y regreso | 10 + 0 |
| `cotizar.test.mjs` | Seguimiento de una solicitud y lo que pide "Cotizar", por comando y por ruta; quién puede | 8 + 0 |
| `bandeja.test.mjs` | Bandejas, posponer, traer una lista, y las solicitudes de `lead-private-*`, por comando y por ruta; quién puede |  |
| `inicio.test.mjs` | Pasos y sugerencias del inicio, informe de dinero, por comando y por ruta; quien no administra no ve dinero |  |
| `versiones-de-archivo.test.mjs` | Versiones, restaurar, comentarios del equipo y del cliente, límites, por comando y por ruta; ajenos, sin permiso y con los archivos escondidos | 26 + 39 |
| `detalle-de-tarea.test.mjs` | Comentarios, versiones y archivos de una tarea, por comando y por ruta; ajenos y sin permiso |  |
| `llegadas.test.mjs` | Formularios del sitio, comparaciones de fotos, copiar una cotización y carpetas de la biblioteca, por comando y por ruta; quién puede; dos a la vez | 7 + 16 |
| `paginas-y-edicion.test.mjs` | Con la marca y las rutas reales: lo que llega sin cuenta, la edición, las carpetas, las partes cerradas, leer mientras regresa, y el dueño suspendido | 7 + 9 |
| `sin-puerta.test.mjs` | Que nada de `src` escriba filas de un negocio sin pasar por la puerta, y que toda ruta sin sesión diga por qué | 3 |
| `tareas.test.mjs` | Avisos y archivos: una vez, y lo que falla se reintenta | 4 + 6 |
| `puerta.test.mjs` | El middleware y la sesión reales: cada ruta por rol, leyendo y escribiendo, apagado y encendido; las rutas del equipo; lo que se cierra; una sola nota por cambio | 8 + 12 |
| `enlace.test.mjs` | La página y la respuesta de `/cotizacion/<enlace>`: los mismos casos que seguimiento | 4 + 4 |
| `seguimiento.test.mjs` | La página `/seguimiento`: apagado, trabajo en la base, trabajo en el objeto, enlace retirado, ajeno, sin respuesta, cuenta cerrada | 4 + 4 |

**En el flujo** (`regression-tests.yml`): todo con `PASE=1 PARTE=scenes`, un archivo a la vez. `PASE=1`: al terminar, cada negocio de cada archivo se pasa a un objeto nuevo y se regresa a una base sin él, y las filas tienen que decir lo mismo. `PARTE=mistakes` se corre a mano cuando cambia `src/lib/pro/core/` o `tests/pro-core/`. Los que empiezan con `_` no son pruebas.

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
| Invitación anterior a la salida de una persona, para un correo que el negocio nunca le vio | la deja entrar | no: hace falta una invitación nueva |
| Crear una solicitud con su origen | dos llaves | una |
| Preferencias de visita mal formadas | `40001` | `22023` |
| Volver a agregar o quitar una etiqueta | sin llave | con llave |
| Quién hizo unas horas | anota el nombre de la dueña si se escriben a mano; en el informe, la misma persona sale dos veces | anota a quien lo hizo, y sale una vez |
| Reloj | uno por persona y otro aparte por cuenta, de antes | solo uno por persona |
| Gastos y proveedores | la base no revisa el rol | dueña, administración y gerencia |
| Gasto mal formado | `23514` | `22023` |
| Producto del catálogo en una línea de cotización | tiene que existir | se guarda sin revisarlo: el catálogo no está en el objeto |
| Tamaño de una cotización | el de la base | hasta 300 KB de líneas |
| Anotar una aceptación por fuera con un enlace esperando respuesta | el enlace sigue abierto | queda reemplazado |
| Enlace de una cotización | 20 letras al azar | 45: 25 dicen de qué negocio es y 20 son al azar. Los de antes siguen sirviendo |
| Factura electrónica en un cobro: exoneración, código de IVA, impuestos especiales, cobros de terceros | los guarda | los rechaza (`22023`) |
| Producto del catálogo en una línea de cobro | tiene que existir | se guarda sin revisarlo |
| Decimales de una línea | "1.50000" | "1.5" |
| Líneas de un cobro mal formadas | `23514` | `22023` |
| Crear, editar, archivar o copiar un cobro | sin llave | con llave |
| Quién anotó un pago | no se guarda | se guarda |
| Avance que anota el asistente | hasta cuatro escrituras seguidas | una sola, todo o nada |
| Código de invitación de un cliente, mucho después de vencido | siempre dice que venció, se usó o se anuló | hasta 90 días después de vencer; luego, que no es válido |
| Cliente invitado cuya cuenta se suspendió | deja de salir como vinculado y no se le une a otro trabajo | sale vinculado (la cuenta suspendida igual no puede entrar) |
| Nombre de quien pidió unirse, si el trabajo se hace después | el que tiene ese día | el que tenía al pedirlo; después de un pase, el del cliente del trabajo |
| Recordatorio de una cita que cambió | dice que cambió en el mismo momento | en la siguiente vuelta, dentro del horario de envíos |
| Seguimiento de la solicitud de una cuenta invitada a un trabajo (ninguna lista la muestra) | se puede leer y guardar | no existe: no es una oportunidad |
| Llave del enlace de seguimiento | al azar | la mitad dice de qué negocio es (ya es público en su perfil) y la otra mitad, 128 bits, es al azar |

**Quien sale del equipo:** se cancelan las invitaciones a su correo del equipo y al que tenía su cuenta la última vez que entró. Si después cambia a otro correo, una invitación de antes tampoco la deja entrar.

**Todavía en Supabase:** las cotizaciones de la herramienta pública (`quotes`) y las anteriores (`pro_legacy_quotes`), con sus respuestas por línea, sus opciones y sus propuestas; el código por correo para tomar una cotización con cuenta; contrato y presupuesto, órdenes de compra, pagos a proveedores, categoría, IVA y comprobante de un gasto, permisos por proyecto (929), materiales e inventario de un trabajo, créditos, notas de crédito y adelantos (el objeto dice 0), enlaces de pago en línea, cobros que se repiten, cobrar desde horas o gastos, estado de resultados y reportes, todo lo de factura electrónica, comparación y enlaces del plan, notas y menciones en archivos, horario por persona, métricas de origen, lo que cada persona eligió sobre los recordatorios de citas y la ruta anterior `reservations`. Un trabajo guardado con `quoteId` se rechaza.

## 5. Cómo convive con lo que usa gente de verdad

**Dónde está cada negocio.** `PRO_NEGOCIO_DO` es de todo el ambiente y dice si se miran las marcas:

| Valor | Qué hace |
|---|---|
| sin poner | Apagado: todo en la base, sin preguntar nada |
| `pase` | Los objetos están, y solo los usa el pase (copiar y comparar). El sitio sigue en la base |
| `1` | Cada negocio donde dice su marca |
| `todos` | Todos en su objeto, sin marca. Solo para las pruebas y para el día en que no quede nadie en la base: el despliegue lo rechaza |

La marca es una fila de `pro_place`, en D1 (migración 0075; reversa: `docs/infra/rollback/d1_0075_pro_place.sql`):

| Marca | Se lee en | Se escribe en |
|---|---|---|
| sin fila | la base | la base |
| `to_object` (va para allá) | la base | en ninguno |
| `object` | su objeto | su objeto |
| `to_base` (viene de regreso) | su objeto | en ninguno |

- **Un negocio nuevo empieza en la base,** como todos, y ahí sigue hasta que alguien lo pase. Así un negocio nuevo nunca depende de una marca que no se pudo escribir. Se cambia el día que se decida que nadie más empieza ahí.
- **En el camino:** quien quiere guardar lee "Estamos pasando su negocio a un lugar más rápido. Intente de nuevo en unos segundos." (503). Leer sí se puede.
- **Si la marca no se puede leer:** "No se pudo comprobar su negocio. Intente de nuevo." (503), y no se escribe en ninguno. Sin la 0075 aplicada pasa eso con todos: **va antes de encender**.
- **Cuesta una pregunta a D1 por cuenta,** que trae también los negocios ajenos donde participa, y se recuerda 5 segundos. El pase espera 15 antes de leer, y `erase` espera otros 15 antes de borrar, así que nadie escribe con un recuerdo viejo.
- **Apagar con un negocio pasado:** el despliegue se detiene. `business-binding.mjs --nobody-away` mira `pro_place` antes de publicar sin el interruptor, y si hay un negocio en su objeto o en camino, o no se puede saber, no sale nada: primero hay que regresarlos (sección 8). Dos cosas quedan fuera: volver a mano a una versión anterior de un Worker en Cloudflare no pasa por ahí, y la llave del despliegue necesita leer D1 desde el día en que exista este Worker.
- **Un pase que se perdió** (más de 5 minutos en `to_object`) cuenta como en la base, y ya no puede llegar tarde.
- **Un cliente o alguien del equipo** con cosas en varios negocios: cada cosa va a donde está el negocio que la tiene. Las listas juntan los dos lados; si uno no contesta, se dice, y no se da una lista incompleta. Las filas viejas de un negocio pasado nunca se muestran.
- **No apagar con alguien pasado:** sin `1`, el sitio leería sus filas viejas. Primero regresan todos (sección 8).

Hay tablas `pro_` que se usan fuera de "Administrar mi negocio". No se mueven y el objeto no las escribe.

| Pieza | Quién la usa | Relación con el objeto |
|---|---|---|
| `pro_appointment_schedules`, con fechas especiales (740) | Horario de atención del perfil: `/api/horario-de-atencion`, `src/lib/work-hours.ts`, y su copia en `professionals.work_hours` | Sigue siendo la única fuente. `session-today.ts` la lee en el mismo pedido y el objeto la recibe como un dato, solo para citas. Se guarda por su ruta de hoy. Si no llega, lo que depende del horario se rechaza |
| `pro_menu_*` | Menú del perfil: `/api/negocio/menu`, `/api/pro/menu`, `src/lib/directory/`, copia en D1 | Ninguna |
| `pro_review_*` | Reseñas y votos, en D1 | Ninguna |
| `pro_work_tracking*` | Página `/seguimiento/[token]` y `/api/pro/work-tracking` | Conectadas las dos, y el asistente (abajo) |
| `quotes`, `pro_legacy_quotes`, `pro_quote_links` | La herramienta pública de cotizaciones | Ninguna. La lista de ventas (`quotes.sales`) trae solo las del objeto: la ruta une las otras |
| `pro_estimate_links` (950) | Página `/cotizacion/<enlace>`, y `answerByLink` | Conectada (abajo) |

**La página `/seguimiento/<enlace>`** (`tracking-page.ts`):

| Caso | Qué muestra |
|---|---|
| Interruptor apagado | Lo de hoy: una sola consulta a `pro_work_tracking_public` |
| El trabajo no está en el objeto | Lo mismo de hoy |
| El trabajo está en el objeto | Solo lo que diga el objeto, aunque la fila vieja siga en la base |
| Enlace retirado o cambiado en el objeto, o trabajo que llegó sin su enlace | No existe |
| Enlace nuevo, hecho en el objeto | El enlace dice a qué negocio preguntar; ese negocio dice si es suyo |
| El objeto o la base no responden | "No se pudo", nunca los datos viejos |

**La página `/cotizacion/<enlace>` y su respuesta** (`quote-link.ts`) siguen la misma tabla. Si no se sabe, la página dice que hay mucha gente y que intente de nuevo, y una respuesta no se guarda en ningún lado: nadie acepta lo de antes.

**`/api/pro/work-tracking` y el asistente** (`src/lib/asistente/tools/negocio/` y `/api/pro/assistant`):

- Apagado, las consultas de siempre. Encendido, todo al objeto y nada a la base: solo las cuentas (nombre del negocio, enlace de reseñas).
- Clientes, trabajos, citas, tareas, notas y seguimiento funcionan. Pedir una cotización o un cobro dice que se haga en Administrar mi negocio, y no guarda nada: falta escribirlos con `quotes.save` y `charges.create`.
- Sin respuesta del objeto se dice que no se pudo, nunca que el trabajo no existe.
- Cada negocio se pasa completo; lo que dice la marca vale también aquí.

Al pasar un negocio va cada enlace, de seguimiento y de cotización, tal como está, también los retirados: ya se dieron a clientes.

## 6. Lo que falta para encenderlo

Lo hecho está apagado; lo demás falta:

1. **Flujo de despliegue:** escrito, sin correr nunca. Con `PRO_NEGOCIO_DO=1` o `pase`, en su propia variable del entorno de GitHub o dentro de `D1_SWITCHES` (test ya tiene sus 100 variables), `cloudflare-compatibility.yml` publica este Worker antes que los otros y `scripts/cloudflare/business-binding.mjs` pone el enlace y el interruptor en los tres. Si este Worker falla, **no sale ninguno** (los demás objetos sí dejan seguir): un sitio sin el enlace leería las filas viejas. Sin la variable no cambia nada (`tests/ci/negocio-en-el-flujo.test.mjs`).
2. **`src/middleware.ts`:** hecho. Encendido, mira primero dónde está el negocio (`place-gate.ts`). A uno pasado le cierra las rutas de `waits` y pregunta su rol a `team.authorize` (`gate-today.ts`); si el objeto no responde, 503. Con un negocio ajeno elegido no usa la pregunta única (`request-gate.ts`): su rol está en el objeto. Las páginas de Pro (`server-access.ts`, `page-workspace.ts`) preguntan `team.workspace`.
3. **Índice en D1:** hecho (sección 9). Falta aplicar 0074, 0075 y 0079 en cada base. Sin sus tablas nada se cae: unirse a un equipo se rechaza (503) y la lista de "otros negocios donde trabaja" sale vacía.
4. **Eliminar cuenta:** hecho (`src/lib/account-deletion/negocio.ts`). Borra su negocio con sus archivos y llama `accountDeleted` en cada uno donde trabaja o trabajó, o que le dio o recibió algo, según el índice. Si el índice o un negocio no contesta, la eliminación se detiene y se intenta de nuevo. Encendido necesita la 0074, la 0075 y la 0079: si no se sabe dónde está un negocio, se detiene igual. Uno en camino espera a que termine.
5. **Pruebas en el flujo:** puestas (sección 3).
6. **Rutas** (sección 7; hechas las de clientes, agenda, trabajos con sus pantallas, solicitudes, cotizaciones, cobros y equipo): cada una llama `askCore` cuando está encendido. Sin respuesta dice que no se pudo; no regresa a Supabase. Las de citas piden `{ hours: true }`, y las horas libres además `{ anybody: true }`.
7. **Quien pide citas:** hecho (sección 9): su lista, cada solicitud, lo que acepta o cancela, los cambios de día, la preparación y sus archivos. El máximo de cien al día se cuenta entre todos los negocios; sin el índice, solo dentro de cada uno.
8. **Avisos de citas:** hecho (`tasks-today.ts`): el minuto de `cloudflare-worker.js` los da desde `pro_tasks`, con los mismos textos de hoy, así que llegan hasta un minuto después. Los de cotizaciones no dan aviso en el sitio, como hoy: su correo lo manda la ruta. Los recordatorios: hecho (`reminders.ts`, `reminders-today.ts`). Encendido, `appointment-reminders-tick` pregunta a cada negocio que los tiene permitidos (`pro_appointment_reminder_rollout`, hoy nadie) qué citas pedidas desde el sitio (`origin='booking'`) tocan ahora; el permiso, lo que cada persona eligió y las cuentas se leen en la base, y lo dado queda en el objeto (viaja en el pase). Antes de mandar mira también los recibos de la base. Los negocios que siguen en la base los da la base, como siempre; con alguno pasado, por `pro_appointment_reminders_run_except` (970, reversa en `rollback/`), que deja fuera a los pasados: aplicarla antes del primer pase. Falta aplicar 952 (reversa en `rollback/`) para que quien pidió una cita que solo está en el objeto pueda activarlos; lo demás funciona sin ella. El resumen simulado de avisos (`pro_notification_digest_tick`) también lee la base; no manda nada.
9. **Archivos de trabajos:** `jobfiles.reserve`, subir a R2 con la llave que devuelve, `jobfiles.ready`. Lo que ve el cliente sale por `bookings.file`.
10. **Archivos de solicitudes:** hecho en `lead-files` y `lead-delete` (`lead-today.ts`). Los del tema `file` (también los de mensajes, que dicen en qué lugar están) los borra el mismo minuto, después de preguntar al negocio que nadie los volvió a subir.
11. **Cotizaciones:** conectadas las del negocio y las de enlace. Quien las recibe con cuenta: hecho (sección 9), con lo que responde. `quotes/own-answer` no toca nada de esto: es de las cotizaciones de fuera de Pro (tabla `quotes`). Sus avisos salen por `notice`. Revisar que la cuenta del cliente siga abierta es de la ruta: el objeto no lo sabe.
12. **Cobros y pagos:** conectados. Faltan las notas de crédito y los materiales de un trabajo, que salen de los productos: un negocio que los use espera.
13. **Fuera de `/api/pro`:** hecho (`role-today.ts`). Fotos, respuestas a reseñas y preguntas, la página pública y el menú preguntan `team.may` al objeto; si no contesta, dicen que no se pudo. Encendido, la base recibe el cambio como del negocio, sin la persona (`p_member`), porque revisaría el rol en la tabla vieja: quién fue queda en la actividad del equipo. Dentro de `/api/pro`, las herramientas del lugar (menú, reservas de mesa, eventos y `review-replies`) sí se la dan: alguien del equipo las usa solo mientras su rol es el mismo en la base y en el objeto; si no, 503. Falta pasarlas.
14. **Asistente:** hoy dice que se hagan en Administrar mi negocio. Si se quieren ahí, cotizaciones y cobros con el objeto: `crear_factura` y `crear_cotizacion` son los dos lugares.

## 7. Rutas de `/api/pro`

La lista completa está en `src/lib/pro/core/routes.ts`. `tests/ci/rutas-del-negocio.test.mjs` falla si aparece una ruta sin lugar.

| Lugar | Rutas | Con el interruptor encendido |
|---|---|---|
| `object` | 125 | Conectada: pregunta al objeto |
| `stays` | 34 | Sigue en Supabase: no depende de clientes ni de trabajos |
| `waits` | 107 | Sigue en Supabase y `src/middleware.ts` la cierra antes de que corra (503, "Esta parte no está disponible por ahora"): sus clientes y trabajos ya no están ahí. Falta conectarla |
| `none` | 24 | No hace falta: perfil público, sitio u otro servicio |

Una ruta que no está en la lista se trata como `waits`. Apagado, la lista no se consulta.

**Cómo se conecta una ruta.** Recibe el mismo cliente de la base de siempre. Encendido, `door.ts` le da en su lugar uno que lleva cada función al objeto (`database.ts`) y contesta en la misma forma: la ruta revisa lo que llega y dice lo que pasó igual que hoy. Una función o una tabla que no esté en ese archivo se rechaza; nunca se lee la fila vieja.

**Conectadas:** `catalog` (clientes; los productos siguen en Supabase, con su propia revisión), `agenda`, `appointment-list`, `appointment-preferences`, `appointment-requests`, `appointment-reschedule`, `visit-preparation`, `projects`, `work-tasks`, `work-schedule`, `work-calendar`, `project-notes`, `time-tracking`, `time-report`, `work-timers`, `work-costs`, `expenses`, `work-files`, `work-header`, `work-overview`, `project-details`, `projects-hub`, `field-flow`, `work-tracking` y `assistant`. De solicitudes: `lead-center`, `lead-log`, `lead-work`, `lead-files`, `lead-followups`, `lead-origins`, `lead-origin-create`, `lead-commercial-progress`, `lead-delete`, `manual-lead-work`, `request-pipeline`, `request-followups`, `lead-quick-quote` (el producto parecido del catálogo se pregunta a la base) y `appointment-quote-context`. De cotizaciones: `private-estimates`, `private-estimate-publications`, `private-estimate-links`, `private-estimate-work` y `quote-acceptance`. De dinero: `client-operations`, `client-balance`, `client-statement`, `client-statement-print`, `payment-overview`, `payment-metadata`, `payment-receipts`, `payment-receipt-print`, `invoice-drafts`, `invoice-management`, `invoice-payments`, `invoice-print`, `invoice-document-settings` e `invoice-issuer`. Del equipo: `team-roles`, `team-roles/custom` y `team-roles/modules`.

De la pantalla sencilla, además (`lists.ts`, `database-lists.ts`): `task-center`, `client-pending`, `work-invoices`, `reports`, `getting-started`, `quote-print` y `appointment-reminders`. Lo que cada persona eligió sobre los recordatorios sigue en la base (sección 6).

**Lo que de verdad hacía falta.** De las 136 que esperaban, las pantallas sencillas piden 38, y 12 son necesarias para clientes, cotizaciones, citas, trabajos y cobros. En este orden:

| Orden | Para qué | Rutas | Estado |
|---|---|---|---|
| 1 | Solicitudes: abrirlas, moverlas, posponerlas y cotizarlas. Es donde empieza el recorrido | `lead-private-core` `lead-private-stages` `lead-private-work` `lead-private-quotes` `lead-inboxes` | Conectadas |
| 2 | Inicio con pasos y sugerencias; informe de dinero | `home-guide` `finance-reports` | Conectadas |
| 3 | Escoger la cotización aceptada al hacer una cita | `quotes` (solo esa lista: `status=accepted` con su cliente; lo demás se rechaza) | Conectada |
| 4 | Archivos: varios a la vez y vaciar la papelera | `work-file-bulk` `file-purge` | Conectadas |
| 5 | Detalle de una tarea | `task-center-detail` | Conectada |
| 6 | Versiones y comentarios de un archivo. Subir, abrir y ordenar funciona sin ella | `file-versions` | Conectada |

Las que faltan están abajo, por clase. A un negocio pasado no se le muestran.

**Lo que no se ve en un negocio pasado.** La página dice con sus primeros datos si el negocio está en su objeto, sin otra consulta, y cada botón, sección, pestaña o entrada del menú pregunta `has('<ruta>')` (`use-has-route.ts`; las del menú y las secciones de un trabajo, en `parts-by-route.ts`). Conectar una ruta la vuelve a mostrar sola. Vale también para el modo completo y para el cliente: el detalle de su cita dice `apart` cuando ese negocio está en su objeto, y no se le ofrece lo que espera. Lo revisan `tests/ci/pantalla-sencilla.test.mjs`, que falla si queda un camino hacia una ruta en `waits`, y `tests/e2e/pro-negocio-en-su-objeto.spec.ts`, en las pantallas. Una página que ya estaba abierta durante el pase conserva sus botones hasta que se vuelve a cargar: ahí todavía se lee que no está disponible.

Lo que la bandeja, la papelera y el inicio dejan igual que hoy: los productos del catálogo, la marca de los documentos y lo que cada persona ya cerró en el inicio siguen en Supabase, y la papelera de la biblioteca del negocio (`scope=company`) también.

De los avisos (`notices.ts`, `showing.ts`): `notifications`, `notification-channels`, `notification-extras`, `invoice-delivery` y `client-dashboard`. Los avisos se arman al abrirlos, con lo que está en el objeto, una vez cada uno y para cada persona los suyos; de quién son lo dice la sesión, no lo que llega. Los de selecciones y licitaciones no llegan. Un cobro lo ve el cliente solo si el negocio se lo mostró y encendió "Cobros" en lo que ve del trabajo (por eso `client-dashboard` va junto); la primera vez que lo abre queda anotada. Lo que quien solo mira no puede hoy (marcar un aviso como leído) tampoco lo puede aquí.

De los datos para cobros de un cliente (`client-fiscal.ts`): `client-fiscal`, y `identity-lookup`, que pregunta al negocio si ya tiene esa cédula; la cuenta, el límite de consultas y las cotizaciones de fuera de Pro siguen en la base.

De los contactos (`clientbook.ts`): `client-contacts`, `client-contacts/fields` y `client-contacts/promote-channel`: etiquetas, campos propios, otros teléfonos y correos, traer y sacar la lista, y juntar dos clientes que son la misma persona. Igual que hoy, no se juntan dos si uno tiene dinero, cobros o cotizaciones, ni si solo el que se archiva tiene cédula (la base la toma por repetida).

De los gastos (`costs.ts`): `expense-meta` y `expense-receipts`, y en `expenses` la categoría, el IVA, la forma de pago, el cobro al cliente, el detalle y los pagos. Las fotos siguen en su lugar de siempre (`pro-expense-receipts`); al eliminar la cuenta se borran con las demás. Un gasto se pone en un cobro con `work-billing`.

De los mensajes de un trabajo (`messages.ts`): `work-messages` y `work-message-files`. Cada solicitud con trabajo es una conversación de dos lados: el negocio, sea quien sea del equipo, y la cuenta que pidió. Los archivos siguen en su lugar (`pro-work-message-files`); el índice dice a su cliente en qué negocio están (`given`, como los archivos compartidos). Si quien pidió elimina su cuenta, la conversación y sus archivos se borran con su solicitud.

De los archivos de un trabajo (`jobfolders.ts`): `work-file-organizer`, y en `work-files` las carpetas que se comparten con el cliente (`view=folders`, `sharedFileId`). Un archivo que ya se le dio a su cliente no se borra: queda en la papelera, igual que hoy. Lo ocupado cuenta los archivos de los trabajos; la biblioteca del negocio (`company-files`) sigue en Supabase y no suma, ni al mostrarlo ni en el límite de 2 GB.

De las versiones de un archivo (`fileversions.ts`): `file-versions`. Una versión no cambia: volver a una anterior agrega otra al final. El cliente ve y comenta solo las versiones que se le dieron, y nada si el negocio esconde los archivos. El negocio no cambia lo que escribió su cliente: solo lo archiva. Un archivo con versiones o con algo dicho no se borra de la papelera.

De la entrega de un trabajo (`handover.ts`): `work-delivery`. Cada vez que se entrega queda una versión que no cambia, y su cliente dice que la tiene. Las fotos siguen en su lugar (`pro-work-delivery`). Si quien pidió el trabajo elimina su cuenta, las versiones que recibió se borran; el borrador y las fotos son del negocio. El índice guarda de quién es cada foto ahora: si la misma foto se le entregó después a otra cuenta, la primera ya no la abre (hoy sí).

De la cuenta del cliente en un trabajo (`jobinvites.ts`): `work-client-invitations` y `project-invitation`. Quien tiene un código trae solo el código: el índice dice a qué negocio preguntar (su marca, con el tipo `invite`, hasta 90 días después de vencer), y uno que nadie dio no llega a ningún objeto. Sin el índice se dice que no se pudo, nunca que el código no existe. Probar códigos tiene el límite de siempre de la ruta, por cuenta y por dirección, antes de preguntar. Quien queda en el trabajo es una solicitud de origen `project_invite`: no es una cita ni una oportunidad. Como en la base, a quien se desvincula le queda lo que ya se le entregó.

La vista previa del dueño "como su cliente" todavía no está en el objeto (`pro_client_preview_actor` devuelve a quien pregunta): el dueño ve la entrega de un trabajo como su cliente, porque la ruta la pide por el trabajo, pero no las carpetas compartidas (404).

Del plan de pagos (`plans.ts`): `payment-plan`, `payment-plan-print` y `payment-plan-reminders`, y los avisos de cuotas. Lo que se pagó antes del plan no lo cubre. El cliente lo ve y lo acepta solo si el negocio lo mostró. Los correos y mensajes de texto quedan en la cola de prueba, como en la base; el aviso a la cuenta del cliente sale cuando quien administra abre sus avisos.

Las cotizaciones de un trabajo (`job-quotes.ts`): `project-planning`, solo para verlas.

Del presupuesto de un trabajo (`budget.ts`, `budget-extras.ts`): `work-budget`, `work-budget-forecast` y `work-budget-sync`. Lo ven y lo cambian solo el dueño y quien administra o gerencia, y lo decide también el objeto; su cliente ve el resumen solo si el negocio lo compartió. Las cuentas son en centavos enteros, con medio centavo hacia arriba. La biblioteca de códigos es de la cuenta y sigue en Supabase (`cost-codes`): lo que se toma de ella llega con el pedido; traer a la biblioteca los códigos de un trabajo se rechaza con el interruptor encendido, y lo que la biblioteca dice de cuánto se usa un código no cuenta lo del objeto. Como en el objeto no hay materiales, órdenes de compra ni cambios de obra, lo comprometido es cero y solo se ofrece la cotización aceptada del trabajo.

De esas, todavía se rechaza con 503:

- `projects?v=2`, el cronograma por fechas (`view=timeline`) y lo compartido a un solo colaborador (`grantId`);
- el cronómetro anterior de `time-tracking` (el de `work-timers` funciona);
- las cotizaciones de un proyecto juntas (`view=project`), compartir con un código (hoy es por enlace) y aceptar solo algunas líneas;
- en `quotes`, todo menos la lista de aceptadas de un cliente;
- los materiales de un trabajo (`client-operations`) y la lista vieja de `request-pipeline` (`view=list`), que ninguna pantalla usa.

**Lo que le falta a la pantalla sencilla, por importancia.** Un negocio pasado no ve estas partes. La lista sale del código de sus pantallas (`node scripts/ci/simple-screen-routes.mjs`; con el nombre de una ruta dice cómo se llega a ella) y `tests/ci/pantalla-sencilla.test.mjs` falla si una pantalla sencilla usa una ruta en `waits` que no esté aquí, o si aquí queda una ya conectada. Solo la primera es de clientes, cotizaciones, citas, trabajos o cobros; las otras son herramientas del modo completo que tienen un botón en una pantalla sencilla:

| Qué no se ve | Rutas |
|---|---|
| Convertir un archivo | `file-convert` |
| Modo completo: compras y cuentas por pagar | `purchase-orders` `payables` |
| Modo completo: otros informes de Estadísticas | `cash-flow` `income-statement` `selections-global` |
| Modo completo: plantillas y dependencias del cronograma; plantillas en una solicitud | `schedule-templates` `schedule-templates-apply` `schedule-links` `lead-plans` |
| Modo completo: el tablero anterior de solicitudes; grabaciones; tarifas de un trabajo | `lead-pipeline` `ai-meetings` `project-extras` |

No cuentan las secciones que el modo sencillo esconde (`SIMPLE_HIDDEN_JOB_VIEWS`), lo que está "Próximamente", la factura electrónica (en pausa) ni las cotizaciones de fuera de Pro; el guion dice cuáles son y por qué.

**Las 124 que esperaban el 30-dic-2026, por clase.** Mi negocio es un CRM sencillo: clientes, cotizaciones, citas, trabajos y cobros. (a) es lo que se usa para eso o lo que ve el cliente; (b), lo que solo existe en el modo completo o está en pausa; (c), lo que ya nadie llama.

| Clase | Cuántas | Rutas |
|---|---|---|
| (a), ya conectadas | 19 | `work-billing` `work-punchlist` `task-templates` `task-templates-apply` `team` `team-task-discussion` `team-task-mentions` `client-finances` `client-project-overview` `work-journal` `file-mentions` `client-presentation` `invoice-recurrence` `file-annotations` `contact-form` `contact-form-public` `private-estimate-destination-copy` `work-file-comparisons` y `saved-reports` (sigue en la base, `stays`: guarda solo un nombre y unas fechas) |
| (a), no vale la pena | 1 | `file-convert`: hoy solo existe un convertidor de mentira, para pruebas. Su botón no sale en un negocio pasado |
| (b) en una pantalla sencilla | 12 | las de "Modo completo" de la tabla de arriba |
| (b) solicitudes y cotizaciones de antes | 17 | `lead-board` `lead-pipeline/close-dates` `lead-pipeline/rules` `manual-lead-quotes` `private-estimate-publication-copy` `project-quote-context` `quote-change-requests` `quote-choices` `quote-create` `quote-line-convert` `quote-line-decisions` `quote-line-response` `quote-link` `quote-proposals` `request-quotes` `estimate-schedule` `file-import` |
| (b) bitácora y avances | 11 | `daily-log-autofill` `daily-log-automation` `daily-log-crew` `daily-log-discussion` `daily-log-duplicate` `daily-log-file-reconciliation` `daily-log-files` `daily-log-settings` `daily-logs` `work-updates` `work-activity` |
| (b) contratos, cambios y firma | 8 | `contracts` `contract-print` `work-changes` `work-changes-print` `esign` `esign-file` `esign/mock-sign` `integrations/webhooks/esign` |
| (b) compras y proveedores | 16 | `bids` `bid-portal` `bid-portal-links` `bid-portal/files` `bid-portal/questions` `company-vendors` `po-portal` `purchase-order-print` `purchase-order-sources` `purchase-order-tools` `purchase-order-tracking` `purchase-order-vendor-links` `subcontractors` `subcontractors/files` `sub-portal` `sub-portal/files` |
| (b) selecciones, asignaciones y planos | 13 | `allowance-surcharge` `allowances` `allowances-print` `floor-plans` `mood-boards` `selection-boards` `selection-tracker-views` `selections` `selections-print` `selections-tracking` `selections-visibility` `takeoffs` `ai-takeoff-review` |
| (b) contabilidad, crédito y factura electrónica | 8 | `accounting` `accounting-export` `credit-ledger` `credits-retainers` `work-profitability` `einvoice` `einvoice-file` `invoice-einvoice` |
| (b) cobros en línea, en pausa | 3 | `pay` `payment-links` `integrations/webhooks/tilopay` (la llama el servicio de cobros, no el sitio) |
| (b) lo demás | 14 | `company-meetings` `meeting-types` `marketing` `marketing-lists` `notification-schedule` `person-workdays` `project-menu` `project-schedule` `time-activity-defaults` `time-activity-members` `time-clock` `work-email-log` `work-sidebar` `workspace` |
| (c) | 2 | `reservations` y `company-daily-log-files`: en `src` no las pide ninguna pantalla ni otra ruta; solo las nombran guiones de revisión. No se borran |

Se buscó quién llama a cada una por su dirección en `src`, `scripts` y las migraciones, y si ese archivo se llega a usar desde una página. `bid-portal/files` parece suelta y no lo está: el portal arma su dirección por partes.

Las solicitudes funcionan con perfil público o sin él.

Encendido, tres cosas se dicen distinto, todas de la sección 4: quién hizo unas horas, la clave de esa persona en el informe, y una llave usada con otros datos (400 en vez de 409). En el equipo, un cambio de quien administra queda a su nombre y no al del dueño; en `catalog`, un cambio de productos hecho por alguien del equipo no deja nota en la actividad.

**El resumen de un trabajo** cuenta como cero lo que el objeto no tiene: contratos, bitácora, avances, cambios de obra, selecciones, asignaciones y notas de crédito. Un negocio que use algo de eso se queda en la base.

**Lo conectado el 30-dic-2026** (`billed.ts`, `billing.ts`, `punchlist.ts`, `templates.ts`, `crew.ts`, `crewtalk.ts`, `projectview.ts`, `filementions.ts`, `cover.ts`, `recurring.ts`, `filenotes.ts`):

- **Cobrar por avance** (`work-billing`): horas, gastos y cuotas de un trabajo en un cobro, cada una una sola vez.
- **Listas de tareas** (`work-punchlist`) y sus plantillas.
- **Colaboradores de un solo trabajo** (`team`): entran con su código, ven solo ese trabajo y comentan sus tareas. El índice dice en qué negocios están (`crew`, migración 0079).
- **Lo que ve el cliente:** sus finanzas, el resumen, la bitácora y cómo se presenta su trabajo. La bitácora sale vacía: un negocio con bitácora se queda en la base.
- **Mencionar a alguien y anotar en un archivo.** Las notas de la biblioteca del negocio siguen en la base, con sus archivos.
- **Cobros que se repiten:** nada se hace solo; el negocio pide el de cada día y hay uno por día.

**Lo que llega sin cuenta** (`arrivals.ts`): `/sitio/<nombre>` y el formulario de contacto. La página sigue en la base; el cliente y la solicitud se escriben donde está el negocio. Si no se sabe dónde está, o si va de camino, se dice "Intente de nuevo" y no se escribe en ninguno. En un negocio pasado el sitio no ofrece la casilla de recibir promociones: las listas de correo siguen en la base.

**Nadie escribe por detrás:** `tests/pro-core/sin-puerta.test.mjs` busca en todo `src` lo que escribe una tabla que viaja, directo o por una función de la base. Tiene que pasar por la puerta o estar en su lista, con el motivo. Una ruta nueva de `/api/pro` sin sesión también falla hasta que diga por qué.

**La edición y los módulos** se guardan en la base (`editions`) y el objeto se entera antes de responder que se guardó. Si no contesta, se pide reintentar con la misma operación. `compare` lo dice en `behind` y con `same: false`; `index` se lo vuelve a contar. No detiene `finish`: la base es la que manda en eso.

**Carpetas de la biblioteca** (`company-folder-access`): las carpetas y sus archivos siguen en la base, y quién abre cada una está en el objeto, con su equipo. Una carpeta que ya se borró no detiene el regreso.

**Esperan también** `connectors`, `ads-tracking` y, de `company-portfolio`, las visitas y publicar un trabajo nuevo: leían las filas de antes. Lo ya publicado se ve y se puede retirar.

**Aviso al cobrar** (`over-agreed.tsx`, con el interruptor apagado o encendido): si el cobro, con los que ya hay, pasa de lo acordado, se dice antes de guardarlo. No lo impide, porque puede haber trabajo adicional.

Lo que ahí se dice distinto: el objeto no sabe si la cuenta de un colaborador está suspendida hasta que esa persona entra; lo que cambia quien administra queda a su nombre; el cronómetro de un colaborador de un solo trabajo no se inicia desde el negocio; y los avisos de una cuenta eliminada se borran.

Copiar un archivo de la biblioteca a un trabajo (`company-files`) se rechaza y no se ofrece en un negocio pasado: el trabajo ya no está ahí.

## 8. El pase de un negocio completo

Escrito y probado en esta computadora; **nunca corrido contra una base de verdad**. `transfer.ts` es un mapa que sirve para los dos sentidos.

| Paso | Qué hace |
|---|---|
| `go` | Lee dos veces las filas del negocio (si algo cambió en medio, no sigue) y las pone todas juntas en su objeto, o ninguna. Solo si el objeto está vacío, o tiene lo de un pase que nadie usó |
| `compare` | Cuántas filas distintas hay por tabla, sin decir su contenido. Recién pasado: ninguna |
| `back` | Lo que cambió en el objeto, como SQL para leer y correr a mano, en una sola transacción. Solo toca las filas y columnas que cambiaron. Al final revisa las referencias: si falta una, deshace todo |
| `erase` | Borra lo que se llevó al objeto, para empezar otra vez. Con el negocio en su objeto se rechaza (`in_use`). Con `1` tarda 15 segundos: quien todavía recuerde que el negocio estaba ahí lo abriría de nuevo, vacío, y lo que guardara se perdería |
| `index` | Le cuenta otra vez al índice lo de este negocio (sección 9), y al objeto su edición y sus módulos |

Con `1`, el pase cambia además la marca, y nada de esto pide publicar:

| Paso | Qué hace |
|---|---|
| `where` | Dónde está el negocio y desde cuándo |
| `go` | Revisa si puede ir; lo deja en solo lectura; espera 15 segundos; lee, copia, vuelve a leer y compara; llena el índice; y solo entonces lo abre en su objeto. Si algo falla, queda en la base y se borra lo copiado. Si no se sabe si llegó (`not_known`), no borra nada: `where` lo dice |
| `return` | Lo deja en solo lectura en su objeto, para regresarlo |
| `back` | El SQL del regreso. Solo después de `return` |
| `finish` | Compara, y si dicen lo mismo lo abre en la base. Si no (`different`), sigue en solo lectura |
| `cancel` | En lugar de regresar, se queda en su objeto |

Entre `return` y `finish`, lo que se anota solo por mirar (que el cliente abrió su cita, el número de un cobro) se responde y no se guarda, para no detener `finish`.

Dos `go` a la vez: el segundo recibe `already`. `go` rechaza (`still_written_outside`) a un negocio que usa algo que en la base todavía se escribe desde afuera: contratos, notas de crédito, cambios, selecciones, asignaciones, órdenes de compra, licitaciones, subcontratistas, firmas electrónicas, enlaces de pago o las cotizaciones de antes. `"anyway": true` no lo pasa; `"everything"` sí, y es solo para una cuenta de prueba.

**Ensayo completo en esta computadora:** `node scripts/pro/ensayo-negocio-local.mjs --local`, con la base local encendida. Hace **dos negocios** desechables y una persona que trabaja en ambos, con un día de trabajo cada uno por las rutas del sitio, incluida una venta completa. Pasa uno y deja el otro: mientras va, ese se lee y no se escribe, y el otro sigue. Después compara, abre las mismas pantallas, trabaja otro día en los dos, revisa que nada se cruce, que con la marca sin respuesta no se escriba en ninguno, y que sin el objeto solo se detenga el pasado. Lo regresa, compara, sigue trabajando y borra todo; al final busca las cuentas en todas las tablas y falla si quedó algo. En la ida y en el regreso, cada lado suma por su cuenta lo cotizado, cobrado, pagado, aplicado y gastado, y tiene que dar lo mismo. Al final hace otra ida y otro regreso con cuatro guardando cobros sin parar, desde dos copias del sitio con su propio recuerdo: lo que se dijo guardado tiene que estar donde está el negocio, una vez, y lo rechazado en ninguno. Lo mismo, sin Docker, en `tests/pro-core/lugar.test.mjs`. Se niega si la dirección no es `http://127.0.0.1:54321` o si Docker está en otra computadora, y no lee ninguna llave (`tests/ci/ensayo-negocio-local.test.mjs`). La sesión, los archivos y los correos son de prueba, y D1 es una base en memoria: no ensaya el inicio de sesión ni R2.

**Ensayo con la cuenta demo, en test:**

1. Aplicar en test las migraciones de D1 0074, 0075 y 0079, y la 970 de Supabase.
2. En el entorno de test de GitHub, agregar ` PRO_NEGOCIO_DO=1` al final de `D1_SWITCHES` (si está `PRO_NEGOCIO_PASE=1`, en su lugar: los dos juntos detienen la publicación), y publicar. **Es la única publicación.** Todos siguen en la base: revisar que "Mi negocio" de cualquier cuenta abre y guarda igual.
3. Con la sesión de administración abierta en test, desde ese mismo sitio: `POST /api/admin/negocio-en-objetos` con `{"owner": "<cuenta>", "action": "go"}`. Dura unos 20 segundos. Si responde `it_waits` o `still_written_outside`, dice qué usa esa cuenta que el objeto no tiene; para la demo, `"anyway": "everything"`.
4. `where` dice `object`; `compare` tiene que dar `same: true`.
5. Usar las pantallas de la sección 7 con esa cuenta, y a la vez otra cuenta sin pasar.
6. Para regresar: `return`; `back`, guardar el SQL fuera del repositorio (tiene datos), leerlo y correrlo en la base de test; `finish`, que tiene que dar `place: "base"`; y `erase`. Entre `return` y `finish` esa cuenta se lee y no se escribe. Para no seguir, `cancel`.

Si nadie cambió nada en el objeto, `back` sale sin cambios y basta `return` y `finish`: las filas de la base no se tocan nunca al ir.

**Lo que se queda en la base** (`it_waits`; `message` lo dice en palabras, y `missing`, parte por parte): lo que lista `ELSEWHERE` en `transfer.ts` (contratos, notas de crédito, bitácora, compras, selecciones, campañas de anuncios, firmas electrónicas, calendario conectado, cotizaciones de antes y otros). Los productos, los paquetes de servicios y la biblioteca de archivos no lo detienen: siguen en la base para todos y se usan desde ahí; cobros de cotizaciones de la herramienta pública, con materiales o con impuestos de factura electrónica; materiales de un trabajo; gastos en otra moneda; horas de un reloj todavía abierto; y lo que dependa de esas filas. Al regresar no se tocan. Una tabla nueva que se apoye en algo que viaja hace fallar `tests/pro-core/pase.test.mjs` hasta que tenga su lugar.

**Recordatorios al regresar:** los dados en el objeto vuelven como recibos, así no se mandan otra vez. Desde `finish` ya los da la base. Entre `return` y `finish`, un recordatorio cuyos 15 minutos caigan ahí puede no salir: correr el SQL enseguida.

**Lo que no viaja o llega distinto:**

- las llaves de los cambios ya hechos: repetir después del pase uno de antes lo hace de nuevo;
- los historiales que ninguna pantalla muestra (plan de un trabajo, tipos y etiquetas, horas, roles propios), en ninguno de los dos sentidos;
- quién escribió una nota de cobro, un mensaje o unas horas: queda a nombre del dueño, con el nombre que ya decía;
- un cobro cuyo trabajo tiene otro dinero que cuando se hizo sigue diciendo que cambió; si solo cambió otra cosa (el nombre del trabajo, los datos del cliente), deja de decirlo;
- los enlaces de cotización hechos en el objeto dicen a qué negocio pertenecen y la base no tiene lugar para eso: al regresar dejan de abrir y hay que mandarlos otra vez (`linksToSendAgain` dice cuántos). Los de antes siguen;
- un archivo dado a alguien que después eliminó su cuenta regresa como no compartido;
- los disparadores de la base no corren al regresar: los tiempos por etapa (`pro_lead_stage_*`) y las horas ya cobradas (`pro_invoice_billing_items`) no se recalculan.

El pase también llena el índice (sección 9): su equipo, sus invitaciones abiertas y lo que otras personas tienen en él.

## 9. El índice en D1

Dónde está cada negocio (0075) se explica en la sección 5; esto es otra cosa. Migraciones 0074 y 0079 de `contratacr-datos` (reversas: `docs/infra/rollback/d1_0074_pro_index.sql` y `d1_0079_pro_index_crew.sql`; la 0079 agrega a los colaboradores de un solo trabajo, `crew`). Dice **a qué negocio preguntar**, nunca si alguien puede: eso lo decide el objeto en cada pedido. Solo identificadores, estado y horas: ni textos, ni nombres, ni correos, ni teléfonos, ni montos.

| Tabla | Qué tiene |
|---|---|
| `pro_index` | Persona a negocios (`member`), marca del código de invitación a negocio (`invite`), y qué negocio tiene cada solicitud (`request`) cada cotización dada a una cuenta (`quote`) y cada archivo compartido (`given`) |
| `pro_index_closed` | Negocios borrados, para que un mensaje viejo no los traiga de vuelta |
| `pro_tasks` | Lo que el sitio tiene que hacer por el negocio: avisar (`notice`) o borrar un archivo (`file`) |

- **Quién lo escribe:** el Worker del negocio, desde `outbox` (`deliver.ts`), justo después del cambio. El enlace `DATOS_D1` se lo pone `business-binding.mjs wrangler.negocio.jsonc`. Si D1 falla, el cambio ya quedó hecho y se reintenta con una alarma, cada vez más espaciada, hasta una hora.
- **Orden:** cada fila recuerda de qué apertura del negocio (`life`) y de qué mensaje (`n`) viene. Uno más viejo, o el mismo otra vez, no cambia nada. Lo que se fue queda marcado dos días; quien salió de un equipo queda marcado hasta que elimine su cuenta, para avisarle también a ese negocio.
- **Quién lo lee:** `where-today.ts`. Sin tabla, el sitio sigue sin esa parte; con tabla y sin respuesta, dice que no se pudo. La lista de "negocios donde participa" pregunta a cada negocio (`team.mine`): si uno no contesta, no se da una lista incompleta.
- **Lo de una persona en varios negocios** (`database-person.ts`): la página se arma con el índice y cada negocio da lo suyo, solo a la cuenta que entró. Si uno no contesta, la lista entera dice que no se pudo. Para una sola cosa se pregunta primero al negocio propio y después al que diga el índice. Quien trabaja en el negocio de otro no ve ahí lo de la cuenta de su dueño.
- **`pro_tasks`:** cada cosa se hace una vez. La que falla espera cada vez más, hasta una hora, y no detiene a las otras.
- **Si se hizo la tabla después, o se hizo de nuevo:** `POST /api/admin/negocio-en-objetos` con `"action": "index"` por cada negocio la llena otra vez. No toca nada del negocio.
