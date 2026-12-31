"use client";
import {useCallback,useEffect,useMemo,useState,type ReactNode} from 'react';
import {useLocale} from 'next-intl';
import {CalendarCheck,CalendarDays,FileSignature,ReceiptText} from 'lucide-react';
import {Button} from '@/components/ui/button';
import {PanelEmptyState} from '@/components/ui/content-loading';
import {FilaDeRegistro} from '@/components/ui/fila-de-registro';
import {navigatePro} from '@/lib/pro/navigation';
import {proCount} from '@/lib/pro/plural';
import {proMoney} from '@/lib/pro/money';
import {financeReportSchema,type FinanceReport} from '@/lib/pro/round11';
import {businessSchema,type Business} from '@/lib/pro/business';
import {privateEstimateSalesPageSchema} from '@/lib/pro/private-estimates';
import {crTodayISO} from '@/lib/time-cr';
import {LeadFollowupSummary} from './lead-followup-summary';
import {OpenOrdersCard} from './field-flow';
import {FilaVerTodas} from './fila-ver-todas';
import {EsqueletoDeHoy} from './esqueleto-de-seccion';

/** What a part of the home has to show: `null` while it does not know. */
export type EstadoDeHoy='algo'|'nada'|null;
export type AvisaEstado=(estado:EstadoDeHoy)=>void;
const PARTES=['dia','citas','solicitudes','cotizaciones','seguimientos','cobros','ordenes','sugerencias'] as const;
const DE_HOY=PARTES.slice(0,-1);

/**
 * The home of «Mi negocio» (owner 2026-12-29): what there is to do today, never the list of sections (that is the menu). In the order to
 * attend it (2026-12-30): today, the next appointments, what waits for an answer, the money and the open orders. Its parts ask at the
 * same time and appear together, so none pushes the others; with nothing pending it says so.
 */
export function HoyEnMiNegocio({dia,solicitudes,despues}:{dia:(avisar:AvisaEstado)=>ReactNode;/** Appointment requests without an answer. */solicitudes:(avisar:AvisaEstado)=>ReactNode;/** After today's things, together with them. */despues:(avisar:AvisaEstado)=>ReactNode}){
 const en=useLocale()==='en',[estados,setEstados]=useState<Partial<Record<typeof PARTES[number],EstadoDeHoy>>>({}),[esperado,setEsperado]=useState(false);
 const avisos=useMemo(()=>Object.fromEntries(PARTES.map(parte=>[parte,(estado:EstadoDeHoy)=>setEstados(antes=>antes[parte]===estado||estado===null&&antes[parte]?antes:{...antes,[parte]:estado})])) as Record<typeof PARTES[number],AvisaEstado>,[]);
 // A slow part does not keep the others waiting: they show, and the skeleton stays below them until it answers.
 useEffect(()=>{const espera=setTimeout(()=>setEsperado(true),6000);return()=>clearTimeout(espera);},[]);
 const completo=PARTES.every(parte=>!!estados[parte]),listo=completo||esperado,vacio=listo&&DE_HOY.every(parte=>!!estados[parte])&&DE_HOY.every(parte=>estados[parte]==='nada');
 return <><div data-pro-hoy={listo?'listo':'cargando'}>
  {!listo&&<EsqueletoDeHoy/>}
  <div hidden={!listo||vacio} className={listo&&!vacio?'flex flex-col gap-6':undefined}>{dia(avisos.dia)}<ProximasCitas onEstado={avisos.citas}/>{solicitudes(avisos.solicitudes)}<CotizacionesSinRespuesta onEstado={avisos.cotizaciones}/><LeadFollowupSummary onEstado={avisos.seguimientos}/><CobrosPendientes onEstado={avisos.cobros}/><OpenOrdersCard onEstado={avisos.ordenes}/></div>
  {vacio&&<div data-pro-hoy-vacio><PanelEmptyState icon={CalendarCheck} title={en?'You have nothing pending today':'Hoy no tiene pendientes'} description={en?'Your appointments, follow-ups, unanswered quotes and pending invoices will appear here.':'Aquí verá sus citas, seguimientos, cotizaciones sin respuesta y cobros pendientes.'}/></div>}
 </div>
 {/* Mounted from the start, so it asks at the same time. */}
 <div hidden={!listo} className="empty:hidden">{despues(avisos.sugerencias)}</div>
 {listo&&!completo&&<EsqueletoDeHoy filas={1}/>}</>;
}

/** One part of the home: it asks once, says whether it has something, and draws nothing when it has nothing. A role that may not see it
 * gets nothing (the server refuses it). */
function useParte<T>(url:string,leer:(cuerpo:unknown)=>T[],onEstado:AvisaEstado){
 const [filas,setFilas]=useState<T[]|null>(null),[fallo,setFallo]=useState(false);
 const cargar=useCallback(async()=>{setFallo(false);
  try{const respuesta=await fetch(url,{cache:'no-store'});if(respuesta.status===403||respuesta.status===404){setFilas([]);onEstado('nada');return;}if(!respuesta.ok)throw Error();
   const nuevas=leer(await respuesta.json());setFilas(nuevas);onEstado(nuevas.length?'algo':'nada');}
  catch{setFallo(true);onEstado('algo');}},[url,leer,onEstado]);
 useEffect(()=>{const inicio=setTimeout(()=>void cargar(),0);return()=>clearTimeout(inicio);},[cargar]);
 return {filas,fallo,cargar};
}
function Parte({nombre,titulo,error,fallo,reintentar,ver,onVer,children}:{nombre:`data-${string}`;titulo:string;error:string;fallo:boolean;reintentar:()=>void;ver:string;onVer:()=>void;children:ReactNode}){
 const en=useLocale()==='en';
 return <section {...{[nombre]:''}} className="space-y-3">
  <h2 className="text-[17px] font-extrabold text-[#162543]">{titulo}</h2>
  {fallo?<div role="alert" className="space-y-2"><p className="text-sm">{error}</p><Button type="button" variant="secondary" onClick={reintentar}>{en?'Retry':'Reintentar'}</Button></div>:<><div className="space-y-2">{children}</div><FilaVerTodas onClick={onVer}>{ver}</FilaVerTodas></>}
 </section>;
}
const diaCR=(valor:string)=>new Intl.DateTimeFormat('en-CA',{timeZone:'America/Costa_Rica'}).format(new Date(valor));
/** Appointments after today (today's are in the part above). */
const leerCitas=(cuerpo:unknown):Business['work']=>businessSchema.shape.work.parse((cuerpo as {work:unknown}).work).filter(cita=>!cita.cancelled&&cita.stage!=='completed'&&diaCR(cita.start)>crTodayISO());
function ProximasCitas({onEstado}:{onEstado:AvisaEstado}){
 const en=useLocale()==='en',hoy=crTodayISO();
 const {filas,fallo,cargar}=useParte('/api/pro/agenda?'+new URLSearchParams({day:hoy,month:hoy.slice(0,7),mode:'upcoming'}),leerCitas,onEstado);
 if(!fallo&&!filas?.length)return null;
 const cuando=(valor:string)=>new Intl.DateTimeFormat(en?'en':'es-CR',{timeZone:'America/Costa_Rica',weekday:'short',day:'numeric',month:'short',hour:'numeric',minute:'2-digit'}).format(new Date(valor));
 return <Parte nombre="data-pro-proximas-citas" titulo={en?'Upcoming appointments':'Próximas citas'} error={en?'Could not load the upcoming appointments.':'No se pudieron cargar las próximas citas.'} fallo={fallo} reintentar={()=>void cargar()} ver={en?'View appointments':'Ver las citas'} onVer={()=>navigatePro('pro_agenda')}>
  {filas?.slice(0,3).map(cita=><FilaDeRegistro key={cita.id} icono={CalendarDays} titulo={cita.service} detalle={<>{cita.client} · {cuando(cita.start)}</>} onClick={()=>navigatePro('pro_agenda',{cita:cita.id})}/>)}
 </Parte>;
}
const leerCotizaciones=(cuerpo:unknown)=>privateEstimateSalesPageSchema.parse(cuerpo).items.filter(fila=>fila.status==='sent');
/** Quotes that were sent and have no answer yet: the same list as «Cotizaciones» of this panel. */
function CotizacionesSinRespuesta({onEstado}:{onEstado:AvisaEstado}){
 const en=useLocale()==='en';
 const {filas,fallo,cargar}=useParte('/api/pro/private-estimates?view=sales&status=sent',leerCotizaciones,onEstado);
 if(!fallo&&!filas?.length)return null;
 const ver=()=>navigatePro('pro_estimates');
 return <Parte nombre="data-pro-cotizaciones-sin-respuesta" titulo={en?'Quotes without an answer':'Cotizaciones sin respuesta'} error={en?'Could not load the quotes.':'No se pudieron cargar las cotizaciones.'} fallo={fallo} reintentar={()=>void cargar()} ver={en?'View quotes':'Ver las cotizaciones'} onVer={ver}>
  {filas?.slice(0,3).map(fila=><FilaDeRegistro key={fila.key} icono={FileSignature} titulo={fila.title||(en?'Quote':'Cotización')} detalle={fila.client} dato={fila.currency==='CRC'?proMoney(fila.totalCents/100,en):new Intl.NumberFormat(en?'en-US':'es-CR',{style:'currency',currency:fila.currency}).format(fila.totalCents/100)} onClick={()=>fila.kind==='private_estimate'?navigatePro('pro_estimates',{estimacionPrivada:fila.id}):ver()}/>)}
 </Parte>;
}

/** Customers with an open balance, the oldest first. A member whose role does not see the money of the business gets nothing (the server refuses it). */
function CobrosPendientes({onEstado}:{onEstado:AvisaEstado}){
 const en=useLocale()==='en',t=(es:string,english:string)=>en?english:es;
 const [clientes,setClientes]=useState<FinanceReport['customers']|null>(null),[fallo,setFallo]=useState(false);
 const cargar=useCallback(async()=>{setFallo(false);
  try{const respuesta=await fetch('/api/pro/finance-reports',{cache:'no-store'});if(respuesta.status===403||respuesta.status===404){setClientes([]);onEstado('nada');return;}if(!respuesta.ok)throw Error();
   const filas=financeReportSchema.parse(await respuesta.json()).customers.filter(fila=>fila.openCents>0).sort((a,b)=>(b.oldestDays??0)-(a.oldestDays??0));setClientes(filas);onEstado(filas.length?'algo':'nada');}
  catch{setFallo(true);onEstado('algo');}},[onEstado]);
 useEffect(()=>{const inicio=setTimeout(()=>void cargar(),0);return()=>clearTimeout(inicio);},[cargar]);
 if(!fallo&&!clientes?.length)return null;
 const total=(clientes??[]).reduce((suma,fila)=>suma+fila.openCents,0);
 return <section data-pro-cobros-pendientes className="space-y-3">
  <h2 className="text-[17px] font-extrabold text-[#162543]">{t('Cobros pendientes','Pending invoices')}</h2>
  {fallo?<div role="alert" className="space-y-2"><p className="text-sm">{t('No se pudieron cargar los cobros pendientes.','Could not load the pending invoices.')}</p><Button type="button" variant="secondary" onClick={()=>void cargar()}>{t('Reintentar','Retry')}</Button></div>:<>
   <p className="text-sm text-[#52627a]">{t('Total por cobrar: ','Total to collect: ')}<strong className="font-semibold tabular-nums text-[#162543]">{proMoney(total/100,en)}</strong></p>
   <div className="space-y-2">{clientes!.slice(0,3).map(fila=><FilaDeRegistro key={fila.clientId} icono={ReceiptText} titulo={fila.clientName||t('Cliente','Customer')} detalle={proCount(fila.openInvoices,en,['cobro con saldo','cobros con saldo'],['invoice with a balance','invoices with a balance'])} dato={proMoney(fila.openCents/100,en)} onClick={()=>navigatePro('pro_billing')}/>)}</div>
   <FilaVerTodas onClick={()=>navigatePro('pro_billing')}>{t('Ver los cobros','View invoices')}</FilaVerTodas></>}
 </section>;
}
