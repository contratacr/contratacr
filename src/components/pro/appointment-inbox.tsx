'use client';
import {useCallback,useEffect,useRef,useState} from 'react';
import {useLocale} from 'next-intl';
import {CalendarDays} from 'lucide-react';
import {ProRecordCard} from './record-card';
import {BarraDeLista} from '@/components/ui/barra-de-lista';
import {PistaDeCarril} from '@/components/ui/pista-de-carril';
import {StatusFilterTabs} from '@/components/dashboard/status-filter-tabs';
import {Button} from '@/components/ui/button';
import {replaceProParams,pushProParams,closeProStep} from '@/lib/pro/navigation';
import {useProSearchParams} from './use-pro-search-params';
import {AppointmentRequestDetail} from './appointment-requests-workspace';
import {appointmentDate} from './appointment-copy';
import {PanelEmptyState,PanelListSkeleton} from '@/components/ui/content-loading';
type Row={id:string;source:'request'|'manual';client:string;service:string;start:string|null;status:string;detail_status:string};
type Page={items:Row[];nextCursor:string|null};
export function AppointmentInbox({ready}:{ready:boolean}){
 const en=useLocale()==='en',locale=en?'en':'es',tr=(es:string,english:string)=>en?english:es,params=useProSearchParams();
 const labels:Record<string,string>={pending:tr('Pendientes','Pending'),confirmed:tr('Confirmadas','Confirmed'),completed:tr('Finalizadas','Completed'),cancelled:tr('Canceladas','Cancelled'),all:tr('Todas','All')};
 // The state of ONE appointment on its row; the filter above names the group.
 const one:Record<string,string>={pending:tr('Pendiente','Pending'),confirmed:tr('Confirmada','Confirmed'),completed:tr('Finalizada','Completed'),cancelled:tr('Cancelada','Cancelled')};
 const legacy=params.get('estadoCitaSolicitud'),raw=params.get('estadoCitas')||(legacy==='requested'||legacy==='proposed'?'pending':legacy==='declined'?'cancelled':legacy),status=raw&&labels[raw]?raw:'pending';
 const [page,setPage]=useState<(Page&{status:string})|null>(null),[loading,setLoading]=useState(true),[error,setError]=useState(false),sequence=useRef(0),lock=useRef(false);
 const load=useCallback(async(after='')=>{if(after&&lock.current)return;const seq=++sequence.current;lock.current=true;setLoading(true);setError(false);try{
 const response=await fetch('/api/pro/appointment-list?'+new URLSearchParams({status,...(after?{after}:{})}),{cache:'no-store'}),body:Page=await response.json();if(!response.ok||!Array.isArray(body.items))throw Error();
 if(seq===sequence.current)setPage(old=>({...body,status,items:after&&old?.status===status?[...old.items,...body.items.filter(row=>!old.items.some(v=>v.id===row.id&&v.source===row.source))]:body.items}));
 }catch{if(seq===sequence.current)setError(true);}finally{if(seq===sequence.current){setLoading(false);lock.current=false;}}},[status]);
 const invalidate=useCallback(()=>{sequence.current++;lock.current=false;},[]);
 useEffect(()=>{if(!ready)return;const timer=setTimeout(()=>void load(),0);return()=>{clearTimeout(timer);invalidate();};},[ready,load,invalidate]);
 useEffect(()=>{const refresh=()=>void load();window.addEventListener('contratacr:appointments-changed',refresh);return()=>window.removeEventListener('contratacr:appointments-changed',refresh);},[load]);
 const id=params.get('citaSolicitud'),current=page?.status===status?page:null;
 return <section data-appointment-inbox className="space-y-4">
 {/* The list bar of the visual contract: ONE main action and the stage filter (five stages on a rail, as Mi panel). */}
 <BarraDeLista accion={{etiqueta:tr('Nueva cita','New appointment'),onClick:()=>pushProParams({nueva:'1',cita:null,citaSolicitud:null}),disabled:!ready}}
  filtro={<div role="group" aria-label={tr('Mostrar citas','Show appointments')} data-appointment-filter={status}><PistaDeCarril><StatusFilterTabs tabs={Object.keys(labels).map(id=>({id}))} value={status} onChange={value=>replaceProParams({estadoCitas:value,estadoCitaSolicitud:null})} labelFor={id=>labels[id]??id} limpiable={false}/></PistaDeCarril></div>}/>
 {error&&<div role="alert" className="space-y-2 rounded-2xl border border-[#d7e1ea] p-4"><p className="whitespace-normal break-words text-sm text-red-700">{tr('No se pudieron cargar las citas. Revise su conexión e intente de nuevo.','Could not load appointments. Check your connection and try again.')}</p><Button variant="secondary" onClick={()=>void load()}>{tr('Reintentar','Retry')}</Button></div>}
 {!current&&!error?<PanelListSkeleton compacto rows={3} />:current&&<><div className="space-y-2">{current.items.map(row=><ProRecordCard key={row.source+row.id} icon={CalendarDays} title={row.service} subtitle={row.client}
 meta={<>{appointmentDate(row.start,locale)||tr('Horario por acordar','Time to be agreed')} · {row.detail_status==='proposed'?tr('Horario propuesto','Time proposed'):one[row.status]??labels[row.status]}<span className="mt-1 block">{row.source==='manual'?tr('Agregada por usted','Added by you'):tr('Solicitud del cliente','Customer request')}</span></>}
 disabled={loading||error} onOpen={()=>pushProParams(row.source==='request'?{citaSolicitud:row.id,cita:null}:{cita:row.id,citaSolicitud:null})} openLabel={tr('Ver cita','View appointment')}
 />)}</div>{!current.items.length&&!error&&<PanelEmptyState icon={CalendarDays} title={tr('No hay citas en esta vista','No appointments in this view')} description={tr('Cuando un cliente solicite una cita, o usted agregue una con "Nueva cita", aparecerá aquí.','When a customer requests an appointment, or you add one with "New appointment", it will appear here.')}/>}{current.nextCursor&&<Button variant="secondary" disabled={loading||error} onClick={()=>void load(current.nextCursor!)}>{tr('Ver más','Show more')}</Button>}</>}
 {id&&<AppointmentRequestDetail key={id} id={id} side="provider" onChanged={()=>void load()} onClose={()=>closeProStep('citaSolicitud')}/>}
 </section>;
}
