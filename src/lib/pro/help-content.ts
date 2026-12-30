/**
 * «Guías» of «Mi negocio» (owner 2026-12-29): one short guide per task, in the order of the menu. It joins what were the help center and
 * the training lessons. Every step names a button that exists: a name between quotes is checked against the screens, in both languages, by
 * tests/direct-chat/mi-negocio-guias.test.mjs.
 *
 * To add one: a new entry here, nothing else. When its video is recorded, `video:{es:'https://…'}`: until then nothing of it is shown.
 */
export type Copy={es:string;en:string};
export type HelpGo={tab:string;params?:Record<string,string>};
export type GuideArea='start'|'sales'|'work'|'money'|'business'|'marketing'|'settings';
/** `avanzado`: of a part that «Modo sencillo» leaves out of the menu. `module`: the permission a member needs (module-permissions.ts). */
export type Guide={key:string;area:GuideArea;title:Copy;steps:Copy[];note?:Copy;go:HelpGo;video?:{es:string;en?:string};avanzado?:boolean;module?:'sales'|'finance'|'lead'};
/** Named as the groups of the menu (pro-menu.ts). */
export const guideAreas:Record<GuideArea,Copy>={start:{es:'Primeros pasos',en:'First steps'},sales:{es:'Clientes y ventas',en:'Customers and sales'},work:{es:'Trabajo',en:'Work'},money:{es:'Finanzas',en:'Finances'},business:{es:'Negocio',en:'Business'},marketing:{es:'Marketing',en:'Marketing'},settings:{es:'Configuración',en:'Settings'}};
export const guides:Guide[]=[
 {key:'branding',area:'start',title:{es:'Poner sus datos y su logo',en:'Add your details and logo'},steps:[
  {es:'En Configuración abra "Documentos con su marca".',en:'In Settings open "Branded documents".'},
  {es:'En "Diseño, logo y papel" suba su logo y elija el color.',en:'In "Layout, logo and paper" upload your logo and choose the color.'},
  {es:'Escriba el nombre de su negocio y toque "Guardar marca". Sus cotizaciones y cobros salen así.',en:'Type your business name and tap "Save branding". Your quotes and invoices will use it.'}],go:{tab:'pro_company',params:{empresa:'documentos'}}},
 {key:'job_order',area:'start',title:{es:'De la solicitud al cobro',en:'From the lead to the invoice'},steps:[
  {es:'Agregue la solicitud del cliente o reciba la que llega de su perfil.',en:'Add the customer\'s lead or receive the one that comes from your profile.'},
  {es:'Prepare la cotización y envíe el enlace al cliente.',en:'Prepare the quote and send the link to the customer.'},
  {es:'Con la cotización aceptada, siga el trabajo en su proyecto.',en:'Once the quote is accepted, follow the work in its project.'},
  {es:'Haga el cobro y anote lo que reciba.',en:'Create the invoice and record what you receive.'}],go:{tab:'pro_leads'}},
 {key:'import_lists',area:'start',title:{es:'Traer sus listas',en:'Bring your lists'},steps:[
  {es:'En Configuración abra "Importar listas".',en:'In Settings open "Import lists".'},
  {es:'Elija "Importar clientes" o "Importar productos y servicios".',en:'Choose "Import customers" or "Import products and services".'},
  {es:'Suba el archivo CSV y revise los datos antes de guardar.',en:'Upload the CSV file and review the data before saving.'}],go:{tab:'pro_company',params:{empresa:'catalogos'}},avanzado:true},
 {key:'lead',area:'sales',title:{es:'Agregar una solicitud',en:'Add a lead'},steps:[
  {es:'En Solicitudes toque "Agregar solicitud".',en:'In Leads tap "Add lead".'},
  {es:'Elija el cliente, o créelo ahí mismo, y escriba el servicio.',en:'Choose the customer, or create them right there, and type the service.'},
  {es:'Toque "Guardar solicitud". Desde ella puede cotizar o agendar la visita.',en:'Tap "Save lead". From it you can quote or schedule the visit.'}],note:{es:'Las solicitudes de su perfil llegan solas a esta lista.',en:'Requests from your profile arrive in this list on their own.'},go:{tab:'pro_leads'},module:'lead'},
 {key:'customer',area:'sales',title:{es:'Agregar un cliente',en:'Add a customer'},steps:[
  {es:'En Clientes toque "Nuevo cliente".',en:'In Customers tap "New customer".'},
  {es:'Escriba el nombre y un teléfono o correo.',en:'Type the name and a phone number or email.'},
  {es:'Toque "Guardar". Abra al cliente para ver sus proyectos y cobros.',en:'Tap "Save". Open the customer to see their projects and invoices.'}],go:{tab:'pro_clients'},module:'sales'},
 {key:'appointment',area:'sales',title:{es:'Agendar una cita',en:'Schedule an appointment'},steps:[
  {es:'En Citas toque "Nueva cita".',en:'In Appointments tap "New appointment".'},
  {es:'Elija el cliente, el día y las horas.',en:'Choose the customer, the day and the times.'},
  {es:'Toque "Guardar". La cita queda en su calendario.',en:'Tap "Save". The appointment is on your calendar.'}],note:{es:'Para que le pidan citas desde su perfil, active "Recibir solicitudes de citas" en esa misma pantalla.',en:'To get appointment requests from your profile, turn on "Accept appointment requests" on that same screen.'},go:{tab:'pro_agenda'}},
 {key:'quote',area:'sales',title:{es:'Hacer y enviar una cotización',en:'Make and send a quote'},steps:[
  {es:'En Cotizaciones toque "Nueva cotización" y elija el cliente.',en:'In Quotes tap "New quote" and choose the customer.'},
  {es:'Agregue cada línea con cantidad y precio. El impuesto y el descuento se suman solos.',en:'Add each line with quantity and price. Tax and discount are added for you.'},
  {es:'Toque "Guardar borrador" y revise el documento.',en:'Tap "Save draft" and review the document.'},
  {es:'Toque "Enviar al cliente", cree el enlace y compártalo. El cliente la acepta sin crear una cuenta.',en:'Tap "Send to customer", create the link and share it. The customer accepts it without creating an account.'}],go:{tab:'quotes'},module:'sales'},
 {key:'project',area:'work',title:{es:'Crear un proyecto',en:'Create a project'},steps:[
  {es:'En Proyectos toque "Crear proyecto".',en:'In Projects tap "Create project".'},
  {es:'Elija el cliente y escriba el nombre del proyecto o servicio.',en:'Choose the customer and type the name of the project or service.'},
  {es:'Ábralo para ver sus tareas, archivos, costos y cobros.',en:'Open it to see its tasks, files, costs and invoices.'}],note:{es:'Una cotización aceptada también puede crear el proyecto.',en:'An accepted quote can also create the project.'},go:{tab:'pro_projects'}},
 {key:'tasks',area:'work',title:{es:'Organizar las tareas',en:'Organize the tasks'},steps:[
  {es:'En Tareas toque "Nueva tarea" y elija el proyecto.',en:'In Tasks tap "New task" and choose the project.'},
  {es:'Escriba la tarea y, si quiere, la fecha límite y el responsable.',en:'Type the task and, if you want, the due date and the person in charge.'},
  {es:'Al terminarla, márquela como completada.',en:'When it is done, mark it as completed.'}],go:{tab:'pro_tasks'}},
 {key:'project_files',area:'work',title:{es:'Guardar fotos y archivos del proyecto',en:'Keep project photos and files'},steps:[
  {es:'Abra el proyecto y entre a "Archivos".',en:'Open the project and go to "Files".'},
  {es:'Toque "Subir archivos" y elija las fotos o documentos.',en:'Tap "Upload files" and choose the photos or documents.'},
  {es:'Para que el cliente los vea, use "Compartir con cliente" en cada archivo.',en:'For the customer to see them, use "Share with customer" on each file.'}],go:{tab:'pro_projects'}},
 {key:'customer_view',area:'work',title:{es:'Invitar al cliente a ver su proyecto',en:'Invite the customer to see their project'},steps:[
  {es:'Abra el proyecto y entre a "Vista del cliente".',en:'Open the project and go to "Customer view".'},
  {es:'Elija qué partes puede ver y toque "Guardar vista del cliente".',en:'Choose which parts they can see and tap "Save customer view".'},
  {es:'Revise la "Vista previa".',en:'Check the "Preview".'},
  {es:'Toque "Invitar al cliente al proyecto" y envíele el enlace.',en:'Tap "Invite customer to the project" and send them the link.'}],go:{tab:'pro_projects'}},
 {key:'hours',area:'work',title:{es:'Anotar las horas',en:'Record time'},steps:[
  {es:'Abra el proyecto y toque "Más opciones".',en:'Open the project and tap "More options".'},
  {es:'Elija "Cronómetro" y toque "Iniciar cronómetro".',en:'Choose "Timer" and tap "Start timer".'},
  {es:'Deténgalo al terminar. En Horas ve la semana de cada persona.',en:'Stop it when you finish. Timesheets shows the week of each person.'}],go:{tab:'pro_hours'},avanzado:true},
 {key:'takeoffs',area:'work',title:{es:'Medir sobre un plano',en:'Measure on a plan'},steps:[
  {es:'Abra el proyecto y entre a "Mediciones".',en:'Open the project and go to "Measurements".'},
  {es:'Toque "Subir plano" y marque una distancia conocida para fijar la escala.',en:'Tap "Upload plan" and mark a known distance to set the scale.'},
  {es:'Marque los largos y las áreas, y revíselos antes de cotizar.',en:'Mark lengths and areas, and check them before quoting.'}],go:{tab:'pro_projects'},avanzado:true},
 {key:'selections',area:'work',title:{es:'Elegir materiales con el cliente',en:'Choose materials with the customer'},steps:[
  {es:'Abra el proyecto y entre a "Selecciones".',en:'Open the project and go to "Selections".'},
  {es:'Toque "Nueva área" y agregue los artículos con foto y precio.',en:'Tap "New area" and add the items with photo and price.'},
  {es:'Active "Selecciones" en la vista del cliente para que los apruebe o pida cambios.',en:'Turn on "Selections" in the customer view so they can approve them or ask for changes.'}],go:{tab:'pro_projects'},avanzado:true},
 {key:'invoice',area:'money',title:{es:'Hacer un cobro',en:'Create an invoice'},steps:[
  {es:'En Cobros toque "Nuevo cobro" y elija el cliente.',en:'In Invoices tap "New invoice" and choose the customer.'},
  {es:'Agregue las líneas con su precio.',en:'Add the lines with their price.'},
  {es:'Toque "Crear cobro" y revíselo antes de compartirlo.',en:'Tap "Create invoice" and review it before sharing it.'}],note:{es:'Si ya tiene una cotización, use "Cobrar una cotización" y no escribe todo de nuevo.',en:'If you already have a quote, use "Invoice a quote" and skip typing it again.'},go:{tab:'pro_billing'},module:'finance'},
 {key:'payment',area:'money',title:{es:'Anotar un pago recibido',en:'Record a payment received'},steps:[
  {es:'En Cobros abra el cobro del cliente.',en:'In Invoices open the customer\'s invoice.'},
  {es:'Toque "Registrar pago" y escriba el monto y la fecha.',en:'Tap "Record payment" and type the amount and date.'},
  {es:'El saldo se actualiza y el pago queda en Pagos.',en:'The balance is updated and the payment appears in Payments.'}],note:{es:'Anote lo que recibe por SINPE, transferencia, tarjeta o efectivo.',en:'Record what you receive by SINPE, transfer, card or cash.'},go:{tab:'pro_billing'},module:'finance'},
 {key:'payment_plan',area:'money',title:{es:'Cobrar por cuotas',en:'Charge in installments'},steps:[
  {es:'Abra el proyecto y entre a "Costos y pagos".',en:'Open the project and go to "Costs & payments".'},
  {es:'Toque "Crear plan de pagos" y ponga las cuotas con sus fechas.',en:'Tap "Create payment plan" and set the installments and their dates.'},
  {es:'Anote cada pago cuando lo reciba.',en:'Record each payment when you receive it.'}],go:{tab:'pro_projects'},avanzado:true,module:'finance'},
 {key:'expense',area:'money',title:{es:'Registrar un gasto',en:'Record an expense'},steps:[
  {es:'En Gastos toque "Nuevo gasto".',en:'In Expenses tap "New expense".'},
  {es:'Elija el proveedor, escriba el concepto y el importe.',en:'Choose the supplier, type what it was for and the amount.'},
  {es:'En "Más datos" puede poner el proyecto y el comprobante.',en:'In "More details" you can add the project and the receipt.'}],go:{tab:'pro_expenses'},module:'finance'},
 {key:'reports',area:'money',title:{es:'Ver cómo va su negocio',en:'See how your business is doing'},steps:[
  {es:'Abra Estadísticas de mi negocio.',en:'Open My business statistics.'},
  {es:'Elija el tipo de reporte y el período.',en:'Choose the report type and the period.'},
  {es:'Use "Descargar para Excel" si quiere el archivo.',en:'Use "Download for Excel" if you want the file.'}],go:{tab:'pro_reports'}},
 {key:'accountant',area:'money',title:{es:'Enviar los datos a su contador',en:'Send the data to your accountant'},steps:[
  {es:'En Finanzas abra Contabilidad.',en:'In Finances open Accounting.'},
  {es:'Elija qué exportar y las fechas.',en:'Choose what to export and the dates.'},
  {es:'Toque "Descargar CSV" y envíe el archivo.',en:'Tap "Download CSV" and send the file.'}],go:{tab:'pro_company',params:{empresa:'contabilidad'}},avanzado:true,module:'finance'},
 {key:'product',area:'business',title:{es:'Guardar sus productos y servicios',en:'Save your products and services'},steps:[
  {es:'En Productos y servicios toque "Nuevo producto o servicio".',en:'In Products and services tap "New product or service".'},
  {es:'Escriba el nombre y el precio.',en:'Type the name and the price.'},
  {es:'Toque "Guardar". Ya puede agregarlo a cotizaciones y cobros.',en:'Tap "Save". You can now add it to quotes and invoices.'}],note:{es:'En las opciones de la pantalla, "Agregar desde enlace" copia los datos de un producto de una tienda.',en:'In the options of the screen, "Add from link" copies the details of a product from a store.'},go:{tab:'pro_inventory'}},
 {key:'supplier',area:'business',title:{es:'Agregar un proveedor',en:'Add a supplier'},steps:[
  {es:'En Proveedores toque "Agregar proveedor".',en:'In Suppliers tap "Add supplier".'},
  {es:'Escriba el nombre, el teléfono y el correo.',en:'Type the name, phone number and email.'},
  {es:'Guárdelo y elíjalo al registrar un gasto.',en:'Save it and choose it when you record an expense.'}],go:{tab:'pro_company',params:{empresa:'proveedores'}},avanzado:true},
 {key:'team',area:'business',title:{es:'Invitar a su equipo',en:'Invite your team'},steps:[
  {es:'En Equipo toque "Invitar persona".',en:'In Team tap "Invite someone".'},
  {es:'Elija el rol. En "Qué puede hacer cada rol" ve la diferencia.',en:'Choose the role. "What each role can do" shows the difference.'},
  {es:'Envíele la invitación. Cada persona ve solo lo que su rol permite.',en:'Send them the invitation. Each person sees only what their role allows.'}],go:{tab:'pro_team'},avanzado:true},
 {key:'public_profile',area:'marketing',title:{es:'Completar su perfil público',en:'Complete your public profile'},steps:[
  {es:'En Marketing abra Perfil público.',en:'In Marketing open Public profile.'},
  {es:'Toque "Editar perfil" y complete sus servicios, zonas y fotos.',en:'Tap "Edit profile" and complete your services, areas and photos.'},
  {es:'Guarde y mírelo con "Ver mi perfil".',en:'Save and check it with "View my profile".'}],go:{tab:'pro_company',params:{empresa:'perfil'}},avanzado:true},
 {key:'website',area:'marketing',title:{es:'Publicar su sitio web',en:'Publish your website'},steps:[
  {es:'En Marketing abra Sitio web y elija una plantilla.',en:'In Marketing open Website and choose a template.'},
  {es:'Revise los textos de cada sección y toque "Vista previa".',en:'Check the text of each section and tap "Preview".'},
  {es:'Toque "Publicar" y comparta la dirección.',en:'Tap "Publish" and share the address.'}],go:{tab:'pro_company',params:{empresa:'sitio'}},avanzado:true},
 {key:'completed_work',area:'marketing',title:{es:'Mostrar un trabajo terminado',en:'Show a finished job'},steps:[
  {es:'Finalice el proyecto cuando el trabajo esté listo.',en:'Complete the project when the work is done.'},
  {es:'En Marketing abra Trabajos realizados y elija ese proyecto y sus fotos.',en:'In Marketing open Completed work and choose that project and its photos.'},
  {es:'Indique la autorización del cliente y toque "Publicar en mi perfil".',en:'State the customer\'s approval and tap "Publish on my profile".'}],go:{tab:'pro_company',params:{empresa:'casos'}},avanzado:true},
 {key:'simple_mode',area:'settings',title:{es:'Mostrar más o menos opciones',en:'Show more or fewer options'},steps:[
  {es:'En Configuración abra "Modo sencillo y módulos".',en:'In Settings open "Simple mode and modules".'},
  {es:'Active "Mostrar módulos avanzados" para ver todo, o apáguelo para ver lo principal.',en:'Turn on "Show advanced modules" to see everything, or turn it off to see the essentials.'},
  {es:'El menú cambia de una vez. No se borra nada.',en:'The menu changes right away. Nothing is deleted.'}],go:{tab:'pro_editions'}},
 {key:'whatsapp_texts',area:'settings',title:{es:'Cambiar los mensajes de WhatsApp',en:'Change the WhatsApp messages'},steps:[
  {es:'En Configuración abra Plantillas.',en:'In Settings open Templates.'},
  {es:'Elija el mensaje, por ejemplo "Enviar cotización" o "Recordatorio de cita", y cámbielo.',en:'Choose the message, for example "Send quote" or "Appointment reminder", and change it.'},
  {es:'Toque "Guardar mensajes y estados".',en:'Tap "Save messages and statuses".'}],go:{tab:'pro_company',params:{empresa:'plantillas'}},avanzado:true},
 {key:'tags',area:'settings',title:{es:'Ordenar con etiquetas',en:'Organize with tags'},steps:[
  {es:'En Configuración abra Etiquetas.',en:'In Settings open Tags.'},
  {es:'Toque "Administrar etiquetas", escriba el nombre y toque "Crear".',en:'Tap "Manage tags", type the name and tap "Create".'},
  {es:'Elija la etiqueta al crear o editar un producto o servicio, en "Datos del catálogo (opcionales)".',en:'Choose the tag when you create or edit a product or service, in "Catalog details (optional)".'}],go:{tab:'pro_company',params:{empresa:'categorias'}},avanzado:true},
 {key:'notifications',area:'settings',title:{es:'Elegir qué avisos recibe',en:'Choose which notifications you get'},steps:[
  {es:'En Configuración abra los avisos.',en:'In Settings open the notifications.'},
  {es:'Toque "Preferencias de avisos" y elija cuáles quiere.',en:'Tap "Notification preferences" and choose the ones you want.'},
  {es:'Toque "Guardar preferencias".',en:'Tap "Save preferences".'}],go:{tab:'pro_notifications'}},
];
/** The lessons of the old «Formación»: their marks stay saved in the account (/api/pro/company-training). */
export const TRAINING_LESSON_KEYS=['l_company_setup','l_first_quote','l_project','l_billing','l_marketing','l_team'] as const;
export const SLA_TARGET_HOURS={normal:24,urgent:4} as const;
/** Normalized text for the help search (case and accent insensitive). */
export const fold=(value:string)=>value.normalize('NFD').replace(/[̀-ͯ]/g,'').toLowerCase();
/** What the list shows: the words typed (in the title or in a step) and what this mode of the menu has. */
export function findGuides(query:string,language:'es'|'en',sencillo:boolean){
 const words=fold(query.trim()).split(/\s+/).filter(Boolean);
 return guides.filter(guide=>{if(sencillo&&guide.avanzado)return false;const text=fold([guide.title,...guide.steps,...(guide.note?[guide.note]:[])].map(copy=>copy[language]).join(' '));return words.every(word=>text.includes(word));});
}
/** «Modo sencillo» names some places otherwise (pro-menu.ts); a guide says the name that is on the screen. */
const SENCILLO:Record<'es'|'en',[RegExp,string][]>={
 es:[[/^En Proyectos /,'En Trabajos '],[/^En Cobros /,'En Cobros y pagos '],[/^En Configuración /,'En Más '],[/ queda en Pagos\.$/,' queda anotado.']],
 en:[[/^In Projects /,'In Jobs '],[/^In Invoices /,'In Invoices and payments '],[/^In Settings /,'In More '],[/ appears in Payments\.$/,' is recorded.']],
};
export function guideText(copy:Copy,language:'es'|'en',sencillo:boolean){return sencillo?SENCILLO[language].reduce((text,[from,to])=>text.replace(from,to),copy[language]):copy[language];}
