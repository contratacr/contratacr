# Notas para el testing manual (directorio estilo Yelp + Pro estilo Houzz)

Lista viva de QA manual de todo lo que NO está en producción todavía. Solo se ve con las banderas del directorio y de Pro encendidas (`DIR_ENABLED`, `PRO_UI_ENABLED`, `PHONE_DIRECTORY_HEADER`, etc.). Regla del dueño: "Todo lo que vamos agregando o quitando hay que ir haciendo notas para el testing de más adelante."

Fuente: `git log --since=2026-11-19` en `~/dl/pro-run` (556 commits). Última revisión de esta lista: 2026-11-27, hasta el commit `9b770fcea`.

## Mi negocio: menú sencillo, interruptor de módulos avanzados y listas como Mi panel (2026-12-26, tandas 1a, 2 y 3; solo local)

Menú y Modo sencillo:

- [ ] Un negocio nuevo (sin trabajos) abre Mi negocio con 4 grupos: Clientes y ventas (Solicitudes, Clientes, Citas, Cotizaciones, Facturas y pagos), Trabajo (Trabajos, Tareas), Negocio (Productos y servicios, Gastos, Equipo, Estadísticas) y Configuración (Modo sencillo y módulos, Documentos con su marca, Avisos y mensajes, Ayuda). Son 15 filas.
- [ ] Configuración: lo primero que se ve es el interruptor "Mostrar módulos avanzados". Encendido vuelve el menú completo (7 grupos: Marketing, Ayuda, Próximamente, Horas, Archivos, Plantillas, Reuniones...). Apagado queda el sencillo. Se guarda en el negocio: al entrar desde otro navegador sigue igual. También está dentro de "Modo sencillo y módulos", junto a la edición.
- [ ] Un negocio que ya tenía trabajos, o una cuenta interna de pruebas, conserva el menú completo hasta que apague el interruptor.
- [ ] Con el Modo sencillo encendido, abrir por su dirección una sección oculta (`?tab=pro_hours`, `?tab=pro_files`, `?tab=pro_payments`, `?tab=pro_company&empresa=sitio`, `?tab=pro_tools&grupo=marketing`): abre su pantalla con su nombre, sin 404 ni rebote, y "←" sube a su grupo.
- [ ] En Modo sencillo los títulos coinciden con la fila: "Facturas y pagos" (trae la pestaña Pagos), "Trabajos", "Avisos y mensajes", "Ayuda".
- [ ] Ya no hay fila "Asistente" en el grupo Trabajo (en ningún modo). El asistente se abre con "Pregúntele al asistente", la primera fila de Mi negocio.
- [ ] Plantillas ya no trae la casilla "Modo sencillo"; guardar los mensajes de WhatsApp no cambia el modo.
- [ ] Estadísticas dentro de Mi negocio: "←" sube al grupo Negocio, entrando desde el grupo o por dirección directa, y no rebota.
- [ ] Productos y servicios: al final de la lista hay una fila "Servicios frecuentes" que los abre.
- [ ] En teléfono, Mi negocio › Trabajo con una cita para hoy: "Proyectos de hoy" se ve con la fila nueva (visto en la captura local a 390 px).
- [ ] Cada vista del centro del negocio se llama como su fila del menú (por ejemplo "Proveedores", no "Proveedores y subcontratistas").

Cómo correr las pruebas Pro en esta Mac sin tocar Cloudflare:

- El servidor de producción local (`next start`) se arranca SIEMPRE desde una carpeta vacía, pasándole la ruta del repo: `cd <carpeta vacía> && node <repo>/node_modules/next/dist/bin/next start <repo> -p 3185 --keepAliveTimeout 75000`. Arrancado dentro del repo, la app pide el contexto de Cloudflare, wrangler lee `wrangler.jsonc` y, con las credenciales de esta Mac, intenta abrir una conexión remota por cada pedido (el registro se llena de "Establishing remote connection..."). Desde la carpeta vacía no encuentra configuración y todo queda local. `next dev` no tiene este problema. Comprobación: `grep -c "Establishing remote connection" server.log` debe dar 0.

Detalles de teléfono (26 dic, segunda ronda):

- [ ] Citas y Pagos a 390 px: las cinco etapas no caben; el borde por donde sigue la fila se desvanece y lleva una flechita. Al deslizar hasta el final la flecha pasa al otro lado. De 640 px en adelante caben todas y no hay flecha.
- [ ] Clientes: cada dato va en su línea (nombre comercial y grupo; teléfono; correo). No queda un "·" al final de una línea y un correo largo baja de línea en la "@", no a media palabra.
- [ ] Citas: mientras los recordatorios no existan no aparece el bloque "Recordatorios" (antes decía "Próximamente"). Con recordatorios disponibles sí aparece con su interruptor.

Listas (Clientes, Citas, Solicitudes; también cambian Gastos, Facturación, Pagos y el historial del cliente porque usan la misma fila):

- [ ] Clientes, en teléfono y en computadora: botón ancho "Nuevo cliente" arriba, luego "Activos / Archivados", luego el buscador con lupa. Cada cliente es una fila con círculo de ícono, nombre completo, datos en gris, un solo "..." (Editar, Archivar) y la flecha. Ya no hay lápiz ni "+" redondo.
- [ ] Tocar la fila abre el cliente; "..." › Editar abre el formulario; "..." › Archivar lo archiva y aparece en "Archivados".
- [ ] Citas: botón ancho "Nueva cita", las cinco etapas como pestañas (Pendientes, Confirmadas, Finalizadas, Canceladas, Todas; la elegida queda en la dirección y sobrevive a recargar) y la lista. Debajo, "Configuración de citas": el interruptor "Recibir solicitudes de citas", la fila "Disponibilidad pública" (se despliega con el calendario) y "Recordatorios".
- [ ] Citas: "Disponibilidad pública" › "Horario semanal" y "Editar disponibilidad del día" siguen guardando.
- [ ] Solicitudes en teléfono: botón ancho "Agregar solicitud", buscador con lupa y el botón de filtros; cada solicitud es una tarjeta con círculo de ícono, nombre, servicio, etapa y fecha, y un solo "...". Tocarla abre la solicitud; "..." despliega etapa, asignación y acciones.
- [ ] Solicitudes en computadora (26 dic, segunda ronda): se ve igual que en teléfono. Botón "Agregar solicitud" a la derecha, buscador con lupa y UN botón de filtros a su lado. Ya no hay columna de bandejas ni encabezado de columnas: cada solicitud es una tarjeta con círculo de ícono y un solo "..." (etapa, asignación, "Abrir solicitud", cotización rápida y acciones).
- [ ] Solicitudes › botón de filtros (teléfono y computadora): abre una tarjeta con "Bandeja de solicitudes" (todas las bandejas con su conteo entre paréntesis), "Filtrar por canal", "Tipo de servicio", "Asignado a", "Recibidas desde" y "Recibidas hasta" (día, mes y año) y "Tarjetas / Tabla". Los desplegables son los del app, no los del sistema. El número sobre el botón dice cuántos filtros hay puestos. Elegir una bandeja cambia la lista y los conteos siguen cuadrando al archivar, posponer o reactivar.
- [ ] Solicitudes › "Tabla" se conserva (ahí están archivar y asignar varias a la vez).
- [ ] Facturas y pagos › Borradores (tanda 4, primera parte): botón ancho "Nuevo borrador" arriba (a la derecha en computadora), "Activos / Archivados" siempre a la vista, buscador con lupa y una línea gris ("Solo borradores: no tienen validez fiscal ni realizan cobros..."). Sin "+" redondo ni botón de filtros. Sin borradores: círculo de ícono, título y los botones "Ver cotizaciones" y "Ver clientes y trabajos" en una fila del mismo ancho. El "..." del encabezado conserva emisor, documentos, recurrentes, pagos y recibos.
- [ ] Facturas y pagos › Pagos: las etapas (Todos, Con saldo disponible, Totalmente aplicados, Anulados, Sin fecha efectiva) son pestañas que se deslizan; la elegida queda en la dirección. "Filtrar por fechas", "Ver totales" y "Exportar pagos" son filas con flecha que se despliegan; con fechas puestas el filtro llega abierto y al tocar "Quitar fechas" se cierra. En Modo sencillo el título sigue siendo "Facturas y pagos".
- [ ] En un navegador nuevo, abrir directo `/dashboard/pro?tab=pro_billing` con el Modo sencillo encendido: el título dice "Facturas y pagos".
- [ ] Facturas y pagos, Gastos y Pagos: las filas usan la misma tarjeta (ícono, nombre, monto a la derecha en computadora y debajo del texto en teléfono, "..." y flecha).
- [ ] Ningún texto se corta en esas listas a 390 px; un correo largo baja de línea.

## Administrar mi negocio: contrato visual y candado (2026-12-25, solo documentos y revisión de código; `docs/pro/auditoria-mi-negocio-2026-12-25.md`)

- [ ] Nada cambia en pantalla todavía. `node scripts/ci/verify-contrato-mi-negocio.mjs` lista qué secciones de Mi negocio no usan los componentes de Mi panel; `node --test tests/ci/contrato-mi-negocio.test.mjs` pasa.
- [ ] Al revisar cada tanda del plan: la sección se compara a 390 px y 1280 px con su par de Mi panel (encabezado, primera fila, botón principal, vacío, esqueleto) y "←" sube un nivel sin rebotar.
- [ ] Mi negocio › Trabajo, con una cita para hoy: "Proyectos de hoy" muestra cada trabajo como una fila igual a la de Cotizaciones de Mi panel (círculo de ícono, nombre completo, cliente y estado, la hora a la derecha, flecha) y al tocarla abre el trabajo. En teléfono, comprobar si ese bloque se ve (en la revisión local solo se vio en computadora).
- [ ] Pendientes anotados por la auditoría: "←" de Estadísticas sale a Mi panel; el trabajo abierto vuelve a Citas del día; "Preparar visitas" no abre por dirección directa.

## Mi panel en computadora abre en las solicitudes de clientes (2026-12-25)


## Medición de pantallas en grupo (2026-12-26, apagado; `USAGE_SCREENS_D1_WRITE`, `docs/infra/eventos-en-grupo.md`, sección 8)

- [ ] Apagado: el uso por aparato del panel sigue sumando como antes.
- [ ] Encendido: aceptar las estadísticas, abrir tres páginas y entrar con una cuenta. En uno o dos minutos el panel muestra una sesión, esas pantallas y una entrada, sin repetir.
- [ ] Encendido: sin aceptar las estadísticas no se cuenta nada.
- [ ] Encendido: abrir páginas sin sesión y entrar con una cuenta del equipo. Esas pantallas no aparecen en el panel.
- [ ] Apagar desde D1 (`screens` en `off`): lo siguiente se cuenta al momento.

## Mensajes sin leer desde la copia (2026-12-26, apagado; `CHAT_UNREAD_D1`, `docs/infra/sin-leer-d1.md`)

Con dos cuentas, cada una en su navegador:

- [ ] Una manda un mensaje: el número de la otra sube igual de rápido que hoy, también al recargar.
- [ ] La otra abre la conversación: el número baja y no vuelve a subir al recargar ni al cambiar de página.
- [ ] Marcar como no leída, archivar, borrar y bloquear: el número cambia al momento.
- [ ] Una propuesta y una postulación con chat también suben el número de quien las recibe.
- [ ] Quien envió ve "recibido" cuando la otra persona tiene el sitio abierto, sin abrir la conversación.
- [ ] Con `scope` en `off`, todo sigue igual.

## El permiso de Pro en una sola pregunta (2026-12-26, apagado; `PRO_PERMISSION_ONE_QUESTION` y `pro_permission_state`, `docs/infra/pro-permiso-una-pregunta.md`)
