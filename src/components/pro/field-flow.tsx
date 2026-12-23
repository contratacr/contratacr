'use client';
import {useCallback,useEffect,useState,useSyncExternalStore,type ReactNode} from 'react';
import {useLocale} from 'next-intl';
import {MessageCircle} from 'lucide-react';
import {Button} from '@/components/ui/button';
import {PanelListSkeleton} from '@/components/ui/content-loading';
import {CifraQueCambia} from '@/components/dashboard/movimiento-panel';
import {navigatePro} from '@/lib/pro/navigation';
import {proMoney} from '@/lib/pro/money';
import {DEFAULT_WHATSAPP_TEMPLATES,FLOW_LABELS,FLOW_STEPS,WHATSAPP_TEMPLATE_KEYS,WHATSAPP_TEMPLATE_LABELS,fillTemplate,firstName,nextReviewDate,whatsappLogLine,whatsappUrl,type FlowStep,type TemplateVars,type TimelineRow,type WhatsAppTemplateKey,type WhatsAppTemplates} from '@/lib/pro/field-flow';

/**
 * «Mi negocio» sencillo (owner 2026-12-16; Jobber as the flow benchmark): WhatsApp click-to-send with a
 * log on the client's history, the flow indicator, «Pedir reseña» (once every 6 months), the client timeline, the
 * simple-mode switch and the job tracking link. Hooks added here are new (`data-flow-*`, `data-pro-whatsapp-*`,
 * `data-client-timeline`, `data-work-tracking*`, `data-open-orders`); existing hooks are untouched.
 */
type Info={simpleMode:boolean;templates:WhatsAppTemplates;trackingStatuses:string[];business:{name:string;reviewUrl:string|null};client:{name:string;phone:string;lastReviewAt:string|null;reviewAllowed:boolean}|null};
const cache=new Map<string,Promise<Info>>();
function fetchInfo(clientId?:string,fresh=false):Promise<Info>{
 const key=clientId??'';
 if(fresh||!cache.has(key)){const request=fetch('/api/pro/field-flow'+(clientId?'?'+new URLSearchParams({client:clientId}):''),{cache:'no-store'}).then(async response=>{if(!response.ok)throw Error();return await response.json() as Info;});request.catch(()=>cache.delete(key));cache.set(key,request);}
 return cache.get(key)!;
}
function useInfo(clientId?:string){
 const [info,setInfo]=useState<Info|null>(null),[error,setError]=useState(false),[tick,setTick]=useState(0);
 useEffect(()=>{let active=true;fetchInfo(clientId,tick>0).then(value=>{if(active){setInfo(value);setError(false);if(!clientId)storeSimple(value.simpleMode);}},()=>{if(active)setError(true);});return()=>{active=false;};},[clientId,tick]);
 return {info,error,reload:useCallback(()=>setTick(value=>value+1),[])};
}
const tr=(en:boolean)=>(es:string,english:string)=>en?english:es;
const pill='inline-flex min-h-11 items-center justify-center gap-2 rounded-full border px-4 py-2 text-center text-sm font-semibold whitespace-normal break-words';

/* «Modo sencillo»: the last known value paints at once (localStorage); the server value follows. */
const SIMPLE_KEY='pro-simple-mode',SIMPLE_EVENT='pro-simple-mode';
function storeSimple(value:boolean){try{if(localStorage.getItem(SIMPLE_KEY)!==String(value)){localStorage.setItem(SIMPLE_KEY,String(value));window.dispatchEvent(new Event(SIMPLE_EVENT));}}catch{}}
const subscribeSimple=(change:()=>void)=>{window.addEventListener(SIMPLE_EVENT,change);window.addEventListener('storage',change);return()=>{window.removeEventListener(SIMPLE_EVENT,change);window.removeEventListener('storage',change);};};
const readSimple=()=>{try{return localStorage.getItem(SIMPLE_KEY);}catch{return null;}};
/** True only when the business has «Modo sencillo» on. Unknown → false (everything stays visible). */
export function useProSimpleMode():boolean{
 const stored=useSyncExternalStore(subscribeSimple,readSimple,()=>null);
 useEffect(()=>{fetchInfo().then(value=>storeSimple(value.simpleMode),()=>undefined);},[]);
 return stored==='true';
}

/** Opens wa.me with the template already filled (synchronously, so no pop-up blocker) and logs it on the client's history. */
export function WhatsAppSend({clientId,phone,template,vars,workId,label,primary=false,onSent}:{clientId?:string|null;phone?:string|null;template:WhatsAppTemplateKey;vars?:TemplateVars;workId?:string|null;label?:string;primary?:boolean;onSent?:()=>void}){
 const en=useLocale()==='en',t=tr(en),{info}=useInfo(clientId??undefined);
 const text=info?fillTemplate(info.templates[template],{negocio:info.business.name,cliente:firstName(info.client?.name),...vars}):'';
 const url=info?whatsappUrl(phone||info.client?.phone,text):null;
 const name=label??(en?'WhatsApp: '+template.replace('_',' '):WHATSAPP_TEMPLATE_LABELS[template]);
 const look=pill+' '+(primary?'border-[#1f8f4e] bg-[#1f8f4e] text-white':'border-[#d7e1ea] bg-white text-[#162543]');
 if(!info)return <span aria-hidden className={look+' opacity-50'}><MessageCircle className="h-4 w-4 shrink-0"/>{name}</span>;
 if(!url)return <span data-pro-whatsapp-missing className="text-sm text-[#52627a]">{t('Para enviar por WhatsApp, agregue al cliente un teléfono de Costa Rica (8 dígitos).','To send by WhatsApp, add a Costa Rican phone (8 digits) to the customer.')}</span>;
 const log=()=>{if(!clientId)return;void fetch('/api/pro/field-flow',{method:'POST',keepalive:true,headers:{'Content-Type':'application/json'},body:JSON.stringify({action:'log',clientId,template,body:whatsappLogLine(text).slice(0,3900),...(workId?{workId}:{})})}).then(()=>{cache.delete(clientId);onSent?.();},()=>undefined);};
 return <a href={url} target="_blank" rel="noopener noreferrer" data-pro-whatsapp-template={template} onClick={log} className={look}><MessageCircle aria-hidden className="h-4 w-4 shrink-0"/>{name}</a>;
}

/** Where the record is: Solicitud → Cotización → Trabajo → Factura → Pagado. */
export function FlowSteps({step,pending}:{step:FlowStep;/** Earlier steps that did not happen: no check. */pending?:readonly FlowStep[]}){
 const en=useLocale()==='en',current=FLOW_STEPS.indexOf(step),done=(index:number)=>index<current&&!pending?.includes(FLOW_STEPS[index]!);
 return <ol data-flow-steps data-flow-step={step} aria-label={en?'Progress':'Avance del proceso'} className="flex flex-wrap items-center gap-x-1 gap-y-1 text-xs">
  {FLOW_STEPS.map((item,index)=><li key={item} aria-current={index===current?'step':undefined} className={'flex items-center gap-1 '+(index===current?'font-bold text-[#007aa0]':done(index)?'text-[#162543]':'text-[#8a96a8]')}>
   <span aria-hidden className={'grid h-5 w-5 place-items-center rounded-full text-[11px] '+(index===current||done(index)?'bg-[#008bb5] text-white':'bg-[#e8edf3] text-[#52627a]')}>{done(index)?'✓':index+1}</span>{en?FLOW_LABELS[item].en:FLOW_LABELS[item].es}{index<FLOW_STEPS.length-1&&<span aria-hidden className="px-1 text-[#c3cfdc]">›</span>}
  </li>)}
 </ol>;
}
/** The flow indicator with one «Siguiente paso» block. */
export function FlowNext({step,hint,children}:{step:FlowStep;hint?:string;children?:ReactNode}){
 const en=useLocale()==='en';
 return <section data-flow-next className="space-y-3 rounded-xl bg-[#f3f8fb] p-4">
  <FlowSteps step={step}/>
  {(hint||children)&&<div className="space-y-2"><h3 className="text-sm font-semibold">{en?'Next step':'Siguiente paso'}</h3>{hint&&<p className="text-sm text-[#52627a]">{hint}</p>}{children&&<div className="flex flex-wrap gap-2">{children}</div>}</div>}
 </section>;
}

/** «Pedir reseña»: WhatsApp with the business's ContrataCR review link, at most once every 6 months per client. */
export function ReviewRequest({clientId,workId}:{clientId:string;workId?:string|null}){
 const en=useLocale()==='en',t=tr(en),{info,reload}=useInfo(clientId);
 if(!info?.business.reviewUrl||!info.client)return null;
 if(!info.client.reviewAllowed){const next=nextReviewDate(info.client.lastReviewAt);return <p data-review-request-throttled className="text-sm text-[#52627a]">{t('Ya se pidió una reseña a este cliente. Podrá pedir otra desde el ','A review was already requested. You can ask again from ')}{next?next.toLocaleDateString(en?'en-US':'es-CR',{dateStyle:'long',timeZone:'America/Costa_Rica'}):''}.</p>;}
 return <span data-review-request><WhatsAppSend clientId={clientId} workId={workId} template="review" vars={{enlace:info.business.reviewUrl}} label={t('Pedir reseña','Ask for a review')} onSent={reload}/></span>;
}

const KIND_LABELS:Record<string,[string,string]>={work:['Cita o trabajo','Appointment or job'],quote:['Cotización','Quote'],note:['Nota','Note'],call:['Llamada','Call'],invoice:['Factura','Invoice'],payment:['Pago','Payment'],whatsapp:['WhatsApp','WhatsApp'],review_request:['Reseña pedida por WhatsApp','Review requested by WhatsApp']};
/** One chronological feed of everything the client has (read-only). */
export function ClientTimeline({clientId}:{clientId:string}){
 const en=useLocale()==='en',t=tr(en),[open,setOpen]=useState(false);
 // Mounted on demand: the record keeps its first screen (and its texts) as before; the feed loads when asked.
 if(!open)return <section data-client-timeline data-client-timeline-closed aria-label={t('Historial del cliente','Customer timeline')}><Button variant="secondary" data-client-timeline-open onClick={()=>setOpen(true)}>{t('Ver historial completo','View full timeline')}</Button></section>;
 return <ClientTimelineFeed clientId={clientId}/>;
}
function ClientTimelineFeed({clientId}:{clientId:string}){
 const en=useLocale()==='en',t=tr(en);
 const [rows,setRows]=useState<TimelineRow[]>([]),[cursor,setCursor]=useState<string|null>(null),[loading,setLoading]=useState(true),[error,setError]=useState(false);
 const load=useCallback(async(after='')=>{
  setLoading(true);setError(false);
  try{const response=await fetch('/api/pro/field-flow?'+new URLSearchParams({client:clientId,timeline:'1',...(after?{after}:{})}),{cache:'no-store'});if(!response.ok)throw Error();const body=await response.json() as {items:TimelineRow[];nextCursor:string|null};
   setRows(previous=>after?[...previous,...body.items.filter(row=>!previous.some(old=>old.key===row.key))]:body.items);setCursor(body.nextCursor);}
  catch{setError(true);}finally{setLoading(false);}
 },[clientId]);
 useEffect(()=>{const timer=setTimeout(()=>void load(),0);return()=>clearTimeout(timer);},[load]);
 const date=(value:string)=>value?new Date(value).toLocaleString(en?'en-US':'es-CR',{dateStyle:'medium',timeStyle:'short',timeZone:'America/Costa_Rica'}):t('Sin fecha','No date');
 return <section data-client-timeline aria-label={t('Historial del cliente','Customer timeline')} className="space-y-3">
  <h3 className="font-bold">{t('Historial del cliente','Customer timeline')}</h3>
  {loading&&!rows.length?<PanelListSkeleton rows={3} compacto/>:!error&&!rows.length?<p className="rounded-2xl border border-[#e5e7eb] bg-white p-4 text-sm text-[#52627a]">{t('Todavía no hay movimientos con este cliente.','No activity with this customer yet.')}</p>:null}
  {!!rows.length&&<ol className="space-y-2">{rows.map(row=><li key={row.key} data-client-timeline-item={row.kind} className="rounded-2xl border border-[#e5e7eb] bg-white p-3 text-sm">
   <p className="text-xs font-semibold text-[#68778d]">{(KIND_LABELS[row.kind]??[row.kind,row.kind])[en?1:0]} · {date(row.at)}</p>
   {row.kind!=='whatsapp'&&row.kind!=='review_request'&&row.title&&<p className="mt-0.5 break-words font-semibold text-[#162543]">{row.title}{row.total!==null?' · '+proMoney(Number(row.total),en):''}</p>}
   {row.body&&<p className="mt-0.5 whitespace-pre-wrap break-words text-[#162543]">{row.body}</p>}
  </li>)}</ol>}
  {error&&<p role="alert" className="text-sm text-red-700">{t('No se pudo cargar el historial.','Could not load the timeline.')}</p>}
  {error?<Button variant="secondary" disabled={loading} onClick={()=>void load(rows.length?cursor??'':'')}>{t('Reintentar','Retry')}</Button>:cursor?<Button variant="secondary" disabled={loading} onClick={()=>void load(cursor)}>{t('Ver más movimientos','Show more activity')}</Button>:null}
 </section>;
}

/** Configuración › Plantillas: «Modo sencillo», the WhatsApp texts and the tracking statuses. */
export function FieldFlowSettings(){
 const en=useLocale()==='en',t=tr(en),{info,error,reload}=useInfo();
 const [simple,setSimple]=useState<boolean|null>(null),[texts,setTexts]=useState<WhatsAppTemplates|null>(null),[statuses,setStatuses]=useState(''),[saving,setSaving]=useState(false),[message,setMessage]=useState('');
 useEffect(()=>{if(!info)return;const timer=setTimeout(()=>{setSimple(info.simpleMode);setTexts(info.templates);setStatuses(info.trackingStatuses.join('\n'));},0);return()=>clearTimeout(timer);},[info]);
 async function save(){
  if(!texts||simple===null)return;setSaving(true);setMessage('');
  try{const response=await fetch('/api/pro/field-flow',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({action:'prefs',simpleMode:simple,templates:texts,trackingStatuses:statuses.split('\n').map(line=>line.trim()).filter(Boolean)})});if(!response.ok)throw Error();const saved=await response.json() as Info;storeSimple(saved.simpleMode);cache.clear();reload();setMessage(t('Configuración guardada.','Settings saved.'));}
  catch{setMessage(t('No se pudo guardar. Reintente.','Could not save. Try again.'));}finally{setSaving(false);}
 }
 if(error)return <div className="space-y-2"><p role="alert">{t('No se pudo cargar la configuración.','Could not load settings.')}</p><Button variant="secondary" onClick={reload}>{t('Reintentar','Retry')}</Button></div>;
 if(!texts||simple===null)return <PanelListSkeleton rows={3} compacto/>;
 const field='w-full min-w-0 rounded-xl border border-[#d7e1ea] bg-white p-3 text-[15px]';
 return <section data-field-flow-settings className="space-y-5">
  <label data-simple-mode-setting className="flex items-start gap-3 rounded-2xl border border-[#e5e7eb] bg-white p-4">
   <input type="checkbox" className="mt-1 h-5 w-5 shrink-0" checked={simple} onChange={event=>setSimple(event.target.checked)}/>
   <span className="min-w-0"><span className="block font-bold">{t('Modo sencillo','Simple mode')}</span><span className="block text-sm text-[#52627a]">{t('Oculta las herramientas avanzadas de construcción (mediciones, planos, tableros de ideas, selecciones, solicitudes de precio, órdenes de compra, subcontratistas, cronograma, presupuesto y anticipos). No se borra nada: puede volver a mostrarlas cuando quiera.','Hides the advanced construction tools. Nothing is deleted; you can show them again at any time.')}</span></span>
  </label>
  <div className="space-y-3">
   <h3 className="font-bold">{t('Mensajes de WhatsApp','WhatsApp messages')}</h3>
   <p className="text-sm text-[#52627a]">{t('Puede usar {cliente}, {negocio}, {monto}, {fecha}, {enlace} y {estado}; se reemplazan al enviar.','You can use {cliente}, {negocio}, {monto}, {fecha}, {enlace} and {estado}.')}</p>
   {WHATSAPP_TEMPLATE_KEYS.map(key=><label key={key} className="block space-y-1"><span className="flex flex-wrap items-center justify-between gap-2 text-sm font-semibold"><span>{WHATSAPP_TEMPLATE_LABELS[key]}</span>{texts[key]!==DEFAULT_WHATSAPP_TEMPLATES[key]&&<button type="button" className="text-sm font-semibold text-[#007aa0]" onClick={()=>setTexts({...texts,[key]:DEFAULT_WHATSAPP_TEMPLATES[key]})}>{t('Restablecer','Reset')}</button>}</span><textarea data-whatsapp-template-field={key} className={field} rows={3} maxLength={1000} value={texts[key]} onChange={event=>setTexts({...texts,[key]:event.target.value})}/></label>)}
  </div>
  <label className="block space-y-1"><span className="font-bold">{t('Estados del seguimiento','Tracking statuses')}</span><span className="block text-sm text-[#52627a]">{t('Uno por línea, en orden. El último es «entregado»; el penúltimo, «listo para entregar».','One per line, in order. The last one means delivered; the one before, ready.')}</span><textarea data-tracking-statuses-field className={field} rows={6} value={statuses} onChange={event=>setStatuses(event.target.value)}/></label>
  <div className="flex flex-wrap items-center gap-3"><Button disabled={saving} onClick={()=>void save()}>{saving?t('Guardando…','Saving…'):t('Guardar configuración','Save settings')}</Button>{message&&<p role="status" className="text-sm">{message}</p>}</div>
 </section>;
}

type TrackingState={statuses:string[];clientId:string|null;client:{name:string;phone:string}|null;tracking:{status:string;description:string;promisedOn:string|null;showBalance:boolean;createdAt:string;url:string}|null;events:{id:string;status:string;note:string;created_at:string}[]};
/** Seguimiento del trabajo: the private link for the client and the status in one tap. */
export function WorkTracking({workId,disabled=false}:{workId:string;disabled?:boolean}){
 const en=useLocale()==='en',t=tr(en);
 const [state,setState]=useState<TrackingState|null>(null),[error,setError]=useState(false),[busy,setBusy]=useState(false),[note,setNote]=useState(''),[changed,setChanged]=useState<string|null>(null),[form,setForm]=useState<{description:string;promisedOn:string;showBalance:boolean}|null>(null),[problem,setProblem]=useState('');
 const load=useCallback(async()=>{setError(false);try{const response=await fetch('/api/pro/work-tracking?'+new URLSearchParams({work:workId}),{cache:'no-store'});if(!response.ok)throw Error();const body=await response.json() as TrackingState;setState(body);setForm(body.tracking?{description:body.tracking.description,promisedOn:body.tracking.promisedOn??'',showBalance:body.tracking.showBalance}:null);}catch{setError(true);}},[workId]);
 useEffect(()=>{const timer=setTimeout(()=>void load(),0);return()=>clearTimeout(timer);},[load]);
 async function send(body:Record<string,unknown>){setBusy(true);setProblem('');try{const response=await fetch('/api/pro/work-tracking',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({workId,...body})});if(!response.ok){const data=await response.json().catch(()=>({}));throw Error(data.error||'');}await load();return true;}catch(cause){setProblem((cause as Error).message||t('No se pudo guardar. Reintente.','Could not save. Try again.'));return false;}finally{setBusy(false);}}
 const field='w-full min-w-0 rounded-xl border border-[#d7e1ea] bg-white p-3 text-[15px]';
 return <section data-work-tracking className="space-y-3 rounded-2xl border border-[#e5e7eb] bg-white p-4">
  <h3 className="font-bold">{t('Seguimiento para el cliente','Customer tracking')}</h3>
  {error?<div className="space-y-2"><p role="alert" className="text-sm">{t('No se pudo cargar el seguimiento.','Could not load tracking.')}</p><Button variant="secondary" onClick={()=>void load()}>{t('Reintentar','Retry')}</Button></div>
  :!state?<PanelListSkeleton rows={2} compacto/>
  :!state.tracking?<><p className="text-sm text-[#52627a]">{t('Cree un enlace privado para que su cliente vea el estado del trabajo sin iniciar sesión.','Create a private link so your customer can see the job status without signing in.')}</p><Button data-work-tracking-enable disabled={disabled||busy} onClick={()=>void send({action:'enable'})}>{t('Activar enlace de seguimiento','Turn on tracking link')}</Button></>
  :<>
   <p className="text-sm">{t('Estado actual: ','Current status: ')}<strong data-work-tracking-status>{state.tracking.status}</strong></p>
   <label className="block space-y-1 text-sm font-semibold">{t('Nota del avance (opcional)','Progress note (optional)')}<input className={field} maxLength={500} value={note} onChange={event=>setNote(event.target.value)}/></label>
   <div role="group" aria-label={t('Cambiar estado','Change status')} className="flex flex-wrap gap-2">{state.statuses.map(status=><button key={status} type="button" data-work-tracking-chip={status} aria-pressed={status===state.tracking!.status} disabled={disabled||busy||status===state.tracking!.status} onClick={()=>void send({action:'status',status,...(note.trim()?{note:note.trim()}:{})}).then(ok=>{if(ok){setChanged(status);setNote('');}})} className={pill+' '+(status===state.tracking!.status?'border-[#008bb5] bg-[#e6f6fb] text-[#007aa0]':'border-[#d7e1ea] bg-white text-[#162543]')}>{status}</button>)}</div>
   <div className="flex flex-wrap gap-2">
    {changed&&<WhatsAppSend clientId={state.clientId} phone={state.client?.phone} workId={workId} template="tracking_update" primary vars={{estado:changed,enlace:state.tracking.url}} label={t('Avisar al cliente por WhatsApp','Notify the customer by WhatsApp')}/>}
    <WhatsAppSend clientId={state.clientId} phone={state.client?.phone} workId={workId} template="tracking" vars={{enlace:state.tracking.url}} label={t('Enviar enlace por WhatsApp','Send link by WhatsApp')}/>
   </div>
   <p className="break-all text-xs text-[#52627a]">{state.tracking.url}</p>
   {form&&<details className="rounded-xl border border-[#d7e1ea] p-3"><summary className="cursor-pointer text-sm font-semibold">{t('Datos que ve el cliente','What the customer sees')}</summary><div className="mt-3 space-y-3">
    <label className="block space-y-1 text-sm font-semibold">{t('Diagnóstico o descripción','Diagnosis or description')}<textarea className={field} rows={3} maxLength={1000} value={form.description} onChange={event=>setForm({...form,description:event.target.value})}/></label>
    <label className="block space-y-1 text-sm font-semibold">{t('Fecha prometida','Promised date')}<input type="date" className={field} value={form.promisedOn} onChange={event=>setForm({...form,promisedOn:event.target.value})}/></label>
    <label className="flex items-start gap-2 text-sm"><input type="checkbox" className="mt-0.5 h-5 w-5 shrink-0" checked={form.showBalance} onChange={event=>setForm({...form,showBalance:event.target.checked})}/>{t('Mostrar el saldo pendiente','Show the pending balance')}</label>
    <div className="flex flex-wrap gap-2"><Button variant="secondary" disabled={disabled||busy} onClick={()=>void send({action:'settings',description:form.description,promisedOn:form.promisedOn||null,showBalance:form.showBalance})}>{t('Guardar datos','Save details')}</Button><Button variant="secondary" disabled={disabled||busy} onClick={()=>void send({action:'revoke'})}>{t('Desactivar enlace','Turn off link')}</Button></div>
   </div></details>}
   {!!state.events.length&&<div className="space-y-2"><h4 className="text-sm font-bold">{t('Avances','Progress')}</h4><ol className="space-y-1 text-sm">{state.events.map(event=><li key={event.id} className="break-words"><span className="font-semibold">{event.status}</span> · {new Date(event.created_at).toLocaleString(en?'en-US':'es-CR',{dateStyle:'medium',timeStyle:'short',timeZone:'America/Costa_Rica'})}{event.note&&<> · {event.note}</>}</li>)}</ol></div>}
  </>}
  {problem&&<p role="alert" className="text-sm text-red-700">{problem}</p>}
 </section>;
}

type OpenOrders={statuses:string[];orders:{workId:string;service:string;client:string;status:string;ready:boolean;balanceCents:number|null}[];pendingCents:number;readyCount:number};
/** «Órdenes abiertas»: what is pending to collect, what is ready to deliver, and each open order with its status. */
export function OpenOrdersCard(){
 const en=useLocale()==='en',t=tr(en);
 const [data,setData]=useState<OpenOrders|null>(null),[filter,setFilter]=useState<string|null>(null);
 useEffect(()=>{let active=true;fetch('/api/pro/work-tracking?open=1',{cache:'no-store'}).then(async response=>{if(!response.ok)throw Error();const body=await response.json() as OpenOrders;if(active)setData(body);}).catch(()=>undefined);return()=>{active=false;};},[]);
 if(!data?.orders.length)return null;
 const shown=data.orders.filter(order=>!filter||order.status===filter),used=data.statuses.filter(status=>data.orders.some(order=>order.status===status));
 return <section data-open-orders className="space-y-3">
  <h2 className="text-[17px] font-extrabold text-[#162543]">{t('Órdenes abiertas','Open orders')}</h2>
  <div className="grid grid-cols-2 gap-2">
   <div data-open-orders-pending className="rounded-2xl border border-[#e5e7eb] bg-white p-3"><p className="text-xs font-semibold text-[#68778d]">{t('Pendiente por cobrar','Pending to collect')}</p><p className="break-words text-lg font-extrabold tabular-nums"><CifraQueCambia valor={data.pendingCents}>{proMoney(data.pendingCents/100,en)}</CifraQueCambia></p></div>
   <div data-open-orders-ready className="rounded-2xl border border-[#e5e7eb] bg-white p-3"><p className="text-xs font-semibold text-[#68778d]">{t('Listas para entregar','Ready to deliver')}</p><p className="text-lg font-extrabold tabular-nums"><CifraQueCambia valor={data.readyCount}>{data.readyCount}</CifraQueCambia></p></div>
  </div>
  <div role="group" aria-label={t('Filtrar por estado','Filter by status')} className="flex flex-wrap gap-2">{[null,...used].map(status=><button key={status??'all'} type="button" aria-pressed={filter===status} onClick={()=>setFilter(status)} className={pill+' '+(filter===status?'border-[#008bb5] bg-[#e6f6fb] text-[#007aa0]':'border-[#d7e1ea] bg-white text-[#162543]')}>{status??t('Todas','All')}</button>)}</div>
  <ul className="space-y-2">{shown.map(order=><li key={order.workId}><button type="button" data-open-order={order.workId} onClick={()=>navigatePro('pro_agenda',{cita:order.workId})} className="block w-full rounded-2xl border border-[#e5e7eb] bg-white px-4 py-3 text-left"><span className="block break-words font-semibold text-[#162543]">{order.service}</span><span className="block break-words text-sm text-[#52627a]">{order.client} · {order.status}{order.balanceCents?' · '+t('Saldo ','Balance ')+proMoney(order.balanceCents/100,en):''}</span></button></li>)}</ul>
 </section>;
}
