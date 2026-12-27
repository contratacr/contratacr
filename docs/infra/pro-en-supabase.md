# Lo que Contratacr Pro le pide a Supabase

Fecha: 2026-12-25. Es **solo una cuenta**: no hay código, tablas ni variables cambiados. Completa la línea "Contratacr Pro: todas" de `lo-que-queda-en-supabase.md`. Los dos caminos para sacarlo de Supabase están en `pro-a-cloudflare.md`; aquí está cuánto pide cada pantalla y en qué orden conviene moverlo.

## 1. En una línea

**Hoy Pro no pesa.** En producción solo entra el equipo (`PRO_ACCESS=admins`), y en test también desde el 2026-12-16. Todo lo que sigue es lo que pediría **una persona usando esa pantalla**: el peso real hoy es ese número por las pocas personas del equipo que lo abren. Sirve para saber qué pasaría al abrirlo, no para ahorrar ahora.

Tres cosas que la cuenta deja claras:

1. **Dos de cada tres consultas de Pro no son de Pro: son el permiso.** Cada pedido a `/api/pro` gasta 3 o 4 consultas en confirmar la sesión, la cuenta y el rol, y 1 o 2 en los datos.
2. **Tres pantallas piden por reloj**, y una de ellas (los mensajes de un trabajo) pide más que Mensajes abierto.
3. **Ningún módulo está aislado.** Todos escriben tablas que otros módulos leen. No hay un módulo que se pueda mudar solo a otra base.

## 2. Cómo se contó

`node scripts/pro/count-supabase.mjs` lee el código y no abre ninguna base. Sigue cada ruta de `/api/pro` hasta sus llamadas `.rpc()`, `.from()` y de sesión; sigue cada función SQL en `supabase/migrations` hasta sus tablas; y sigue cada pantalla hasta los pedidos que hace. `--route=<nombre>` y `--screen=<componente>` muestran el detalle, `--modules` la tabla de la sección 7 y `--json` todo.

| Número | Qué es |
|---|---|
| Pedidos | llamadas del navegador a `/api/pro` |
| Consultas "a a b" | `a`: las que hace siempre ese pedido. `b`: todas las que tiene escritas; un pedido real queda en medio, según la vista o la acción que lleve |
| Al abrir | lo que piden la pantalla y las partes que siempre dibuja |
| Con todas sus partes | además, lo que se dibuja con una condición: pestañas, ventanas, paneles. Nadie lo abre todo en una visita |

Es una lectura del código. Subestima lo que se pide por un camino que el contador no sigue, y por eso algunas pantallas salen en 0 al abrir: ahí vale la segunda columna.

| | Cantidad |
|---|---|
| Rutas en `/api/pro` y métodos | 288 y 500 (266 de lectura, 234 de escritura) |
| Funciones SQL que las rutas nombran | 717 |
| Tablas `pro_*` en las migraciones | 614 |
| Tablas a las que llegan las rutas | 639, con las de fuera de Pro |
| Consultas escritas en todas las rutas: datos | 598 a 1 169 |
| Consultas escritas en todas las rutas: permiso | 1 723 |
| Escrituras que además piden el límite de uso | 202 de 234 |

## 3. Lo que cuesta cada pedido

| Parte | Consultas | De dónde |
|---|---|---|
| Sesión | 1 | cuentas de Supabase. Pro pregunta siempre, a propósito (`sesion-en-d1.md`, sección 3) |
| Cuenta activa y rol | 1 | `profiles` |
| Que el rol de administración es de verdad | 1 | `profiles`, otra vez |
| Profesional suspendido, en las rutas que usan `proApiAccess` | 1 | `professionals` |
| Módulo de la edición, en las que lo exigen | 1 | `pro_has_module` |
| Rol en el negocio, solo para quien trabaja en el negocio de otra persona | 1 | `pro_team_route_authorize`, en el middleware |
| Límite de uso, en casi toda escritura | 1 | `app_rate_limit_take`; pasa a Durable Objects (`docs/pro/rate-limits.md`), listo y apagado |
| **Los datos** | **1 a 2** | una función `pro_*`, a veces dos |

**Construido y apagado el 2026-12-27:** todo lo del permiso en una pregunta (`pro-permiso-una-pregunta.md`, secciones 8 y 9). Una lectura queda en 3 (cuentas, permiso y datos) y una escritura en 3 más el límite de uso. Lo que sigue es lo de hoy.

Una lectura típica: **4 a 5**. Una escritura: **6 a 7**. De los 500 métodos, 449 gastan 3 o 4 consultas en el permiso; solo 5 no gastan ninguna (son públicos, con su propio enlace o firma).

## 4. Pantallas, por peso al abrir

Consultas de una persona al abrir la pantalla una vez, con el permiso incluido y sin el límite de uso.

**El panel**

| Pantalla | Al abrir: pedidos | Consultas | Con todas sus partes | Acciones distintas |
|---|---|---|---|---|
| Facturación | 7 | 35 a 43 | 129 a 152 | 19 |
| Citas | 6 | 33 a 38 | con el trabajo adentro: ver abajo | 127 |
| Solicitudes | 6 | 24 a 47 | 278 a 438 | 37 |
| Archivos | 5 | 24 a 29 | 56 a 70 | 11 |
| Pagos | 4 | 20 a 26 | 25 a 31 | 2 |
| Tareas | 5 | 19 a 32 | 40 a 62 | 6 |
| Avisos y mensajes de clientes | 4 | 16 a 18 | 16 a 18 | 4 |
| Equipo | 3 | 10 a 20 | 125 a 247 | 17 |
| Estadísticas | 2 | 9 a 11 | 27 a 29 | 2 |
| Inicio de Pro | 1 | 8 a 10 | 35 a 56 | 1 |
| Lo que acompaña a toda sección: cronómetro y aviso de equipo | 2 | 8 a 9 | 8 a 9 | 1 |
| Clientes y Productos | 1 | 8 a 12 | con el trabajo adentro | 121 |
| Horas | 2 | 8 a 9 | 8 a 9 | 1 |
| Gastos | 1 | 5 | 19 | 3 |
| Proyectos | 1 | 4 | 8 | 3 |
| Edición de Pro | 1 | 4 a 5 | 4 a 5 | 2 |
| Cotizaciones | 1 | 4 a 7, a mano | 100 a 165 | 12 |

**Negocio** (`?empresa=`)

| Vista | Al abrir: pedidos | Consultas | Con todas sus partes |
|---|---|---|---|
| Correo, anuncios, integraciones, conectores y automatización (cerradas como "Próximamente") | 7 | 34 a 38 | 45 a 49 |
| Plantillas | 5 | 25 a 36 | 33 a 48 |
| Categorías | 3 | 13 a 14 | 17 a 18 |
| Sitio web | 2 | 9 | 9 |
| Trabajos realizados | 2 | 8 a 10 | 8 a 10 |
| Ayuda, formación y soporte | 2 | 8 | 8 |
| Factura electrónica | 2 | 7 a 11 | 7 a 11 |
| Resultados de marketing | 1 | 5 | 21 a 27 |
| Proveedores, Documentos con su marca, Reuniones | 1 cada una | 4 cada una | 4 |
| Contabilidad | sin contar | – | 12 a 20 |
| Importar listas, Perfil público, Formulario de contacto | sin contar | – | – |

**Un trabajo abierto** (`/dashboard/pro/trabajo/<id>`). La página gasta 5 a 8 consultas en dibujarse, y después cada sección:

| Sección | Al abrir: pedidos | Consultas | Con todas sus partes |
|---|---|---|---|
| Vista del cliente | 20 | 94 a 137 | 148 a 226 |
| Resumen y marco del trabajo | 12 | 53 a 66 | 65 a 82 |
| Bitácora y avances | 9 | 42 a 95 | 94 a 188 |
| Notas, reuniones, correo y detalles | 6 | 26 a 27 | 35 a 38 |
| Selecciones | 6 | 25 a 38 | 52 a 69 |
| Cronograma | 4 | 18 a 22 | 26 a 30 |
| Costos y presupuesto | 4 | 17 a 19 | 17 a 19 |
| Horas | 4 | 17 a 19 | 17 a 19 |
| Órdenes de compra | 4 | 16 a 17 | 39 a 46 |
| Archivos | 3 | 14 a 21 | 26 a 37 |
| Créditos | 3 | 12 | 12 |
| Planos y mediciones, Licitaciones | 2 cada una | 8 a 10 | 16 a 29 |
| Presupuestos, Asignaciones, Cambios, Entrega | 1 cada una | 5 a 6 | 5 a 14 |
| Facturas, Mensajes, Tableros de ideas, Subcontratistas | 1 cada una | 4 a 9 | 4 a 67 |
| Tareas, Contratos | sin contar | – | 52 a 85 y 4 |

Abrir un trabajo en su resumen son unas 60 a 75 consultas. Es la pantalla más cara de Pro, y Citas, Clientes y Solicitudes la abren adentro.

**Páginas que dibuja el servidor**

| Página | Al dibujarla | Luego, en el navegador |
|---|---|---|
| `/dashboard/pro` | 4 a 13 | 4, y la sección que abra |
| `/dashboard/pro/trabajo/<id>` | 5 a 8 | las secciones de arriba |
| `/dashboard/pro/menu` | 5 a 9 | 0 |
| `/dashboard/pro/lugar`, `/reservas-mesa` | 3 a 7 | 0 |
| `/dashboard/pro/equipo` | 0 a 1 | 14 a 24 |
| `/dashboard/pro/inventario/vehiculos`, `/inmuebles` | 0 a 1 | 13 |
| `/dashboard/mi-proyecto/<id>` (el cliente) | 4 a 5 | 5 a 13 |
| `/dashboard/subcontratista`, `/licitacion-proveedor`, `/orden-proveedor`, `/formulario-contacto/<id>` | 0 a 1 | 2 a 5 |
| `/sitio/<slug>` | 1 | 0 |
| `/pagar`, `/baja-pro`, `/confirmar-pro`, `/contratacr-pro`, `/dashboard/cotizaciones`, `/dashboard/pro/asistente` | 0 a 2 | 0 |

## 5. Con la pantalla abierta

Revisado a mano, reloj por reloj. Todos se detienen con la pestaña oculta. Pro **no usa tiempo real**: lo que cambia se ve por reloj o al volver a la pestaña.

| Pantalla | Qué repite | Cada pedido | Por minuto | Por hora |
|---|---|---|---|---|
| Un trabajo abierto, en cualquier sección | el globo de mensajes sin leer, cada 30 s | 4 a 5 | 8 a 10 | 480 a 600 |
| Trabajo › Mensajes, con una conversación abierta (también el cliente, en su proyecto) | la conversación y sus archivos, cada 20 s; con algo sin leer, además una escritura | 4 a 5 y 5 a 6 | 27 a 33 | 1 620 a 1 980; con el globo, 2 100 a 2 580 |
| Citas | el documento entero del negocio (`/api/pro/workspace`), cada 30 s | 5 | 10 | 600 |
| Equipo, para quien colabora en un trabajo | sus avisos de tareas y sus menciones en archivos, cada 60 s | 3 a 7 y 3 a 6 | 6 a 13 | 360 a 780 |
| Conectores, solo probadores internos con una sincronización activa | una escritura cada 60 s | 6 a 21 | 6 a 21 | – |
| Correo masivo, cerrada como "Próximamente", solo con una campaña programada | una escritura cada 30 s | 5 a 8 | 10 a 16 | – |
| Las demás | nada por reloj | – | 0 | 0 |

Los relojes de 1 s y 10 s solo mueven la hora en pantalla. Además, unas 20 partes vuelven a pedir lo suyo cada vez que la persona regresa a la pestaña.

**La conversación de un trabajo pide de 7 a 9 veces lo que pide Mensajes abierto** (300 por hora con `mensajes-relectura.md` encendido). Los archivos se vuelven a pedir en cada vuelta, haya o no mensajes nuevos.

## 6. Por acción

Guardar, mover, enviar o eliminar es un pedido: **6 a 7 consultas** (permiso 3 a 4, límite 1, datos 1 a 2). Las que se salen de eso, con las consultas de datos que tienen escritas:

| Acción | Datos |
|---|---|
| Conectores: sincronizar | 2 a 17 |
| Convertir un archivo | 2 a 12 |
| Crear el enlace de una cotización | 5 a 12 |
| Seguimiento de un trabajo | 6 a 12 |
| Contabilidad: exportar | hasta 10 |
| Pasar una solicitud a trabajo | 2 a 10 |
| Duplicar una bitácora | 4 a 9 |
| Archivos de una solicitud | 1 a 9 |
| Mover una cita | 2 a 8 |
| Crear una reserva | 5 a 8 |

Lecturas con más consultas escritas: contabilidad (3 a 10), seguimiento de un trabajo (5 a 10), solicitudes de cita y cotizaciones (1 a 9).

## 7. Tablas, y qué depende de cuentas, pagos y archivos

Los módulos salen del nombre de la ruta, así que son aproximados.

| Módulo | Rutas | Tablas que toca | Que escribe | Solo suyas | Módulos que tocan lo que escribe | Rutas con pagos | Rutas con archivos |
|---|---|---|---|---|---|---|---|
| Avisos | 4 | 49 | 12 | 8 | 7 | 1 | 0 |
| Equipo y permisos | 4 | 36 | 23 | 9 | 20 | 1 | 0 |
| Asistente e IA | 5 | 20 | 7 | 4 | 16 | 0 | 3 |
| Catálogo e inventario | 7 | 28 | 17 | 11 | 14 | 1 | 1 |
| Horas | 7 | 35 | 23 | 9 | 12 | 3 | 0 |
| Tareas | 8 | 41 | 26 | 19 | 12 | 0 | 2 |
| Bitácora diaria | 9 | 42 | 23 | 12 | 9 | 0 | 3 |
| Integraciones | 10 | 69 | 43 | 5 | 18 | 2 | 0 |
| Negocio en el directorio | 11 | 51 | 32 | 6 | 19 | 2 | 1 |
| Selecciones, tableros y planos | 13 | 65 | 39 | 24 | 13 | 2 | 4 |
| Resumen y preferencias | 15 | 51 | 30 | 19 | 13 | 3 | 1 |
| Clientes | 15 | 77 | 30 | 17 | 19 | 6 | 1 |
| Archivos | 16 | 59 | 42 | 27 | 11 | 2 | 11 |
| Agenda y citas | 17 | 69 | 47 | 25 | 20 | 0 | 0 |
| Compras, licitaciones y subcontratos | 17 | 71 | 42 | 26 | 12 | 13 | 6 |
| Marketing, sitio y formulario | 18 | 83 | 51 | 29 | 14 | 4 | 0 |
| Cotizaciones, contratos y firma | 21 | 85 | 63 | 22 | 19 | 6 | 4 |
| Trabajos y proyectos | 23 | 114 | 41 | 24 | 19 | 5 | 3 |
| Solicitudes | 25 | 78 | 59 | 28 | 19 | 0 | 2 |
| Facturas, pagos y gastos | 41 | 144 | 93 | 44 | 16 | 39 | 5 |

Las tablas a las que más módulos llegan: `profiles`, `professionals` y `pro_memberships` (todos), `pro_work` (20 de 21), `pro_appointment_requests` (16), `pro_clients` y `quotes` (15), `pro_company_members` (14).

**Cuentas.** Todo pedido depende de la sesión y de `profiles`; 258 de las 288 rutas llegan además a `profiles`, `professionals` o `pro_memberships` desde su SQL. Es la dependencia que no se puede cortar por partes.

**Pagos.** 90 rutas llegan a tablas de facturas, pagos, créditos, gastos u órdenes de compra; 39 están en su propio módulo y el resto repartidas: compras (13), clientes (6), cotizaciones (6), trabajos (5). Cobrar en línea está cerrado como "Próximamente": hoy los pagos son registros, no cobros.

**Archivos.** 47 rutas guardan o sirven un archivo. Ninguna usa Cloudinary ni nombra un depósito por su cuenta: todas pasan por el código común de archivos (`src/lib/files`), que hoy guarda en Supabase y tiene R2 listo y apagado (`archivos-r2.md`).

**De fuera de Pro.** Las funciones de Pro leen o escriben `quotes`, `projects`, `notifications`, `reviews`, `reports`, `interaction_events`, soporte (`support_tickets`), el catálogo (`categories`, provincias y cantones) y 30 tablas del directorio (`dir_*`: lugares, reservas, anuncios, marcas).

**Correo.** 7 rutas envían correo.

## 8. Orden propuesto

Primero lo que baja la cuenta sin mover ninguna tabla; después la mudanza, por el camino B de `pro-a-cloudflare.md`. Cada porción cabe en un cambio que se enciende y se apaga sola.

| # | Porción | Qué quita | Depende de | Riesgo |
|---|---|---|---|---|
| 1 | **El permiso en una sola pregunta.** Una función que conteste sesión aparte: cuenta, rol, suspensión y módulo. **Construido y apagado** el 2026-12-26: `pro-permiso-una-pregunta.md` | medido: de 3 o 4 a 1 en las rutas de `proApiAccess`, de 2 a 1 para el equipo en las demás, y nada para quien no es del equipo en las de `proActor` (ya era 1). Las llamadas de sesión no se tocan | cuentas | **Medio.** Es la puerta de todo Pro: tiene que seguir contestando en vivo y negar ante cualquier duda. Se prueba ruta por ruta contra la de hoy |
| 1b | Lo mismo para lo que pregunta el middleware: administración, segundo paso y rol en el equipo (927). **Construido y apagado** el 2026-12-27 | medido en cinco pantallas y dos cambios: de 259 llamadas a 129 para el equipo del sitio | 1 | Medio, igual que la 1 |
| 2 | Límites de uso a Durable Objects | 1 por escritura, en 202 | nada; ya está hecho y apagado | Bajo |
| 3 | La conversación de un trabajo: no volver a pedir los archivos si no hay mensaje nuevo, y un solo pedido para globo y conversación | de unos 2 300 a unos 800 por hora | nada | Bajo. Mismo método que `mensajes-relectura.md` |
| 4 | Citas: preguntar si el documento cambió, no traerlo entero cada 30 s | 600 por hora, y el peso de cada respuesta | nada | Bajo |
| 5 | Avisos del colaborador: una pregunta para tareas y menciones | la mitad de 360 a 780 por hora | nada | Bajo |
| 6 | La pieza de conexión, apagada, y **Resumen** (`overview-layout`) por ella | nada todavía: prueba la conexión, los errores y una escritura | un Postgres local | Bajo. Si falla, se ve el orden de siempre |
| 7 | La copia corta de personas en la base nueva: identificador, nombre, estado, suspensión | – | cuentas; la porción 1 la deja definida | **Alto.** Una cuenta cerrada o eliminada tiene que perder el acceso también allí |
| 8 | Lo que Pro escribe fuera de Pro (`quotes`, `projects`, `notifications`, soporte, directorio): cada escritura por una ruta del sitio y no desde SQL | – | que esas áreas ya manden en D1 | **Alto.** Hoy van en la misma transacción que el cambio de Pro |
| 9 | Archivos de Pro a R2 | 47 rutas dejan de depender de dónde está la base | `archivos-r2.md` encendido | Medio |
| 10 | **Todo Pro a la base nueva, en una noche.** No por módulos: comparten tablas | todas | 6 a 9 | **Alto**, y por eso al final: conteos tabla por tabla y ensayo de regreso |
| 11 | Abrir Pro al público | – | 10 medido | – |

**Por qué este orden.** Las porciones 1 a 5 valen aunque Pro nunca salga de Supabase, y son las únicas que cambian la cuenta el día que se abra. La 1 es la que más quita y la que más cuidado pide. Las 6 a 10 no bajan nada hasta la última.

**Lo que no conviene:** mudar un módulo "pequeño" a D1 para probar. El de menos rutas, Avisos, lee 49 tablas de otros siete módulos.

## 9. Sin comprobar

- El tráfico real y cuántas personas del equipo abren Pro.
- Cuánto tarda y cuánto lee cada función SQL: aquí una función es una consulta, sea liviana o no.
- Las pantallas que salen en 0 al abrir, y las acciones: se contaron las distintas, no cuántas veces se usan.
- Los módulos: salen del nombre de la ruta.
- Una función creada por un bucle en SQL, y lo que hacen los disparadores, no se cuentan.
- El número de consultas del permiso para quien no es del equipo: cambia la comprobación del rol por la de la membresía, y queda en lo mismo.
