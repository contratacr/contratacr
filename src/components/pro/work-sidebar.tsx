'use client';
import {useEffect,useState} from 'react';
import {useLocale} from 'next-intl';
import {Button} from '@/components/ui/button';
import {workSidebarSchema,type WorkSidebar as Data} from '@/lib/pro/round8';
import {useWorkFacts} from './use-work-facts';
import {CalendarDays,Flag,MapPin,Tags,Users} from 'lucide-react';
import {FilaDeRegistro} from '@/components/ui/fila-de-registro';
import {PanelListSkeleton} from '@/components/ui/content-loading';

/**
 * Data of the project as rows, inside «Resumen» (it was a right column until 2026-12-29): status, location, customer and
 * collaborators, upcoming meetings and tags. Read only; each row opens the section that edits it. The timer and the custom
 * status are in the «…» of the project.
 */
const stageEs:Record<string,string>={pending:'Pendiente',confirmed:'Confirmado',in_progress:'En curso',completed:'Finalizado',cancelled:'Cancelado'};
const stageEn:Record<string,string>={pending:'Pending',confirmed:'Confirmed',in_progress:'In progress',completed:'Completed',cancelled:'Cancelled'};
const phaseEs:Record<string,string>={cancelled:'Cancelado',completed:'Finalizado',in_progress:'En curso',scheduled:'Agendado',contracted:'Contrato aceptado',estimate_accepted:'Cotización aceptada',contract_sent:'Contrato enviado',quoting:'En cotización',new:'Nuevo'};
const phaseEn:Record<string,string>={cancelled:'Cancelled',completed:'Completed',in_progress:'In progress',scheduled:'Scheduled',contracted:'Contract accepted',estimate_accepted:'Quote accepted',contract_sent:'Contract sent',quoting:'Quoting',new:'New'};
const roleEs:Record<string,string>={viewer:'Solo lectura',contributor:'Colaborador',subcontractor:'Subcontratista'};
const roleEn:Record<string,string>={viewer:'Read only',contributor:'Collaborator',subcontractor:'Subcontractor'};
export function WorkSidebar({workId,disabled,onOpen}:{workId:string;disabled?:boolean;onOpen:(view:'details'|'schedule'|'client'|'subs')=>void}){
 const en=useLocale()==='en',t=(es:string,english:string)=>en?english:es;
 const [data,setData]=useState<Data|null>(null),[failed,setFailed]=useState(false),[attempt,setAttempt]=useState(0),facts=useWorkFacts(workId,String(attempt)).facts,plan=facts&&{workId,start:facts.planStart??null,end:facts.planEnd??null};
 // Fix 14: a job without its own dates still shows the planned period of its schedule (same reader as the header), not «Sin fechas».
 useEffect(()=>{let alive=true;const load=()=>fetch('/api/pro/work-sidebar?'+new URLSearchParams({workId}),{cache:'no-store'}).then(r=>{if(!r.ok)throw Error();return r.json();}).then(body=>{const parsed=workSidebarSchema.parse(body);if(alive&&parsed.workId===workId){setData(parsed);setFailed(false);}}).catch(()=>{if(alive)setFailed(true);});
  load();window.addEventListener('focus',load);return()=>{alive=false;window.removeEventListener('focus',load);};},[workId,attempt]);
 const day=(value:string)=>/^\d{4}-\d{2}-\d{2}$/.test(value)?new Intl.DateTimeFormat(en?'en-US':'es-CR',{dateStyle:'medium',timeZone:'UTC'}).format(new Date(value+'T00:00:00Z')):new Intl.DateTimeFormat(en?'en-US':'es-CR',{dateStyle:'medium',timeStyle:'short',timeZone:'America/Costa_Rica'}).format(new Date(value));
 const status=data?(data.status.cancelled?t('Cancelado','Cancelled'):(en?phaseEn:phaseEs)[data.status.phase??'']??(en?stageEn:stageEs)[data.status.stage??'']??data.status.stage??''):'';
 const period=data?(data.status.start||data.status.end?`${data.status.start?day(data.status.start):'—'} – ${data.status.end?day(data.status.end):'—'}`:plan?.workId===workId&&plan.start&&plan.end?`Plan: ${day(plan.start)} – ${day(plan.end)}`:t('Sin fechas','No dates')):'';
 return <section data-work-sidebar aria-label={t('Datos del proyecto','Project details')} className="space-y-2">
  {!data?(failed?<div role="alert" className="space-y-2 text-sm"><p>{t('No se pudieron cargar los datos del proyecto.','Could not load the project details.')}</p><Button type="button" variant="secondary" onClick={()=>{setFailed(false);setAttempt(v=>v+1);}}>{t('Reintentar','Retry')}</Button></div>:<PanelListSkeleton compacto rows={5} />):<>
   <FilaDeRegistro atributos={{'data-work-sidebar-section':'status'}} icono={Flag} titulo={status} detalle={<><span data-work-sidebar-period>{period}</span>{data.code&&<span className="block">{t('Código: ','Code: ')}{data.code}</span>}</>} disabled={disabled} onClick={()=>onOpen('schedule')}/>
   <FilaDeRegistro atributos={{'data-work-sidebar-section':'location'}} icono={MapPin} titulo={t('Ubicación','Location')} detalle={data.location.address??data.location.visit??t('Sin dirección','No address')} disabled={disabled} onClick={()=>onOpen('details')}/>
   <FilaDeRegistro atributos={{'data-work-sidebar-section':'people'}} icono={Users} titulo={t('Cliente y colaboradores','Customer and collaborators')} detalle={<>{data.customer.name?data.customer.name+' · '+(data.customer.linked?t('cuenta vinculada','linked account'):t('sin cuenta vinculada','no linked account')):t('Sin cliente','No customer')}{data.collaborators.map((c,i)=><span key={i} className="block">{c.name??'—'} · {(en?roleEn:roleEs)[c.role]??c.role}</span>)}</>} disabled={disabled} onClick={()=>onOpen('subs')}/>
   <FilaDeRegistro atributos={{'data-work-sidebar-section':'meetings'}} icono={CalendarDays} titulo={t('Próximas citas y fechas','Upcoming meetings and dates')} detalle={data.meetings.length?data.meetings.map(m=><span key={m.kind+m.id} data-work-sidebar-meeting={m.kind} className="block">{m.title??(m.kind==='appointment'?t('Cita','Meeting'):t('Fecha clave','Key date'))} · {day(m.at)}{m.kind==='appointment'&&m.status!=='confirmed'?' · '+t('por confirmar','to confirm'):''}</span>):t('Nada programado','Nothing scheduled')} disabled={disabled} onClick={()=>onOpen('schedule')}/>
   <FilaDeRegistro atributos={{'data-work-sidebar-section':'tags'}} icono={Tags} titulo={t('Etiquetas','Tags')} detalle={data.tags.length?data.tags.join(', '):t('Sin etiquetas','No tags')} disabled={disabled} onClick={()=>onOpen('details')}/>
  </>}
 </section>;
}
