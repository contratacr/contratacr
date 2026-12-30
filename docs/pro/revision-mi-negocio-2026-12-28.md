# Revisión de Mi negocio, 28 de diciembre de 2026

Base local de Pro, una cuenta desechable con un cliente y un proyecto ficticios. Celular (390 px) y escritorio. No se probó en iPhone ni en el test publicado.

- "Probada sí" significa que se ejecutó en pantalla. "Crear" probado es solo abrir el formulario, sin guardar, salvo que se diga otra cosa.
- "Parpadea" es el esqueleto al volver a una sección ya visitada, medido después del arreglo en 390 px. En filas no probadas se deja "sin medir".
- "Como Mi panel" es un juicio visual sobre la captura de la pantalla principal de la sección.
- "Las funciones" de cada sección salen de lo visible en la captura; puede haber más dentro de menús, fichas y ventanas.
- Errores (fallas de red o del servidor) no se provocaron en ninguna sección.

Capturas: `/private/tmp/claude-501/s/521872150168/scratchpad/negocio-diseno/` (carpetas `antes` y `despues`; `despues` solo tiene lo que se volvió a recorrer).

| Sección | Función | Probada | Como Mi panel | Parpadea | Qué se arregló | Captura |
|---|---|---|---|---|---|---|
| Ventas: Solicitudes | abrir sección | sí | sí (por prueba; captura nueva pendiente) | no | sección montada; "Actualizar" pasó al menú "…"; opciones de entrada como filas | antes/leads-390.png, antes/leads-escritorio.png, despues/leads-390.png |
| Ventas: Solicitudes | volver atrás | sí | parcial | no | | antes/leads-390.png, antes/leads-escritorio.png, despues/leads-390.png |
| Ventas: Solicitudes | crear | sí (abrir desde Inicio; guardar lo cubre `pro-lead-center`, ver nota) | parcial | no | "Canal (opcional)" sigue a la vista | antes/leads-crear-390.png, antes/leads-crear-escritorio.png, despues/leads-crear-390.png |
| Ventas: Solicitudes | buscar | no | sin revisar | sin medir |  |  |
| Ventas: Solicitudes | filtrar | no | sin revisar | sin medir |  |  |
| Ventas: Solicitudes | menú «…» | no | sin revisar | sin medir |  |  |
| Ventas: Solicitudes | vacío | sí | parcial | no |  | antes/leads-390.png, antes/leads-escritorio.png, despues/leads-390.png |
| Ventas: Solicitudes | errores | no | sin revisar | sin medir | | |
| Ventas: Solicitudes | confirmar y descartar cambios | sí | sí | no | diálogo sin franja blanca bajo los botones | despues/descartar-solicitud-app-390.png, despues/descartar-solicitud-web-390.png |
| Ventas: Clientes | abrir sección | sí | sí | no | sección montada al volver (antes mostraba esqueleto) | antes/customers-390.png, antes/customers-escritorio.png, despues/customers-390.png |
| Ventas: Clientes | volver atrás | sí | sí | no | | antes/customers-390.png, antes/customers-escritorio.png, despues/customers-390.png |
| Ventas: Clientes | crear | sí, guardado y recargado (390 y escritorio) | sí | sin medir |  | tercera/clients-* |
| Ventas: Clientes | abrir ficha | sí | parcial (botones sueltos en vez de filas: pendiente) | sin medir |  | tercera/clients-* |
| Ventas: Clientes | editar | sí, guardado | sí | sin medir | la espera del formulario muestra esqueleto, no "Cargando registro…" | tercera/clients-* |
| Ventas: Clientes | buscar | sí | sí | sin medir |  | tercera/clients-* |
| Ventas: Clientes | filtrar | sí (Activos y Archivados) | sí | sin medir |  | tercera/clients-* |
| Ventas: Clientes | menú «…» | sí (editar y archivar; importar y organizar no) | sí | sin medir |  | tercera/clients-* |
| Ventas: Clientes | vacío | solo de filtro y búsqueda; negocio sin clientes no | sí | sin medir |  | tercera/clients-* |
| Ventas: Clientes | errores | sí, falla al cargar; al guardar no | sí | sin medir | una carga fallida ya no dice además que no hay registros (compartido con Productos y Citas; visto solo en Clientes) | tercera/clients-* |
| Ventas: Clientes | confirmar y descartar | sí | sí | sin medir |  | tercera/clients-* |
| Ventas: Citas | abrir sección | sí | sí | no | sección montada al volver (antes mostraba esqueleto) | antes/agenda-390.png, antes/agenda-escritorio.png, despues/agenda-390.png |
| Ventas: Citas | volver atrás | sí | sí | no | | antes/agenda-390.png, antes/agenda-escritorio.png, despues/agenda-390.png |
| Ventas: Citas | crear | sí, guardado (390 y escritorio) | sí | sin medir | abrir el formulario ya no deja un borrador sin haber tocado nada (se veía en el servidor de desarrollo) | tercera/agenda-* |
| Ventas: Citas | abrir cita | sí | parcial (la página del proyecto tiene botones sueltos) | sin medir |  | tercera/agenda-* |
| Ventas: Citas | editar | sí, solo abrir; guardar no | sí | sin medir |  | tercera/agenda-* |
| Ventas: Citas | filtrar | sí (Pendientes, Confirmadas, Finalizadas) | sí | sin medir |  | tercera/agenda-* |
| Ventas: Citas | confirmar | no | sin revisar | sin medir |  | tercera/agenda-* |
| Ventas: Citas | vacío | no | sin revisar | sin medir |  |  |
| Ventas: Citas | errores | sí, falla al cargar; al guardar no | sí | sin medir | antes quedaba cargando para siempre; ahora avisa y ofrece reintentar | tercera/agenda-* |
| Ventas: Citas | confirmar y descartar | sí (descartar) | sí | sin medir |  | tercera/agenda-* |
| Ventas: Cotizaciones | abrir sección | sí | sí | no | sección montada al volver (antes mostraba esqueleto) | antes/quotes-390.png, antes/quotes-escritorio.png, despues/quotes-390.png |
| Ventas: Cotizaciones | volver atrás | sí | sí | no | | antes/quotes-390.png, antes/quotes-escritorio.png, despues/quotes-390.png |
| Ventas: Cotizaciones | crear | sí, guardado (390 y escritorio) | sí | sin medir | la fecha "Válida hasta" ya no se parte letra por letra en escritorio | tercera/quotes-* |
| Ventas: Cotizaciones | abrir | sí (vista previa) | sí | sin medir |  | tercera/quotes-* |
| Ventas: Cotizaciones | editar | no | sin revisar | sin medir |  |  |
| Ventas: Cotizaciones | buscar | no | sin revisar | sin medir |  |  |
| Ventas: Cotizaciones | filtrar | sí (Aceptadas) | sí | sin medir |  | tercera/quotes-* |
| Ventas: Cotizaciones | menú «…» | sí, solo abrir (sección y fila) | sí | sin medir |  | tercera/quotes-* |
| Ventas: Cotizaciones | vacío | sí | sí | no |  | antes/quotes-390.png, antes/quotes-escritorio.png, despues/quotes-390.png |
| Ventas: Cotizaciones | errores | sí, falla al cargar; al guardar no | sí | sin medir | aviso y "Reintentar" como en las otras secciones | tercera/quotes-* |
| Ventas: Cotizaciones | confirmar y descartar | sí (descartar) | sí | sin medir |  | tercera/quotes-* |
| Ventas: Cobros | abrir sección | sí | sí | no | sección montada al volver (antes mostraba esqueleto) | antes/billing-390.png, antes/billing-escritorio.png, despues/billing-390.png |
| Ventas: Cobros | volver atrás | sí | sí | no | | antes/billing-390.png, antes/billing-escritorio.png, despues/billing-390.png |
| Ventas: Cobros | crear | sí (solo abrir) | sí | no |  | antes/billing-crear-390.png, antes/billing-crear-escritorio.png, despues/billing-crear-390.png |
| Ventas: Cobros | abrir | no | sin revisar | sin medir |  |  |
| Ventas: Cobros | editar | no | sin revisar | sin medir |  |  |
| Ventas: Cobros | buscar | no | sin revisar | sin medir |  |  |
| Ventas: Cobros | filtrar | no | sin revisar | sin medir |  |  |
| Ventas: Cobros | menú «…» | sí, solo abrir | sí | sin medir |  | tercera/billing-* |
| Ventas: Cobros | vacío | sí | sí | no |  | antes/billing-390.png, antes/billing-escritorio.png, despues/billing-390.png |
| Ventas: Cobros | errores | sí, falla al cargar; al guardar no | sí | sin medir |  | tercera/billing-* |
| Ventas: Cobros | confirmar y descartar | no | sin revisar | sin medir | margen del diálogo compartido (no visto aquí) | |
| Ventas: Pagos | abrir sección | sí | sí | no | sin botón "Actualizar" suelto | antes/payments-390.png, antes/payments-escritorio.png, despues/payments-390.png |
| Ventas: Pagos | volver atrás | sí | sí | no | | antes/payments-390.png, antes/payments-escritorio.png, despues/payments-390.png |
| Ventas: Pagos | buscar | no | sin revisar | sin medir |  |  |
| Ventas: Pagos | filtrar | no | sin revisar | sin medir |  |  |
| Ventas: Pagos | menú «…» | no | sin revisar | sin medir |  |  |
| Ventas: Pagos | exportar | no | sin revisar | sin medir |  |  |
| Ventas: Pagos | vacío | sí | sí | no |  | antes/payments-390.png, antes/payments-escritorio.png, despues/payments-390.png |
| Ventas: Pagos | errores | no | sin revisar | sin medir | | |
| Ventas: Pagos | confirmar y descartar | no | sin revisar | sin medir | margen del diálogo compartido (no visto aquí) | |
| Ventas: Mensajes | abrir sección | sí | sí | no | sección montada al volver (antes mostraba esqueleto) | antes/messages-390.png, antes/messages-escritorio.png, despues/messages-390.png |
| Ventas: Mensajes | volver atrás | sí | sí | no | | antes/messages-390.png, antes/messages-escritorio.png, despues/messages-390.png |
| Ventas: Mensajes | filtrar | no | sin revisar | sin medir |  |  |
| Ventas: Mensajes | preferencias | no | sin revisar | sin medir |  |  |
| Ventas: Mensajes | vacío | sí | sí | no |  | antes/messages-390.png, antes/messages-escritorio.png, despues/messages-390.png |
| Ventas: Mensajes | errores | no | sin revisar | sin medir | | |
| Ventas: Mensajes | confirmar y descartar | no | sin revisar | sin medir | margen del diálogo compartido (no visto aquí) | |
| Trabajo: Proyectos | abrir sección | sí | sí | no | sección montada al volver (antes mostraba esqueleto) | antes/projects-390.png, antes/projects-escritorio.png, despues/projects-390.png |
| Trabajo: Proyectos | volver atrás | sí | sí | no | | antes/projects-390.png, antes/projects-escritorio.png, despues/projects-390.png |
| Trabajo: Proyectos | crear | sí, guardado sin y con fechas (390); en escritorio guardado sin fechas y formulario con fechas | sí | sin medir | "Más datos" con las fechas del sitio; el error se ve junto a los botones; sin el 404 de `/api/pro/agenda` al guardar | proyectos/11, 12 y 13 |
| Trabajo: Proyectos | abrir | sí, con sus vistas | parcial (Resumen y Costos tienen botones sueltos en vez de filas: pendiente) | sin medir | la vista del cliente muestra esqueletos en vez de "Cargando..." | tercera/projects-* |
| Trabajo: Proyectos | buscar | sí (390 y escritorio), con y sin resultados | sí | sin medir | buscador y un solo botón de filtros en una línea | proyectos/8 y 9 |
| Trabajo: Proyectos | filtrar | sí: estado y vista de tablero; tipo solo a la vista; etiqueta, responsable y ordenar no se probaron en pantalla | sí | sin medir | todo dentro del botón de filtros, con el número de filtros puestos | proyectos/2, 3, 4 y 7 |
| Trabajo: Proyectos | menú «…» | sí: abrir, anclar y quitar ancla; cambiar responsables y seleccionar no | sí | sin medir | | proyectos/5 y 6 |
| Trabajo: Proyectos | vacío | solo sin resultados; un negocio sin proyectos no | sí | sin medir | | proyectos/9 |
| Trabajo: Proyectos | errores | sí, falla al cargar y reintentar | sí | sin medir | una carga fallida ya no dice además que no hay proyectos | proyectos/10 |
| Trabajo: Proyectos | confirmar y descartar | no | sin revisar | sin medir | margen del diálogo compartido (no visto aquí) | |
| Trabajo: Tareas | abrir sección | sí | sí | no | sección montada al volver (antes mostraba esqueleto) | antes/tasks-390.png, antes/tasks-escritorio.png, despues/tasks-390.png |
| Trabajo: Tareas | volver atrás | sí | sí | no | | antes/tasks-390.png, antes/tasks-escritorio.png, despues/tasks-390.png |
| Trabajo: Tareas | crear | no | sin revisar | sin medir |  |  |
| Trabajo: Tareas | abrir | no | sin revisar | sin medir |  |  |
| Trabajo: Tareas | editar | no | sin revisar | sin medir |  |  |
| Trabajo: Tareas | buscar | no | sin revisar | sin medir |  |  |
| Trabajo: Tareas | filtrar | no | sin revisar | sin medir |  |  |
| Trabajo: Tareas | vacío | sí | sí | no |  | antes/tasks-390.png, antes/tasks-escritorio.png, despues/tasks-390.png |
| Trabajo: Tareas | errores | no | sin revisar | sin medir | | |
| Trabajo: Tareas | confirmar y descartar | no | sin revisar | sin medir | margen del diálogo compartido (no visto aquí) | |
| Trabajo: Horas | abrir sección | sí | sí | no | sección montada al volver (antes mostraba esqueleto) | antes/hours-390.png, antes/hours-escritorio.png, despues/hours-390.png |
| Trabajo: Horas | volver atrás | sí | sí | no | | antes/hours-390.png, antes/hours-escritorio.png, despues/hours-390.png |
| Trabajo: Horas | cambiar semana | no | sin revisar | sin medir |  |  |
| Trabajo: Horas | filtrar | no | sin revisar | sin medir |  |  |
| Trabajo: Horas | vacío | sí | sí | no |  | antes/hours-390.png, antes/hours-escritorio.png, despues/hours-390.png |
| Trabajo: Horas | errores | no | sin revisar | sin medir | | |
| Trabajo: Horas | confirmar y descartar | no | sin revisar | sin medir | margen del diálogo compartido (no visto aquí) | |
| Trabajo: Preparar visitas | abrir sección | sí | sí (abre como ventana) | no | sin esqueleto al reabrir (`pro-volver-sin-esqueleto`, 390 y escritorio) | antes/preparation-390.png, antes/preparation-escritorio.png, despues/preparation-390.png |
| Trabajo: Preparar visitas | volver atrás | sí | sí | no |  | antes/preparation-390.png, antes/preparation-escritorio.png, despues/preparation-390.png |
| Trabajo: Preparar visitas | editar | no | sin revisar | sin medir |  |  |
| Trabajo: Preparar visitas | agregar pregunta | no | sin revisar | sin medir |  |  |
| Trabajo: Preparar visitas | guardar | no | sin revisar | sin medir |  |  |
| Trabajo: Preparar visitas | errores | no | sin revisar | sin medir | | |
| Trabajo: Preparar visitas | confirmar y descartar | no | sin revisar | sin medir | margen del diálogo compartido (no visto aquí) | |
| Negocio: Productos y servicios | abrir sección | sí | parcial (punto suelto antes del texto en el botón del vacío) | no | sección montada al volver (antes mostraba esqueleto) | antes/catalog-390.png, antes/catalog-escritorio.png, despues/catalog-390.png |
| Negocio: Productos y servicios | volver atrás | sí | parcial | no | | antes/catalog-390.png, antes/catalog-escritorio.png, despues/catalog-390.png |
| Negocio: Productos y servicios | crear | no | sin revisar | sin medir |  |  |
| Negocio: Productos y servicios | abrir | no | sin revisar | sin medir |  |  |
| Negocio: Productos y servicios | editar | no | sin revisar | sin medir |  |  |
| Negocio: Productos y servicios | buscar | no | sin revisar | sin medir |  |  |
| Negocio: Productos y servicios | filtrar | no | sin revisar | sin medir |  |  |
| Negocio: Productos y servicios | menú «…» | no | sin revisar | sin medir |  |  |
| Negocio: Productos y servicios | vacío | sí | parcial | no |  | antes/catalog-390.png, antes/catalog-escritorio.png, despues/catalog-390.png |
| Negocio: Productos y servicios | errores | no | sin revisar | sin medir | | |
| Negocio: Productos y servicios | confirmar y descartar | no | sin revisar | sin medir | margen del diálogo compartido (no visto aquí) | |
| Negocio: Servicios frecuentes | abrir sección | sí | parcial (botón principal sin ícono «+»; abre como ventana) | no | sin esqueleto al reabrir; la lista de atrás ya no se vuelve a cargar | antes/services-390.png, antes/services-escritorio.png, despues/services-390.png |
| Negocio: Servicios frecuentes | volver atrás | sí | parcial | no |  | antes/services-390.png, antes/services-escritorio.png, despues/services-390.png |
| Negocio: Servicios frecuentes | crear | no | sin revisar | sin medir |  |  |
| Negocio: Servicios frecuentes | editar | no | sin revisar | sin medir |  |  |
| Negocio: Servicios frecuentes | buscar | no | sin revisar | sin medir |  |  |
| Negocio: Servicios frecuentes | filtrar | no | sin revisar | sin medir |  |  |
| Negocio: Servicios frecuentes | vacío | sí | parcial | sí |  | antes/services-390.png, antes/services-escritorio.png, despues/services-390.png |
| Negocio: Servicios frecuentes | errores | no | sin revisar | sin medir | | |
| Negocio: Servicios frecuentes | confirmar y descartar | no | sin revisar | sin medir | margen del diálogo compartido (no visto aquí) | |
| Negocio: Gastos | abrir sección | sí | sí | no | sección montada al volver (antes mostraba esqueleto) | antes/expenses-390.png, antes/expenses-escritorio.png, despues/expenses-390.png |
| Negocio: Gastos | volver atrás | sí | sí | no | | antes/expenses-390.png, antes/expenses-escritorio.png, despues/expenses-390.png |
| Negocio: Gastos | crear | sí (solo abrir) | sí | no |  | antes/expenses-crear-390.png, antes/expenses-crear-escritorio.png, despues/expenses-crear-390.png |
| Negocio: Gastos | abrir | no | sin revisar | sin medir |  |  |
| Negocio: Gastos | editar | no | sin revisar | sin medir |  |  |
| Negocio: Gastos | buscar | no | sin revisar | sin medir |  |  |
| Negocio: Gastos | filtrar | no | sin revisar | sin medir |  |  |
| Negocio: Gastos | vacío | sí | sí | no |  | antes/expenses-390.png, antes/expenses-escritorio.png, despues/expenses-390.png |
| Negocio: Gastos | errores | no | sin revisar | sin medir | | |
| Negocio: Gastos | confirmar y descartar | no | sin revisar | sin medir | margen del diálogo compartido (no visto aquí) | |
| Negocio: Proveedores | abrir sección | sí | sí | no | sección montada al volver (antes mostraba esqueleto) | antes/suppliers-390.png, antes/suppliers-escritorio.png, despues/suppliers-390.png |
| Negocio: Proveedores | volver atrás | sí | sí | no | | antes/suppliers-390.png, antes/suppliers-escritorio.png, despues/suppliers-390.png |
| Negocio: Proveedores | crear | no | sin revisar | sin medir |  |  |
| Negocio: Proveedores | abrir | no | sin revisar | sin medir |  |  |
| Negocio: Proveedores | editar | no | sin revisar | sin medir |  |  |
| Negocio: Proveedores | buscar | no | sin revisar | sin medir |  |  |
| Negocio: Proveedores | filtrar | no | sin revisar | sin medir |  |  |
| Negocio: Proveedores | vacío | sí | sí | no |  | antes/suppliers-390.png, antes/suppliers-escritorio.png, despues/suppliers-390.png |
| Negocio: Proveedores | errores | no | sin revisar | sin medir | | |
| Negocio: Proveedores | confirmar y descartar | no | sin revisar | sin medir | margen del diálogo compartido (no visto aquí) | |
| Negocio: Archivos | abrir sección | sí | sí | no | sección montada al volver (antes mostraba esqueleto) | antes/files-390.png, antes/files-escritorio.png, despues/files-390.png |
| Negocio: Archivos | volver atrás | sí | sí | no | | antes/files-390.png, antes/files-escritorio.png, despues/files-390.png |
| Negocio: Archivos | subir | no | sin revisar | sin medir |  |  |
| Negocio: Archivos | nueva carpeta | no | sin revisar | sin medir |  |  |
| Negocio: Archivos | papelera | no | sin revisar | sin medir |  |  |
| Negocio: Archivos | buscar | no | sin revisar | sin medir |  |  |
| Negocio: Archivos | filtrar | no | sin revisar | sin medir |  |  |
| Negocio: Archivos | menú «…» | no | sin revisar | sin medir |  |  |
| Negocio: Archivos | vacío | sí | sí | no |  | antes/files-390.png, antes/files-escritorio.png, despues/files-390.png |
| Negocio: Archivos | errores | no | sin revisar | sin medir | | |
| Negocio: Archivos | confirmar y descartar | no | sin revisar | sin medir | margen del diálogo compartido (no visto aquí) | |
| Negocio: Equipo | abrir sección | sí | sí | no | sección montada al volver (antes mostraba esqueleto) | antes/team-390.png, antes/team-escritorio.png, despues/team-390.png |
| Negocio: Equipo | volver atrás | sí | sí | no | | antes/team-390.png, antes/team-escritorio.png, despues/team-390.png |
| Negocio: Equipo | invitar | no | sin revisar | sin medir |  |  |
| Negocio: Equipo | roles | no | sin revisar | sin medir |  |  |
| Negocio: Equipo | permisos | no | sin revisar | sin medir |  |  |
| Negocio: Equipo | unirse a otro negocio | no | sin revisar | sin medir |  |  |
| Negocio: Equipo | errores | no | sin revisar | sin medir | | |
| Negocio: Equipo | confirmar y descartar | no | sin revisar | sin medir | margen del diálogo compartido (no visto aquí) | |
| Negocio: Estadísticas de mi negocio | abrir sección | sí | parcial (tarjetas de cifras propias) | no | sección montada al volver (antes mostraba esqueleto) | antes/reports-390.png, antes/reports-escritorio.png, despues/reports-390.png |
| Negocio: Estadísticas de mi negocio | volver atrás | sí | parcial | no | | antes/reports-390.png, antes/reports-escritorio.png, despues/reports-390.png |
| Negocio: Estadísticas de mi negocio | elegir reporte | no | sin revisar | sin medir |  |  |
| Negocio: Estadísticas de mi negocio | elegir período | no | sin revisar | sin medir |  |  |
| Negocio: Estadísticas de mi negocio | exportar | no | sin revisar | sin medir |  |  |
| Negocio: Estadísticas de mi negocio | vacío | sí | parcial | no |  | antes/reports-390.png, antes/reports-escritorio.png, despues/reports-390.png |
| Negocio: Estadísticas de mi negocio | errores | no | sin revisar | sin medir | | |
| Negocio: Estadísticas de mi negocio | confirmar y descartar | no | sin revisar | sin medir | margen del diálogo compartido (no visto aquí) | |
| Mercadeo: Perfil público | abrir sección | sí | sí | no |  | antes/profile-390.png, antes/profile-escritorio.png, despues/profile-390.png |
| Mercadeo: Perfil público | volver atrás | sí | sí | no | | antes/profile-390.png, antes/profile-escritorio.png, despues/profile-390.png |
| Mercadeo: Perfil público | ver perfil | no | sin revisar | sin medir |  |  |
| Mercadeo: Perfil público | editar perfil | no | sin revisar | sin medir |  |  |
| Mercadeo: Perfil público | abrir estadísticas | no | sin revisar | sin medir |  |  |
| Mercadeo: Perfil público | errores | no | sin revisar | sin medir | | |
| Mercadeo: Perfil público | confirmar y descartar | no | sin revisar | sin medir | margen del diálogo compartido (no visto aquí) | |
| Mercadeo: Formulario de contacto | abrir sección | sí | sí | no |  | antes/contact_form-390.png, antes/contact_form-escritorio.png, despues/contact_form-390.png |
| Mercadeo: Formulario de contacto | volver atrás | sí | sí | no | | antes/contact_form-390.png, antes/contact_form-escritorio.png, despues/contact_form-390.png |
| Mercadeo: Formulario de contacto | abrir enlaces | no | sin revisar | sin medir |  |  |
| Mercadeo: Formulario de contacto | errores | no | sin revisar | sin medir | | |
| Mercadeo: Formulario de contacto | confirmar y descartar | no | sin revisar | sin medir | margen del diálogo compartido (no visto aquí) | |
| Mercadeo: Sitio web | abrir sección | sí | no (listas nativas del navegador) | no | sección montada al volver (antes mostraba esqueleto) | antes/website-390.png, antes/website-escritorio.png, despues/website-390.png |
| Mercadeo: Sitio web | volver atrás | sí | no | no | | antes/website-390.png, antes/website-escritorio.png, despues/website-390.png |
| Mercadeo: Sitio web | guardar borrador | no | sin revisar | sin medir |  |  |
| Mercadeo: Sitio web | vista previa | no | sin revisar | sin medir |  |  |
| Mercadeo: Sitio web | publicar | no | sin revisar | sin medir |  |  |
| Mercadeo: Sitio web | editar | no | sin revisar | sin medir |  |  |
| Mercadeo: Sitio web | errores | no | sin revisar | sin medir | | |
| Mercadeo: Sitio web | confirmar y descartar | no | sin revisar | sin medir | margen del diálogo compartido (no visto aquí) | |
| Mercadeo: Trabajos realizados | abrir sección | sí | no (lista nativa del navegador y tarjetas propias) | no | sección montada al volver (antes mostraba esqueleto) | antes/portfolio-390.png, antes/portfolio-escritorio.png, despues/portfolio-390.png |
| Mercadeo: Trabajos realizados | volver atrás | sí | no | no | | antes/portfolio-390.png, antes/portfolio-escritorio.png, despues/portfolio-390.png |
| Mercadeo: Trabajos realizados | cambiar período | no | sin revisar | sin medir |  |  |
| Mercadeo: Trabajos realizados | publicar trabajo | no | sin revisar | sin medir |  |  |
| Mercadeo: Trabajos realizados | errores | no | sin revisar | sin medir | | |
| Mercadeo: Trabajos realizados | confirmar y descartar | no | sin revisar | sin medir | margen del diálogo compartido (no visto aquí) | |
| Mercadeo: Resultados de marketing | abrir sección | sí | parcial (pestañas en dos filas) | no | sección montada al volver (antes mostraba esqueleto) | antes/insights-390.png, antes/insights-escritorio.png, despues/insights-390.png |
| Mercadeo: Resultados de marketing | volver atrás | sí | parcial | no | | antes/insights-390.png, antes/insights-escritorio.png, despues/insights-390.png |
| Mercadeo: Resultados de marketing | cambiar pestaña | no | sin revisar | sin medir |  |  |
| Mercadeo: Resultados de marketing | completar perfil | no | sin revisar | sin medir |  |  |
| Mercadeo: Resultados de marketing | errores | no | sin revisar | sin medir | | |
| Mercadeo: Resultados de marketing | confirmar y descartar | no | sin revisar | sin medir | margen del diálogo compartido (no visto aquí) | |
| Ajustes: Modo sencillo y módulos | abrir sección | sí | parcial (tarjetas de selección propias) | no |  | antes/editions-390.png, antes/editions-escritorio.png, despues/editions-390.png |
| Ajustes: Modo sencillo y módulos | volver atrás | sí | parcial | no | | antes/editions-390.png, antes/editions-escritorio.png, despues/editions-390.png |
| Ajustes: Modo sencillo y módulos | cambiar modo | no | sin revisar | sin medir |  |  |
| Ajustes: Modo sencillo y módulos | elegir edición | no | sin revisar | sin medir |  |  |
| Ajustes: Modo sencillo y módulos | errores | no | sin revisar | sin medir | | |
| Ajustes: Modo sencillo y módulos | confirmar y descartar | no | sin revisar | sin medir | margen del diálogo compartido (no visto aquí) | |
| Ajustes: Documentos con su marca | abrir sección | sí | parcial (pie con «Descartar cambios» y «Guardar marca» alineado a la derecha, distinto del resto) | no |  | antes/branding-escritorio.png, despues/branding-390.png |
| Ajustes: Documentos con su marca | volver atrás | sí | parcial | no | | antes/branding-escritorio.png, despues/branding-390.png |
| Ajustes: Documentos con su marca | editar | no | sin revisar | sin medir |  |  |
| Ajustes: Documentos con su marca | elegir logo | no | sin revisar | sin medir |  |  |
| Ajustes: Documentos con su marca | guardar | no | sin revisar | sin medir |  |  |
| Ajustes: Documentos con su marca | descartar cambios del pie | no | sin revisar | sin medir |  |  |
| Ajustes: Documentos con su marca | errores | no | sin revisar | sin medir | | |
| Ajustes: Documentos con su marca | confirmar y descartar | no | sin revisar | sin medir | margen del diálogo compartido (no visto aquí) | |
| Ajustes: Plantillas | abrir sección | sí | sí | no | sección montada al volver (antes mostraba esqueleto) | antes/templates-390.png, antes/templates-escritorio.png, despues/templates-390.png |
| Ajustes: Plantillas | volver atrás | sí | sí | no | | antes/templates-390.png, antes/templates-escritorio.png, despues/templates-390.png |
| Ajustes: Plantillas | abrir mensaje | no | sin revisar | sin medir |  |  |
| Ajustes: Plantillas | editar | no | sin revisar | sin medir |  |  |
| Ajustes: Plantillas | crear | no | sin revisar | sin medir |  |  |
| Ajustes: Plantillas | errores | no | sin revisar | sin medir | | |
| Ajustes: Plantillas | confirmar y descartar | no | sin revisar | sin medir | margen del diálogo compartido (no visto aquí) | |
| Ajustes: Categorías | abrir sección | sí | parcial (botones dentro de tarjetas en vez de filas) | no | sección montada al volver (antes mostraba esqueleto) | antes/categories-390.png, antes/categories-escritorio.png, despues/categories-390.png |
| Ajustes: Categorías | volver atrás | sí | parcial | no | | antes/categories-390.png, antes/categories-escritorio.png, despues/categories-390.png |
| Ajustes: Categorías | administrar | no | sin revisar | sin medir |  |  |
| Ajustes: Categorías | crear | no | sin revisar | sin medir |  |  |
| Ajustes: Categorías | editar | no | sin revisar | sin medir |  |  |
| Ajustes: Categorías | errores | no | sin revisar | sin medir | | |
| Ajustes: Categorías | confirmar y descartar | no | sin revisar | sin medir | margen del diálogo compartido (no visto aquí) | |
| Ajustes: Importar listas | abrir sección | sí | parcial (botones dentro de tarjetas en vez de filas) | no |  | antes/imports-390.png, antes/imports-escritorio.png, despues/imports-390.png |
| Ajustes: Importar listas | volver atrás | sí | parcial | no | | antes/imports-390.png, antes/imports-escritorio.png, despues/imports-390.png |
| Ajustes: Importar listas | importar | no | sin revisar | sin medir |  |  |
| Ajustes: Importar listas | errores | no | sin revisar | sin medir | | |
| Ajustes: Importar listas | confirmar y descartar | no | sin revisar | sin medir | margen del diálogo compartido (no visto aquí) | |
| Ajustes: Reuniones | abrir sección | sí | no (listas y fecha nativas del navegador) | no | sección montada al volver (antes mostraba esqueleto) | antes/meetings-390.png, antes/meetings-escritorio.png, despues/meetings-390.png |
| Ajustes: Reuniones | volver atrás | sí | no | no | | antes/meetings-390.png, antes/meetings-escritorio.png, despues/meetings-390.png |
| Ajustes: Reuniones | crear | no | sin revisar | sin medir |  |  |
| Ajustes: Reuniones | abrir | no | sin revisar | sin medir |  |  |
| Ajustes: Reuniones | errores | no | sin revisar | sin medir | | |
| Ajustes: Reuniones | confirmar y descartar | no | sin revisar | sin medir | margen del diálogo compartido (no visto aquí) | |
| Ajustes: Avisos | abrir sección | sí | sí | no | sección montada al volver (antes mostraba esqueleto) | antes/notifications-390.png, antes/notifications-escritorio.png, despues/notifications-390.png |
| Ajustes: Avisos | volver atrás | sí | sí | no | | antes/notifications-390.png, antes/notifications-escritorio.png, despues/notifications-390.png |
| Ajustes: Avisos | filtrar | no | sin revisar | sin medir |  |  |
| Ajustes: Avisos | preferencias | no | sin revisar | sin medir |  |  |
| Ajustes: Avisos | vacío | sí | sí | no |  | antes/notifications-390.png, antes/notifications-escritorio.png, despues/notifications-390.png |
| Ajustes: Avisos | errores | no | sin revisar | sin medir | | |
| Ajustes: Avisos | confirmar y descartar | no | sin revisar | sin medir | margen del diálogo compartido (no visto aquí) | |
| Ayuda: Centro de ayuda | abrir sección | sí | sí | no |  | antes/help_center-390.png, antes/help_center-escritorio.png, despues/help_center-390.png |
| Ayuda: Centro de ayuda | volver atrás | sí | sí | no | | antes/help_center-390.png, antes/help_center-escritorio.png, despues/help_center-390.png |
| Ayuda: Centro de ayuda | buscar | no | sin revisar | sin medir |  |  |
| Ayuda: Centro de ayuda | filtrar | no | sin revisar | sin medir |  |  |
| Ayuda: Centro de ayuda | abrir guía | no | sin revisar | sin medir |  |  |
| Ayuda: Centro de ayuda | errores | no | sin revisar | sin medir | | |
| Ayuda: Centro de ayuda | confirmar y descartar | no | sin revisar | sin medir | margen del diálogo compartido (no visto aquí) | |
| Ayuda: Formación | abrir sección | sí | parcial (tarjetas propias con botón de texto) | no | sección montada al volver (antes mostraba esqueleto) | antes/training-390.png, antes/training-escritorio.png, despues/training-390.png |
| Ayuda: Formación | volver atrás | sí | parcial | no | | antes/training-390.png, antes/training-escritorio.png, despues/training-390.png |
| Ayuda: Formación | abrir herramienta | no | sin revisar | sin medir |  |  |
| Ayuda: Formación | marcar completada | no | sin revisar | sin medir |  |  |
| Ayuda: Formación | errores | no | sin revisar | sin medir | | |
| Ayuda: Formación | confirmar y descartar | no | sin revisar | sin medir | margen del diálogo compartido (no visto aquí) | |
| Ayuda: Soporte Pro | abrir sección | sí | no (lista nativa del navegador) | no | sección montada al volver (antes mostraba esqueleto) | antes/support-390.png, antes/support-escritorio.png, despues/support-390.png |
| Ayuda: Soporte Pro | volver atrás | sí | no | no | | antes/support-390.png, antes/support-escritorio.png, despues/support-390.png |
| Ayuda: Soporte Pro | enviar consulta | no | sin revisar | sin medir |  |  |
| Ayuda: Soporte Pro | abrir consulta | no | sin revisar | sin medir |  |  |
| Ayuda: Soporte Pro | errores | no | sin revisar | sin medir | | |
| Ayuda: Soporte Pro | confirmar y descartar | no | sin revisar | sin medir | margen del diálogo compartido (no visto aquí) | |

## Segunda pasada (28 dic, tarde)

| Sección | Función | Probada | Prueba |
|---|---|---|---|
| Inicio | dos preguntas la primera vez: omitir, volver, que no salga de nuevo | sí, 390 y escritorio | `pro-first-entry` |
| Inicio | tres botones grandes abren solicitud, cotización y cita (solo abrir) | sí, 390 y escritorio | `pro-first-entry` |
| Solicitudes | formulario de contacto, importar, ocultar | sí | `pro-contact-form` |
| Ventas | cotizaciones, cobros y pagos, enlaces | sí | `pro-sales-workspace` |
| Modo sencillo | menú e interruptor | sí | `pro-modo-sencillo-menu` |

## Tercera pasada (28 dic, noche)

Capturas en `/private/tmp/claude-501/s/521872150168/scratchpad/walk/` (`clients-*`, `agenda-*`, `quotes-*`, `projects-*` y `billing-*`, terminadas en `-390.png` y `-pc.png`). Servidor de desarrollo local; otra carga de la máquina lo volvía inestable.

- `pro-first-day` se detenía al compartir porque la prueba no elegía "Correo del cliente y código de acceso" (la opción por enlace es la primera a propósito). Corregida la prueba. No ha corrido completa de principio a fin: compartir, aceptar, proyecto, tarea, horas, gasto y cobro directo pasaron en una corrida; importe acordado, abono, estadísticas, equipo y plan de pagos quedan sin ver.
- En una corrida, al abrir las horas de un trabajo se abrió "Nueva cita" vacía: los campos de fecha guardaban un borrador al montarse (en desarrollo, donde los efectos corren dos veces). Corregido; guardar una cita ya no deja borrador.
- Sin resolver: en `pro-private-estimates-journey`, el caso de solicitud no enviada con origen archivado espera que el editor se cierre y sigue abierto, igual que sin los cambios de Cotizaciones y proyecto (comparado contra el commit de Citas, no contra el inicio de la rama). Sus otros casos y `pro-before-after` quedan sin conclusión (esperas agotadas).
- `pro-appointment-schedule` buscaba un desplegable que ya no existe; actualizado y pasa (es y en).

## Cuarta pasada (29 dic)

Capturas en `/private/tmp/claude-501/s/521872150168/scratchpad/detalles/`, una carpeta por punto. Solo compilación y revisión en pantalla: las pruebas `pro-*` y `tests/ci` se corren juntas al final, antes de producción.

- El 404 de `/api/pro/agenda` era la consulta "¿ya existe?" que se hacía antes de guardar un proyecto nuevo. Ahora solo se hace al reintentar, que es cuando sirve para no duplicar.
- El selector de fecha del sitio dejaba el año vacío si se elegía primero el día o el mes en una fecha sin definir, y la fecha no se guardaba. Corregido en el componente compartido.
- Proyecto abierto, en una sola columna: siguiente paso con un botón, "Seguimiento e invitación para el cliente" plegado y las partes del proyecto en filas. Al abrir una parte se ve solo esa, con su nombre arriba y la flecha de volver al proyecto. Sin segundo menú, tercera columna ni barra de "Editar proyecto".
- Lo demás está en el "…" del proyecto: editar proyecto, editar detalles, ver cliente, ver cotización, crear cobro, marcar como terminado, cronómetro, fijar, estado personalizado y plantillas. Los datos de la columna derecha están en "Resumen".
- Las partes usan los desplegables del sitio y las filas plegables compartidas. Selecciones (tablero, seguimiento y todos los proyectos): buscador y un botón de filtros, con Responsables adentro. Órdenes de compra: un botón de filtros.
- Ficha del cliente en filas, con Editar y Crear cotización abajo. "Más datos" en cliente, producto, cita, solicitud, cotización, tarea y gasto. La captura del gasto por foto o voz quedó dentro de "Más datos" también en computadora.
- Selecciones: plantillas y enlace en el "…" de la cabecera, y sin contadores cuando no hay artículos.
- Abrir un proyecto parpadeaba: recargaba el documento, dibujaba tres esqueletos distintos y pintaba "Agendada" antes del estado real. Ahora es una pantalla más del panel (`job-page-frame.tsx`, `job-opening.tsx`): la lista sigue montada, los datos de la fila se pintan de una vez y un solo esqueleto se cambia por el contenido completo. `/api/pro/agenda` se pide una vez y `/api/pro/field-flow` una. Lo mide cuadro por cuadro `tests/e2e/pro-project-open-stable.spec.ts` (390 y 1280 px, enlace directo, atrás y adelante, formulario y error).
- Tocar la flecha de una parte del proyecto antes de que cargara (enlace directo) sacaba a Citas. Ahora va al proyecto y luego a Proyectos.
- "Crear cobro" desde el proyecto no se quedaba cargando: las capturas eran de antes de la respuesta. Con respuestas de 5 s y con un error a la mitad carga, se guarda y se abre desde Cobros (`pro-work-invoice-open.spec.ts`).

### Para la ronda final de pruebas

| Dónde | Falta probar |
| --- | --- |
| Lista de Proyectos | Filtrar por tipo, etiqueta y responsable; ordenar; cambiar responsables; seleccionar varios; un negocio sin proyectos; guardar con fechas en computadora; 1440 px |
| Proyecto abierto, menú "…" | Solo se abrió el menú y la ventana de estado. Falta cada acción: fijar, crear y aplicar estado, guardar y usar plantilla, cronómetro, crear cobro, ver cotización, marcar como terminado |
| Proyecto abierto, estados | Terminado, cancelado, con cotización aceptada, con cita del cliente, modo sencillo, inglés, y salir de una parte con cambios sin guardar |
| Partes del proyecto | Se miraron vacías. Falta con datos y sus formularios: cada desplegable cambiado, en especial planos, mediciones, órdenes de compra, contratos, cronograma y horas. A 390 px solo se vieron Resumen, Selecciones, Contratos, Cotizaciones, Tareas, Órdenes y Cronograma. |
| Fechas dentro de las partes | Con el selector del sitio. Se eligió y validó en Montos previstos y Órdenes de compra; en Horas, Cronograma y Notas solo se miró. Falta guardar en cada una y las que solo salen con datos (planos de pago, pedidos, recepciones, créditos) |
| Ficha del cliente | Se miró con un proyecto y sin saldos. Falta con teléfono, saldos, datos para cobros llenos, invitación y cada fila abierta |
| "Más datos" al crear | Se miraron cerrados Cliente, Producto, Cita, Solicitud y Gasto. Falta guardar con datos adentro y ver que un error abra el pliegue. La tarea no se llegó a ver |
| Selecciones, "…" | Se abrió el menú y la ventana de plantillas. Falta copiar el enlace, guardar y usar una plantilla |
| Abrir y volver | Probado a 390 px con un proyecto en curso con tareas y un cobro, desde la lista filtrada, Citas, la ficha del cliente y Tareas. Falta en WebKit, en la app, y con los filtros de tipo, etiqueta y responsable |
| Pruebas `pro-*` | `pro-round9-suite`, `pro-round8-suite` y `pro-navigation` esperan el diseño anterior (el proyecto en una ventana, su nombre como título dentro de una parte). Las que usan el menú lateral, el resumen, la barra "Editar proyecto" o los `<select>` del proyecto hay que ajustarlas al recorrido nuevo, sin quitar comprobaciones |

## Segunda ronda: Clientes y ventas (29 de diciembre de 2026)

Base local, una cuenta con datos y una vacía, 390 y 1280 px, español e inglés. «Guardó» quiere decir que se comprobó la fila en la base.

| Sección | Funciones recorridas | Arreglado | Queda |
| --- | --- | --- | --- |
| Solicitudes | Agregar con más datos, buscar, filtros, abrir, editar, posponer, archivar, importar (ventana), métricas, formulario, tablero, conversión, etapas, canales | Tablero primero y sus ajustes plegados; «Archivar» de último en el detalle; canales con el buscador y el filtro de las demás listas; fechas angostas sin partir palabras | En el teléfono, el «…» de una fila abre otra con un segundo «…» |
| Clientes | Agregar, buscar, ficha, editar, descartar, archivar, restaurar, menú de la sección | Avisos «Cliente archivado.» y «Cliente restaurado.» | |
| Citas | Agregar, filtrar, disponibilidad, solicitud de un cliente, proponer horario | Choque de horario con su propio mensaje, AM y PM en inglés, hora propuesta que no haya pasado, textos del lado del profesional | |
| Cotizaciones | Agregar con una línea, descartar, buscar, vista previa, duplicar, archivar, archivadas, filtros, compartir con código (prueba automática) | Avisos por acción, formulario más corto | |
| Cobros | Agregar con una línea, abrir, duplicar, archivar, archivados, emisor, documentos, recurrentes, recibos | En inglés se llama «invoice»; pasos que no ocurrieron sin marcar; sin cobro en línea ni factura electrónica | |
| Pagos | Anotar un pago, detalle, filtros, buscar, menú | Palabras sencillas en el formulario y sin el botón que no hacía nada | |
| Mensajes | Lista vacía, sin leer y todos | Solo mensajes de clientes; sin el aviso «Próximamente» | Falta verla con conversaciones |

### Proyectos, Negocio, Marketing y Configuración

| Sección | Funciones recorridas | Arreglado | Queda |
| --- | --- | --- | --- |
| Proyectos | Buscar, filtros, estados, tablero, menú, crear; las 26 partes del proyecto | Una petición para el resumen financiero; órdenes, cronograma y cuota de archivos sin controles inútiles cuando están vacíos | |
| Tareas | Agregar, buscar, filtrar, abrir, volver | La tarea abierta está en la dirección; filtros en un botón | |
| Horas | Semana y todas las horas | Listas del sitio | |
| Preparar visitas | Abrir la ventana | | |
| Productos y servicios | Agregar, abrir | | La ficha tiene varios botones de guardar. Recomendado: uno solo |
| Servicios frecuentes | Abrir el formulario, vacío | Texto de vacío más claro | |
| Gastos | Agregar con proveedor, medio de pago y cobro al cliente; detalle; pago | Proveedores una sola vez; fechas día/mes/año | |
| Proveedores | Agregar, buscar, abrir | En inglés, «supplier» | |
| Archivos | Carpeta, subir, menú | Menú repetido fuera; texto para integrantes sin carpetas | |
| Equipo | Lista, roles, acceso por proyecto | Un botón que solo bajaba la página, fuera | |
| Estadísticas de mi negocio | Resumen del dinero | | |
| Marketing | Perfil, formulario, sitio, trabajos realizados, resultados | Controles del sitio | |
| Configuración | Modo sencillo, documentos, plantillas, categorías, listas, reuniones, avisos | Tarjeta «Aún no disponible» fuera | |

## Para continuar

1. Probar una por una las filas marcadas "no": crear y guardar, abrir, editar, filtrar, buscar, menús "…", confirmar y descartar, errores. Clientes, Citas, Cotizaciones, Proyectos y Cobros recorridos en parte (ver tabla). Faltan: ficha del cliente como filas; en Cotizaciones editar y buscar; en Cobros guardar y abrir; y la tabla "Para la ronda final de pruebas".
2. Diseño: sin revisar las pestañas "Cobros/Pagos" (subrayadas, distintas de los filtros).
3. Diseño pendiente en los componentes compartidos: listas y fecha nativas (Sitio web, Trabajos realizados, Reuniones, Soporte Pro), tarjetas con botones (Categorías, Importar listas, Formación).
4. "Solo lo necesario a la vista" en los demás formularios de crear (incluido "Canal" en solicitud).
5. No medido: primer ingreso a cada sección, saltos y segundo pintado.
