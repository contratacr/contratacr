# Auditoría de "Administrar mi negocio" (fase 1)

25 de diciembre de 2026. Solo local: base Supabase local con las 496 migraciones, negocio de ejemplo ficticio sembrado con `scripts/pro/demo/seed-pro-demo.mjs local`, servidor de desarrollo en `127.0.0.1:3185`. No se tocó test ni producción. No se rediseñó nada: esta fase mide, fija el contrato y deja el candado.

- Contrato: `docs/pro/contrato-visual-mi-negocio.md`.
- Candado: `scripts/ci/verify-contrato-mi-negocio.mjs` y `tests/ci/contrato-mi-negocio.test.mjs` (modo informe).
- Capturas: 198 imágenes (99 pantallas × teléfono 390×844 y computadora 1280×800), fuera del repositorio, en la carpeta local `mi-negocio-auditoria` (índice `indice.html`, medidas `medidas.json`, flecha de volver `volver.json`).

## 1. Resultado

Mi negocio tiene **83 pantallas**: el inicio y 7 grupos (8), 49 secciones del menú y 26 vistas del trabajo abierto.

| Estado | Pantallas | Cuáles |
|---|---|---|
| Cumplen el contrato | **9** | Inicio de Mi negocio, los 7 grupos y Cotizaciones clásica (`tab=quotes`, que es la sección de Mi panel) |
| Armazón correcto, cuerpo distinto | **42** | Todas las secciones que abren con `?tab=pro_*` |
| Fuera del armazón de Mi panel | **30** | Las 26 vistas del trabajo abierto (`/dashboard/pro/trabajo/<id>`), Asistente viejo, Menú, Reservas de mesa y "Mi negocio en el directorio" |
| No abren con el negocio de ejemplo | **2** | Inventario de vehículos e inmuebles (404: dependen de la edición) |

En código: `src/components/pro` tiene 350 archivos `.tsx`; 274 incumplen alguna regla, 1.908 incumplimientos en total.

| Regla | Casos |
|---|---|
| `<input>`/`<textarea>` a mano | 782 |
| `<select>` nativo | 315 |
| Vacío como párrafo suelto | 234 |
| `<details>` nativo | 143 |
| Clase de campo declarada en el archivo | 113 |
| Filtros o pestañas a mano | 92 |
| "Cargando..." o rueda | 90 |
| Tablas | 30 |
| Dice "empresa" | 28 |
| Botón con clases a mano | 27 |
| Título propio | 21 |
| Letra menor de 11 px | 4 |
| Comillas « » | 17 |
| Ventana a mano | 8 |
| `window.confirm` y similares | 4 |

Lo que ya está compartido y funciona: `Button` (2.317 usos), `PanelListSkeleton` (244), `Modal` (105), `useAppDialog` (102 archivos). Lo que casi no se usa: `SelectMenu` (8 usos contra 315 `<select>`), `PanelEmptyState` (3 contra 234 vacíos a mano), `StatusFilterTabs` (9 contra 92 filtros a mano), `Input` (0).

## 2. Las 10 diferencias más visibles

1. **El trabajo abierto es otra aplicación.** `/dashboard/pro/trabajo/<id>` usa `ProSpace` y no Mi panel: en computadora no hay tarjeta de identidad ni menú lateral de Mi panel, hay un segundo menú de 26 vistas y una columna derecha; en teléfono el título va a la izquierda, en dos renglones y con otra letra. Es la pantalla más usada de un negocio.
2. **Dos listas distintas.** Solicitudes, Proyectos, Tareas y Cotizaciones son renglones planos con línea divisoria, sin círculo de ícono ni flecha. Clientes, Productos, Gastos, Facturación y Citas son tarjetas. Mi panel usa una sola: tarjeta `rounded-2xl` con círculo de ícono, nombre, dato a la derecha y flecha.
3. **La acción principal cambia de forma.** Mi panel: un botón ancho "Nueva cotización". Mi negocio: un círculo "+" junto al buscador (Solicitudes, Clientes, Proyectos, Tareas, Cotizaciones), un círculo "+" solo a la izquierda (Gastos, Facturación), o un botón ancho (Productos, Servicios frecuentes).
4. **Cuatro estilos de filtro.** Pestañas con subrayado (Gastos, Facturación), píldoras en barra gris (Tareas, Cotizaciones, Avisos, Estadísticas con 11 opciones), rectángulos con borde (Cobros en línea, Avisos por tipo, Solicitudes "Tarjetas/Tabla") y `<select>` nativo (Citas "Pendientes", Productos "Activos" y "Ordenar por", Equipo). En Avisos conviven dos a la vez.
5. **Campos del sistema.** `<select>` y fechas nativas del navegador en lugar de `SelectMenu` y `FutureDatePicker` (Solicitudes en computadora: 2 selects y 2 fechas arriba de la lista; Equipo: un select por persona; Estadísticas: Desde/Hasta).
6. **`<details>` nativos con triángulo** como si fueran botones o tarjetas: "Disponibilidad pública" y "Recordatorios" en Citas, "Facturación (opcional)" en Costos y pagos, 13 en Integraciones.
7. **Tres afordancias por fila.** Clientes y Productos muestran lápiz, "..." y flecha en cada fila; Avisos repite el botón "Marcar como leído" en cada tarjeta.
8. **Racimos de botones del mismo peso.** Costos y pagos del trabajo muestra 7 botones seguidos; el resumen del trabajo en computadora, 6 botones secundarios en la columna derecha. No hay una acción principal por pantalla.
9. **Páginas sueltas.** Asistente viejo, Menú, Reservas de mesa y "Mi negocio en el directorio" traen su propio `<main>`, su `<h1>` grande y su propia flecha; el Asistente vuelve con un enlace a `/dashboard/profesional?tab=pro_tools&grupo=work`.
10. **Segundo título dentro del cuerpo, a veces con otro nombre.** El menú dice "Proveedores" y adentro "Proveedores y subcontratistas"; "Importar listas" → "Catálogos"; "Reuniones" → "Reuniones por video"; "Anuncios en Meta y Google" → "Constructor de anuncios"; "Equipo" → "Roles del negocio"; "Estadísticas" → "Reportes".

Otras: fechas en formato `2026-12-20` dentro de títulos (Facturación, Avisos); vacíos como una línea gris ("Todavía no hay cobros en línea."); en computadora la fila del menú lateral dice "Mi negocio" y la entrada debe llamarse "Administrar mi negocio"; "Modo sencillo" es una casilla escondida dentro de Plantillas.

## 3. Navegación medida

Un toque en "←" en teléfono, en 59 pantallas, llegando desde Mi negocio:

- **Ninguna rebota**: en las 51 donde la flecha respondió, la dirección queda igual 1,5 s después.
- 45 suben un nivel correcto: 38 secciones a su grupo, 6 grupos a Mi negocio y Mi negocio a Mi panel.
- **Estadísticas**, abierta por dirección directa, sube a `?tab=home` (la lista de Mi panel) y no al grupo Negocio. Es también una sección de Mi panel; falta comprobar el caso de entrar tocando desde el grupo.
- **Trabajo abierto** sube a Citas del día del trabajo (`?tab=pro_agenda&dia=...`), no a Proyectos, cuando se entra por dirección directa.
- **Asistente viejo** no tiene flecha del armazón: es un enlace a `/dashboard/profesional`.
- Menú, Reservas de mesa y "Mi negocio en el directorio" suben a Mi negocio, no a su grupo.
- No medido (8): "Preparar visitas" y "Servicios frecuentes" (la sonda no pudo tocar la flecha), Centro de ayuda y Edición (la sonda se cortó por carga), el grupo Marketing (la sonda no encontró la flecha; en la captura sí está) y las dos de inventario (404).

Otros hallazgos al cargar:

- `?tab=pro_tools&grupo=work&prepararVisita=1` abierto por dirección directa muestra el grupo Trabajo y pierde el parámetro: "Preparar visitas" solo abre con un toque desde el menú.
- En todas las pantallas del panel, también en Mi panel, el servidor de desarrollo informa una diferencia de hidratación en `data-ccr-vt-ruta` (`/es/dashboard/pro` en el servidor, `/dashboard/pro` en el navegador). No es de Mi negocio; conviene revisarlo con la regla de carga inmediata.
- La cuenta `demo-pro@contratacr.test` no sirve para revisar en local: `ProDemoAutoExit` le cierra la sesión en cuanto entra al panel si la demostración pública está apagada. La auditoría usó el modo "cuenta destino" del sembrador con una cuenta ficticia.

## 4. Inventario

Columnas: **S** = se ve hoy en Modo sencillo (hoy el Modo sencillo solo oculta 10 vistas del trabajo abierto; todo el menú se ve siempre). **Contrato** = lo que incumple, con el número de incumplimientos de su componente raíz. **Carga** = abrió sin error con el negocio de ejemplo (no es una prueba de punta a punta: ver "No comprobado"). **Recomendación**: Dejar, Simplificar, Unir, Ocultar (en Modo sencillo).

Todas las direcciones empiezan con `/dashboard/pro`. Archivos en `src/components/pro/`.

### Armazón

| Pantalla | Dirección | Archivo | S | Contrato | Carga | Recomendación |
|---|---|---|---|---|---|---|
| Mi negocio | `?tab=pro_tools` | `simple-workspace.tsx`, `pro-panel-nav.tsx` | sí | Cumple. La fila del menú lateral dice "Mi negocio" | sí | Dejar. Nombrar "Administrar mi negocio" la entrada |
| Grupos (7) | `?tab=pro_tools&grupo=<g>` | `pro-panel-nav.tsx` | sí | Cumplen. Los resúmenes de Ventas y Trabajo usan renglones planos | sí | Dejar. En Modo sencillo quedan 4 grupos (ver sección 5) |

### Clientes y ventas (uso diario)

| Sección | Dirección | Archivo | S | Contrato | Carga | Recomendación |
|---|---|---|---|---|---|---|
| Solicitudes | `?tab=pro_leads` | `leads-workspace.tsx` (14) | sí | Renglones planos; "+" redondo; en computadora 13 estados en una columna, 2 selects y 2 fechas nativas, conmutador "Tarjetas/Tabla" | sí | **Simplificar**: `StatusFilterTabs` con Nuevas, En curso, Cerradas; `FilaDeRegistro`; bandejas, reglas, etiquetas y tabla al menú "..." y fuera del Modo sencillo |
| Clientes | `?tab=pro_clients` | `catalog-workspace.tsx` (0; sus hijas sí) | sí | Tarjeta sin círculo; lápiz + "..." + flecha por fila; "+" redondo | sí | **Simplificar**: una fila que abre el cliente y un solo "..."; campos propios, etiquetas e importación al "..." |
| Citas | `?tab=pro_agenda` | `agenda-workspace.tsx`, `business-panel.tsx` (20) | sí | `<select>` "Pendientes"; 2 `<details>`; el interruptor arriba de la lista | sí | **Simplificar**: lista primero; "Recibir solicitudes de citas", "Disponibilidad pública" y "Recordatorios" pasan a Configuración |
| Cotizaciones | `?tab=pro_estimates` | `private-estimates-workspace.tsx` (4), `sales-workspace.tsx` | sí | Renglones planos; píldoras; "+" redondo | sí | **Unir** con la clásica: una sola "Cotizaciones" con la fila de Mi panel |
| Cotizaciones clásica | `?tab=quotes` | `src/components/quotes/quotes-section.tsx` | sí | Cumple | sí | Es la referencia. Queda como la única lista |
| Facturación | `?tab=pro_billing` | `invoice-workspace.tsx` (4) | sí | "+" redondo suelto; aviso gris fijo; fechas `2026-12-20` en el título; trae adentro la pestaña Pagos | sí | **Unir** con Pagos como "Facturas y pagos" (dos pestañas, ya existen) |
| Pagos | `?tab=pro_payments` | `payment-overview.tsx` (9), `payment-receipts.tsx` (3) | sí | 4 `<details>`, 1 `<select>` | sí | **Unir** dentro de "Facturas y pagos"; quitar la entrada |
| Mensajes | `?tab=pro_notifications&pestana=comments` | `notification-center.tsx` (5) | sí | Es Avisos con otra pestaña; 3 `<select>`; dos filas de filtros | sí | **Unir** con Avisos: "Avisos y mensajes" |

### Trabajo

| Sección | Dirección | Archivo | S | Contrato | Carga | Recomendación |
|---|---|---|---|---|---|---|
| Asistente | `/asistente` | `assistant/pro-assistant.tsx` (17) | sí | Fuera del armazón; `<h1>`; comillas « »; propone cambios | sí | **Retirar** (sección 8) |
| Proyectos | `?tab=pro_projects` | `projects-workspace.tsx` (13) | sí | Renglones planos; "+" redondo; tabla en computadora | sí | **Simplificar** y llamar "Trabajos" en Modo sencillo |
| Tareas | `?tab=pro_tasks` | `task-center.tsx` (15) | sí | Renglones planos; píldoras; tabla en computadora | sí | Dejar, con `FilaDeRegistro` y `StatusFilterTabs` |
| Horas | `?tab=pro_hours` | `time-report.tsx` (7) | sí | 3 `<select>`; 24 controles de 20 px de alto | sí | **Ocultar** en Modo sencillo |
| Preparar visitas | `?tab=pro_tools&grupo=work&prepararVisita=1` | `visit-preparation.tsx` (10) | sí | 2 `<select>`, 2 `<details>`; no abre por dirección directa | parcial | **Unir** dentro de Configuración de Citas |
| Trabajo abierto, 26 vistas | `/trabajo/<id>[/<vista>]` | `pro-space.tsx`, `business-panel.tsx` (20), `job-workspace.tsx`, `work-*.tsx` | 16 de 26 | Fuera del armazón; título a la izquierda en dos renglones; menú propio; racimos de botones; 136 incumplimientos en la raíz y lo que importa | sí (26 de 26) | **Simplificar**: dentro del armazón de Mi panel; en Modo sencillo 8 vistas: Resumen, Tareas, Archivos y fotos, Mensajes, Costos y pagos, Facturas, Notas, Constancia |

Vistas del trabajo abierto que el Modo sencillo ya oculta: Montos previstos, Selecciones, Tableros de ideas, Mediciones, Solicitudes de precio, Subcontratistas, Órdenes de compra, Presupuesto y previsión, Créditos y anticipos, Cronograma. Se recomienda ocultar además: Actividad, Contratos, Cotizaciones (ya están en la sección), Bitácora, Horas, Extras y cambios, Vista del cliente y Detalles (pasa al botón "Editar").

### Negocio

| Sección | Dirección | Archivo | S | Contrato | Carga | Recomendación |
|---|---|---|---|---|---|---|
| Productos y servicios | `?tab=pro_inventory` | `catalog-workspace.tsx` | sí | 2 `<select>`, 1 `<details>`, 28 textos menores de 12 px, botón extra "Agregar desde enlace" arriba del principal | sí | **Simplificar**; "Servicios frecuentes" como pestaña |
| Servicios frecuentes | `?tab=quotes&plantillaServicios=1` | `service-packages.tsx` (14) | sí | Botón "Editar servicio frecuente" en cada tarjeta | sí | **Unir** en Productos y servicios |
| Gastos | `?tab=pro_expenses` | `expenses-workspace.tsx` (12) | sí | "+" redondo suelto; 3 tarjetas de totales antes de la lista | sí | Dejar; totales en una sola tarjeta. Ya trae la pestaña Proveedores |
| Proveedores | `?tab=pro_company&empresa=proveedores` | `company-vendors.tsx` (20) | sí | 66 botones en pantalla, 26 textos menores de 12 px, tabla en computadora, otro título | sí | **Unir**: es la pestaña de Gastos; quitar la entrada |
| Archivos | `?tab=pro_files` | `company-files.tsx` (10) | sí | 1 `<select>`, 1 `<details>`, tres radios de botón | sí | **Ocultar** en Modo sencillo (los archivos viven en cada trabajo) |
| Equipo | `?tab=pro_team` (también `/equipo`) | `pro-team-section.tsx`, `company-team.tsx` (13) | sí | 12 `<select>`, 3 `<details>`, 2 tablas; correos largos a la vista | sí | Dejar; `SelectMenu` y filas de persona |
| Estadísticas | `?tab=statistics` | `pro-reports.tsx` (8), `lead-origin-metrics.tsx` (5) | sí | 11 pestañas de reporte en racimo; fechas nativas; "←" sale a Mi panel | sí | **Simplificar**: cuatro números (cotizado, facturado, cobrado, por cobrar) y "Ver reportes" aparte |

### Marketing

| Sección | Dirección | Archivo | S | Contrato | Carga | Recomendación |
|---|---|---|---|---|---|---|
| Perfil público | `...&empresa=perfil` | `company-hub.tsx` (4) | sí | Solo tres botones que llevan a otras pantallas | sí | **Unir**: una fila "Mi perfil público" que abre el editor del perfil |
| Formulario de contacto | `...&empresa=formulario` | `company-hub.tsx` | sí | Texto y dos enlaces | sí | **Unir** al "..." de Solicitudes |
| Sitio web | `...&empresa=sitio` | `company-site.tsx` (13) | sí | 50 botones, 2 `<select>` | sí | **Ocultar** en Modo sencillo |
| Trabajos realizados | `...&empresa=casos` | `company-portfolio.tsx` (8) | sí | Otro título; duplica "Casos de éxito" de Mi panel | sí | **Unir** con Casos de éxito de Mi panel |
| Resultados de marketing | `...&empresa=insights` | `company-insights.tsx` (2) | sí | Leve | sí | **Unir** dentro de Estadísticas |

### Configuración

| Sección | Dirección | Archivo | S | Contrato | Carga | Recomendación |
|---|---|---|---|---|---|---|
| Documentos con su marca | `...&empresa=documentos` | `document-branding.tsx` (10) | sí | 2 `<select>` | sí | Dejar |
| Plantillas | `...&empresa=plantillas` | `field-flow.tsx` (13), `task-templates.tsx`, `contract-templates.tsx` | sí | "Modo sencillo" como casilla; `<textarea>` a mano | sí | **Simplificar**: aquí solo los mensajes de WhatsApp; lo demás, **Ocultar** |
| Categorías | `...&empresa=categorias` | `catalog-organizations.tsx` (6) | sí | Leve | sí | **Ocultar** |
| Importar listas | `...&empresa=catalogos` | `catalog-import.tsx` (1) | sí | Otro título ("Catálogos") | sí | **Unir** al "..." de Clientes y de Productos |
| Reuniones | `...&empresa=reuniones` | `meeting-types.tsx` (6) | sí | 2 `<select>` | sí | **Ocultar** |
| Avisos | `?tab=pro_notifications` | `notification-center.tsx` (5) | sí | Dos filas de filtros; botón por tarjeta | sí | Dejar como "Avisos y mensajes"; preferencias en una ventana |
| Edición de Pro | `?tab=pro_editions` | `edition-settings.tsx` (0) | sí | Cumple en código | sí | **Unir**: "Modo sencillo y módulos", con `FilaInterruptor`, primera fila de Configuración |

### Ayuda

| Sección | Dirección | Archivo | S | Contrato | Carga | Recomendación |
|---|---|---|---|---|---|---|
| Centro de ayuda | `...&empresa=ayuda` | `pro-help-center.tsx` (4) | sí | 96 botones en pantalla | sí | **Unir** las tres en una fila "Ayuda" que abre las Guías y el Soporte de Mi panel |
| Formación | `...&empresa=formacion` | `pro-training.tsx` (0) | sí | Leve | sí | Unir |
| Soporte Pro | `...&empresa=soporte` | `pro-support.tsx` (4) | sí | 1 `<select>`; duplica Soporte de Mi panel | sí | Unir |

### Próximamente (8)

Factura electrónica, Cobros en línea, Correo masivo, Anuncios en Meta y Google, Correo y calendario, Integraciones, Automatización y Contabilidad (`...&empresa=facturacion|cobros|correo|anuncios|conectores|integraciones|automatizacion|contabilidad`; `coming-soon-gate.tsx`, `einvoice-gate.tsx`, `company-*.tsx`). Con la cuenta de prueba interna se ven las pantallas completas, con `<select>`, `<details>` (13 en Integraciones) y vacíos de una línea. **Ocultar** el grupo entero en Modo sencillo y, fuera de él, dejar una sola fila "Próximamente" con la lista, sin ocho pantallas.

### Mi negocio en el directorio y ediciones

| Sección | Dirección | Archivo | Contrato | Carga | Recomendación |
|---|---|---|---|---|---|
| Reservas de mesa | `/reservas-mesa` | `src/app/[locale]/dashboard/pro/reservas-mesa/page.tsx` | Fuera del armazón; `<h1>` | sí (pide la edición) | Dentro del armazón; solo si el negocio tiene la edición |
| Menú | `/menu` | `.../menu/page.tsx`, `menu-editor.tsx` (16) | Fuera del armazón; `<h1>`; botón oscuro propio | sí (pide la edición) | Igual |
| Mi negocio en el directorio | `/lugar` | `.../lugar/page.tsx` | Fuera del armazón; `<h1>` | sí | Igual |
| Inventario de vehículos / inmuebles | `/inventario/*` | `listing-inventory.tsx` (41, el archivo con más incumplimientos) | No abrió (404) | no aplica | Revisar con un negocio de esa edición |

## 5. Menú recomendado en Modo sencillo

De 49 entradas en 8 grupos a **13 entradas en 4 grupos**, en el orden del flujo solicitud → cotización → trabajo → factura → pagado:

- **Clientes y ventas**: Solicitudes, Clientes, Citas, Cotizaciones, Facturas y pagos.
- **Trabajo**: Trabajos, Tareas.
- **Negocio**: Productos y servicios, Gastos, Equipo, Estadísticas.
- **Configuración**: Modo sencillo y módulos, Documentos con su marca, Avisos y mensajes (y una fila "Ayuda").

Con el Modo sencillo apagado vuelven Horas, Archivos, Sitio web, Plantillas, Categorías, Reuniones y las vistas de construcción del trabajo. Nada se borra: solo cambia la navegación, como hoy.

Hoy el Modo sencillo (`src/lib/pro/field-flow.ts`, `SIMPLE_HIDDEN_JOB_VIEWS`) solo actúa sobre el trabajo abierto y su interruptor está dentro de Plantillas. Para que el menú lo respete, cada entrada de `src/lib/pro/pro-menu.ts` necesita una marca `avanzado`.

## 6. Por qué no quedó las veces anteriores

La historia de git de esta rama empieza el 21 de diciembre (806 commits; lo anterior está aplastado), así que la reconstrucción sale de los documentos de `docs/pro` y de `docs/testing-notes.md`.

1. **Cada ronda arregló el marco, no el contenido.** Las rondas del 3, 4-5, 5 y 7 de noviembre y del 10 al 16 de diciembre (`simplified-pro-local.md`, `panel-layout-consistency-local.md`, `readiness-and-panel-parity-local.md`, `section-simplification-inventory.md`, `final-navigation-visual-review-local.md`, notas del 12 y 14 de diciembre) corrigieron encabezado, flecha, menú, esqueletos y el rebote. Eso sí quedó: el armazón cumple y ninguna flecha rebota. El cuerpo de las secciones nunca se migró.
2. **Nunca hubo un contrato único.** Cada ronda escribió su propio "patrón de referencia" en un documento nuevo. No había una lista de componentes obligatorios ni nada que la comprobara.
3. **El alcance creció más rápido que la limpieza.** Mientras se pedía "como Mi panel", se sumaban módulos de paridad con Houzz (26 vistas del trabajo, 25 vistas del centro del negocio). Cada módulo nuevo declaró su propia clase de campo (113 veces `const field='...'`) y sus propios filtros.
4. **El modelo de navegación cambió cuatro veces**: Pro dentro del panel, espacio Pro independiente (11 de diciembre), de vuelta dentro de Mi panel (12 de diciembre) y Workers separados. Quedaron dos armazones (`mi-panel.tsx` y `pro-space.tsx`) y páginas con ruta propia.
5. **La apariencia se parchó desde afuera.** `pro-mobile.css` y `ProStackTables` cambian en teléfono cómo se ven tablas y renglones de todo Mi negocio con reglas globales, en lugar de que cada sección use el componente de fila.
6. **Las pruebas miran función, no forma.** Hay 476 especificaciones `pro-*.spec.ts` que comprueban datos y recorridos por atributos `data-*`; ninguna falla si una sección dibuja su lista con otro componente. Sin candado, cada arreglo visual se deshacía con el siguiente módulo.

## 7. El candado

- `node scripts/ci/verify-contrato-mi-negocio.mjs`: informe por regla y por sección (raíz de la sección y lo que importa directamente). Opciones: `--json`, `--trinquete` (falla si un archivo tiene más incumplimientos que en `scripts/ci/contrato-mi-negocio-base.json`), `--escribir-base`, `--estricto`.
- `tests/ci/contrato-mi-negocio.test.mjs` (corre con `node --test tests/ci/*.test.mjs`, ya en el plan de CI): comprueba que cada una de las 16 reglas detecta su caso, que el componente compartido pasa limpio, imprime el informe del día y qué archivos empeoraron. **No falla por los incumplimientos de hoy.** Sí falla si una sección de `SECCIONES_CERRADAS` vuelve a incumplir; hoy están cerradas las dos que ya están en cero (`ventas-armazon`, `edicion`).
- Cada tanda termina agregando sus secciones a `SECCIONES_CERRADAS`. Al final se enciende `--trinquete` en CI para todo `src/components/pro`.
- Límite conocido: la revisión es de código. Una sección puede quedar en cero y verse distinta (por ejemplo `catalog-workspace.tsx`). Por eso la tanda 1 agrega el candado de pantalla: una especificación que abre cada sección a 390 px y mide lo mismo que midió esta auditoría (controles nativos, `<details>`, alturas de botón, filas del contrato, desborde, título).

## 8. Un solo asistente

Hoy hay tres piezas:

| Pieza | Dónde | Qué hace | Decisión |
|---|---|---|---|
| Asistente general con reglas de Mi negocio | `src/lib/asistente/mi-negocio-pro.ts` (`PANTALLAS_PRO`), `src/lib/asistente/mi-negocio.ts`; se abre desde la fila "Pregúntele al asistente" y el botón flotante (`assistant/pro-assistant-fab.tsx`, `pro-assistant-sheet.tsx`, que llaman a `/api/asistente`) | Guía: contesta con el botón a la pantalla, vacía | **Queda. Es el único** |
| Asistente viejo | `/dashboard/pro/asistente` (`src/app/[locale]/dashboard/pro/asistente/page.tsx`), `assistant/pro-assistant.tsx`, `/api/pro/assistant`, `src/lib/pro/assistant/core.ts` y `model.ts` | Recibe un texto libre y propone cambios (clientes, notas, tareas) que se guardan al confirmar | **Se retira** |
| Ayudas con IA por pantalla | `ai-assistant.tsx`, `ai-expense-capture.tsx`, `/api/pro/ai*` | Autocompletan dentro de un formulario | Fuera de esta decisión; revisar aparte contra "herramientas manuales" |

Qué se retira: la entrada "Asistente" del grupo Trabajo (`pro-menu.ts` y `hub-sections.ts`), la página, `pro-assistant.tsx`, la ruta `/api/pro/assistant` y sus especificaciones. La dirección vieja debe redirigir a `?tab=pro_tools` y abrir el asistente general.

Qué tiene que cambiar en el general (lo hace el agente de `src/lib/asistente`; aquí solo la lista):

1. **Las direcciones.** `PANTALLAS_PRO` apunta a `/dashboard/profesional?tab=pro_*`. Deben ser `/dashboard/pro?tab=...`, que es donde vive Mi negocio y nunca redirige.
2. **Los ejemplos del botón flotante** (`src/lib/pro/assistant/section-context.ts`) son órdenes ("Agregue a María Rojas como cliente, 8888-8888", "Cobrar ₡50.000 a Juan Pérez el viernes"). Como el asistente solo guía, deben ser preguntas: "¿Cómo agrego un cliente?", "¿Dónde veo quién me debe?".
3. **Lo que ya sabe** (19 pantallas): cita, cotización, cliente y lista de clientes, factura, pagos, gastos, tarea, proyecto, equipo, horas, archivos, productos y servicios, solicitudes, estadísticas, avisos, horario, fotos y el inicio.
4. **Lo que le falta saber**, por pregunta típica de un dueño:

| Pregunta | A dónde lleva |
|---|---|
| "Me escribió un cliente nuevo", "llegó una consulta" | Solicitudes |
| "Quiero cobrar", "me pagaron por SINPE", "quién me debe" | Facturas y pagos |
| "Marcar un trabajo como terminado", "subir fotos del trabajo" | El trabajo abierto (Trabajos) |
| "Mandar la cotización por WhatsApp", "cambiar el mensaje de WhatsApp" | La cotización; Configuración › Plantillas |
| "Poner mi logo en las cotizaciones" | Documentos con su marca |
| "Servicios que siempre cotizo" | Productos y servicios › Servicios frecuentes |
| "Agregar un proveedor", "le debo a la ferretería" | Gastos › Proveedores |
| "Dar acceso a mi secretaria", "quitar a un empleado" | Equipo |
| "Importar mis clientes de Excel" | Clientes › "..." › Importar |
| "Que me pidan citas desde mi perfil", "mis horas disponibles" | Citas › Configuración |
| "Ver menos cosas", "esto es mucho" | Modo sencillo |
| "Mi página web", "mi perfil", "mis trabajos realizados" | Perfil público; Sitio web si está visible |
| "Factura electrónica", "cobrar con tarjeta", "conectar mi correo" | Respuesta fija: todavía no está disponible, y qué puede usar hoy |
| "No entiendo esta pantalla" | Explicación de la sección abierta (ya existe por sección) y la guía de Mi panel |
| "Hablar con soporte" | Soporte de Mi panel |

5. **Una sola fuente.** La lista de pantallas del asistente debe salir de `proMenuGroups` (`src/lib/pro/pro-menu.ts`), para que un cambio de menú (unir, ocultar, Modo sencillo) no deje al asistente ofreciendo una pantalla que ya no existe. Se cubre con una prueba que recorre cada destino del asistente y exige que exista en el menú.

## 9. Plan por tandas

Cada tanda: commits pequeños, el candado de sus secciones cerrado, capturas nuevas de sus pantallas junto a Mi panel y nota en `docs/testing-notes.md`. Las horas son de trabajo de un agente con una sola pila local de pruebas.

| Tanda | Qué | Archivos | Prueba | Riesgo | Horas |
|---|---|---|---|---|---|
| 0 (hecha) | Contrato, auditoría, candado en modo informe | `docs/pro/contrato-visual-mi-negocio.md`, este documento, `scripts/ci/verify-contrato-mi-negocio.mjs`, `tests/ci/contrato-mi-negocio.test.mjs` | `node --test tests/ci/contrato-mi-negocio.test.mjs` | Ninguno | — |
| 1a (hecha, 26 dic) | `FilaDeRegistro`, `Textarea`, `BarraDeLista` (acción + filtro + buscador), candado de pantalla (`tests/e2e/pro-contrato-visual.spec.ts`, 21 secciones), los trabajos de hoy con la fila nueva (visto en teléfono), cada vista del centro del negocio con el nombre de su entrada y "←" de Estadísticas al grupo Negocio | `src/components/ui/*`, `src/lib/pro/pro-menu.ts`, `mi-panel.tsx` (solo `volverDeSeccion`), `tests/e2e/pro-contrato-visual.spec.ts` | Candado de pantalla en informe; `pro-navigation`, `pro-header-parity` | Bajo | 3–4 |
| 1b | Un solo armazón: el trabajo abierto y las páginas sueltas (Menú, Reservas, Lugar) dentro de Mi panel; título centrado en una línea; retirar la página del Asistente viejo | `src/app/[locale]/dashboard/pro/**/page.tsx`, `pro-space.tsx`, `business-panel.tsx` (encabezado), `mi-panel.tsx` | `pro-job-workspace`, `pro-independent-space`, `pro-panel-state`, `pro-section-scroll`, `tests/ci/worker-routes.test.mjs` | Alto: es la pantalla con más especificaciones | 6–8 |
| 2 (hecha, 26 dic) | Menú y Modo sencillo: marca `avanzado`, 15 entradas en 4 grupos (las 13 de la sección 5 más "Modo sencillo y módulos" y "Ayuda"), uniones (Pagos, Proveedores, Mensajes, Servicios frecuentes, Ayuda, Próximamente), interruptor "Mostrar módulos avanzados" con `FilaInterruptor` en Configuración; sin la entrada "Asistente" | `pro-menu.ts`, `hub-sections.ts`, `field-flow.ts`, `field-flow.tsx`, `pro-panel-nav.tsx`, `company-hub.tsx` | Prueba del menú en ambos modos; `pro-tools-profile-menu`, `pro-field-flow*` | Medio: direcciones viejas deben seguir abriendo | 3–4 |
| 3 (hecha en parte, 26 dic; ver sección 12) | Solicitudes, Clientes, Citas | `leads-workspace.tsx`, `lead-*.tsx`, `catalog-workspace.tsx`, `catalog-*.tsx`, `agenda-workspace.tsx`, `appointment-*.tsx` | Candado cerrado para las tres; `pro-leads*`, `pro-catalog*`, `pro-appointment*`, `pro-agenda*` | Medio | 6–8 |
| 4 (en parte, 26 dic; ver sección 12) | Cotizaciones (una sola) y Facturas y pagos | `private-estimate*.tsx`, `connected-quotes.tsx`, `sales-workspace.tsx`, `invoice-*.tsx`, `payment-*.tsx`, `quotes-section.tsx` | `pro-private-estimate*`, `pro-invoice*`, `pro-payment*`, `pro-sales-workspace` | Medio-alto: dos modelos de cotización | 6–8 |
| 5 | Trabajos y Tareas: lista, y el trabajo abierto en sus 8 vistas sencillas | `projects-workspace.tsx`, `task-center.tsx`, `business-panel.tsx`, `job-workspace.tsx`, `work-tasks.tsx`, `work-costs*.tsx`, `work-messages.tsx`, `project-notes.tsx` | `pro-projects*`, `pro-tasks*`, `pro-job-workspace`, `pro-work-*` | Alto | 8–10 |
| 6 | Productos y servicios, Gastos, Equipo, Estadísticas | `catalog-*.tsx`, `service-packages.tsx`, `expenses-workspace.tsx`, `company-vendors.tsx`, `company-team.tsx`, `pro-reports.tsx` | `pro-catalog*`, `pro-expenses*`, `pro-company`, `pro-team*`, `pro-reports*` | Medio | 6–8 |
| 7 | Configuración, Marketing, Avisos y mensajes, Ayuda | `document-branding.tsx`, `field-flow.tsx`, `notification-center.tsx`, `company-hub.tsx`, `pro-help-center.tsx`, `pro-support.tsx` | `pro-company`, `pro-notification*`, `pro-document-branding*` | Bajo | 4–6 |
| 8 | Módulos avanzados: cambio mecánico de campos, selects, `<details>`, vacíos y filtros en las 26 vistas y Próximamente; encender `--trinquete` y luego `--estricto` | `work-*.tsx`, `company-*.tsx`, `project-schedule.tsx`, `listing-inventory.tsx` | Regresión Pro completa por fragmentos | Medio, mucho volumen; apto para un modelo más barato con el contrato en mano | 10–14 |
| 9 | Negocio de demostración lleno y asistente guía (sección 8) | `scripts/pro/demo/**`, `src/lib/asistente/**` (otro agente) | Sembrado dos veces sin cambios; capturas | Bajo | 4–5 |

Total: 56 a 75 horas de agente. Orden de valor: 1a, 1b y 2 cambian lo que más se nota en todas las secciones; 3, 4 y 5 cubren el flujo diario; con eso un negocio de 1 a 10 personas ya ve una sola aplicación.

## 10. Negocio de demostración: lo que falta para que sea creíble

1. **El sembrador falla en una base limpia** con la fecha ancla por defecto (`2026-11-28`): Solicitudes, Marketing y Compras se detienen por fechas pasadas. Con `--anchor <hoy>` pasan. En modo local el ancla debe ser el día de hoy.
2. **Volver a sembrar con otra ancla** deja tres vencimientos de Gastos sin aplicar ("Request changed").
3. **Sin fotos.** No hay logo, foto de perfil, fotos de trabajos ni casos de éxito; el perfil dice "Le faltan 12 pasos". Regla vigente: solo fotos reales, con crédito. Hacen falta un logo y de 8 a 12 fotos reales autorizadas.
4. **Una historia sencilla completa.** El ejemplo es una constructora con 11 proyectos y todas las herramientas de construcción. Para mostrar el Modo sencillo conviene un cliente que recorra, enlazado, solicitud → cotización aceptada → trabajo → factura → pago, y que eso sea lo primero que se ve.
5. **Avisos.** 21 avisos sin leer, varios de "cuota vencida": la cuenta parece descuidada. Dejar 3 o 4 sin leer y cuotas al día.
6. **Fechas y textos.** Títulos con `vence 2026-12-20`; siete cuotas con el mismo monto; correos largos de cuentas ficticias a la vista en Equipo.
7. **Nombre del negocio.** En modo "cuenta destino" el negocio se llama igual que la plataforma. Debe tener un nombre propio ficticio.
8. **Ediciones.** Menú, Reservas e Inventarios no se pueden mostrar sin elegir la edición; el ejemplo necesita una decisión: una sola edición (servicios) o un segundo negocio de ejemplo.
9. **Cuenta de revisión.** La cuenta pública de demostración se cierra sola fuera de la demostración; hace falta una cuenta ficticia estable para revisar.
10. **Cargarlo en test** es un paso aparte (flujo "Supabase migrations", entrada `pro_demo`) y no se hizo.

## 11. No comprobado

- **Ningún recorrido de punta a punta a mano** (crear, editar, guardar, cobrar). Las 476 especificaciones Pro existen y no se corrieron esta noche. "Carga: sí" significa que la pantalla abrió con datos y sin aviso de error.
- Ventanas y formularios por pasos: se inventariaron por código (reglas del candado), no se abrieron uno por uno.
- Tres capturas con avisos de error por un corte del servidor de desarrollo durante la toma (Costos y pagos en teléfono; Subcontratistas y el grupo Configuración en computadora).
- Inglés, WebKit y la aplicación instalada.
- Estados de error y de carga reales de cada sección (los esqueletos se revisaron por código).
- Vehículos e inmuebles, y Menú y Reservas con la edición activa.
- Cuentas de equipo (miembro, solo lectura) y la vista del cliente.
- Nada en test ni en producción.

## 12. Estado al 26 de diciembre (tandas 1a, 2 y 3)

Solo local. Capturas nuevas junto a las de partida y a su par de Mi panel: carpeta local `mi-negocio-auditoria/despues`, índice `indice-despues.html`.

Qué cambió:

- **Menú.** `proMenuGroups(en, lugar, sencillo)` (`src/lib/pro/pro-menu.ts`). En Modo sencillo: Clientes y ventas (Solicitudes, Clientes, Citas, Cotizaciones, Facturas y pagos), Trabajo (Trabajos, Tareas), Negocio (Productos y servicios, Gastos, Equipo, Estadísticas) y Configuración (Modo sencillo y módulos, Documentos con su marca, Avisos y mensajes, Ayuda). Con los módulos avanzados encendidos queda el menú completo de antes, sin la entrada "Asistente". La dirección de una sección oculta sigue abriendo su pantalla, con su título y su "←" (`proMenuLocate` y `proMenuGroupScreen` buscan en el menú completo).
- **Interruptor.** "Mostrar módulos avanzados" (`src/components/pro/simple-mode-switch.tsx`) es lo primero de Configuración y de "Modo sencillo y módulos" (antes "Edición de Pro"). La casilla salió de Plantillas. El valor es el mismo de siempre (`pro_business_prefs.simple_mode`): no hubo cambio de base de datos.
- **Quién empieza en sencillo.** Igual que antes (`simpleModeDefault`): un negocio nuevo, sin trabajos, empieza en sencillo; uno que ya tenía trabajos o un valor guardado conserva el suyo; las cuentas internas de prueba empiezan con todo. Para ver el menú sencillo en una cuenta existente hay que apagar el interruptor una vez.
- **Una sola fila de registro.** `ProRecordCard` (`src/components/pro/record-card.tsx`) dibuja la fila del contrato a todo ancho: círculo de ícono, nombre, líneas grises, monto, un solo "..." (Editar primero) y la flecha. `pro-mobile.css` ya no la aplana en teléfono. La usan Clientes, Productos, Citas, borradores de factura, Gastos, Pagos, cotizaciones conectadas y el historial del cliente.
- **Clientes.** La misma barra a todo ancho: "Nuevo cliente", "Activos / Archivados", buscador. Sin "+" redondo, sin lápiz.
- **Citas.** "Nueva cita", las cinco etapas con `StatusFilterTabs` en lugar del `<select>`, la lista y, debajo, "Configuración de citas" (recibir solicitudes, disponibilidad pública como fila que se despliega, recordatorios). Sin `<details>`.
- **Solicitudes.** "Agregar solicitud" con `BarraDeLista`, buscador con lupa, vacío con `PanelFilterEmpty` y, en teléfono, cada solicitud como tarjeta con círculo de ícono y un solo "...".

Cómo quedan las pantallas de la sección 1:

| Estado | Antes | Ahora | Cuáles se movieron |
|---|---|---|---|
| Cumplen el contrato | 9 | 12 | Solicitudes, Clientes y Citas (lista, en teléfono y computadora) |
| Cumplen en teléfono, no en computadora | 0 | 0 | Solicitudes pasó a cumplir en ambos el 26 de diciembre (segunda ronda): una sola presentación a todo ancho, filtros tras un botón, `SelectMenu` y `FutureDatePicker` |
| Armazón correcto, cuerpo distinto | 42 | 39 | |
| Fuera del armazón de Mi panel | 30 | 30 | La entrada del Asistente viejo salió del menú; su página sigue (tanda 1b) |
| No abren con el negocio de ejemplo | 2 | 2 | Vehículos e inmuebles: dan 404 a propósito, porque los clasificados están apagados (`DIRECTORY_LISTINGS_ENABLED`); ninguna fila ni enlace lleva ahí |

Gastos, Productos, Facturación y Pagos mejoraron por compartir la fila, pero no se cuentan como cumplidas: les falta su barra (tandas 4 y 6).

Candados:

- De pantalla (`tests/e2e/pro-contrato-visual.spec.ts`): Solicitudes, Clientes y Citas pasan a cerradas a 390 px. Ahí se exige cero `<select>`, `<details>`, tablas y `<h1>`, y una sola acción principal a lo ancho de 44 px. Mide la pantalla como llega, sin que las ayudas de prueba abran filtros.
- De código (`tests/ci/contrato-mi-negocio.test.mjs`): desde la segunda ronda del 26 de diciembre `SECCIONES_CERRADAS` incluye "Clientes / Productos y servicios" y "Citas" (cero incumplimientos en `business-panel.tsx`, `product-clipper.tsx`, `agenda-calendar.tsx` y lo demás que esas raíces importan). Solicitudes sigue abierta: 106 incumplimientos en 18 archivos de formularios y diálogos (el editor de la solicitud, etapas, canales, seguimiento, importación, tablero), con unas 22 especificaciones que manejan sus `<select>` nativos; es una tanda propia. En `business-panel.tsx` quedó un `eslint-disable` explicado para 15 hallazgos del lint de hooks que ya existían y que el lint nunca había leído.

Tanda 4, en parte: la lista de borradores de "Facturas y pagos" usa `BarraDeLista` ("Nuevo borrador", "Activos / Archivados", buscador) y `PanelEmptyState`; la pestaña Pagos cambió el `<select>` "Mostrar pagos" por `StatusFilterTabs` y sus `<details>` por `FilaPlegable` (`src/components/ui/fila-plegable.tsx`), y conserva el título "Facturas y pagos" en Modo sencillo. Queda de la tanda 4: en Pagos, los dos botones de arriba, el segundo título "Pagos recibidos" y las dos fechas nativas del filtro; el detalle y el editor del borrador; y la lista de cotizaciones privadas (`?tab=pro_estimates`, que no tiene entrada en el menú: "Cotizaciones" abre la lista de Mi panel).

Segunda ronda del 26 de diciembre, puntos 4 y 5 (primera parte): en Pagos, los dos botones pasaron al "..." del encabezado, el título repetido quedó solo para lectores de pantalla y las fechas usan `FechaDeFiltro` (el selector de fechas compartido, que solo entrega fechas completas); Gastos usa `BarraDeLista` y una sola tarjeta de totales; "Agregar desde enlace" es una acción del "..." de Productos; Trabajos y Tareas usan `BarraDeLista` y, en teléfono, tarjetas con círculo de ícono. Quedan: tablas de Trabajos y Tareas en computadora, el detalle y el editor del borrador de factura, la lista de cotizaciones privadas, Mensajes, Avisos y Equipo.

Lo que falta de la tanda 3: los filtros de Solicitudes en computadora; los formularios y detalles de las tres secciones (campos, `SelectMenu`, selector de fechas, `<details>` dentro del detalle del cliente y de la cita); Mensajes y Avisos.

## 13. Tercera ronda del 26 de diciembre: lo que faltaba

Lo que la sección 12 deja como pendiente de Facturación, Pagos, Cotizaciones, Mensajes, Avisos, Equipo, formularios de Solicitudes, Trabajos, Tareas y Productos se hizo en esta ronda.

- **Piezas nuevas.** `Desplegable` (`src/components/ui/desplegable.tsx`) se escribe igual que un `<select>` (con sus `<option>`) y dibuja `SelectMenu`; `FilaPlegable` avisa al abrirse y se abre sola si un campo obligatorio de adentro está vacío; `ProRecordCard` acepta el menú con teclado.
- **Facturación, Pagos y Cotizaciones.** El editor del borrador, sus secciones (cobro, impuestos, receptor, emisor, entrega, recurrencia), los recibos y las cotizaciones privadas usan los campos, desplegables, filas y vacíos del app. No se tocó la factura electrónica.
- **Avisos, Mensajes y Equipo.** Avisos: "Sin leer / Todos", tipos en pastillas, cada aviso como fila con "..." y las preferencias en una fila que se despliega. Equipo: "Invitar persona" es la única acción principal; personas e invitaciones son filas con "..."; la tabla de permisos pasó a pastillas de rol con una lista de Sí y No.
- **Solicitudes.** Formularios, etapas, canales, plantillas, importación y organizador de contactos sin controles nativos. Quedan a propósito: las solicitudes de cita (`appointment-requests-workspace.tsx`), porque también las ven clientes que no son admin, y la tabla de datos opcional de "Tabla".
- **Trabajos y Tareas.** Una sola lista a todo ancho, sin tabla en computadora. En "..." de cada trabajo: anclar, cambiar responsables y seleccionar. En "..." de cada tarea: completar, abrir proyecto y seleccionar; al tocarla se abre su ventana con "Completar tarea". Las casillas aparecen cuando ya hay algo seleccionado, y exportar está en el "..." de la selección. El orden se elige en "Ordenar por".
- **Productos.** El orden y los datos a la vista están en una fila que se despliega; "Ordenar por" dice el sentido en la misma opción ("Precio, menor a mayor") y ya no hay un botón aparte para invertirlo.

El candado de código cierra además Cotizaciones, Facturación, Pagos, Avisos y Mensajes, Proyectos y Tareas. El de pantalla suma esas secciones, Equipo y Productos.

Los 15 hallazgos del lint de hooks de `business-panel.tsx` quedaron corregidos en una tanda aparte y sin cambiar lo que hace la pantalla: los valores que leen los manejadores se guardan antes de los efectos (`useLayoutEffect`) y ya no mientras se dibuja. Se quitó el `eslint-disable`.

## 14. Primera versión como CRM, sin factura electrónica (27 de diciembre)

Reemplaza el menú de la sección 5.

- **Entrada de Mi negocio en Modo sencillo.** Son filas directas: Solicitudes, Clientes, Cotizaciones, Citas, Trabajos, Cobros y pagos. Debajo, "Más": Tareas, Gastos, Productos y servicios, Estadísticas, Documentos con su marca, Avisos y mensajes, Modo sencillo y módulos, Ayuda. Lo de hoy y los seguimientos se ven bajo las filas.
- **Oculto solo en Modo sencillo.** Del menú: Equipo, además de lo que ya no se veía. En Solicitudes: Métricas, Tablero, Conversión por canal, embudo, etapas y canales. En un trabajo: Contratos, Extras (Cambios), Horas, Bitácora y Actividad. Todo abre por su dirección y vuelve al encender "Mostrar módulos avanzados".
- **Factura electrónica.** Un interruptor, `PRO_EINVOICE_ENABLED` (`src/lib/pro/einvoice-switch.ts`). Lo que se prepara para cobrar se llama "Cobro".
- **Falta SQL.** Compartir una cotización por enlace exige el correo del cliente y un código. Sin correo, el cliente solo recibe el PDF.
