/**
 * Asistente flotante de Pro: qué ofrece el asistente según la sección de «Administrar mi negocio» en la que está la
 * persona. Lógica pura (sin React ni red) para poder probarla. Solo hay dos clases de ayuda, y ambas existen hoy:
 *  - `prompts`: frases que el asistente de Pro sabe convertir en cambios (crear cliente, anotar en un proyecto, crear una
 *    tarea). Nada se guarda hasta que la persona toca «Confirmar».
 *  - `actions`: lo que el asistente todavía no hace por su cuenta (crear una cita, una cotización…): lleva a la pantalla
 *    correcta con navigatePro. No se inventan acciones de servidor.
 */
export type AssistantGo={label:string;tab:string;params?:Record<string,string>};
export type AssistantSectionContext={key:string;title:string;explain:string;actions:AssistantGo[];prompts:string[]};
type Pair=readonly [string,string];
type Spec={title:Pair;explain:Pair;actions:readonly (readonly [Pair,string,Record<string,string>?])[];prompts:readonly Pair[]};

const CLIENT:Pair=['Agregue a María Rojas como cliente, 8888-8888','Add María Rojas as a customer, 8888-8888'];
const VISIT:Pair=['Anote una tarea: visita a Ana Solís el jueves a las 9','Add a task: visit Ana Solís on Thursday at 9'];
const CHARGE:Pair=['Cobrar ₡50.000 a Juan Pérez el viernes','Collect ₡50,000 from Juan Pérez on Friday'];
const NOTE:Pair=['Terminé el cielo raso donde Ana Solís, quedó pendiente la pintura','Finished the ceiling at Ana Solís, painting is still pending'];
const CALL:Pair=['Recordarme llamar a Pedro Mora mañana para confirmar el presupuesto','Remind me to call Pedro Mora tomorrow to confirm the budget'];

const SPECS:Record<string,Spec>={
 home:{title:['Administrar mi negocio','Run my business'],explain:['Aquí están todas las herramientas de su negocio agrupadas. Dígame qué quiere hacer y le propongo los cambios o lo llevo a la pantalla correcta.','All your business tools are grouped here. Tell me what you want to do and I will propose the changes or take you to the right screen.'],
  actions:[[['Crear una cita','Create an appointment'],'pro_agenda',{nueva:'1'}],[['Crear una cotización','Create a quote'],'quotes',{nueva:'1'}],[['Crear un cliente','Create a customer'],'pro_clients',{nueva:'1'}]],prompts:[CLIENT,VISIT,NOTE,CHARGE]},
 agenda:{title:['Citas','Appointments'],explain:['En Citas ve y organiza sus visitas por día y mes, y revisa las solicitudes de cita de sus clientes.','Appointments shows your visits by day and month, and the appointment requests from your customers.'],
  actions:[[['Crear una cita','Create an appointment'],'pro_agenda',{nueva:'1'}]],prompts:[VISIT,CLIENT,CHARGE,NOTE]},
 clients:{title:['Clientes','Customers'],explain:['En Clientes guarda los datos de cada persona, sus proyectos, cotizaciones y pagos.','Customers keeps each person\'s details, projects, quotes and payments.'],
  actions:[[['Crear un cliente','Create a customer'],'pro_clients',{nueva:'1'}]],prompts:[CLIENT,['Agregue a Carlos Vega como cliente, correo carlos@ejemplo.com','Add Carlos Vega as a customer, email carlos@example.com'],CALL,NOTE]},
 quotes:{title:['Cotizaciones','Quotes'],explain:['En Cotizaciones prepara los presupuestos con sus líneas, impuestos y condiciones, y los envía a su cliente.','Quotes lets you prepare budgets with lines, taxes and terms, and send them to your customer.'],
  actions:[[['Crear una cotización','Create a quote'],'quotes',{nueva:'1'}],[['Crear un cliente','Create a customer'],'pro_clients',{nueva:'1'}]],prompts:[['Anote una tarea: enviar la cotización a Ana Solís mañana','Add a task: send the quote to Ana Solís tomorrow'],CLIENT,CALL,CHARGE]},
 billing:{title:['Facturación','Invoice drafts'],explain:['En Facturación prepara borradores de factura con los datos de su cliente. La factura electrónica ante Hacienda está en Próximamente.','Invoice drafts lets you prepare invoices with your customer\'s details. Electronic invoicing with the tax authority is coming soon.'],
  actions:[[['Abrir Facturación','Open Invoice drafts'],'pro_billing']],prompts:[['Anote una tarea: preparar la factura de Juan Pérez el lunes','Add a task: prepare the invoice for Juan Pérez on Monday'],CHARGE,CLIENT]},
 payments:{title:['Pagos','Payments'],explain:['En Pagos lleva lo que sus clientes le deben y lo que ya le pagaron.','Payments tracks what your customers owe you and what they already paid.'],
  actions:[[['Abrir Pagos','Open Payments'],'pro_payments']],prompts:[CHARGE,['Cobrar ₡120.000 a Ana Solís el lunes','Collect ₡120,000 from Ana Solís on Monday'],['Anote en el proyecto de Ana Solís que pagó el adelanto','Note on Ana Solís\'s project that she paid the deposit']]},
 expenses:{title:['Gastos','Expenses'],explain:['En Gastos registra lo que compra para sus trabajos, con su comprobante, para saber cuánto gana de verdad.','Expenses records what you buy for your jobs, with the receipt, so you know what you really earn.'],
  actions:[[['Abrir Gastos para registrar uno','Open Expenses to record one'],'pro_expenses']],prompts:[['Anote una tarea: comprar tubería para la obra de Pedro Mora mañana','Add a task: buy piping for Pedro Mora\'s job tomorrow'],['Anote en el proyecto de Ana Solís que compré pintura por ₡35.000','Note on Ana Solís\'s project that I bought paint for ₡35,000'],NOTE]},
 catalog:{title:['Productos y servicios','Products and services'],explain:['Aquí guarda los productos y servicios que ofrece, con su precio, para usarlos al cotizar.','Here you keep the products and services you offer, with their price, to use when quoting.'],
  actions:[[['Crear un producto o servicio','Create a product or service'],'pro_inventory',{nueva:'1'}]],prompts:[['Anote una tarea: actualizar los precios del catálogo el lunes','Add a task: update the catalog prices on Monday'],CALL,NOTE]},
 projects:{title:['Proyectos','Projects'],explain:['En Proyectos sigue cada trabajo: avances, archivos, tareas, cobros y bitácora.','Projects follows each job: progress, files, tasks, billing and the log.'],
  actions:[[['Abrir Proyectos','Open Projects'],'pro_projects']],prompts:[NOTE,VISIT,CHARGE,CLIENT]},
 tasks:{title:['Tareas','Tasks'],explain:['En Tareas ve lo pendiente de todos sus trabajos y lo marca como hecho.','Tasks shows what is pending across all your jobs so you can mark it done.'],
  actions:[[['Abrir Tareas','Open Tasks'],'pro_tasks']],prompts:[VISIT,CALL,CHARGE,['Anote una tarea: pedir material para la obra de Carlos Vega el martes','Add a task: order materials for Carlos Vega\'s job on Tuesday']]},
 hours:{title:['Horas','Timesheets'],explain:['En Horas registra el tiempo trabajado por usted y su equipo.','Timesheets records the time worked by you and your team.'],
  actions:[[['Abrir Horas','Open Timesheets'],'pro_hours']],prompts:[['Anote en el proyecto de Ana Solís que hoy trabajé 6 horas','Note on Ana Solís\'s project that I worked 6 hours today'],VISIT,NOTE]},
 leads:{title:['Solicitudes','Leads'],explain:['En Solicitudes llegan las personas interesadas en sus servicios, para que les dé seguimiento.','Leads shows the people interested in your services so you can follow up.'],
  actions:[[['Abrir Solicitudes','Open Leads'],'pro_leads'],[['Crear un cliente','Create a customer'],'pro_clients',{nueva:'1'}]],prompts:[CALL,CLIENT,['Anote una tarea: dar seguimiento a la solicitud de Ana Solís mañana','Add a task: follow up on Ana Solís\'s request tomorrow']]},
 files:{title:['Archivos','Files'],explain:['En Archivos guarda fotos, planos y documentos de su negocio y de cada proyecto.','Files keeps photos, plans and documents for your business and each project.'],
  actions:[[['Abrir Archivos','Open Files'],'pro_files']],prompts:[NOTE,['Anote una tarea: subir las fotos de la obra de Pedro Mora el viernes','Add a task: upload the photos of Pedro Mora\'s job on Friday']]},
 team:{title:['Equipo','Team'],explain:['En Equipo invita a su gente y decide qué puede ver y hacer cada persona.','Team lets you invite your people and choose what each person can see and do.'],
  actions:[[['Abrir Equipo','Open Team'],'pro_team']],prompts:[VISIT,CALL,['Anote una tarea: revisar los permisos del equipo el lunes','Add a task: review team permissions on Monday']]},
 notifications:{title:['Avisos y mensajes','Notifications and messages'],explain:['Aquí ve los avisos de su negocio y los comentarios de sus clientes.','Here you see your business notifications and customer comments.'],
  actions:[[['Abrir Avisos','Open Notifications'],'pro_notifications']],prompts:[CALL,VISIT,CLIENT]},
 statistics:{title:['Estadísticas','Statistics'],explain:['En Estadísticas ve cómo va su negocio: ventas, cobros y trabajos.','Statistics shows how your business is doing: sales, payments and jobs.'],
  actions:[[['Abrir Estadísticas','Open Statistics'],'statistics']],prompts:[['Anote una tarea: revisar las estadísticas del mes el viernes','Add a task: review this month\'s statistics on Friday'],CHARGE]},
 company:{title:['Mi negocio','My business'],explain:['Aquí configura el perfil público, el formulario de contacto, el sitio web, los documentos con su marca y la ayuda.','Here you set up the public profile, contact form, website, branded documents and help.'],
  actions:[[['Abrir el Centro de ayuda','Open the Help center'],'pro_company',{empresa:'ayuda'}]],prompts:[['Anote una tarea: completar el perfil público el lunes','Add a task: complete the public profile on Monday'],CALL]},
 editions:{title:['Edición de Pro','Pro edition'],explain:['Aquí ve qué incluye su edición de Pro y qué herramientas están activas.','Here you see what your Pro edition includes and which tools are active.'],
  actions:[[['Abrir Edición de Pro','Open Pro edition'],'pro_editions']],prompts:[CALL,VISIT]},
};
const TAB_KEY:Record<string,string>={pro_tools:'home',pro_agenda:'agenda',pro_clients:'clients',quotes:'quotes',pro_estimates:'quotes',pro_billing:'billing',pro_payments:'payments',pro_expenses:'expenses',pro_inventory:'catalog',pro_projects:'projects',pro_tasks:'tasks',pro_hours:'hours',pro_leads:'leads',pro_files:'files',pro_team:'team',pro_notifications:'notifications',statistics:'statistics',pro_company:'company',pro_editions:'editions'};

/** The assistant's context for a Mi panel tab; an unknown tab gets the general one («Administrar mi negocio»). */
export function proAssistantContext(tab:string,en:boolean):AssistantSectionContext{
 const key=TAB_KEY[tab]??'home',spec=SPECS[key]!,i=en?1:0;
 return {key,title:spec.title[i],explain:spec.explain[i],actions:spec.actions.map(([label,go,params])=>({label:label[i],tab:go,...(params?{params}:{})})),prompts:spec.prompts.map(p=>p[i])};
}
export const PRO_ASSISTANT_OPEN_EVENT='ccr:pro-assistant-open';
export const PRO_ASSISTANT_SEEN_KEY='ccr:pro:assistant-fab-seen:v1';
