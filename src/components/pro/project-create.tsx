'use client';

import {Input} from '@/components/ui/input';
import {ProMoreOptions} from './pro-phone-kit';
import {useEffect,useRef,useState} from 'react';
import {useLocale} from 'next-intl';
import {Button} from '@/components/ui/button';
import {ProModal as Modal} from '@/components/pro/modal';
import {businessSchema,costaRicaDate,type Client} from '@/lib/pro/business';
import {agendaWallTime} from '@/lib/pro/agenda-time';
import {closeProStep,currentProPath,navigatePro,replaceProParams} from '@/lib/pro/navigation';
import {createWork} from '@/lib/pro/create-work';
import {InlineCustomerCreate} from './inline-customer-create';
import {CrDateTimeField} from './cr-datetime-field';
import {CatalogSelect} from './catalog-select';

/** Houzz "Create project": a job is created through the existing agenda writer
 * (PATCH /api/pro/agenda -> saveAppointment -> pro_patch_core), never a copy. */
type Draft={client:Client|null;service:string;start:string;end:string;workId:string|null};
const empty:Draft={client:null,service:'',start:'',end:'',workId:null};
const storageKey=(account:string)=>'ccr:pro:project-create:v1:'+account;
function readDraft(account:string):Draft{
 try{const raw=JSON.parse(sessionStorage.getItem(storageKey(account))||'null');if(!raw||typeof raw!=='object')return empty;
  const client=raw.client?businessSchema.shape.clients.element.safeParse(raw.client):null;
  return{client:client?.success?client.data:null,service:typeof raw.service==='string'?raw.service.slice(0,160):'',start:typeof raw.start==='string'?raw.start:'',end:typeof raw.end==='string'?raw.end:'',workId:typeof raw.workId==='string'&&/^[0-9a-f-]{36}$/.test(raw.workId)?raw.workId:null};
 }catch{return empty;}
}
function writeDraft(account:string,draft:Draft|null){try{if(draft)sessionStorage.setItem(storageKey(account),JSON.stringify(draft));else sessionStorage.removeItem(storageKey(account));}catch{/* The form still works without browser storage. */}}
function copy(en:boolean){
 return en?{
  title:'Create project',intro:'The project appears in Projects and in Appointments. You can add dates now or later.',
  customer:'Customer',
  service:'Project or service name',start:'Start (optional) · Costa Rica time',end:'End (optional) · Costa Rica time',datesHint:'Leave both dates blank if the project is not scheduled yet.',
  submit:'Create project',saving:'Creating project…',cancel:'Cancel',close:'Close',retry:'Retry',
  missingCustomer:'Choose a customer.',missingService:'Enter the project or service name.',
  dates:'Enter both the start and end, with the end after the start, or leave both blank.',
  conflict:'Your data changed while saving. Nothing was duplicated. Retry to create the project with the latest data.',
  invalid:'Check the customer, name and dates. The time may overlap another project.',
  uncertain:'Could not confirm whether the project was created. Try again.',
  failed:'Could not create the project. Retry.',
 }:{
  title:'Crear proyecto',intro:'El proyecto aparece en Proyectos y en Citas. Puede poner fechas ahora o después.',
  customer:'Cliente',
  service:'Nombre del proyecto o servicio',start:'Inicio (opcional) · hora de Costa Rica',end:'Fin (opcional) · hora de Costa Rica',datesHint:'Deje ambas fechas vacías si el proyecto aún no está programado.',
  submit:'Crear proyecto',saving:'Creando proyecto…',cancel:'Cancelar',close:'Cerrar',retry:'Reintentar',
  missingCustomer:'Seleccione un cliente.',missingService:'Escriba el nombre del proyecto o servicio.',
  dates:'Indique el inicio y el final, con el final después del inicio, o deje ambas fechas vacías.',
  conflict:'Sus datos cambiaron mientras guardaba. Intente de nuevo para crear el proyecto con los datos actuales.',
  invalid:'Revise el cliente, el nombre y las fechas. El horario puede coincidir con otro proyecto.',
  uncertain:'No se pudo confirmar si el proyecto se creó. Intente de nuevo.',
  failed:'No se pudo crear el proyecto. Reintente.',
 };
}

export function ProjectCreateDialog({accountId}:{accountId:string}){
 const en=useLocale()==='en',c=copy(en);
 const [draft,setDraft]=useState<Draft>(()=>readDraft(accountId)),[busy,setBusy]=useState(false),[error,setError]=useState(''),[retryable,setRetryable]=useState(false),[customerBusy,setCustomerBusy]=useState(false);
 const lock=useRef(false),active=useRef(true),form=useRef<HTMLFormElement>(null);
 useEffect(()=>{active.current=true;return()=>{active.current=false;};},[]);
 const update=(patch:Partial<Draft>)=>{if(!retryable)setError('');change(patch);};
 const change=(patch:Partial<Draft>)=>setDraft(old=>{const next={...old,...patch};writeDraft(accountId,next);return next;});
 // The site's date picker keeps its value in a field of the form.
 const written=(name:string)=>{const field=form.current?.elements.namedItem(name);return field instanceof HTMLInputElement?field.value:'';};
 function close(){if(busy)return;writeDraft(accountId,null);closeProStep('crearProyecto');}
 function opened(id:string){
  writeDraft(accountId,null);window.dispatchEvent(new Event('contratacr:appointments-changed'));
  // Drop the dialog step first so "Back" from the project returns to the list itself.
  replaceProParams({crearProyecto:null});
  navigatePro('pro_agenda',{cita:id,volverProyectos:currentProPath()});
 }
 async function create(){
  if(lock.current)return;setError('');setRetryable(false);
  const service=draft.service.trim();
  if(!draft.client){setError(c.missingCustomer);return;}
  if(!service){setError(c.missingService);return;}
  const start=draft.start?costaRicaDate(draft.start):'',end=draft.end?costaRicaDate(draft.end):'';
  if(!!start!==!!end||start&&(!Number.isFinite(Date.parse(start))||!Number.isFinite(Date.parse(end))||Date.parse(end)<=Date.parse(start)||agendaWallTime(start)!==draft.start||agendaWallTime(end)!==draft.end)){setError(c.dates);return;}
  // One identity per attempt: a retry after a lost answer finds the saved job instead of creating another.
  const retry=!!draft.workId,id=draft.workId??crypto.randomUUID();if(!retry)change({workId:id});
  lock.current=true;setBusy(true);
  try{
   const result=await createWork(accountId,{id,clientId:draft.client.id,clientName:draft.client.name,service,start,end,retry});
   if(!active.current)return;
   if(result==='saved'){opened(id);return;}
   if(result==='invalid'){change({workId:null});setError(c.invalid);return;}
   setError(c[result]);setRetryable(true);
  }
  finally{lock.current=false;if(active.current)setBusy(false);}
 }
 return <Modal title={c.title} onClose={close} closeLabel={c.close} size="md" mobilePresentation="fullscreen" footerNotice={error?<div role="alert" data-project-create-error className="space-y-2 rounded-xl border border-[#f3c2c2] bg-[#fff5f5] p-3"><p className="text-sm text-red-700">{error}</p>{retryable&&<Button type="button" variant="secondary" disabled={busy} onClick={()=>void create()}>{c.retry}</Button>}</div>:undefined} footer={<div className="flex flex-wrap justify-end gap-2"><Button type="button" variant="secondary" disabled={busy} onClick={close}>{c.cancel}</Button><Button type="button" data-project-create-submit disabled={busy||customerBusy} onClick={()=>form.current?.requestSubmit()}>{busy?c.saving:c.submit}</Button></div>}>
  <form ref={form} data-project-create noValidate className="space-y-4" onSubmit={event=>{event.preventDefault();void create();}}>
   <p className="text-sm text-[#52627a] max-sm:hidden">{c.intro}</p>
   <div className="space-y-2">
    <CatalogSelect kind="clients" label={c.customer} name="clientId" required disabled={busy} value={draft.client?.id??''} selected={draft.client??undefined} onChange={row=>update({client:row??null})}/>
    <InlineCustomerCreate actor={accountId} disabled={busy} onBusy={setCustomerBusy} onCreated={client=>update({client})}/>
   </div>
   <label className="block text-sm font-medium text-[#374151]">{c.service} <span aria-hidden className="text-red-500">*</span><span className="mt-1 block font-normal"><Input name="service" aria-label={c.service} required maxLength={160} disabled={busy} value={draft.service} onChange={event=>update({service:event.target.value})}/></span></label>
   <ProMoreOptions siempre defaultOpen={!!draft.start||!!draft.end}>
    <fieldset disabled={busy} className="mx-0 mt-0 min-w-0 space-y-4 border-0 p-0">
     <CrDateTimeField name="start" label={c.start} defaultValue={draft.start} onCommit={()=>update({start:written('start')})}/>
     <CrDateTimeField name="end" label={c.end} defaultValue={draft.end} onCommit={()=>update({end:written('end')})}/>
    </fieldset>
   <p className="text-sm text-[#68778d]">{c.datesHint}</p></ProMoreOptions>
  </form>
 </Modal>;
}
