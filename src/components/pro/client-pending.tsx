'use client';
import {WorkPhaseText} from './work-header';
import {useCallback,useEffect,useRef,useState} from 'react';
import {useLocale} from 'next-intl';
import {Button} from '@/components/ui/button';
import {FilaPlegable} from '@/components/ui/fila-plegable';
import type {ClientPendingPage,ClientPendingRow} from '@/lib/pro/client-pending';
import {CalendarDays,FileText,Inbox} from 'lucide-react';
import {ProRecordCard} from './record-card';
import {PanelListSkeleton} from '@/components/ui/content-loading';

export function ClientPending({clientId,onWork,onQuote,onRequest}:{clientId:string;onWork:(id:string)=>void;onQuote:(id:string,legacy:boolean)=>void;onRequest:(id:string)=>void}){
 const en=useLocale()==='en';
 const [data,setData]=useState<ClientPendingPage|null>(null),[loading,setLoading]=useState(true),[error,setError]=useState(false),[changed,setChanged]=useState(false);
 const sequence=useRef(0),busy=useRef(false),fingerprint=useRef('');
 const load=useCallback(async(after='')=>{
  if(after&&busy.current)return;
  const request=++sequence.current;busy.current=true;setLoading(true);setError(false);
  try{
   const response=await fetch('/api/pro/client-pending?'+new URLSearchParams({clientId,after}),{cache:'no-store'}),body:ClientPendingPage=await response.json();
   if(!response.ok)throw Error();if(request!==sequence.current)return;
   if(after&&fingerprint.current!==body.fingerprint){setChanged(true);return;}
   fingerprint.current=body.fingerprint;setChanged(false);
   setData(old=>({...body,items:after&&old?[...old.items,...body.items.filter(row=>!old.items.some(item=>item.key===row.key))]:body.items}));
  }catch{if(request===sequence.current)setError(true);}
  finally{if(request===sequence.current){busy.current=false;setLoading(false);}}
 },[clientId]);
 const invalidate=useCallback(()=>{sequence.current++;busy.current=false;},[]);
 useEffect(()=>{const timer=setTimeout(()=>void load(),0);return()=>{clearTimeout(timer);invalidate();};},[load,invalidate]);
 const labels:Record<ClientPendingRow['reason'],string>=en?{plan:'Projects to arrange',request:'Requests to review',confirmation:'Awaiting customer confirmation',expired:'Expired quotes',review:'Appointments to review',upcoming:'Upcoming appointments',prepare:'Quotes to prepare',response:'Awaiting a reply',schedule:'Accepted without an appointment'}:{plan:'Proyectos por coordinar',request:'Solicitudes por revisar',confirmation:'Esperando confirmación del cliente',expired:'Cotizaciones vencidas',review:'Citas por revisar',upcoming:'Próximas citas',prepare:'Cotizaciones por preparar',response:'Esperando respuesta',schedule:'Aceptadas sin cita'};
 const actions:Record<ClientPendingRow['reason'],string>=en?{plan:'Open project',request:'Review request',confirmation:'View proposed time',expired:'Review expired quote',review:'Review appointment',upcoming:'View appointment',prepare:'Continue quote',response:'View quote',schedule:'Review and schedule'}:{plan:'Abrir proyecto',request:'Revisar solicitud',confirmation:'Ver horario propuesto',expired:'Revisar cotización vencida',review:'Revisar cita',upcoming:'Ver cita',prepare:'Continuar cotización',response:'Ver cotización',schedule:'Revisar y agendar'};
 const total=data?Object.values(data.summary).reduce((sum,value)=>sum+value,0):0;
 return <section aria-label={en?'Client pending tasks':'Pendientes del cliente'} className="space-y-3" data-client-pending="">
  <div className="flex items-center justify-between gap-2"><h3 className="min-w-0 text-[17px] font-extrabold text-[#162543]">{en?'What’s next':'Qué sigue con este cliente'}</h3><Button variant="ghost" size="sm" className="shrink-0" disabled={loading} onClick={()=>void load()}>{en?'Refresh pending tasks':'Actualizar pendientes'}</Button></div>
  {data&&data.summary.review>0&&<p className="text-xs text-[#68778d]">{en?'Review appointments that have ended before marking them complete.':'Revise las citas cuya hora ya pasó antes de finalizarlas.'}</p>}
  {data&&total>0&&<FilaPlegable montada titulo={en?'View task summary':'Ver resumen de pendientes'}><ul className="flex flex-wrap gap-2 text-xs text-[#52627a]" aria-label={en?'Pending task totals':'Resumen de pendientes'}>{(Object.keys(labels) as ClientPendingRow['reason'][]).filter(key=>data.summary[key]>0).map(key=><li key={key} className="rounded-lg bg-[#f3f8fb] px-3 py-2">{labels[key]}: <strong>{data.summary[key]}</strong></li>)}</ul></FilaPlegable>}
  {loading&&!data&&<PanelListSkeleton compacto rows={3} />}
  {data&&!total&&!error&&<p className="rounded-2xl border border-[#e5e7eb] bg-white p-4 text-sm text-[#52627a]">{en?'No pending requests, projects or quotes.':'No hay solicitudes, trabajos ni cotizaciones pendientes.'}</p>}
  {data?.items.map(row=><ProRecordCard key={row.key} icon={row.kind==='quote'?FileText:row.kind==='request'?Inbox:CalendarDays} title={row.title||(en?'Quote':'Cotización')} subtitle={<>{labels[row.reason]}{row.kind==='work'&&<WorkPhaseText workId={row.id} fallback="" prefix=" · "/>}</>} meta={row.at&&Number.isFinite(Date.parse(row.at))?<>{row.kind==='quote'?(en?'Created: ':'Creada: '):''}{new Date(row.at).toLocaleString(en?'en-US':'es-CR',{timeZone:'America/Costa_Rica',dateStyle:'medium',...(row.kind!=='quote'?{timeStyle:'short' as const}:{})})}</>:undefined} openLabel={actions[row.reason]} disabled={loading||changed||error} onOpen={()=>row.kind==='request'?onRequest(row.id):row.kind==='work'?onWork(row.id):onQuote(row.id,row.legacy)}/>)}
  {error&&<p role="alert" className="text-sm text-red-700">{en?'Could not load pending tasks. Refresh to try again.':'No se pudieron cargar los pendientes. Actualice para reintentar.'}</p>}
  {changed&&<p role="status" className="text-sm text-[#52627a]">{en?'Pending tasks changed. Refresh before continuing.':'Los pendientes cambiaron. Actualice antes de continuar.'}</p>}
  {data?.nextCursor&&!error&&!changed&&<Button variant="secondary" disabled={loading} onClick={()=>void load(data.nextCursor!)}>{en?'Show more pending tasks':'Ver más pendientes'}</Button>}
 </section>;
}
