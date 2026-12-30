import {prefijoDeIdioma} from '@/lib/prefijo-de-idioma';
import {fold} from '@/lib/asistente/flujos/leer';
import {certezaDe} from '@/lib/asistente/objetivo';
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
 agenda:{ruta:'/dashboard/profesional?tab=pro_agenda',es:'Sus citas están en Agenda: ahí las ve, las mueve o las cancela.',en:'Your appointments are in Schedule: you see, move or cancel them there.',cta:['Abrir Agenda','Open Schedule']},
 cotizaciones:{ruta:'/dashboard/profesional?tab=pro_estimates',es:'Las cotizaciones que ya hizo están en Cotizaciones de su negocio.',en:'The quotes you already made are in your business Quotes.',cta:['Abrir Cotizaciones','Open Quotes']},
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
 [/\bsaldos?\b|\bpor cobrar\b|\bunpaid\b|\bno me (?:ha|han) pagado\b|\b(?:hasn|haven) ?t paid\b|\bpeople owe\b/,'pagos'],
 [/\bfactura de (?:la )?(?:compra|materiales)\b|\bmeter (?:una |la )?factura\b|^(?:hoy |ayer )?(?:pague|i paid)\b|\banot\w+ (?:que )?pague\b/,'gastos'],
 [/\b(?:recuerd\w+|recordar\w*|recordatorios?|tareas?|pendientes?|remind\w*|tasks?|to do)\b/,'tarea'],
 [/\b(?:horario|business hours|opening hours|my hours)\b/,'horario'],
 [/\b(?:horas|hours|timesheets?|planilla|marc(?:ar|o|que) (?:la )?(?:entrada|salida)|clock (?:in|out))\b/,'horas'],
 [/\b(?:cotiz\w*|cotis\w*|proformas?|presupuestos?|quot|quotes?|estimates?)\b|\b(?:hacerle|darle|pasarle) (?:un )?precio\b/,'cotizacion'],
 [/\b(?:factur\w*|invoic\w*|recibos?(?! (?:pagos?|sinpe|transferencias?))|receipts?|nuevo cobro|pasar(?:le)? (?:el |un )?cobro)\b/,'factura'],
 [/\b(?:citas?|agend\w*|visitas?|calendario|appointments?|schedule|calendar|que (?:\w+ )?tengo (?:para )?(?:hoy|manana))\b/,'cita'],
 [/\b(?:gast\w*|compre|compramos|expenses?|spent|bought)\b/,'gastos'],
 [/\b(?:whats(?!\b)\w*|wasap|mand(?:e|ar|arle|ele)|envi(?:e|ar|arle|ele)|escrib(?:ale|irle)|avis(?:e|ele|arle)|text (?:him|her|them)|message (?:him|her|them)|send)\b/,'clientes'],
 [/\b(?:en (?:el|un) (?:proyecto|trabajo|obra)|on the (?:project|job))\b/,'proyecto'],
 [/\b(?:deben?|debiendo|deuda|cobr\w*|pagos?|pagaron|pago|pagado|abon\w*|adelanto|owes?|owed|collect|payments?|paid|deposit)\b/,'pagos'],
 [/\b(?:emplead[oa]s?|equipo|ayudantes?|colaborador\w*|companer[oa]s?|administrador\w*|much?ach[oa] que me ayuda|team|employees?|helper|staff|manager)\b/,'equipo'],
 [/\b(?:vend[io]\w*|ventas|gan(?:e|o|amos|ado|ancias?)|ingresos|reportes?|estadisticas?|sales|sold|revenue|earn\w*|did i (?:make|sell)|reports?|statistics|stats)\b/,'estadisticas'],
 [/\b(?:planos?|archivos?|documentos?|contratos?|files?|plans|blueprints?|documents?|contracts?)\b/,'archivos'],
 [/\b(?:fotos?|photos?|pictures?)\b/,'fotos'],
 [/\b(?:solicitud\w*|interesad\w*|leads?|requests?)\b/,'solicitudes'],
 [/\b(?:avisos?|notificacion\w*|notifications?|mensajes|messages|me escribio|wrote me)\b/,'avisos'],
 [/\b(?:precios?|productos?|servicios?|catalogo|inventario|materiales|prices?|products?|services?|catalog|inventory)\b/,'catalogo'],
 [/\b(?:client[ea]s?|clientel?a|customers?|clients?|contactos?|contacts?)\b/,'cliente'],
 [/\b(?:proyectos?|trabajos?|obras?|termin\w+|acab\w+|avances?|projects?|jobs?|finished|done with)\b/,'proyecto'],
 [/^(?:(?:las|mis|ver) )?(?:herramientas|menu|tools)$|\bque puedo hacer aqui\b|\bwhat can i do here\b/,'herramientas'],
];
/** Looking for somebody or something to hire: that is the search, not a screen of the business. */
const BUSCA=/\b(?:busco|necesito un|necesito una|ocupo un|ocupo una|looking for|find me|i need an?)\b/;
/** Words that make something new; without one, naming appointments, quotes or customers is asking to see them. */
const NUEVO=/\b(?:agreg\w*|anad\w*|cre(?:o|a|ar|e|emos)|hacer\w*|hago|haga|armar|arme|sacar|saque|agend(?:ar|o|e|eme|ame|emos)|agenda (?:a|una?)|programar|programe|poner|ponga|meter|meto|registr\w+|anot\w*|apunt\w*|guard\w+|ingres\w+|nuev[oa]|cotizar|cotizo|mandar|mandarle|new|add|create|make|put|book|record|register|schedule (?:a|an)|send)\b/;
const limpio=(text:string)=>fold(text).replace(/[^a-z0-9 ]+/g,' ').replace(/\s+/g,' ').trim()
 .replace(/\b(?:clinte|cliete|clente|cleinte)(s?)\b/g,'cliente$1').replace(/\bkiero\b/g,'quiero').replace(/\bkotiz/g,'cotiz').replace(/\bfatur/g,'factur').replace(/\bajend/g,'agend')
 /* «Saldos pendientes» are payments, «cotizaciones pendientes» quotes: not reminders. */.replace(/\b(cotiz\w*|factur\w*|cobros?|pagos?|saldos?|citas?) pendientes?\b/g,'$1');
export function temaPro(text:string):TemaPro|null{
 const t=limpio(text),tema=TEMAS.find(([re])=>re.test(t))?.[1]??null;
 if(tema&&BUSCA.test(t)&&!['cotizacion','cliente','cita','factura'].includes(tema))return null;
 const hace=NUEVO.test(t.replace(/\b(?:que|ya) (?:mande|hice)\b/g,''));
 if(tema==='cita'&&(!hace&&!/^(?:una? )?(?:cita|appointment)$/.test(t)||/\b(?:mover|mueva|cancel\w*|reprogram\w*|reschedul\w*|move)\b/.test(t)))return 'agenda';
 if(tema==='cotizacion'&&!hace&&/\b(?:ver|veo|vea|mis|donde|see|show|where|my|cotizaciones|proformas|presupuestos|quotes|estimates)\b/.test(t))return 'cotizaciones';
 if(tema==='cliente'&&!hace&&/\b(?:ver|veo|vea|abr\w+|busc\w+|donde|mis|lista de|ensene\w*|muestr\w*|see|open|find|show|my|clientes|customers|clients|contactos)\b/.test(t))return 'clientes';
 return tema;
}
/** The public assistant, opened on a screen of Mi negocio (owner 2026-12-29): the person wants to do or see something of their own business.
 * It asks for words of doing or seeing it, or for the name of a section alone; a price, somebody to hire or a job is the search of always. */
const HACE=/^(?:(?:hola|buenas|ok|y|and|hi|hello|por favor|please) )*(?:(?:quiero|quisiera|necesito|ocupo|puedo|deseo|como|donde|where|how|can i|i want to|i need to|i would like to|i need|want to|do i|to|puedo|hago para|le hago para|me ayuda a|ayudeme a|help me) )*(?:(?:se me olvido|i forgot) )?(?:agreg\w*|anad\w*|cre(?:o|a|ar|e|emos)\b|registr\w*|anot\w*|apunt\w*|agend\w*|program\w*|reprogram\w*|hago|hacer\w*|haga|cotizar|cotisar|cotizo|facturar|facturo|cobrar\w*|cobro|abr\w*|veo|ver|ensene\w*|muestr\w*|reviso|revisar|estan?|editar|edito|cambiar|cambio|subir|subo|adjuntar|meter|meto|guardar|ingresar|armar|sacar|mandar\w*|enviar\w*|pasar\w*|marcar|marco|poner|ponga|dar(?:le)?|mover|cancelar|recordar\w*|recuerd\w*|pago de|recibo de pago|nuev[oa]s?|add|create|make|put|record|register|schedule|reschedule|move|cancel|book|open|see|show|view|edit|change|upload|invoice|quote|send|log|track|mark|remind\w*|are|is|new)\b|\b(?:mis?|my) (?:client|cita|cotiz|proyect|trabajo|pago|cobro|gasto|tarea|factura|venta|equipo|emplead|ayudante|helper|employee|horas|archivo|producto|precio|ingreso|solicitud|interesad|aviso|customer|appointment|quote|schedule|calendar|project|job|payment|expense|task|invoice|sale|team|file|lead|price)|\b(?:quien(?:es)? me deben?|cuanto me deben|me deben|me abonaron|no me (?:ha|han) pagado|falta por cobrar|who owes me|owe me|(?:hasn|haven) ?t paid|quien me escribio|que (?:\w+ )?tengo (?:para )?(?:hoy|manana|pendiente)|cuando tengo|cuanto (?:\w+ )?(?:he )?(?:gane|ganado|vendi|vendido)|did i (?:make|sell)|vendi|me pago|me pagaron|que puedo hacer aqui|what can i do here)\b|^(?:hoy |ayer )?(?:compre|gaste|pague|i bought|i spent|i paid)\b|^(?:ya )?(?:termine|acabe) (?:el|la|con)\b/;
/** The name of a section, alone or with when: «clientes», «citas de hoy», «unpaid invoices». */
const SOLO=/^(?:(?:los|las|mis?|my|the|nuev[oa]s?|new|unpaid|today s) )*(?:clientes?(?: nuevos?)?|customers?|clients?|contactos|cotizacion(?:es)?|proformas?|quotes|estimates|agenda|calendario|citas?|appointments|schedule|calendar|ventas|ingresos|reportes?|reports|sales|estadisticas|gastos|expenses|tareas|pendientes|recordatorios|tasks|reminders|proyectos|projects|facturas?|cobros|invoices|pagos|payments|saldos?|cuentas por cobrar|inventario|inventory|productos|catalogo|price list|equipo|empleados|team|horas|timesheets|archivos|planos|files|solicitudes|interesados|leads|mensajes|messages|avisos|notificaciones|notifications|horario|herramientas|menu|tools)(?: (?:nuev[oa]s|pendientes|de hoy|de manana|de la semana|del mes|de este mes|today|tomorrow|this week|this month))*$/;
/** Never a screen of the business: somebody to hire and what it costs, jobs and the CV, the account, the State, and somebody hurt. */
const AJENO=/\b(?:cuanto (?:cuesta|vale|cobra|cobran|sale)|how much (?:is|does|do|should)|curriculum|cv|resume|empleos?|vacantes?|disponibles|buscando|busco|promocion\w*|contratar|hire|publicad\w*|aguinaldo|liquidacion|hacienda|marchamo|banco|bancari\w*|contrasena|password|electronica|cayo|caida|herid\w*|sangr\w*|accidente|fell|hurt|injur\w*|recibo de (?:la )?(?:luz|agua|electricidad|internet))\b|\b(?:recibo|receipt)\b.*\d/;
export function temaDesdeMiNegocio(text:string,path:string):TemaPro|null{
 if(!/^(?:\/(?:es|en))?\/dashboard\/pro(?:[/?]|$)/.test(path)||text.length>160)return null;
 const t=limpio(text);
 if(AJENO.test(t)||!HACE.test(t)&&!SOLO.test(t))return null;
 // Prices, products and jobs with no «my»: seeing them is looking for who sells or who hires.
 if(/\b(?:ver|see|donde|where|abrir|open)\b.*\b(?:precios?|prices?|productos?|products?|servicios?|services?|trabajos?|jobs?)\b/.test(t)&&!/\b(?:mis?|my)\b/.test(t))return null;
 const tema=temaPro(t);
 // An appointment with a trade or at a place, or booking one: they are the customer there.
 if(tema==='cita'||tema==='agenda'){
  const con=/\b(?:con|en|with|at) (?:el|la|un|una|a|an|the) (.+)$/.exec(t)?.[1],que=/\b(?:agendar|reservar|book|schedule) (?:un|una|a|an) (?!cita|visita|reunion|trabajo|appointment|visit|meeting|job)(.+)$/.exec(t)?.[1];
  if([con,que].some(x=>x&&!/^(?:client|customer|senor|don\b|dona\b)/.test(x)&&(certezaDe(x,'es')||certezaDe(x,'en'))))return null;
 }
 return tema;
}
/** While a document is being dictated, these are of the document and not of a screen: an order to it, an amount, or a word it uses. */
export const esDelDictado=(text:string,tema:TemaPro)=>{const t=limpio(text);return /^(?:y |and |tambien |also )?(?:agreg(?:ue|a|ueme|ame)|pong\w+|cambi(?:e|a|ar)|quit\w+|add|change|put|remove)\b|\d/.test(t)&&!/\b(?:clientes?|citas?|customers?|clients?|appointments?)\b/.test(t)||['catalogo','proyecto','cotizacion'].includes(tema)&&!/\b(?:mis|my)\b/.test(t);};
export function respuestaPro(tema:TemaPro,l:L):ToolResult&{kind:'answer'}{
 const d:Destino=PANTALLAS_PRO[tema];
 return {kind:'answer',text:d[l],href:prefijoDeIdioma(l)+d.ruta,ctaLabel:d.cta[l==='en'?1:0]};
}
/** Not understood: the tools of the business to choose from. */
export const opcionesPro=(l:L,texto:string)=>({kind:'answer' as const,text:texto,items:(['herramientas','cita','cotizacion','cliente','proyecto'] as const).map(k=>({title:PANTALLAS_PRO[k].cta[l==='en'?1:0],href:prefijoDeIdioma(l)+PANTALLAS_PRO[k].ruta}))});
