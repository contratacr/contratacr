"use client";
import {useCallback,useEffect,useRef,useState,type ElementType,type ReactNode} from 'react';
import {CalendarDays,Banknote,BadgeCheck,CalendarCheck,ChevronRight,FileText,Inbox,Package,ReceiptText,UserRoundPlus,UsersRound,Wrench,X} from 'lucide-react';
import {useLocale} from 'next-intl';
import {Button} from '@/components/ui/button';
import {PanelEmptyState} from '@/components/ui/content-loading';
import {navigatePro,currentProPath} from '@/lib/pro/navigation';
import {deUnaVez} from '@/lib/pro/cambio-de-una-vez';
import {proCount} from '@/lib/pro/plural';
import {proMoney} from '@/lib/pro/money';
import {financeReportSchema} from '@/lib/pro/round11';
import {businessSchema,type Business} from '@/lib/pro/business';
import {privateEstimateSalesPageSchema} from '@/lib/pro/private-estimates';
import {leadFollowupUpcomingPageSchema} from '@/lib/pro/lead-followups';
import type {AppointmentRequest} from '@/lib/pro/appointment-requests';
import type {OpenOrders} from './field-flow';
import {suggestionCopy,suggestionDays,suggestionId,type RuleKey,type Suggestion} from '@/lib/pro/home-guide';
import {crTodayISO} from '@/lib/time-cr';
import {LEAD_FOLLOWUP_CHANGED} from './lead-followup-summary';
import {useHomeSuggestions} from './home-guide';
import {useCuentaDelNegocio} from './use-cuenta-del-negocio';
import {useProSearchParams} from './use-pro-search-params';
import {TilesDelNegocio,type Pendientes,type SeccionDelInicio} from './tiles-del-negocio';
import {EsqueletoDeHoy} from './esqueleto-de-seccion';

const diaCR=(valor:string)=>new Intl.DateTimeFormat('en-CA',{timeZone:'America/Costa_Rica'}).format(new Date(valor));
/** How many rows «Para hoy» shows before «Ver todo». */
export const FILAS_DE_HOY=8;
/** Pages of 20 read at most from one list: more than 99 pending, which is the most a badge says. */
const PAGINAS=6;

/** What one source has: its rows and how many are pending (it can be more than the rows that were read). */
type Parte<T>={filas:T[];cuantos:number;fallo:boolean};
type Pagina<T>={filas:T[];sigue:string|null;/** Total, when the server counts it itself. */cuantos?:number;huella?:string};
type Lector<T>=(cuerpo:unknown)=>Pagina<T>;

async function leerTodo<T>(url:string,leer:Lector<T>,siguiente:(sigue:string,pagina:Pagina<T>)=>Record<string,string>,cabeceras?:HeadersInit):Promise<{filas:T[];cuantos:number}>{
 const filas:T[]=[];let cuantos:number|undefined,extra='';
 for(let vuelta=0;vuelta<PAGINAS;vuelta++){
  const respuesta=await fetch(url+extra,{cache:'no-store',headers:cabeceras});
  // A role that may not see it gets nothing (the server refuses it).
  if(respuesta.status===403||respuesta.status===404)break;
  if(!respuesta.ok)throw Error();
  const pagina=leer(await respuesta.json());filas.push(...pagina.filas);cuantos??=pagina.cuantos;
  if(!pagina.sigue)break;
  extra='&'+new URLSearchParams(siguiente(pagina.sigue,pagina));
 }
 return {filas,cuantos:cuantos??filas.length};
}
const despues=(sigue:string)=>({after:sigue});

type Cita=Business['work'][number];
type Seguimiento=ReturnType<typeof leadFollowupUpcomingPageSchema.parse>['items'][number];
type Cotizacion=ReturnType<typeof privateEstimateSalesPageSchema.parse>['items'][number];
type Cobro=ReturnType<typeof financeReportSchema.parse>['customers'][number];
type Orden=OpenOrders['orders'][number];
type Fuentes={citas:Cita;seguimientos:Seguimiento;solicitudes:AppointmentRequest;cotizaciones:Cotizacion;cobros:Cobro;ordenes:Orden};
type Datos={[K in keyof Fuentes]?:Parte<Fuentes[K]>};

const leerCitas:Lector<Cita>=cuerpo=>{const datos=cuerpo as {work:unknown;nextCursor?:string|null};return {filas:businessSchema.shape.work.parse(datos.work).filter(cita=>!cita.cancelled&&cita.stage!=='completed'),sigue:datos.nextCursor??null};};
const leerSeguimientos:Lector<Seguimiento>=cuerpo=>{const datos=leadFollowupUpcomingPageSchema.parse(cuerpo),filas=datos.items.filter(fila=>fila.dueDate<=datos.asOfDayCR);
 // They come ordered by date: after the first one of the future there is nothing else for today.
 return {filas,sigue:filas.length===datos.items.length?datos.nextCursor:null,cuantos:datos.summary.overdue+datos.summary.today,huella:datos.fingerprint};};
const leerSolicitudes:Lector<AppointmentRequest>=cuerpo=>{const datos=cuerpo as {items:AppointmentRequest[];nextCursor?:number|null};
 if(!Array.isArray(datos.items)||!datos.items.every(fila=>fila.status==='requested'&&fila.side==='provider'&&typeof fila.service==='string'&&typeof fila.id==='string'))throw Error();
 return {filas:datos.items,sigue:datos.nextCursor?String(datos.nextCursor):null};};
const leerCotizaciones:Lector<Cotizacion>=cuerpo=>{const datos=privateEstimateSalesPageSchema.parse(cuerpo);return {filas:datos.items.filter(fila=>fila.status==='sent'),sigue:datos.nextCursor?JSON.stringify(datos.nextCursor):null};};
const leerCobros:Lector<Cobro>=cuerpo=>{const filas=financeReportSchema.parse(cuerpo).customers.filter(fila=>fila.openCents>0).sort((a,b)=>(b.oldestDays??0)-(a.oldestDays??0));return {filas,sigue:null,cuantos:filas.reduce((suma,fila)=>suma+fila.openInvoices,0)};};
const leerOrdenes:Lector<Orden>=cuerpo=>({filas:(cuerpo as OpenOrders).orders,sigue:null});

const LECTURAS:{[K in keyof Fuentes]:(actor:string)=>Promise<{filas:Fuentes[K][];cuantos:number}>}={
 citas:()=>{const dia=crTodayISO();return leerTodo('/api/pro/agenda?'+new URLSearchParams({day:dia,month:dia.slice(0,7),mode:'day'}),leerCitas,despues);},
 seguimientos:actor=>leerTodo('/api/pro/lead-followups?view=upcoming',leerSeguimientos,(sigue,pagina)=>({after:sigue,atSnapshot:pagina.huella!}),{'X-Pro-Expected-Actor':actor}),
 solicitudes:()=>leerTodo('/api/pro/appointment-requests?view=provider&status=requested',leerSolicitudes,despues),
 cotizaciones:()=>leerTodo('/api/pro/private-estimates?view=sales&status=sent',leerCotizaciones,despues),
 cobros:()=>leerTodo('/api/pro/finance-reports',leerCobros,despues),
 ordenes:()=>leerTodo('/api/pro/work-tracking?open=1',leerOrdenes,despues),
};
const FUENTES=Object.keys(LECTURAS) as (keyof Fuentes)[];

/** Each source is asked at the same time and on its own; coming back to the home asks again and keeps what it had until the answer. */
function usePendientes(actor:string|undefined,enInicio:boolean){
 const [datos,setDatos]=useState<Datos>({}),ultima=useRef(0),turno=useRef<Partial<Record<keyof Fuentes,number>>>({});
 const cargar=useCallback((fuentes:(keyof Fuentes)[])=>{
  if(!actor)return;
  for(const fuente of fuentes){
   const numero=(turno.current[fuente]??0)+1;turno.current[fuente]=numero;
   const poner=(parte:(antes:Datos[typeof fuente])=>Datos[typeof fuente])=>{if(turno.current[fuente]===numero)setDatos(antes=>({...antes,[fuente]:parte(antes[fuente])}));};
   LECTURAS[fuente](actor).then(leido=>poner(()=>({...leido,fallo:false}) as never),()=>poner(antes=>(antes&&!antes.fallo?antes:{filas:[],cuantos:0,fallo:true}) as never));
  }
 },[actor]);
 useEffect(()=>{if(!enInicio)return;const inicio=setTimeout(()=>{ultima.current=Date.now();cargar(FUENTES);},0);return()=>clearTimeout(inicio);},[enInicio,cargar]);
 useEffect(()=>{if(!enInicio)return;
  const alVolver=()=>{if(document.visibilityState!=='visible'||Date.now()-ultima.current<5000)return;ultima.current=Date.now();cargar(FUENTES);},alSeguir=()=>cargar(['seguimientos']);
  window.addEventListener('focus',alVolver);window.addEventListener(LEAD_FOLLOWUP_CHANGED,alSeguir);window.addEventListener('contratacr:request-followup-changed',alSeguir);
  return()=>{window.removeEventListener('focus',alVolver);window.removeEventListener(LEAD_FOLLOWUP_CHANGED,alSeguir);window.removeEventListener('contratacr:request-followup-changed',alSeguir);};
 },[enInicio,cargar]);
 return {datos,cargar};
}

const ICONO_DE_REGLA:Record<RuleKey,ElementType>={invoice_overdue:ReceiptText,appointment_tomorrow:CalendarCheck,quote_accepted:BadgeCheck,quote_waiting:FileText,project_without_invoice:Banknote,customer_without_contact:UsersRound,product_without_price:Package,expense_without_receipt:ReceiptText,team_invite:UserRoundPlus};
const MODULO_DE:Partial<Record<keyof Fuentes|'sugerencia',string>>={cotizaciones:'sales',cobros:'finance',seguimientos:'lead',solicitudes:'lead'};

type Renglon={key:string;tipo:string;/** The section it belongs to, said above the title. */seccion:Seccion;modulo?:string;icono:ElementType;titulo:ReactNode;detalle?:ReactNode;dato:ReactNode;abrir:()=>void;atributos?:Record<`data-${string}`,string>;cerrar?:()=>void;nombreDeCerrar?:string;sugerencia?:Suggestion};

const SECCION={citas:['Citas','Appointments'],seguimientos:['Seguimientos','Follow-ups'],solicitudes:['Solicitudes','Requests'],cotizaciones:['Cotizaciones','Quotes'],cobros:['Cobros','Invoices'],ordenes:['Órdenes','Orders'],clientes:['Clientes','Customers'],catalogo:['Catálogo','Catalog'],gastos:['Gastos','Expenses'],equipo:['Equipo','Team']} as const;
type Seccion=keyof typeof SECCION;
const SECCION_DE_REGLA:Record<RuleKey,Seccion>={invoice_overdue:'cobros',appointment_tomorrow:'citas',quote_accepted:'cotizaciones',quote_waiting:'cotizaciones',project_without_invoice:'cobros',customer_without_contact:'clientes',product_without_price:'catalogo',expense_without_receipt:'gastos',team_invite:'equipo'};

/** A flat row of «Para hoy»: line icon, its section, two lines and what to do on the right. Nothing is cut off. */
function Fila({renglon}:{renglon:Renglon}){
 const en=useLocale()==='en';
 const {icono:Icono,titulo,detalle,dato,abrir,cerrar}=renglon;
 return <li data-pro-fila={renglon.tipo} data-pro-view={renglon.modulo} {...renglon.atributos} className="flex items-stretch border-b border-[#eceef1]">
  <button type="button" data-fila-de-registro="" onClick={()=>{deUnaVez();abrir();}} className="ccr-toque flex min-h-20 min-w-0 flex-1 items-center gap-3.5 py-3 text-left">
   <Icono aria-hidden strokeWidth={1.75} className="h-6 w-6 shrink-0 text-[#162543]"/>
   <span className="min-w-0 flex-1">
    <span data-fila-seccion="" className="block break-words text-xs font-semibold leading-4 text-[#68778d]">{SECCION[renglon.seccion][en?1:0]}</span>
    <span className="block break-words text-[15px] font-extrabold leading-snug text-[#162543]">{titulo}</span>
    {detalle?<span className="block break-words text-[13px] text-[#52627a]">{detalle}</span>:null}
   </span>
   {/* A suggestion says its action under the text and has its own «✕» here. */}
   {!cerrar&&<span className="shrink-0 whitespace-nowrap text-sm font-bold text-[#007eae]">{dato}</span>}
  </button>
  {cerrar&&<button type="button" data-pro-suggestion-close aria-label={renglon.nombreDeCerrar} onClick={cerrar} className="ml-1 grid w-11 shrink-0 place-items-center self-center text-[#68778d]"><X aria-hidden className="h-4 w-4"/></button>}
 </li>;
}

/**
 * The home of «Mi negocio» (owner 2026-12-30): the main sections with what each one has pending, and ONE list of what to do today, the
 * most urgent first: today's appointments, follow-ups that are due, requests without an answer, quotes without an answer, money to
 * collect, open orders and suggestions. Appointments of other days are in «Citas». `pasos`: the first steps, above everything.
 */
export function HoyEnMiNegocio({sencillo,pasos}:{sencillo:boolean;pasos?:ReactNode}){
 const locale=useLocale(),en=locale==='en',t=(es:string,english:string)=>en?english:es;
 const params=useProSearchParams(),enInicio=(params.get('tab')??'pro_tools')==='pro_tools'&&!params.get('grupo');
 const {user}=useCuentaDelNegocio();
 const {datos,cargar}=usePendientes(user?.id,enInicio);
 const sugerencias=useHomeSuggestions();
 const [todo,setTodo]=useState(false),[esperado,setEsperado]=useState(false);
 // A slow source does not keep the others waiting.
 useEffect(()=>{const espera=setTimeout(()=>setEsperado(true),6000);return()=>clearTimeout(espera);},[]);
 const completo=FUENTES.every(fuente=>!!datos[fuente])&&sugerencias.sabido,listo=completo||esperado;

 const hoy=crTodayISO();
 const hora=(valor:string)=>new Intl.DateTimeFormat(locale,{timeZone:'America/Costa_Rica',hour:'numeric',minute:'2-digit'}).format(new Date(valor));
 const dinero=(centimos:number,moneda='CRC')=>moneda==='CRC'?proMoney(centimos/100,en):new Intl.NumberFormat(en?'en-US':'es-CR',{style:'currency',currency:moneda}).format(centimos/100);
 const ver=t('Ver','View');
 const deSugerencia=(fila:Suggestion,antes?:string):Renglon=>{const texto=suggestionCopy(fila,en);return {key:suggestionId(fila),tipo:'sugerencia',seccion:SECCION_DE_REGLA[fila.kind],icono:ICONO_DE_REGLA[fila.kind],titulo:texto.title,
  detalle:<>{antes&&<span className="block">{antes}</span>}{texto.why}<span className="block font-bold text-[#007eae]">{texto.action}</span></>,dato:ver,sugerencia:fila,atributos:{'data-pro-suggestion':fila.kind},
  abrir:()=>sugerencias.abrir(fila),cerrar:()=>sugerencias.cerrar(fila),nombreDeCerrar:t('Quitar sugerencia: ','Remove suggestion: ')+texto.title};};
 // A suggestion about something already in the list takes that row, with its place in the order: never the same thing twice.
 const usadas=new Set<Suggestion>(),vencidas=sugerencias.filas.filter(fila=>fila.kind==='invoice_overdue');
 const renglones:Renglon[]=[
  ...(datos.citas?.filas??[]).map((cita):Renglon=>({key:'cita:'+cita.id,tipo:'cita',seccion:'citas',icono:CalendarDays,titulo:cita.service,detalle:cita.client,dato:hora(cita.start),abrir:()=>navigatePro('pro_agenda',{dia:hoy,cita:cita.id,volverDia:currentProPath()})})),
  ...(datos.seguimientos?.filas??[]).map((fila):Renglon=>({key:'seguimiento:'+fila.kind+fila.id,tipo:'seguimiento',seccion:'seguimientos',modulo:MODULO_DE.seguimientos,icono:UsersRound,titulo:fila.title,
   detalle:<>{fila.clientName}{fila.note&&<span className="block whitespace-pre-wrap">{fila.note}</span>}</>,
   dato:<span className={fila.dueDate<hoy?'text-[#a34919]':undefined}>{fila.dueDate<hoy?t('Atrasado','Overdue'):t('Hoy','Today')}</span>,atributos:{'data-lead-followup':fila.kind+':'+fila.id},
   abrir:()=>fila.kind==='manual'?navigatePro('pro_leads',{solicitudManual:fila.id}):navigatePro('pro_agenda',{citaSolicitud:fila.id})})),
  ...(datos.solicitudes?.filas??[]).map((fila):Renglon=>({key:'solicitud:'+fila.id,tipo:'solicitud',seccion:'solicitudes',modulo:MODULO_DE.solicitudes,icono:Inbox,titulo:fila.service,detalle:fila.clientName+' · '+t('sin responder','no answer yet'),dato:ver,abrir:()=>navigatePro('pro_agenda',{citaSolicitud:fila.id})})),
  ...(datos.cotizaciones?.filas??[]).map((fila):Renglon=>{
   const nombre=(fila.title||t('Cotización','Quote'))+' · '+dinero(fila.totalCents,fila.currency);
   const sugerida=sugerencias.filas.find(s=>s.kind==='quote_waiting'&&s.id===fila.id);
   if(sugerida){usadas.add(sugerida);return {...deSugerencia(sugerida,nombre),modulo:MODULO_DE.cotizaciones};}
   const dias=Math.max(0,Math.floor((Date.parse(hoy+'T12:00:00Z')-Date.parse(diaCR(fila.at)+'T12:00:00Z'))/86400000));
   return {key:'cotizacion:'+fila.key,tipo:'cotizacion',seccion:'cotizaciones',modulo:MODULO_DE.cotizaciones,icono:FileText,titulo:nombre,detalle:fila.client+' · '+(dias?suggestionDays(dias,en)+t(' sin respuesta',' without an answer'):t('sin respuesta','no answer yet')),dato:ver,
    abrir:()=>fila.kind==='private_estimate'?navigatePro('pro_estimates',{estimacionPrivada:fila.id}):navigatePro('pro_estimates')};}),
  ...vencidas.map(fila=>{usadas.add(fila);return {...deSugerencia(fila),modulo:MODULO_DE.cobros};}),
  ...(datos.cobros?.filas??[])
   // The one overdue invoice of this customer is already the row above.
   .filter(fila=>!(fila.openInvoices===1&&vencidas.some(s=>s.name===fila.clientName)))
   .map((fila):Renglon=>({key:'cobro:'+fila.clientId,tipo:'cobro',seccion:'cobros',modulo:MODULO_DE.cobros,icono:ReceiptText,titulo:(fila.clientName||t('Cliente','Customer'))+' · '+dinero(fila.openCents),
    detalle:proCount(fila.openInvoices,en,['cobro con saldo','cobros con saldo'],['invoice with a balance','invoices with a balance']),dato:ver,abrir:()=>navigatePro('pro_billing')})),
  ...(datos.ordenes?.filas??[]).map((orden):Renglon=>({key:'orden:'+orden.workId,tipo:'orden',seccion:'ordenes',icono:Wrench,titulo:orden.service,detalle:orden.client+' · '+orden.status+(orden.balanceCents?' · '+t('Saldo ','Balance ')+dinero(orden.balanceCents):''),dato:ver,atributos:{'data-open-order':orden.workId},abrir:()=>navigatePro('pro_agenda',{cita:orden.workId})})),
 ];
 renglones.push(...sugerencias.filas.filter(fila=>!usadas.has(fila)).map(fila=>deSugerencia(fila)));
 const visibles=todo?renglones:renglones.slice(0,FILAS_DE_HOY);
 // Only a suggestion that is on screen counts as shown.
 const enPantalla=listo&&enInicio?visibles.flatMap(renglon=>renglon.sugerencia?[renglon.sugerencia]:[]):[];
 const clave=enPantalla.map(suggestionId).join('|');
 const {mostradas}=sugerencias;
 const vistas=useRef(enPantalla);useEffect(()=>{vistas.current=enPantalla;});
 useEffect(()=>{if(!clave)return;const aviso=setTimeout(()=>mostradas(vistas.current),0);return()=>clearTimeout(aviso);},[clave,mostradas]);

 const cuenta:Record<SeccionDelInicio,number|undefined>={leads:datos.solicitudes?.cuantos,quotes:datos.cotizaciones?.cuantos,agenda:datos.citas?.cuantos,projects:datos.ordenes?.cuantos,customers:datos.seguimientos?.cuantos,billing:datos.cobros?.cuantos};
 const ERRORES:Record<keyof Fuentes,string>={citas:t('No se pudieron cargar las citas de hoy.','Could not load today\'s appointments.'),seguimientos:t('No se pudieron cargar los contactos pendientes.','Could not load follow-ups.'),
  solicitudes:t('No se pudieron cargar las solicitudes.','Could not load the requests.'),cotizaciones:t('No se pudieron cargar las cotizaciones.','Could not load the quotes.'),cobros:t('No se pudieron cargar los cobros pendientes.','Could not load the pending invoices.'),ordenes:t('No se pudieron cargar las órdenes.','Could not load the orders.')};
 const fallos=FUENTES.filter(fuente=>datos[fuente]?.fallo);
 const vacio=completo&&!fallos.length&&!renglones.length;
 return <>
  {pasos}
  <TilesDelNegocio sencillo={sencillo} pendientes={cuenta as Pendientes}/>
  <section data-pro-hoy={listo?'listo':'cargando'} aria-labelledby="pro-hoy-titulo" className="-mx-4 border-t-[10px] border-[#f2f3f5] px-5 pt-4 sm:-mx-6 sm:px-6 lg:mx-0 lg:max-w-3xl lg:border-t-0 lg:px-0">
   <h2 id="pro-hoy-titulo" className="text-xl font-extrabold text-[#162543]">{t('Para hoy','For today')}</h2>
   {!listo?<EsqueletoDeHoy/>:<>
    {fallos.map(fuente=><div key={fuente} role="alert" data-pro-hoy-fallo={fuente} className="flex flex-wrap items-center gap-3 border-b border-[#eceef1] py-3"><p className="min-w-0 flex-1 text-sm">{ERRORES[fuente]}</p><Button type="button" variant="secondary" onClick={()=>cargar([fuente])}>{t('Reintentar','Retry')}</Button></div>)}
    {vacio?<div data-pro-hoy-vacio><PanelEmptyState icon={CalendarCheck} title={t('Hoy no tiene pendientes','You have nothing pending today')} description={t('Aquí verá sus citas, seguimientos, cotizaciones sin respuesta y cobros pendientes.','Your appointments, follow-ups, unanswered quotes and pending invoices will appear here.')}/></div>
     :<ul>{visibles.map(renglon=><Fila key={renglon.key} renglon={renglon}/>)}</ul>}
    {!todo&&renglones.length>FILAS_DE_HOY&&<button type="button" data-ver-todas="" onClick={()=>setTodo(true)} className="ccr-toque flex min-h-12 w-full items-center justify-between gap-3 text-left text-sm font-bold text-[#007eae]"><span>{t('Ver todo','View all')}</span><ChevronRight aria-hidden className="h-4 w-4 shrink-0 text-[#9aa8ba]"/></button>}
    {!completo&&<EsqueletoDeHoy filas={1}/>}
   </>}
  </section>
 </>;
}
