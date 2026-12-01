# Empresa de demostración de Pro en test

**Estado (2026-11-28): lista, pendiente de cargar en test.** Falta un solo paso, que debe hacer usted: crear el secreto de GitHub (vea «Cómo cargarla»). Todo lo demás está probado en la base local: una pasada limpia, una segunda pasada que no escribe nada y un simulacro con los mismos conteos.

## Qué es

Es una empresa completa de construcción y remodelación del Valle Central, **Sánchez Monge Construcción y Remodelación**. Usted, Isaac Sánchez Monge, aparece como dueño, con su equipo y sus clientes, y la empresa usa todas las herramientas de Pro (paridad con Houzz Pro).

- **Datos realistas pero inventados.** Las personas, empresas, proveedores, montos (colones) y fechas son inventados. Las fechas van de los últimos 6 meses a los próximos 3.
- **Historias completas.** Cada proyecto sigue la cadena solicitud → cotización → contrato → proyecto → cronograma, tareas y bitácora → cambios → facturas → pagos.
- **Única marca de demostración:** la descripción de la empresa («Cuenta de demostración del entorno de pruebas»). Además, todos los correos terminan en `@contratacr.test`.
- **No se envía nada.** Los correos `@contratacr.test` nunca reciben mensajes y no hay teléfonos. No se crean correos, push, SMS ni WhatsApp. Lo único que se genera son avisos dentro de la aplicación entre las cuentas de demostración.
- **No hay fotos.** Los documentos son PDF, CSV y XLSX generados. El plano de mediciones es un dibujo de líneas, no una foto.
- **Fuera de la búsqueda pública.** La ficha profesional está oculta del buscador y del mapa y no disponible. Desde el 1-dic-2026 (decisión de Isaac) abre por enlace directo en test, `/profesionales/sanchez-monge-construccion`, para revisar «Solicitar cotización» y «Ver perfil». La base cambia la dirección al nombre comercial más 10 caracteres del id, así que el seed (`sections/core.mjs`) guarda la dirección corta como alias.
- **Sitio público solo en test.** El sitio de la empresa se publica en `/sitio/sanchez-monge-construccion`, y el formulario de contacto queda público por enlace.

## Cuentas

Las contraseñas están en `/Users/contratacr/dl/secrets/pro-demo-test.env`. Ese archivo solo se puede leer desde esta Mac, y ahí también figura el rol de cada cuenta.

| Persona | Correo | Rol |
|---|---|---|
| Isaac Sánchez Monge | `demo-pro@contratacr.test` | Dueño |
| Daniela Araya Castro | `daniela.araya.demo@contratacr.test` | Gerencia |
| Pablo Jiménez Rojas | `pablo.jimenez.demo@contratacr.test` | Administración |
| Esteban Vargas Solano | `esteban.vargas.demo@contratacr.test` | Supervisor de obra |
| Valeria Mora Céspedes | `valeria.mora.demo@contratacr.test` | Diseño |
| Kevin Chaves Ulate | `kevin.chaves.demo@contratacr.test` | Solo lectura |
| Gabriela Rojas Vargas | `gabriela.rojas.demo@contratacr.test` | Clienta vinculada a p1 y p11 |

Para entrar, abra https://test.contratacr.com/login y luego vaya a `/dashboard/pro`.

- **Con un miembro del equipo:** entre a la empresa desde «Equipo».
- **Con la clienta:** verá su proyecto en «Mis proyectos».

## Proyectos

Cada proyecto se abre en `https://test.contratacr.com/dashboard/pro/trabajo/ejemplo-pN/<vista>`.

| Proyecto | Cliente | Situación |
|---|---|---|
| p1 Remodelación de cocina y baño principal | Gabriela Rojas Vargas | En obra desde hace 45 días; clienta con portal |
| p2 Terraza techada de 32 m² | Mariana Solís Chaves | En obra; un cambio pendiente |
| p3 Adecuación de local comercial | Café La Montaña | Cotizando; tiene mediciones sobre plano |
| p4 Mantenimiento de áreas comunes | Condominio Vista Real | Terminado y pagado |
| p5 Casa de 140 m² en Grecia | Andrés Mora Jiménez | En obra desde hace 4 meses (el más completo) |
| p6 Pisos y pintura interior | Laura Quesada Brenes | Nuevo |
| p7 Consultorio dental | Clínica Dental Sonrisa | Cotizando |
| p8 Remodelación de oficinas | Herrera Contadores | Terminado y pagado |
| p9 Baño de visitas | Sofía Campos Arias | Terminado y pagado |
| p10 Cochera y portón eléctrico | Jorge Villalobos Mena | Empieza en 45 días; anticipo recibido |
| p11 Pintura exterior | Gabriela Rojas Vargas | Terminado; entrega firmada por la clienta |

## Qué hay en cada sección

### Ventas
- **Solicitudes** (`/dashboard/pro?tab=pro_leads`): 16 solicitudes en todas las etapas, cada una con responsable del equipo, fecha estimada de cierre, origen y etiquetas.
  - Notas y llamadas, 6 seguimientos, 1 pospuesta, ganadas y perdidas con motivo.
  - Una solicitud convertida en trabajo, una importación CSV y reglas de etapa.
- **Clientes** (`?tab=pro_clients`): clientes con campos propios, etiquetas y correos adicionales, más una importación CSV de referidos.
  - El cliente de una cotización se reutiliza, sin duplicarlo.
  - Gabriela aparece dos veces: su ficha normal y la que crea su reserva de cita. La aplicación no deja fusionarlas.
- **Citas** (`?tab=pro_agenda`): citas de Gabriela, una reprogramada con historial, una propuesta pendiente y una cancelada por ella.
- **Cotizaciones** (`?tab=quotes`):
  - 12 cotizaciones aceptadas, en borrador y rechazadas.
  - Una propuesta por partidas para p1. En la versión 1 Gabriela pidió cambios; en la versión 2 aprobó 4 partidas y rechazó 1.
  - Descuentos guardados.
- **Marketing** (`?tab=pro_company`, Marketing): sitio publicado, dominio propio pendiente, formulario de contacto con 4 envíos y campañas de anuncios con gasto y atribución.
  - Campañas de correo y automatizaciones en borrador, nunca enviadas.
  - Bandeja de correo simulada, tipos de reunión, reuniones, notas de reunión con transcripción escrita y avance de formación.

### Proyectos y obra
- **Proyectos** (`?tab=pro_projects`): 11 proyectos con color, tipo, código SM-2026-0xx, presupuesto, etiquetas, estados propios y gerentes del equipo.
- **Detalles y notas** (`/details`, `/notes`): 18 notas y llamadas de los últimos 4 meses.
- **Cronograma** (`/schedule`):
  - p1, p2, p5 y p10, más los terminados p4, p8 y p9.
  - 21 fases, 57 tareas, 59 dependencias y 15 hitos.
  - Líneas base con desvío en p1, p2 y p5.
- **Tareas** (`/tasks` y `?tab=pro_tasks`):
  - Tareas asignadas a personas del equipo; las completadas las cerró cada responsable.
  - Pendientes finales y 11 comentarios con menciones.
  - 9 vistas guardadas del centro de tareas.
- **Bitácora y avances** (`/updates`):
  - 20 bitácoras con clima y cuadrilla con nombres y minutos.
  - Avances privados y avances publicados para Gabriela.
- **Horas** (`/time` y `?tab=pro_hours`):
  - Actividades con tarifa y costo.
  - Fichajes de Esteban, Daniela y Valeria de las últimas 6 semanas.
  - Hojas de horas aprobadas por Daniela.
- **Equipo** (`/dashboard/pro/equipo`):
  - 5 miembros con roles propios (Gerencia, Administración, Supervisor de obra, Diseño, Solo lectura).
  - Permisos por módulo y accesos por proyecto.
  - Días laborables por persona.
  - Avisos configurados: solo dentro de la aplicación, sin correo y con el resumen apagado.
- **Resumen del proyecto:** paneles guardados para cada persona.

### Diseño y selecciones
- **Selecciones** (`/trabajo/ejemplo-p1/selections`):
  - Cocina y Baño principal: 6 artículos y 14 opciones, con costo, margen y seguimiento de pedido.
  - Gabriela aprobó dos y pidió cambios en una.
- **Montos previstos** (`/allowances`): 6 montos; algunos quedaron por encima del previsto, otros iguales o por debajo, y otros siguen abiertos.
- **Tableros de ideas** (`/moodboards`): 3 tableros con muestras de color, textos y artículos del catálogo. El de p1 está compartido con la clienta y tiene comentarios.
- **Planos 3D** (`/takeoffs`): plano de cocina y baño de p1, la casa de p5 en dos niveles y un escaneo importado en p6.
- **Mediciones** (`/trabajo/ejemplo-p3/takeoffs`): plano dibujado con escala y 5 mediciones de área, longitud y conteo. Dos de ellas pasaron a una cotización.
- **Recortes del catálogo:** 3 artículos guardados a mano.

### Archivos y clienta
- **Archivos del proyecto** (`/files`): carpetas con planos, cotización, contrato, permisos y lista de materiales (PDF, CSV y XLSX).
  - Versiones, comentarios, favoritos y papelera.
- **Archivos de la empresa** (`?tab=pro_files`): carpetas con etiquetas, accesos por persona y una copia al proyecto p1.
- **Vista de la clienta** (`/client`): todas las secciones activadas, con un mensaje de bienvenida.
  - Mensajes entre usted y Gabriela.
  - Archivos y carpeta compartidos.
  - Entrega final de p11, recibida por ella.

### Empleos y solicitudes (sección `marketplace`, 2026-12-01)
- **Mis empleos** (`/empleos/mis-empleos`): dos empleos de la empresa. El de maestro de obra tiene dos postulantes con CV, respuestas y nota (panel «Postulantes»); el de asistente administrativa no tiene, para que Gabriela pueda abrir su página de postulación.
- **Solicitudes de Gabriela a la empresa** («Solicitar cotización», solo para la empresa): pintura interior con la propuesta de la empresa y una fuga en el baño todavía sin propuesta («Enviar propuesta»).
- La revisión visual de todas las pantallas corre en el flujo **Pro Visual Review** (`.github/workflows/pro-visual-review.yml`).

### Finanzas
- **Contratos** (`/contracts`): cláusulas y plantilla. El contrato de p1 fue aceptado por la clienta; p2, p5 y p10 están en borrador.
- **Cambios** (`/changes`):
  - p1: aprobado por Gabriela.
  - p5: una reducción de ₡650 000 y un cambio pendiente.
  - p2: un cambio pendiente.
  - La rentabilidad muestra el margen que quedaría si se aprueban los cambios pendientes.
- **Facturas** (`/invoices` y `?tab=pro_billing`):
  - Anticipos y avances de obra de p1 y p2; el avance de p1 está vencido.
  - Facturas finales de p4, p8 y p9, y una factura directa con descuento.
  - p5 tiene un plan de 7 desembolsos.
- **Pagos** (`?tab=pro_payments`): 10 pagos con fecha, medio (SINPE, transferencia, efectivo) y referencia.
- **Créditos** (`/credits`):
  - p5 y p10: anticipos recibidos.
  - p10: una devolución parcial.
  - p1: una nota de crédito aplicada.
- **Presupuesto** (`/budget`): partidas por código en p1 y p5, con previsto frente a real, compromisos de órdenes de compra y partidas excedidas.
- **Gastos** (`?tab=pro_expenses`): 23 gastos con proveedor, IVA y facturable, más cuentas por pagar, dos de ellas vencidas.
- **Órdenes de compra** (`/budget` y `/orders`): recibidas y pagadas, parciales con seguimiento de envío, y en borrador.
- **Licitaciones** (`/bids`): adjudicada con orden generada, abierta con dos ofertas, y con invitados pero sin ofertas.
- **Catálogo** (`?tab=pro_inventory`): materiales con existencias y movimientos, servicios, especificaciones, precios, proveedor preferido y 6 categorías.
- **Documentos con su marca:** tema y pie de página. Mapeo contable sin conexión.
- **Informes** (`?tab=statistics`): 12 informes guardados de todos los tipos.

## Qué no tiene, y por qué

- **Firma electrónica avanzada, enlaces de pago y factura electrónica de Hacienda:** enviarían algo o requieren un proveedor real. El contrato de p1 tiene aceptación autenticada.
- **Acceso de subcontratista:** requiere una cuenta externa aparte con su proveedor. Queda para una siguiente ronda.
- **Portafolio público:** pide fotos reales del negocio.
- **Resultados de IA y lectura de planos con IA:** no se inventan resultados de IA ni se llama al proveedor.
- **Render, realidad aumentada y LiDAR:** el render se calcula en el navegador a partir de los planos; la realidad aumentada y el LiDAR requieren la aplicación nativa.
- **Fechas de creación:** muchas escrituras guardan la hora en que se cargó la demo, por ejemplo los mensajes, los avances y la antigüedad de cuentas por cobrar. Las fechas de pagos, bitácoras, tareas y cierres sí siguen la historia.

## Cómo cargarla o repetirla

1. **Crear el secreto (una sola vez).** En la terminal de esta Mac, ejecute el comando siguiente. Toma el valor del archivo y no lo muestra en pantalla:
   `grep '^PRO_DEMO_TEST_SECRET_JSON=' /Users/contratacr/dl/secrets/pro-demo-test.env | cut -d= -f2- | tr -d '\n' | gh secret set PRO_DEMO_TEST_PASSWORD --env test`
2. **Correr el workflow.** «Supabase migrations» desde la rama `test`, con `target=test`, `pro_demo=true` y `dry_run=false`. Al terminar, el mismo workflow entra con las cuentas en test.contratacr.com y revisa que cada sección devuelva datos.
3. **Repetirlo es seguro:** no duplica nada.

El script es `scripts/pro/demo/seed-pro-demo.mjs`. Rechaza producción, cualquier rama que no sea `test` y cualquier proyecto que no sea el de test. La verificación es `scripts/pro/demo/verify-demo-http.mjs`.
