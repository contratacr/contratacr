# Pro fuera de Supabase: los dos caminos

Fecha: 2026-12-25. Paso 8 de `salida-de-supabase.md`. Es un análisis: no hay código, cuentas ni cambios hechos. Contado en `src/` y en `supabase/migrations`, no en la base. Los precios y límites se leyeron hoy en las páginas oficiales enlazadas.

**Recomendación: camino B, con un Postgres aparte y gratis mientras Pro solo lo vean administradores.** Detalle en la sección 5.

## 1. Inventario

| | Cantidad |
|---|---|
| Tablas `pro_*` | 614 |
| Funciones `pro_*` | 1 586 (unas 36 800 líneas de SQL; 199 son de triggers) |
| Funciones que el sitio nombra | 785; 710 con llamada directa. De las 785, 317 escriben ellas mismas; otras escriben por medio de una interna |
| Lecturas y escrituras directas de tablas `pro_*` | 154 lugares |
| Archivos que las usan | 304: 267 rutas de API, 25 de `lib/pro`, 12 más |
| Rutas en `/api/pro` | 288 |
| Triggers y políticas escritas sobre tablas `pro_*` | 261 y 34, más las creadas por bucle |

**Transacciones.** Cada llamada es una sola transacción con sus comprobaciones adentro.

| Usa | Funciones |
|---|---|
| Candado por clave (`pg_advisory_xact_lock`) | 270 |
| Filas bloqueadas (`for update`) | 233 |
| Bloques que atrapan un error y siguen | 135 |
| Bucles | 309 |

**Módulos.** "Dependen de él": funciones de otros módulos que usan sus tablas. El módulo se tomó del nombre, así que es aproximado.

| Módulo | Tablas | Funciones | Llamadas por el sitio | Dependen de él |
|---|---|---|---|---|
| Resumen (orden del panel) | 3 | 6 | 2 | 0 |
| Menú | 6 | 22 | 4 | 0 (lo lee la ficha pública) |
| Tableros de ideas | 7 | 19 | 9 | 0 |
| Planos | 4 | 13 | 5 | 1 |
| Marketing | 14 | 27 | 8 | 1 |
| Asistente | 9 | 25 | 14 | 0 |
| Firma | 5 | 20 | 9 | 2 |
| Inventario y catálogo | 14 | 15 | 12 | 26 |
| Horas | 12 | 26 | 16 | 12 |
| Tareas | 10 | 26 | 16 | 4 |
| Licitaciones | 15 | 39 | 17 | 5 |
| Agenda y citas | 25 | 45 | 23 | 91 |
| Bitácora diaria | 22 | 70 | 40 | 15 |
| Equipo y permisos | 23 | 47 | 26 | 26 |
| Archivos de la empresa | 28 | 59 | 32 | 43 |
| Clientes potenciales | 45 | 136 | 74 | 18 |
| Facturas y pagos | 57 | 154 | 55 | 24 |

Los módulos no están separados: 205 funciones usan `pro_work`, 78 `pro_work_tasks` y 56 `pro_clients`.

**Lo que une a Pro con el resto**
- 403 tablas de Pro apuntan a `profiles` (la persona) y 118 funciones la leen; 35 leen `professionals`.
- Unas pocas funciones escriben fuera de Pro: cotizaciones, avisos, soporte y la ficha del profesional.
- 15 funciones que no son de Pro usan sus tablas: el menú y los anuncios públicos, los permisos de un negocio y avisos de citas y propuestas.

**Permisos por negocio.** El navegador nunca llega a estas tablas.

| Capa | Dónde |
|---|---|
| Quién es la persona y si su cuenta está activa | `proActor` (`src/lib/pro/route-common.ts`) |
| En qué negocio trabaja, con qué rol y qué módulo incluye | `proWorkspaceGate`, antes de toda ruta de `/api/pro`: pregunta a `pro_team_route_authorize` |
| Costos, márgenes y reportes: solo dueño, administrador y encargado | `proInternalFinanceAllowed` |
| Que la fila sea de ese negocio o de ese cliente | dentro de cada función SQL (979 reciben al dueño o a la persona) |

La última es la que más pesa: en D1 hay que volver a escribirla y probarla función por función.

## 2. Camino A: Pro a D1, por módulos

| | |
|---|---|
| Tamaño | **L, el mayor de todo el plan.** 785 funciones que el sitio nombra, con las internas que ellas usan, pasan de SQL a TypeScript, más 199 funciones de trigger |
| Costo mensual | $0 más, si cabe en lo incluido en el plan pagado de Workers que ya se usa ([mínimo $5](https://developers.cloudflare.com/workers/platform/pricing/)): 25 000 millones de filas leídas, 50 millones escritas y 5 GB ([precios](https://developers.cloudflare.com/d1/platform/pricing/)). Esos cupos se comparten con las demás copias en D1 |
| Límites | 10 GB por base, sin ampliación; una consulta a la vez por base; 100 columnas por tabla y 100 valores por consulta; 30 s por consulta o lote ([límites](https://developers.cloudflare.com/d1/platform/limits/)). Hoy la tabla más ancha de Pro ronda 33 columnas |
| Regreso | por módulo, con su variable, mientras Supabase mande. Cuando mande D1, hay que copiar de vuelta lo escrito |

**Riesgos**
- **Escrituras a medias.** D1 no abre transacciones: solo lotes que se guardan enteros o nada, y un `update` que no encontró la fila no deshace el lote ([documentación](https://developers.cloudflare.com/d1/worker-api/d1-database/)). Los 270 candados y 233 bloqueos necesitan otro diseño, sobre todo en facturas, pagos y existencias.
- **Permisos.** Un olvido en una función mostraría datos de otro negocio.
- **Módulos cruzados.** Trabajos, clientes y tareas tienen que moverse casi juntos; mientras tanto, dos bases.
- **Peso del Worker.** Esa lógica entra al código, que ya tiene un tope de tamaño.
- **Dinero.** Los montos decimales y redondeos se calculan distinto en SQLite.

## 3. Camino B: Pro en un Postgres aparte, por Hyperdrive

| | |
|---|---|
| Tamaño | **M.** Las tablas y funciones se restauran casi iguales. Lo nuevo: la conexión, lo que hoy llega de fuera de Pro y las pruebas |
| Costo de Hyperdrive | $0: incluido, sin tope de consultas en el plan pagado y sin cobro por transferencia ([precios](https://developers.cloudflare.com/hyperdrive/platform/pricing/)) |
| Límites de Hyperdrive | 60 s por consulta, 100 bases y hasta unas 1 500 conexiones ([límites](https://developers.cloudflare.com/hyperdrive/platform/limits/)) |
| Regreso | volver a apuntar la conexión. Como los dos lados son Postgres con las mismas tablas, lo escrito vuelve con un respaldo normal |

**Dónde vive ese Postgres**

| Opción | Al mes | Límites |
|---|---|---|
| **Neon Free** | **$0** | 1 GB por proyecto, 100 horas de cómputo (CU) y 5 GB de salida; se duerme a los 5 minutos y despierta en unos cientos de milisegundos; restaurar, hasta 6 horas atrás. Al pasar las horas o la salida **se detiene**, no cobra ([planes](https://neon.com/docs/introduction/plans), [reposo](https://neon.com/docs/introduction/scale-to-zero)) |
| Neon Launch | por uso, sin mínimo | $0,106 por hora de CU, $0,35 por GB; restaurar hasta 7 días. Ejemplos de Neon: $2,31 con poco uso, $23,47 con uso moderado ([precios](https://neon.com/pricing)) |
| PlanetScale Postgres | desde $5 un nodo, $15 con réplicas | 512 MB de memoria; respaldos y espacio adicional aparte ([precios](https://planetscale.com/pricing)) |
| Supabase Free (dejar ahí solo Pro) | $0 | 500 MB; se pausa tras una semana sin uso; sin respaldos ([precios](https://supabase.com/pricing)) |
| Supabase Pro | desde $25 | 8 GB, respaldo diario de 7 días |

**Riesgos**
- **La caché de Hyperdrive viene encendida** (60 s, y 15 s más mientras renueva; [documentación](https://developers.cloudflare.com/hyperdrive/concepts/query-caching/)). Para Pro se crea apagada: un permiso retirado no puede seguir valiendo.
- **Candados.** Solo sirven los que duran una transacción ([documentación](https://developers.cloudflare.com/hyperdrive/reference/supported-databases-and-features/)). Pro usa solo de esos: 270, y ninguno de sesión.
- **La conexión cambia.** Hoy el código llama por la API web de Supabase. Hace falta una sola pieza que conteste igual a `rpc` y `from`, con los mismos códigos de error: `proDbError` depende de ellos.
- **Personas.** Se necesita allí una copia corta de `profiles` y `professionals` (identificador, nombre, estado), que se actualice cuando cambien y que respete la eliminación de cuenta. Es el trabajo delicado de este camino.
- **Un proveedor más** y una distancia más: conviene la misma zona que hoy y fijar ahí el Worker de `/api/pro`.
- **El plan gratis no sirve para abrir al público:** se detiene al llegar al tope y casi no permite restaurar.

## 4. Comparación

| | A. D1 | B. Postgres aparte |
|---|---|---|
| Trabajo | L | M |
| Al mes hoy | $0 más | $0 |
| Al mes con Pro abierto | $0 más, si cabe | unos $5 a $25, según uso |
| Riesgo en permisos y dinero | alto: todo se escribe de nuevo | bajo: mismas funciones |
| Regresar | fácil por módulo al inicio, difícil al final | fácil siempre |
| Proveedores | solo Cloudflare | uno más |

## 5. Recomendación

**Camino B, empezando en Neon Free ($0).** Hoy Pro solo lo ven administradores: cabe en un plan gratis y no justifica escribir de nuevo 785 funciones. No se paga nada hasta abrir Pro; ese día se pasa a un plan por uso con respaldos. Si más adelante un módulo crece y conviene, se puede llevar a D1 por separado: B no cierra esa puerta.

No hay prisa: Pro puede quedarse donde está hasta que el resto haya salido de Supabase. Lo que sí conviene adelantar es la pieza de conexión.

**Primer módulo: Resumen** (el orden de las tarjetas del panel). Son 3 tablas, 6 funciones, 2 llamadas y una sola ruta, `/api/pro/overview-layout`; nadie depende de él y, si algo falla, solo se ve el orden de siempre. Aun así prueba todo lo nuevo: conexión, errores, permiso de la persona y una escritura con historial.

**Orden**

| # | Qué | Listo cuando |
|---|---|---|
| 1 | La pieza de conexión, detrás de una variable apagada, contra un Postgres local | la ruta de Resumen contesta igual por los dos caminos |
| 2 | Lista exacta de lo que Pro necesita de fuera (`profiles`, `professionals`, avisos, cotizaciones) y su copia corta | una cuenta suspendida o eliminada pierde el acceso también allí |
| 3 | Restaurar **todo** Pro en el Postgres aparte, en test, y encender solo Resumen | "otra cuenta no puede" pasa contra la base nueva |
| 4 | El resto en un solo cambio, porque los módulos comparten tablas | conteos iguales tabla por tabla; ensayo de regreso hecho |
| 5 | Producción, la noche del cambio (paso 10) | — |

**Lo decide el dueño antes del punto 3:** abrir la cuenta del proveedor. Para el 1 y el 2 no hace falta.

## 6. Sin comprobar

- Cuántas tablas y funciones hay en la base real y cuánto pesa Pro: hay que medirlo antes de confiar en 1 GB.
- Que las conexiones guardadas de Hyperdrive dejen dormir a Neon: su página no lo dice. Si no lo hacen, 100 horas de CU al mes no alcanzan.
- Las condiciones de uso comercial del plan gratis de Neon: la página leída no las trata.
- Extensiones y funciones propias de Supabase que use Pro (18 funciones nombran `auth.uid()`; 34 menciones a `digest`), y la versión de Postgres.
- Tiempos reales desde Costa Rica y el peso del conector en el Worker.
- Los módulos y las cantidades por módulo salen de los nombres; una función creada por bucle no se cuenta.
