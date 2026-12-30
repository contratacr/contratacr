'use client';
import {useCallback,useEffect,useRef,useState,type FormEvent} from 'react';
import {useLocale} from 'next-intl';
import {Button} from '@/components/ui/button';
import {Desplegable} from '@/components/ui/desplegable';
import {Input} from '@/components/ui/input';
import {Textarea} from '@/components/ui/textarea';
import {FechaDeFiltro} from './fecha-de-filtro';
import {navigatePro} from '@/lib/pro/navigation';
import {createWork} from '@/lib/pro/create-work';
import {crTodayISO} from '@/lib/time-cr';
import {privateEstimateMoney} from './private-estimate-preview';
import {acceptanceEstimateReadSchema,acceptanceResultSchema,recordedAcceptanceMethods,type AcceptanceInput} from '@/lib/pro/quote-recorded-acceptance';
import type {PrivateEstimate} from '@/lib/pro/private-estimates';

/**
 * Row 35: a quote accepted OUTSIDE the platform (signed paper, e-mail, WhatsApp, phone, in person). The professional records who accepted, when,
 * how and an evidence note, and the quote becomes the accepted agreement of the job. It is the professional's statement, shown as such: the
 * platform never presents it as the customer's own acceptance. Colones only (the job's finance readers are in colones).
 */
const label='mb-1.5 block text-sm font-medium text-[#374151]';
const reasons=(en:boolean):Record<string,string>=>en?{currency:'Only quotes in colones can become the agreement of a project.',job:'Choose the project.',convert_first:'Convert the request into a project first.',other_job:'This quote belongs to another project.',
 job_rules:'This project cannot take the agreement (another customer, cancelled, already agreed or with earlier finances).',already_accepted:'This quote already has an accepted version.',stale:'The draft changed. Reload and try again.',client_archived:'Restore the customer first.',empty:'The quote has no amount to agree.'}
 :{currency:'Solo las cotizaciones en colones pueden quedar como acuerdo del proyecto.',job:'Elija el proyecto.',convert_first:'Convierta primero la solicitud en proyecto.',other_job:'Esta cotización pertenece a otro proyecto.',
 job_rules:'Este proyecto no admite el acuerdo (otro cliente, cancelado, con otro acuerdo o con finanzas anteriores).',already_accepted:'Esta cotización ya tiene una versión aceptada.',stale:'El borrador cambió. Recargue e intente de nuevo.',client_archived:'Restaure primero al cliente.',empty:'La cotización no tiene un monto que acordar.'};
export function QuoteRecordedAcceptance({actor,estimate,blocked=false}:{actor:string;estimate:PrivateEstimate;blocked?:boolean}){
 const en=useLocale()==='en',t=(es:string,english:string)=>en?english:es,methodNames:Record<string,string>={signed_paper:t('Firma en papel','Signed on paper'),email:t('Correo electrónico','Email'),whatsapp:'WhatsApp',phone:t('Llamada telefónica','Phone call'),in_person:t('En persona','In person'),partial_response:t('Respuesta por partidas en la plataforma','Item-by-item response in the platform')};
 const [data,setData]=useState<ReturnType<typeof acceptanceEstimateReadSchema.parse>|null>(null),[open,setOpen]=useState(false),[busy,setBusy]=useState(false),[error,setError]=useState(''),[notice,setNotice]=useState(''),attempt=useRef<{key:string;id:string}|null>(null),newWork=useRef<string|null>(null);
 const [form,setForm]=useState({workId:'',method:'whatsapp' as typeof recordedAcceptanceMethods[number],acceptedOn:crTodayISO(),acceptedByName:estimate.client.name.slice(0,120),evidenceNote:''});
 const load=useCallback(async()=>{try{const r=await fetch('/api/pro/quote-acceptance?'+new URLSearchParams({estimateId:estimate.id}),{cache:'no-store',headers:{'X-Pro-Expected-Actor':actor}});if(!r.ok)throw Error();const value=acceptanceEstimateReadSchema.parse(await r.json());setData(value);return value;}catch{setData(null);return null;}},[actor,estimate.id]);
 useEffect(()=>{const timer=setTimeout(()=>void load(),0);return()=>clearTimeout(timer);},[load,estimate.revision]);
 if(estimate.status!=='draft'||!data||(data.accepted&&!data.recorded))return null;
 const fromLead=estimate.source?.kind==='manual'?estimate.source.id:null;
 const money=(cents:number)=>privateEstimateMoney(cents,estimate.currency,en),when=(day:string)=>new Intl.DateTimeFormat(en?'en-US':'es-CR',{dateStyle:'long',timeZone:'UTC'}).format(new Date(day+'T12:00:00Z'));
 if(data.recorded){const r=data.recorded;return <section data-quote-recorded className="min-w-0 space-y-1 rounded-2xl border border-[#b9e0c8] bg-[#f4fbf7] p-3 text-sm text-[#162543]">
  <h4 className="font-bold">{t('Aceptación registrada','Recorded acceptance')}</h4>
  <p>{t(`Quedó como acuerdo del proyecto (versión ${r.version}, ${money(r.totalCents)}). Aceptó ${r.acceptedByName} el ${when(r.acceptedOn)} por este medio: ${methodNames[r.method]}.`,`It is the agreement of the project (version ${r.version}, ${money(r.totalCents)}). Accepted by ${r.acceptedByName} on ${when(r.acceptedOn)} via: ${methodNames[r.method]}.`)}</p>
  {r.evidenceNote&&<p className="break-words text-[#52627a]">{t('Nota: ','Note: ')}{r.evidenceNote}</p>}
  <p className="text-xs text-[#52627a]">{r.kind==='external'?t('Es un registro del profesional; no es una aceptación hecha por el cliente en la plataforma.','This is the professional\'s record; it is not an acceptance made by the customer in the platform.'):t('Viene de la respuesta formal del cliente por partidas.','It comes from the customer\'s formal item-by-item response.')}</p>
  <Button type="button" variant="secondary" data-quote-recorded-open-work className="mt-2 bg-white" disabled={blocked} onClick={()=>navigatePro('pro_agenda',{cita:r.workId})}>{t('Abrir proyecto','Open project')}</Button></section>;}
 // The customer and the title are already in the quote: the project is created here and the form goes on.
 async function createProject(){
  if(busy||blocked)return;const retry=!!newWork.current;newWork.current??=crypto.randomUUID();const id=newWork.current;setBusy(true);setError('');
  try{
   const result=await createWork(actor,{id,clientId:estimate.clientId,clientName:estimate.client.name,service:estimate.title,start:'',end:'',retry});
   if(result!=='saved'){setError(t('No se pudo crear el proyecto. Intente de nuevo; no se creará dos veces.','Could not create the project. Try again; it will not be created twice.'));return;}
   window.dispatchEvent(new Event('contratacr:appointments-changed'));setForm(current=>({...current,workId:id}));await load();
  }finally{setBusy(false);}
 }
 async function submit(event:FormEvent){
  event.preventDefault();if(busy||blocked)return;const input:AcceptanceInput={action:'external',actionId:'',estimateId:estimate.id,estimateRevision:data!.revision,workId:form.workId,method:form.method,acceptedOn:form.acceptedOn,acceptedByName:form.acceptedByName.trim(),evidenceNote:form.evidenceNote.trim()};
  const key=JSON.stringify({...input,actionId:''});if(attempt.current?.key!==key)attempt.current={key,id:crypto.randomUUID()};input.actionId=attempt.current.id;
  setBusy(true);setError('');
  try{
   const r=await fetch('/api/pro/quote-acceptance',{method:'POST',cache:'no-store',headers:{'Content-Type':'application/json','X-Pro-Expected-Actor':actor},body:JSON.stringify(input)});const body=await r.json().catch(()=>({})) as {reason?:string};
   if(!r.ok){if(r.status===400||r.status===409)attempt.current=null;setError(body.reason&&reasons(en)[body.reason]?reasons(en)[body.reason]:t('Revise los datos: nombre, fecha, forma y una nota de al menos 10 caracteres.','Check the details: name, date, method and an evidence note of at least 10 characters.'));return;}
   acceptanceResultSchema.parse(body);attempt.current=null;setOpen(false);setNotice(t(`Listo: la cotización quedó como acuerdo del proyecto.`,`Done: the quote is now the accepted agreement of the project.`));await load();
  }catch{setError(t('No se pudo comprobar el guardado. Intente de nuevo; no se registrará dos veces.','Could not confirm the save. Try again; it will not be recorded twice.'));}finally{setBusy(false);}
 }
 return <section data-quote-record-acceptance className="min-w-0 space-y-2 rounded-2xl border border-[#d7e1ea] bg-white p-3">
  <div className="flex min-w-0 flex-wrap items-center justify-between gap-2"><h4 className="font-bold text-[#162543]">{t('¿Ya aceptó el cliente?','Did the customer accept?')}</h4>
   {!open&&<Button type="button" variant="secondary" data-pro-write="sales.write" data-quote-record-open disabled={blocked||estimate.currency!=='CRC'} onClick={()=>{setOpen(true);setNotice('');if(data.works.length===1)setForm(current=>({...current,workId:current.workId||data.works[0]!.id}));}}>{t('Registrar aceptación','Record acceptance')}</Button>}</div>
  <p className="text-sm text-[#52627a]">{estimate.currency!=='CRC'?t('Solo las cotizaciones en colones pueden quedar como acuerdo del proyecto.','Only quotes in colones can become the agreement of a project.'):t('¿El cliente le dijo que sí por WhatsApp, por teléfono o en persona? Anótelo aquí y la cotización queda como acuerdo del proyecto.','Did the customer say yes by WhatsApp, by phone or in person? Record it here and the quote becomes the project agreement.')}</p>
  {notice&&<p role="status" data-quote-record-notice className="text-sm text-[#175b42]">{notice}</p>}
  {open&&!data.works.length&&<div role="status" data-quote-record-no-work className="space-y-3 rounded-xl bg-[#f3f8fb] p-3 text-sm text-[#3d4d66]"><p>{fromLead?t('Esta cotización viene de una solicitud. Conviértala en proyecto y vuelva aquí para anotar la aceptación.','This quote comes from a request. Turn it into a project and come back to record the acceptance.'):t(`Se crea el proyecto "${estimate.title}" para ${estimate.client.name} y continúa aquí mismo.`,`The project "${estimate.title}" is created for ${estimate.client.name} and you continue right here.`)}</p>{error&&<p role="alert" data-quote-record-error className="text-red-700">{error}</p>}<div className="flex flex-wrap gap-2">{fromLead?<Button type="button" disabled={blocked} onClick={()=>navigatePro('pro_leads',{solicitudManual:fromLead})}>{t('Abrir la solicitud','Open the request')}</Button>:<Button type="button" data-quote-record-create-work disabled={busy||blocked} onClick={()=>void createProject()}>{busy?t('Creando proyecto…','Creating project…'):t('Crear proyecto y continuar','Create project and continue')}</Button>}<Button type="button" variant="secondary" disabled={busy} onClick={()=>{setOpen(false);setError('');}}>{t('Cerrar','Close')}</Button></div></div>}
  {open&&!!data.works.length&&<form data-quote-record-form onSubmit={e=>void submit(e)} className="grid min-w-0 gap-4 pt-1 sm:grid-cols-2">
   {error&&<p role="alert" data-quote-record-error className="text-sm text-red-700 sm:col-span-2">{error}</p>}
   <div className="min-w-0 sm:col-span-2"><span className={label}>{t('Proyecto','Project')}</span><Desplegable data-quote-record-work required aria-label={t('Proyecto del acuerdo','Project of the agreement')} value={form.workId} onChange={e=>setForm({...form,workId:e.target.value})}>
    <option value="">{t('Elegir proyecto…','Choose a project…')}</option>{data.works.map(w=><option key={w.id} value={w.id}>{w.label}</option>)}</Desplegable></div>
   <label className="block min-w-0"><span className={label}>{t('Quién aceptó','Who accepted')}</span><Input data-quote-record-name required minLength={2} maxLength={120} value={form.acceptedByName} onChange={e=>setForm({...form,acceptedByName:e.target.value})}/></label>
   <div className="min-w-0"><span className={label}>{t('Cómo aceptó','How it was accepted')}</span><Desplegable data-quote-record-method aria-label={t('Cómo aceptó','How it was accepted')} value={form.method} onChange={e=>setForm({...form,method:e.target.value as typeof form.method})}>{recordedAcceptanceMethods.map(m=><option key={m} value={m}>{methodNames[m]}</option>)}</Desplegable></div>
   <div data-quote-record-date className="min-w-0 sm:col-span-2"><FechaDeFiltro label={t('Fecha de aceptación','Acceptance date')} yearsBack={2} value={form.acceptedOn} onChange={value=>setForm(current=>({...current,acceptedOn:value}))}/></div>
   <label className="block min-w-0 sm:col-span-2"><span className={label}>{t('Nota (al menos 10 caracteres)','Note (at least 10 characters)')}</span><Textarea data-quote-record-evidence required minLength={10} maxLength={500} rows={3} value={form.evidenceNote} onChange={e=>setForm({...form,evidenceNote:e.target.value})} placeholder={t('Ej.: Me confirmó por WhatsApp el 20 de noviembre.','Example: Confirmed by WhatsApp on November 20.')}/></label>
   <div className="grid grid-cols-2 gap-2 sm:col-span-2"><Button type="button" variant="secondary" disabled={busy} onClick={()=>{setOpen(false);setError('');}}>{t('Cancelar','Cancel')}</Button><Button type="submit" data-quote-record-save disabled={busy||blocked||!form.workId||!form.acceptedOn}>{t('Guardar','Save')}</Button></div>
  </form>}
 </section>;
}
