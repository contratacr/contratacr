import {PRO_EINVOICE_VISIBLE} from '@/lib/pro/einvoice-switch';
import {BarChart3,Bell,Boxes,Briefcase,Building2,MessageSquare,Settings,Calculator,CalendarCheck,CalendarClock,CalendarDays,ClipboardList,Clock,CreditCard,FileCheck,FileSignature,FileSpreadsheet,FolderOpen,Globe,GraduationCap,Headset,House,IdCard,Images,Inbox,Layers,LayoutGrid,LayoutTemplate,LifeBuoy,ListChecks,Mail,MapPinned,Megaphone,MessageSquareText,Palette,Plug,Receipt,ReceiptText,Store,Tags,TrendingUp,Truck,UserRound,Users,UtensilsCrossed,Video,Wallet,Workflow,type LucideIcon} from 'lucide-react';
import {proModuleVisible} from './hidden-modules';
import {proDirectoryItems,proHubItemActive,type ProHubItem,type ProPlaceHub} from './hub-sections';

/**
 * The ONE menu of the independent Pro space (owner 2026-12-11: «como mi panel, ordenado, pero con todo lo extra»):
 * the menu of a phone and the column of a computer render these groups, in this order, ordered by how a small business
 * works. It is the only place with the whole list (owner 2026-12-29): the home shows what there is to do today. Every entry opens a section or a view that works today; what still needs an outside account, a key or a
 * decision is not in the menu (hidden-modules.ts and einvoice-switch.ts put it back in its group).
 *
 * «Modo sencillo» (audit 2026-12-25, section 5; first version offered as a CRM, owner 2026-12-27): the six entries of the
 * daily flow (solicitud → cliente → cita → cotización → trabajo → cobro) come first, and the rest of
 * what the first version offers is in «Más». An entry or a group marked `avanzado` is left out, and four
 * entries take the name of what they now hold («Cobros y pagos», «Trabajos», «Avisos y mensajes», «Ayuda»).
 * Nothing is deleted: with the mode off the whole menu is back, and the address of a hidden section still opens it, with
 * its title and its «←» (`proMenuLocate` falls back to the whole menu).
 */
export type ProMenuItem=ProHubItem&{icon:LucideIcon;avanzado?:boolean};
/** A group is one row of Pro Inicio («visiones grandes», owner 2026-12-11): icon, name and a one-line hint of what is inside. */
export type ProMenuGroup={key:string;label:string;hint:string;icon:LucideIcon;items:ProMenuItem[];avanzado?:boolean;/** Its entries are rows of the home: the group has no screen of its own. */directo?:boolean};

const company=(view:string)=>({tab:'pro_company',extra:{empresa:view}});

/** The order of «Modo sencillo»: the flow of a job, and what goes in «Más». */
const RECORRIDO=['leads','customers','agenda','quotes','projects','billing'];
const MAS=['tasks','expenses','catalog','reports','branding','notifications','editions','help_center'];
/** Groups whose screen «Más» takes the place of in «Modo sencillo» (their addresses and their «←» still work). */
const DENTRO_DE_MAS=['work','money','business','settings','help','directory'];

export function proMenuGroups(en:boolean,placeHub?:ProPlaceHub|null,sencillo=false):ProMenuGroup[]{
 const groups=proMenuCatalog(en,placeHub,sencillo);
 if(!sencillo)return groups;
 const items=groups.filter(group=>!group.avanzado).flatMap(group=>group.items).filter(item=>!item.avanzado);
 const pick=(keys:string[])=>keys.flatMap(key=>items.filter(item=>item.key===key));
 const directory=groups.find(group=>group.key==='directory')?.items??[];
 return [
  {key:'sales',directo:true,label:en?'Customers and jobs':'Clientes y trabajos',icon:Users,hint:'',items:pick(RECORRIDO)},
  {key:'more',label:en?'More':'Más',icon:LayoutGrid,hint:en?'Tasks, expenses, products and services, statistics and settings':'Tareas, gastos, productos y servicios, estadísticas y ajustes',items:[...directory,...pick(MAS)]},
 ];
}
/** What needs something from outside (hidden-modules.ts), with the group it belongs to once it works. */
type ProOutsideItem=ProMenuItem&{group:'marketing'|'money'|'settings';visible:boolean};
function proOutsideItems(en:boolean):ProOutsideItem[]{
 const l=(es:string,english:string)=>en?english:es;
 return [
  {key:'einvoice',label:l('Factura electrónica','Electronic invoicing'),...company('facturacion'),icon:FileCheck,avanzado:true,group:'money',visible:PRO_EINVOICE_VISIBLE},
  {key:'online_payments',label:l('Cobros en línea','Online payments'),...company('cobros'),icon:CreditCard,avanzado:true,group:'money',visible:proModuleVisible('online_payments')},
  {key:'campaigns',label:l('Correo masivo','Email campaigns'),...company('correo'),icon:Mail,avanzado:true,group:'marketing',visible:proModuleVisible('campaigns')},
  {key:'ads',label:l('Anuncios en Meta y Google','Meta and Google ads'),...company('anuncios'),icon:Megaphone,avanzado:true,group:'marketing',visible:proModuleVisible('ads')},
  {key:'connectors',label:l('Correo y calendario','Email and calendar'),...company('conectores'),icon:CalendarClock,avanzado:true,group:'settings',visible:proModuleVisible('connectors')},
  {key:'integrations',label:l('Integraciones','Integrations'),...company('integraciones'),icon:Plug,avanzado:true,group:'settings',visible:proModuleVisible('integrations')},
  {key:'automation',label:l('Automatización','Automation'),...company('automatizacion'),icon:Workflow,avanzado:true,group:'settings',visible:proModuleVisible('automation')},
 ];
}
/** Every group and entry, with the names of the mode. `proMenuGroups` leaves out what «Modo sencillo» hides. */
function proMenuCatalog(en:boolean,placeHub:ProPlaceHub|null|undefined,sencillo:boolean):ProMenuGroup[]{
 const l=(es:string,english:string)=>en?english:es;
 // The name an entry or a hint takes in «Modo sencillo», when it holds what used to be two entries.
 const s=(es:string,english:string,sencilloEs:string,sencilloEn:string)=>sencillo?l(sencilloEs,sencilloEn):l(es,english);
 const outside=proOutsideItems(en).filter(item=>item.visible);
 const directory=proDirectoryItems(en,placeHub).map(item=>({...item,icon:item.key==='table_reservations'?CalendarCheck:item.key==='menu'?UtensilsCrossed:Store}));
 // The order of a job: the request, the customer, the appointment, the quote, the project and its money. Every day on top; settings and help at the end.
 return [
  {key:'sales',label:l('Clientes y ventas','Customers and sales'),icon:Users,hint:l('Solicitudes, clientes, citas y cotizaciones','Leads, customers, appointments and quotes'),items:[
   {key:'leads',label:l('Solicitudes','Leads'),tab:'pro_leads',icon:Inbox},
   {key:'customers',label:l('Clientes','Customers'),tab:'pro_clients',icon:UserRound},
   {key:'agenda',label:l('Citas','Appointments'),tab:'pro_agenda',icon:CalendarDays},
   {key:'quotes',label:l('Cotizaciones','Quotes'),tab:'quotes',icon:FileSignature},
   // Customer messages: the «Comentarios» tab of the notification center (the header flyout links there too).
   {key:'messages',label:l('Mensajes','Messages'),tab:'pro_notifications',extra:{pestana:'comments'},icon:MessageSquare,avanzado:true},
  ]},
  {key:'work',label:l('Trabajo','Work'),icon:Briefcase,hint:s('Proyectos, tareas y horas','Projects, tasks and hours','Trabajos y tareas','Jobs and tasks'),items:[
   {key:'projects',label:s('Proyectos','Projects','Trabajos','Jobs'),tab:'pro_projects',icon:ClipboardList},
   {key:'tasks',label:l('Tareas','Tasks'),tab:'pro_tasks',icon:ListChecks},
   {key:'hours',label:l('Horas','Timesheets'),tab:'pro_hours',icon:Clock,avanzado:true},
  ]},
  {key:'money',label:l('Finanzas','Finances'),icon:Wallet,hint:l('Cobros, pagos, gastos y estadísticas','Invoices, payments, expenses and statistics'),items:[
   {key:'billing',label:s('Cobros','Invoices','Cobros y pagos','Invoices and payments'),tab:'pro_billing',icon:ReceiptText},
   // In «Modo sencillo» payments are the «Pagos» tab of «Cobros y pagos», so that screen keeps that name.
   {key:'payments',label:s('Pagos','Payments','Cobros y pagos','Invoices and payments'),tab:'pro_payments',icon:Wallet,avanzado:true},
   {key:'expenses',label:l('Gastos','Expenses'),tab:'pro_expenses',icon:Receipt},
   {key:'reports',label:l('Estadísticas de mi negocio','My business statistics'),tab:'pro_reports',icon:BarChart3},
   {key:'accounting',label:l('Contabilidad','Accounting'),...company('contabilidad'),icon:Calculator,avanzado:true},
   ...outside.filter(item=>item.group==='money'),
  ]},
  ...(directory.length?[{key:'directory',label:l('Mi negocio en el directorio','My business in the directory'),icon:Store,hint:l('Reservas, menú y su lugar','Reservations, menu and your place'),items:directory}]:[]),
  {key:'business',label:l('Negocio','Business'),icon:Building2,hint:l('Productos y servicios, proveedores, archivos y equipo','Products and services, suppliers, files and team'),items:[
   {key:'catalog',label:l('Productos y servicios','Products and services'),tab:'pro_inventory',icon:Boxes},
   // «Servicios frecuentes» is inside Productos y servicios, Plantillas and Cotizaciones.
   {key:'suppliers',label:l('Proveedores','Suppliers'),...company('proveedores'),icon:Truck,avanzado:true},
   {key:'files',label:l('Archivos','Files'),tab:'pro_files',icon:FolderOpen,avanzado:true},
   {key:'team',label:l('Equipo','Team'),tab:'pro_team',icon:Users,avanzado:true},
  ]},
  {key:'marketing',avanzado:true,label:l('Marketing','Marketing'),icon:Megaphone,hint:l('Perfil público, formulario, sitio web y resultados','Public profile, form, website and results'),items:[
   {key:'profile',label:l('Perfil público','Public profile'),...company('perfil'),icon:IdCard},
   {key:'contact_form',label:l('Formulario de contacto','Contact form'),...company('formulario'),icon:MessageSquareText},
   {key:'website',label:l('Sitio web','Website'),...company('sitio'),icon:Globe},
   {key:'portfolio',label:l('Trabajos realizados','Completed work'),...company('casos'),icon:Images},
   {key:'insights',label:l('Resultados de marketing','Marketing insights'),...company('insights'),icon:TrendingUp},
   ...outside.filter(item=>item.group==='marketing'),
  ]},
  {key:'settings',label:l('Configuración','Settings'),icon:Settings,hint:s('Modo sencillo, documentos, plantillas, visitas y avisos','Simple mode, documents, templates, visits and notifications','Modo sencillo, documentos y avisos','Simple mode, documents and notifications'),items:[
   // First row: the switch «Mostrar módulos avanzados» and the edition of the business live here.
   {key:'editions',label:l('Modo sencillo y módulos','Simple mode and modules'),tab:'pro_editions',icon:Layers},
   {key:'branding',label:l('Documentos con su marca','Branded documents'),...company('documentos'),icon:Palette},
   {key:'templates',label:l('Plantillas','Templates'),...company('plantillas'),icon:LayoutTemplate,avanzado:true},
   {key:'categories',label:l('Categorías','Categories'),...company('categorias'),icon:Tags,avanzado:true},
   {key:'imports',label:l('Importar listas','Import lists'),...company('catalogos'),icon:FileSpreadsheet,avanzado:true},
   {key:'preparation',label:l('Preparar visitas','Visit preparation'),tab:'pro_tools',extra:{prepararVisita:'1'},preparation:true,icon:MapPinned,avanzado:true},
   {key:'meetings',label:l('Reuniones','Meetings'),...company('reuniones'),icon:Video,avanzado:true},
   {key:'notifications',label:s('Avisos','Notifications','Avisos y mensajes','Notifications and messages'),tab:'pro_notifications',icon:Bell},
   ...outside.filter(item=>item.group==='settings'),
  ]},
  {key:'help',label:l('Ayuda','Help'),icon:LifeBuoy,hint:l('Centro de ayuda, formación y soporte','Help center, training and support'),items:[
   // «Modo sencillo»: one row, «Ayuda» (it leads to training and support).
   {key:'help_center',label:s('Centro de ayuda','Help center','Ayuda','Help'),...company('ayuda'),icon:LifeBuoy},
   {key:'training',label:l('Formación','Training'),...company('formacion'),icon:GraduationCap,avanzado:true},
   {key:'support',label:l('Soporte','Support'),...company('soporte'),icon:Headset,avanzado:true},
  ]},
 ];
}

/** The screen with every business group (Mi panel › Herramientas › «Mi negocio»). Owner 2026-12-12: Pro is
 * part of Mi panel, so nothing is titled «Inicio de Pro» or «ContrataCR Pro». */
export const PRO_MENU_HOME_ICON=House;
/** The first entry of the menu and of the bar of a phone: the home, inside the panel that is called «Mi negocio». */
export function proMenuStartLabel(en:boolean){return en?'Home':'Inicio';}
const MODULE_OF:Record<string,'sales'|'finance'|'lead'>={customers:'sales',quotes:'sales',leads:'lead',billing:'finance',payments:'finance',expenses:'finance',accounting:'finance'};
/** The permission module that shows an entry (module-permissions.ts): globals.css hides it from the member who may not see it. The server refuses it anyway. */
export function proMenuItemModule(item:{key:string}){return MODULE_OF[item.key];}
export function proMenuHomeLabel(en:boolean){return en?'My business':'Mi negocio';}

/** Title of a company view in the header (the menu entry's name), or null when the view has no entry. */
export function proCompanyViewTitle(en:boolean,view:string|null,sencillo=false):string|null{
 const item=(sencillo?proMenuGroups(en,null,true).flatMap(group=>group.items).find(entry=>entry.tab==='pro_company'&&entry.extra?.empresa===view):undefined)??proMenuCatalog(en,null,false).flatMap(group=>group.items).find(entry=>entry.tab==='pro_company'&&entry.extra?.empresa===view);
 if(item)return item.label;
 // Old addresses still open these views; they keep a clear title. A hidden one names itself only to the test accounts, inside its screen.
 return view==='contactos'?(en?'Customers':'Clientes'):view==='articulos'?(en?'Products and services':'Productos y servicios'):view==='archivos'?(en?'Files':'Archivos'):view==='facturacion'?(en?'Invoices':'Cobros'):null;
}

/** The group and entry of the current address (tab + parameters), for the title and «←» of a section. */
export function proMenuLocate(en:boolean,placeHub:ProPlaceHub|null|undefined,tab:string,params:{get:(key:string)=>string|null},sencillo=false):{group:ProMenuGroup;item:ProMenuItem}|null{
 // «Modo sencillo» first; a section it hides (opened by its address) is found in the whole menu, so it keeps its title and «←».
 for(const groups of sencillo?[proMenuGroups(en,placeHub,true),proMenuCatalog(en,placeHub,true)]:[proMenuCatalog(en,placeHub,false)]){
  const all=groups.flatMap(group=>group.items);
  for(const group of groups)for(const item of group.items)if(proHubItemActive(item,all,tab,params))return {group,item};
 }
 return null;
}
/** The group of a group's screen (?grupo=<key>): the one of the mode, or the whole one when «Modo sencillo» hides it (old addresses still open).
 * In «Modo sencillo» the addresses of the groups gathered in «Más» open «Más», and `sales` is the home itself. */
export function proMenuGroupScreen(en:boolean,placeHub:ProPlaceHub|null|undefined,key:string|null,sencillo=false):ProMenuGroup|undefined{
 if(!key||sencillo&&key==='sales')return undefined;
 if(sencillo&&DENTRO_DE_MAS.includes(key))key='more';
 if(!sencillo&&key==='more')key='settings';
 return proMenuGroups(en,placeHub,sencillo).find(entry=>entry.key===key)??proMenuCatalog(en,placeHub,false).find(entry=>entry.key===key);
}

/** Mi panel's title for a business screen: the group's name on its screen, the entry's name on a section, else null.
 * `tab` is Mi panel's tab («pro_estimates» is the Pro «Cotizaciones»). */
export function panelProTitle(en:boolean,placeHub:ProPlaceHub|null|undefined,tab:string,params:{get:(key:string)=>string|null},sencillo=false):string|null{
 const menuTab=tab==='pro_estimates'?'quotes':tab;
 if(menuTab==='pro_tools'&&!params.get('prepararVisita')){const group=params.get('grupo');return proMenuGroupScreen(en,placeHub??{menu:true,reservations:true,place:true},group,sencillo)?.label||proMenuHomeLabel(en);}
 if(menuTab==='pro_company'){const view=params.get('empresa');return proCompanyViewTitle(en,view??'contactos',sencillo);}
 return proMenuLocate(en,placeHub,menuTab,params,sencillo)?.item.label??null;
}
/** The group of the business section open in Mi panel (for its «←»): '' = the home of «Mi negocio», null = not in the menu. */
export function panelProGroup(en:boolean,placeHub:ProPlaceHub|null|undefined,tab:string,params:{get:(key:string)=>string|null},sencillo=false):string|null{
 const menuTab=tab==='pro_estimates'?'quotes':tab;
 if(menuTab==='pro_tools'&&!params.get('prepararVisita'))return null;
 const key=proMenuLocate(en,placeHub,menuTab,params,sencillo)?.group.key??null;
 if(!sencillo||key===null)return key;
 return key==='sales'?'':DENTRO_DE_MAS.includes(key)?'more':key;
}
