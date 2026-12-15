import {BarChart3,Bell,Boxes,Briefcase,Building2,Clock3,MessageSquare,Settings,Calculator,CalendarCheck,CalendarClock,CalendarDays,ClipboardList,Clock,CreditCard,FileCheck,FileSignature,FileSpreadsheet,FolderOpen,Globe,GraduationCap,Headset,House,IdCard,Images,Inbox,Layers,LayoutTemplate,LifeBuoy,ListChecks,Mail,MapPinned,Megaphone,MessageSquareText,Palette,Plug,Receipt,ReceiptText,Repeat,Sparkles,Store,Tags,TrendingUp,Truck,UserRound,Users,UtensilsCrossed,Video,Wallet,Workflow,type LucideIcon} from 'lucide-react';
import {proDirectoryItems,proHubItemActive,type ProHubItem,type ProPlaceHub} from './hub-sections';

/**
 * The ONE menu of the independent Pro space (owner 2026-12-11: «como mi panel, ordenado, pero con todo lo extra»):
 * the phone home list, the «Menú» sheet and the desktop side menu all render these groups, in this order, ordered by
 * how a small business works. Every entry opens a section or a view that exists; what is closed as «Próximamente» in
 * the code (ComingSoonGate / EinvoiceGate) is only in the last group, never mixed with what works.
 */
export type ProMenuItem=ProHubItem&{icon:LucideIcon};
/** A group is one row of Pro Inicio («visiones grandes», owner 2026-12-11): icon, name and a one-line hint of what is inside. */
export type ProMenuGroup={key:string;label:string;hint:string;icon:LucideIcon;items:ProMenuItem[];soon?:boolean};

const company=(view:string)=>({tab:'pro_company',extra:{empresa:view}});

export function proMenuGroups(en:boolean,placeHub?:ProPlaceHub|null):ProMenuGroup[]{
 const l=(es:string,english:string)=>en?english:es;
 const directory=proDirectoryItems(en,placeHub).map(item=>({...item,icon:item.key==='table_reservations'?CalendarCheck:item.key==='menu'?UtensilsCrossed:Store}));
 return [
  {key:'sales',label:l('Clientes y ventas','Customers and sales'),icon:Users,hint:l('Solicitudes, clientes, citas, cotizaciones, facturas y pagos','Leads, customers, appointments, quotes, invoices and payments'),items:[
   {key:'leads',label:l('Solicitudes','Leads'),tab:'pro_leads',icon:Inbox},
   {key:'customers',label:l('Clientes','Customers'),tab:'pro_clients',icon:UserRound},
   {key:'agenda',label:l('Citas','Appointments'),tab:'pro_agenda',icon:CalendarDays},
   {key:'quotes',label:l('Cotizaciones','Quotes'),tab:'quotes',icon:FileSignature},
   {key:'billing',label:l('Facturación','Invoice drafts'),tab:'pro_billing',icon:ReceiptText},
   {key:'payments',label:l('Pagos','Payments'),tab:'pro_payments',icon:Wallet},
   // Customer messages: the «Comentarios» tab of the notification center (the header flyout links there too).
   {key:'messages',label:l('Mensajes','Messages'),tab:'pro_notifications',extra:{pestana:'comments'},icon:MessageSquare},
  ]},
  {key:'work',label:l('Trabajo','Work'),icon:Briefcase,hint:l('Asistente, proyectos, tareas, horas y visitas','Assistant, projects, tasks, hours and visits'),items:[
   // Asistente (2026-12-11): write what happened, it proposes the changes and saves them only after «Confirmar».
   {key:'assistant',label:l('Asistente','Assistant'),tab:'',href:(en?'/en':'')+'/dashboard/pro/asistente',icon:Sparkles},
   {key:'projects',label:l('Proyectos','Projects'),tab:'pro_projects',icon:ClipboardList},
   {key:'tasks',label:l('Tareas','Tasks'),tab:'pro_tasks',icon:ListChecks},
   {key:'hours',label:l('Horas','Timesheets'),tab:'pro_hours',icon:Clock},
   {key:'preparation',label:l('Preparar visitas','Visit preparation'),tab:'pro_tools',extra:{grupo:'work',prepararVisita:'1'},preparation:true,icon:MapPinned},
  ]},
  {key:'business',label:l('Negocio','Business'),icon:Building2,hint:l('Productos, gastos, proveedores, archivos, equipo y estadísticas','Products, expenses, suppliers, files, team and statistics'),items:[
   {key:'catalog',label:l('Productos y servicios','Products and services'),tab:'pro_inventory',icon:Boxes},
   {key:'services',label:l('Servicios frecuentes','Frequent services'),tab:'quotes',extra:{plantillaServicios:'1'},icon:Repeat},
   {key:'expenses',label:l('Gastos','Expenses'),tab:'pro_expenses',icon:Receipt},
   {key:'suppliers',label:l('Proveedores','Suppliers'),...company('proveedores'),icon:Truck},
   {key:'files',label:l('Archivos','Files'),tab:'pro_files',icon:FolderOpen},
   {key:'team',label:l('Equipo','Team'),tab:'pro_team',icon:Users},
   {key:'statistics',label:l('Estadísticas','Statistics'),tab:'statistics',icon:BarChart3},
  ]},
  {key:'marketing',label:l('Marketing','Marketing'),icon:Megaphone,hint:l('Perfil público, formulario, sitio web y resultados','Public profile, form, website and results'),items:[
   {key:'profile',label:l('Perfil público','Public profile'),...company('perfil'),icon:IdCard},
   {key:'contact_form',label:l('Formulario de contacto','Contact form'),...company('formulario'),icon:MessageSquareText},
   {key:'website',label:l('Sitio web','Website'),...company('sitio'),icon:Globe},
   {key:'portfolio',label:l('Trabajos realizados','Completed work'),...company('casos'),icon:Images},
   {key:'insights',label:l('Resultados de marketing','Marketing insights'),...company('insights'),icon:TrendingUp},
  ]},
  ...(directory.length?[{key:'directory',label:l('Mi negocio en el directorio','My business in the directory'),icon:Store,hint:l('Reservas, menú y su lugar','Reservations, menu and your place'),items:directory}]:[]),
  {key:'settings',label:l('Configuración','Settings'),icon:Settings,hint:l('Documentos, plantillas, reuniones, avisos y edición de Pro','Documents, templates, meetings, notifications and Pro edition'),items:[
   {key:'branding',label:l('Documentos con su marca','Branded documents'),...company('documentos'),icon:Palette},
   {key:'templates',label:l('Plantillas','Templates'),...company('plantillas'),icon:LayoutTemplate},
   {key:'categories',label:l('Categorías','Categories'),...company('categorias'),icon:Tags},
   {key:'imports',label:l('Importar listas','Import lists'),...company('catalogos'),icon:FileSpreadsheet},
   {key:'meetings',label:l('Reuniones','Meetings'),...company('reuniones'),icon:Video},
   {key:'notifications',label:l('Avisos','Notifications'),tab:'pro_notifications',icon:Bell},
   {key:'editions',label:l('Edición de Pro','Pro edition'),tab:'pro_editions',icon:Layers},
  ]},
  {key:'help',label:l('Ayuda','Help'),icon:LifeBuoy,hint:l('Primeros pasos, centro de ayuda, formación y soporte','Getting started, help center, training and support'),items:[
   {key:'help_center',label:l('Centro de ayuda','Help center'),...company('ayuda'),icon:LifeBuoy},
   {key:'training',label:l('Formación','Training'),...company('formacion'),icon:GraduationCap},
   {key:'support',label:l('Soporte Pro','Pro support'),...company('soporte'),icon:Headset},
  ]},
  {key:'soon',soon:true,label:l('Próximamente','Coming soon'),icon:Clock3,hint:l('Factura electrónica, cobros en línea, correo masivo y más','Electronic invoicing, online payments, email campaigns and more'),items:[
   {key:'einvoice',label:l('Factura electrónica','Electronic invoicing'),...company('facturacion'),icon:FileCheck},
   {key:'online_payments',label:l('Cobros en línea','Online payments'),...company('cobros'),icon:CreditCard},
   {key:'campaigns',label:l('Correo masivo','Email campaigns'),...company('correo'),icon:Mail},
   {key:'ads',label:l('Anuncios en Meta y Google','Meta and Google ads'),...company('anuncios'),icon:Megaphone},
   {key:'connectors',label:l('Correo y calendario','Email and calendar'),...company('conectores'),icon:CalendarClock},
   {key:'integrations',label:l('Integraciones','Integrations'),...company('integraciones'),icon:Plug},
   {key:'automation',label:l('Automatización','Automation'),...company('automatizacion'),icon:Workflow},
   {key:'accounting',label:l('Contabilidad','Accounting'),...company('contabilidad'),icon:Calculator},
  ]},
 ];
}

/** The screen with every business group (Mi panel › Herramientas › «Administrar mi negocio»). Owner 2026-12-12: Pro is
 * part of Mi panel, so nothing is titled «Inicio de Pro» or «ContrataCR Pro». */
export const PRO_MENU_HOME_ICON=House;
export function proMenuHomeLabel(en:boolean){return en?'Run my business':'Administrar mi negocio';}

/** Title of a company view in the header (the menu entry's name), or null when the view has no entry. */
export function proCompanyViewTitle(en:boolean,view:string|null):string|null{
 const item=proMenuGroups(en,null).flatMap(group=>group.items).find(entry=>entry.tab==='pro_company'&&entry.extra?.empresa===view);
 if(item)return item.label;
 // Old addresses still open these views; they keep a clear title.
 return view==='contactos'?(en?'Customers':'Clientes'):view==='articulos'?(en?'Products and services':'Productos y servicios'):view==='archivos'?(en?'Files':'Archivos'):null;
}

/** The group and entry of the current address (tab + parameters), for the title and «←» of a section. */
export function proMenuLocate(en:boolean,placeHub:ProPlaceHub|null|undefined,tab:string,params:{get:(key:string)=>string|null}):{group:ProMenuGroup;item:ProMenuItem}|null{
 const groups=proMenuGroups(en,placeHub),all=groups.flatMap(group=>group.items);
 for(const group of groups)for(const item of group.items)if(proHubItemActive(item,all,tab,params))return {group,item};
 return null;
}

/** Mi panel's title for a business screen: the group's name on its screen, the entry's name on a section, else null.
 * `tab` is Mi panel's tab («pro_estimates» is the Pro «Cotizaciones»). */
export function panelProTitle(en:boolean,placeHub:ProPlaceHub|null|undefined,tab:string,params:{get:(key:string)=>string|null}):string|null{
 const menuTab=tab==='pro_estimates'?'quotes':tab;
 if(menuTab==='pro_tools'&&!params.get('prepararVisita')){const group=params.get('grupo');return (group&&proMenuGroups(en,placeHub??{menu:true,reservations:true,place:true}).find(entry=>entry.key===group)?.label)||proMenuHomeLabel(en);}
 if(menuTab==='pro_company'){const view=params.get('empresa');return proCompanyViewTitle(en,view??'contactos');}
 return proMenuLocate(en,placeHub,menuTab,params)?.item.label??null;
}
/** The group of the business section open in Mi panel (for its «←»), or null. */
export function panelProGroup(en:boolean,placeHub:ProPlaceHub|null|undefined,tab:string,params:{get:(key:string)=>string|null}):string|null{
 const menuTab=tab==='pro_estimates'?'quotes':tab;
 if(menuTab==='pro_tools'&&!params.get('prepararVisita'))return null;
 return proMenuLocate(en,placeHub,menuTab,params)?.group.key??null;
}
