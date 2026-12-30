"use client";
import {useCallback,useEffect,useMemo,useState,type ReactNode} from 'react';
import {useLocale} from 'next-intl';
import {CalendarCheck,ReceiptText} from 'lucide-react';
import {Button} from '@/components/ui/button';
import {PanelEmptyState} from '@/components/ui/content-loading';
import {FilaDeRegistro} from '@/components/ui/fila-de-registro';
import {navigatePro} from '@/lib/pro/navigation';
import {proCount} from '@/lib/pro/plural';
import {proMoney} from '@/lib/pro/money';
import {financeReportSchema,type FinanceReport} from '@/lib/pro/round11';
import {LeadFollowupSummary} from './lead-followup-summary';
import {OpenOrdersCard} from './field-flow';
import {EsqueletoDeHoy} from './esqueleto-de-seccion';

/** What a part of the home has to show: `null` while it does not know. */
export type EstadoDeHoy='algo'|'nada'|null;
export type AvisaEstado=(estado:EstadoDeHoy)=>void;
const PARTES=['dia','seguimientos','cobros','ordenes','sugerencias'] as const;
const DE_HOY=PARTES.slice(0,4);

/**
 * The home of «Mi negocio» (owner 2026-12-29): what there is to do today, never the list of sections (that is the menu). Its parts ask at the
 * same time and appear together, so none pushes the others; with nothing pending it says so.
 */
export function HoyEnMiNegocio({dia,despues}:{dia:(avisar:AvisaEstado)=>ReactNode;/** After today's things, together with them. */despues:(avisar:AvisaEstado)=>ReactNode}){
 const en=useLocale()==='en',[estados,setEstados]=useState<Partial<Record<typeof PARTES[number],EstadoDeHoy>>>({}),[esperado,setEsperado]=useState(false);
 const avisos=useMemo(()=>Object.fromEntries(PARTES.map(parte=>[parte,(estado:EstadoDeHoy)=>setEstados(antes=>antes[parte]===estado||estado===null&&antes[parte]?antes:{...antes,[parte]:estado})])) as Record<typeof PARTES[number],AvisaEstado>,[]);
 // A slow part does not keep the others waiting: they show, and the skeleton stays below them until it answers.
 useEffect(()=>{const espera=setTimeout(()=>setEsperado(true),6000);return()=>clearTimeout(espera);},[]);
 const completo=PARTES.every(parte=>!!estados[parte]),listo=completo||esperado,vacio=listo&&DE_HOY.every(parte=>!!estados[parte])&&DE_HOY.every(parte=>estados[parte]==='nada');
 return <><div data-pro-hoy={listo?'listo':'cargando'}>
  {!listo&&<EsqueletoDeHoy/>}
  <div hidden={!listo||vacio} className={listo&&!vacio?'flex flex-col gap-6':undefined}>{dia(avisos.dia)}<LeadFollowupSummary onEstado={avisos.seguimientos}/><CobrosPendientes onEstado={avisos.cobros}/><OpenOrdersCard onEstado={avisos.ordenes}/></div>
  {vacio&&<div data-pro-hoy-vacio><PanelEmptyState icon={CalendarCheck} title={en?'You have nothing pending today':'Hoy no tiene pendientes'} description={en?'Your appointments, overdue follow-ups and pending invoices will appear here.':'Aquí verá sus citas, los seguimientos atrasados y los cobros pendientes.'}/></div>}
 </div>
 {/* Mounted from the start, so it asks at the same time. */}
 <div hidden={!listo} className="empty:hidden">{despues(avisos.sugerencias)}</div>
 {listo&&!completo&&<EsqueletoDeHoy filas={1}/>}</>;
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
   <Button type="button" variant="secondary" onClick={()=>navigatePro('pro_billing')}>{t('Ver los cobros','View invoices')}</Button></>}
 </section>;
}
