import {prefijoDeIdioma} from '@/lib/prefijo-de-idioma';
import {fold} from '@/lib/asistente/flujos/leer';
import type {ToolResult} from '@/lib/asistente/types';

/**
 * The assistant inside Mi negocio only guides, like the public one: each thing the person wants to do is the button to its screen,
 * empty. Rules only and pure; what the rules do not know gets the same options, never a guess. For accounts with access to those tools
 * (the caller checks it); every screen checks it again.
 */
type L='es'|'en';
type Destino={ruta:string;es:string;en:string;cta:[string,string]};
export const PANTALLAS_PRO={
 cita:{ruta:'/dashboard/profesional?tab=pro_agenda&nueva=1',es:'Las citas se crean en este formulario: el cliente, el día y la hora.',en:'You create appointments with this form: the customer, the day and the time.',cta:['Crear una cita','Create an appointment']},
 cotizacion:{ruta:'/dashboard/profesional?tab=quotes&nueva=1',es:'Las cotizaciones se hacen en este formulario: el cliente, los trabajos y los precios.',en:'You make quotes with this form: the customer, the work and the prices.',cta:['Crear una cotización','Create a quote']},
 cliente:{ruta:'/dashboard/profesional?tab=pro_clients&nueva=1',es:'Los clientes se agregan en este formulario.',en:'You add customers with this form.',cta:['Agregar un cliente','Add a customer']},
 clientes:{ruta:'/dashboard/profesional?tab=pro_clients',es:'Abra el cliente en Clientes: ahí están sus datos y cómo escribirle.',en:'Open the customer in Customers: their details and how to write to them are there.',cta:['Abrir Clientes','Open Customers']},
 factura:{ruta:'/dashboard/profesional?tab=pro_billing',es:'Los cobros se preparan en Cobros y pagos; ahí mismo anota lo que recibe y da el recibo.',en:'You prepare invoices in Invoices; record what you receive there and give the receipt.',cta:['Abrir Cobros','Open Invoices']},
 pagos:{ruta:'/dashboard/profesional?tab=pro_payments',es:'Lo que le deben y lo que ya le pagaron está en Pagos.',en:'What you are owed and what you were paid is in Payments.',cta:['Abrir Pagos','Open Payments']},
 gastos:{ruta:'/dashboard/profesional?tab=pro_expenses',es:'Los gastos se registran en Gastos, con su comprobante.',en:'You record expenses in Expenses, with the receipt.',cta:['Abrir Gastos','Open Expenses']},
 tarea:{ruta:'/dashboard/profesional?tab=pro_tasks',es:'Los pendientes y recordatorios se anotan en Tareas.',en:'You write down reminders and what is pending in Tasks.',cta:['Abrir Tareas','Open Tasks']},
 proyecto:{ruta:'/dashboard/profesional?tab=pro_projects',es:'Los trabajos, sus avances y su estado se cambian en Proyectos.',en:'You change jobs, their progress and their status in Projects.',cta:['Abrir Proyectos','Open Projects']},
 equipo:{ruta:'/dashboard/profesional?tab=pro_team',es:'En Equipo agrega o quita personas y decide qué puede ver cada una.',en:'In Team you add or remove people and choose what each one can see.',cta:['Abrir Equipo','Open Team']},
 horas:{ruta:'/dashboard/profesional?tab=pro_hours',es:'Las horas trabajadas se registran y se ven en Horas.',en:'You record and see the hours worked in Timesheets.',cta:['Abrir Horas','Open Timesheets']},
 archivos:{ruta:'/dashboard/profesional?tab=pro_files',es:'Los planos, documentos y fotos de los trabajos están en Archivos.',en:'Plans, documents and photos of the jobs are in Files.',cta:['Abrir Archivos','Open Files']},
 catalogo:{ruta:'/dashboard/profesional?tab=pro_inventory',es:'Los productos y servicios con su precio están en Productos y servicios.',en:'Products and services with their price are in Products and services.',cta:['Abrir Productos y servicios','Open Products and services']},
 solicitudes:{ruta:'/dashboard/profesional?tab=pro_leads',es:'Las personas interesadas en sus servicios están en Solicitudes.',en:'The people interested in your services are in Leads.',cta:['Abrir Solicitudes','Open Leads']},
 estadisticas:{ruta:'/dashboard/profesional?tab=pro_reports',es:'Las ventas, los cobros y los trabajos están en Estadísticas de mi negocio.',en:'Sales, payments and jobs are in My business statistics.',cta:['Abrir Estadísticas de mi negocio','Open My business statistics']},
 avisos:{ruta:'/dashboard/profesional?tab=pro_notifications',es:'Los avisos de su negocio están en Avisos y mensajes.',en:'Your business notifications are in Notifications and messages.',cta:['Abrir Avisos','Open Notifications']},
 horario:{ruta:'/dashboard/profesional?tab=profile&mode=offer&focus=hours',es:'Su horario se cambia en Mi perfil.',en:'You change your hours in My profile.',cta:['Editar mi horario','Edit my hours']},
 fotos:{ruta:'/dashboard/profesional?tab=photos',es:'Las fotos de sus trabajos se suben en la sección Fotos de su perfil.',en:'You upload photos of your work in the Photos section of your profile.',cta:['Abrir mis fotos','Open my photos']},
 herramientas:{ruta:'/dashboard/profesional?tab=pro_tools',es:'Aquí están todas las herramientas de su negocio.',en:'All your business tools are here.',cta:['Ver todas las herramientas','See all the tools']},
} satisfies Record<string,Destino>;
export type TemaPro=keyof typeof PANTALLAS_PRO;

/** In order: a task about a quote is a task, an expense in paint is an expense. */
const TEMAS:[RegExp,TemaPro][]=[
 [/\b(?:recuerd\w+|recordar\w*|recordatorios?|tareas?|pendientes?|remind\w*|tasks?|to do)\b/,'tarea'],
 [/\b(?:horario|business hours|opening hours|my hours)\b/,'horario'],
 [/\b(?:horas|hours|timesheets?|planilla)\b/,'horas'],
 [/\b(?:cotiz\w*|cotis\w*|proformas?|presupuestos?|quotes?|estimates?)\b/,'cotizacion'],
 [/\b(?:factur\w*|invoic\w*)\b/,'factura'],
 [/\b(?:citas?|agend\w*|visitas?|calendario|appointments?|schedule|calendar)\b/,'cita'],
 [/\b(?:gast\w*|compre|compramos|expenses?|spent|bought)\b/,'gastos'],
 [/\b(?:whats\w*|wasap|mand(?:e|ar|arle|ele)|envi(?:e|ar|arle|ele)|escrib(?:ale|irle)|avis(?:e|ele|arle)|text (?:him|her|them)|message (?:him|her|them)|send)\b/,'clientes'],
 [/\b(?:en (?:el|un) (?:proyecto|trabajo|obra)|on the (?:project|job))\b/,'proyecto'],
 [/\b(?:deben?|debiendo|deuda|cobr\w*|pagos?|pagaron|pago|pagado|abonos?|abono|adelanto|owes?|owed|collect|payments?|paid|deposit)\b/,'pagos'],
 [/\b(?:emplead[oa]s?|equipo|ayudantes?|colaborador\w*|companer[oa]s?|administrador\w*|team|employees?|helper|staff|manager)\b/,'equipo'],
 [/\b(?:vend[io]\w*|ventas|gan(?:e|o|amos|ancias?)|estadisticas?|sales|sold|revenue|earn\w*|statistics|stats)\b/,'estadisticas'],
 [/\b(?:planos?|archivos?|documentos?|contratos?|files?|plans|blueprints?|documents?|contracts?)\b/,'archivos'],
 [/\b(?:fotos?|photos?|pictures?)\b/,'fotos'],
 [/\b(?:solicitud\w*|interesad\w*|leads?|requests?)\b/,'solicitudes'],
 [/\b(?:avisos?|notificacion\w*|notifications?)\b/,'avisos'],
 [/\b(?:precios?|productos?|servicios?|catalogo|inventario|materiales|prices?|products?|services?|catalog|inventory)\b/,'catalogo'],
 [/\b(?:ver|abrir|buscar|donde|see|open|find) (?:\w+ )?(?:client[ea]s?|customers?|clients?)\b/,'clientes'],
 [/\b(?:client[ea]s?|clientel?a|customers?|clients?|contactos?|contacts?)\b/,'cliente'],
 [/\b(?:proyectos?|trabajos?|obras?|termin\w+|acab\w+|avances?|projects?|jobs?|finished|done with)\b/,'proyecto'],
];
/** Looking for somebody or something to hire: that is the search, not a screen of the business. */
const BUSCA=/\b(?:busco|necesito un|necesito una|ocupo un|ocupo una|looking for|find me|i need an?)\b/;
export function temaPro(text:string):TemaPro|null{
 const t=fold(text).replace(/[^a-z0-9 ]+/g,' ').replace(/\s+/g,' ').trim();
 const tema=TEMAS.find(([re])=>re.test(t))?.[1]??null;
 return tema&&BUSCA.test(t)&&!['cotizacion','cliente','cita','factura'].includes(tema)?null:tema;
}
/** The public assistant, opened on a screen of Mi negocio (owner 2026-12-29): the person wants to do or see something of their own business.
 * Only with words of doing it; a price or somebody to hire is still the search of always. */
const HACE=/^(?:(?:hola|buenas|ok|y|and|hi|hello|por favor|please) )*(?:(?:quiero|quisiera|necesito|ocupo|puedo|deseo|como|donde|where|how|can i|i want to|i need to|i would like to|want to|do i|to|puedo|hago para|le hago para|me ayuda a|ayudeme a|help me) )*(?:agreg\w*|anad\w*|cre(?:o|ar|e|emos)\b|registr\w*|anot\w*|apunt\w*|agend\w*|program\w*|hago|hacer|haga|cotizar|cotizo|facturar|facturo|cobrar|cobro|abr\w*|veo|ver|reviso|revisar|estan?|editar|edito|cambiar|cambio|subir|subo|add|create|make|record|register|schedule|book|open|see|view|edit|change|upload|invoice|quote|are|is|new|nuev[oa])\b|\b(?:mis?|my) (?:client|cita|cotiz|proyect|trabajo|pago|cobro|gasto|tarea|factura|venta|equipo|horas|archivo|producto|solicitud|customer|appointment|quote|project|job|payment|expense|task|invoice|sale|team|file|lead)|\b(?:quien(?:es)? me deben?|cuanto me deben|who owes me|vendi|me pago|me pagaron)\b/;
export function temaDesdeMiNegocio(text:string,path:string):TemaPro|null{
 if(!/^(?:\/(?:es|en))?\/dashboard\/pro(?:[/?]|$)/.test(path)||text.length>160)return null;
 const t=fold(text).replace(/[^a-z0-9 ]+/g,' ').replace(/\s+/g,' ').trim();
 return HACE.test(t)&&!/\b(?:cuanto (?:cuesta|vale|cobra|cobran|sale)|how much (?:is|does|do)|curriculum|cv|resume|empleo|vacante|promocion\w*|contratar|hire)\b/.test(t)?temaPro(text):null;
}
export function respuestaPro(tema:TemaPro,l:L):ToolResult&{kind:'answer'}{
 const d:Destino=PANTALLAS_PRO[tema];
 return {kind:'answer',text:d[l],href:prefijoDeIdioma(l)+d.ruta,ctaLabel:d.cta[l==='en'?1:0]};
}
/** Not understood: the tools of the business to choose from. */
export const opcionesPro=(l:L,texto:string)=>({kind:'answer' as const,text:texto,items:(['herramientas','cita','cotizacion','cliente','proyecto'] as const).map(k=>({title:PANTALLAS_PRO[k].cta[l==='en'?1:0],href:prefijoDeIdioma(l)+PANTALLAS_PRO[k].ruta}))});
