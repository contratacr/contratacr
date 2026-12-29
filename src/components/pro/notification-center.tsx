'use client';
import {notificationChannelsSchema} from '@/lib/pro/operations';
import {useProInternalTester} from './coming-soon-gate';
import {useCallback,useEffect,useRef,useState} from 'react';
import {useLocale} from 'next-intl';
import {Bell,CalendarClock,CheckSquare,CircleCheck,CreditCard,FilePen,MessageCircle,NotebookPen,Palette,Receipt,Truck,type LucideIcon} from 'lucide-react';
import {NotificationSchedule} from './notification-schedule';
import {Button} from '@/components/ui/button';
import {navigatePro,openProSection} from '@/lib/pro/navigation';
import {proMoney} from '@/lib/pro/money';
import {readableTitle} from '@/lib/pro/readable-title';
import {proCount} from '@/lib/pro/plural';
import {inNotificationTab,notificationTabLabels,notificationTabs,type NotificationTab} from '@/lib/pro/notification-tabs';
import {useProSearchParams} from './use-pro-search-params';
import {useProSimpleModeState} from '@/lib/pro/simple-mode-client';
import {notificationExtrasSchema,type NotificationExtras} from '@/lib/pro/notification-extras';
import {notificationEvents,notificationPageSchema,type NotificationEvent,type NotificationItem,type NotificationSettings} from '@/lib/pro/round9';
import {PanelEmptyState,PanelListSkeleton} from '@/components/ui/content-loading';
import {CardActionsMenu} from '@/components/dashboard/card-actions-menu';
import {StatusFilterTabs} from '@/components/dashboard/status-filter-tabs';
import {Desplegable} from '@/components/ui/desplegable';
import {FilaInterruptor} from '@/components/ui/fila-interruptor';
import {FilaPlegable} from '@/components/ui/fila-plegable';
import {ProRecordCard} from './record-card';
import {ProSectionActions} from './section-actions';

/**
 * Round 9: in-app notification center (Avisos) per person, with preferences per event type, a
 * reminder schedule and an email channel that only stores mock drafts (never sent).
 */
export const PRO_NOTIFICATIONS_CHANGED='ccr:pro-notifications-changed';
const eventLabels:Record<NotificationEvent,[string,string]>={task_assigned:['Tarea asignada','Task assigned'],task_due:['Tarea por vencer o vencida','Task due soon or overdue'],client_message:['Mensaje del cliente','Customer message'],quote_accepted:['Cotización aceptada','Quote accepted'],quote_changes:['Cambios pedidos a una cotización','Quote changes requested'],invoice_paid:['Pago registrado en un cobro','Invoice payment recorded'],invoice_overdue:['Cuota vencida','Installment overdue'],bid_received:['Oferta de proveedor recibida','Vendor bid received'],daily_log_missing:['Falta la bitácora de ayer','Yesterday’s daily log is missing'],payment_plan_due:['Cuota del plan de pagos por vencer','Payment plan installment due soon'],selection_decided:['Decisión del cliente en una selección','Customer decision on a selection']};
const eventIcons:Record<NotificationEvent,LucideIcon>={task_assigned:CheckSquare,task_due:CalendarClock,client_message:MessageCircle,quote_accepted:CircleCheck,quote_changes:FilePen,invoice_paid:Receipt,invoice_overdue:CreditCard,bid_received:Truck,daily_log_missing:NotebookPen,payment_plan_due:CreditCard,selection_decided:Palette};
async function send(body:object){const r=await fetch('/api/pro/notifications',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)});const data=await r.json().catch(()=>({}));if(!r.ok)throw Object.assign(Error(data.error||'error'),{status:r.status});window.dispatchEvent(new Event(PRO_NOTIFICATIONS_CHANGED));return data;}
export function openNotification(item:NotificationItem,en:boolean){
 const link=item.link,tab=typeof link.tab==='string'?link.tab:'pro_tools',extra:Record<string,string>={};
 for(const key of ['cita','vistaTrabajo','estimacionPrivada'])if(typeof link[key]==='string')extra[key]=link[key] as string;
 openProSection(tab,extra,en);
}
export function NotificationCenter(){
 const en=useLocale()==='en',t=(es:string,english:string)=>en?english:es,tester=useProInternalTester();
 const params=useProSearchParams(),[tab,setTab]=useState<NotificationTab>(()=>{const value=params.get('pestana');return value==='comments'||value==='general'?value:'all';});
 // Reaching this section again from the Messages flyout only changes the URL: follow it without remounting.
 const tabParam=params.get('pestana'),[seenTabParam,setSeenTabParam]=useState(tabParam);
 if(tabParam!==seenTabParam){setSeenTabParam(tabParam);setTab(tabParam==='comments'||tabParam==='general'?tabParam:'all');}
 // «Mensajes» of the menu is its own section: what customers wrote, without the kinds of notice nor their preferences, which belong to
 // «Avisos». In «Modo sencillo» both are one screen («Avisos y mensajes»).
 const simple=useProSimpleModeState(),messagesOnly=tabParam==='comments'&&simple!==true;
 const [view,setView]=useState<'unread'|'all'>('unread'),[items,setItems]=useState<NotificationItem[]>([]),[next,setNext]=useState<{at:string;id:string}|null>(null);
 const [unread,setUnread]=useState(0),[settings,setSettings]=useState<NotificationSettings|null>(null),[draft,setDraft]=useState<NotificationSettings|null>(null);
 const [loading,setLoading]=useState(true),[error,setError]=useState(''),[notice,setNotice]=useState(''),[busy,setBusy]=useState(false),sequence=useRef(0);
 // Ronda F2-C (row 24): WhatsApp per event, stored with in-app/email (ContrataCR sends nothing).
 const [channels,setChannels]=useState<{revision:number;whatsapp:Record<string,boolean>}|null>(null),[wa,setWa]=useState<Record<string,boolean>>({});
 // Area A: daily digest and push columns of the matrix (stored, nothing is sent outside the app).
 const [extras,setExtras]=useState<NotificationExtras|null>(null),[digest,setDigest]=useState<Record<string,boolean>>({}),[push,setPush]=useState<Record<string,boolean>>({});
 const loadExtras=useCallback(async()=>{try{const r=await fetch('/api/pro/notification-extras',{cache:'no-store'});if(!r.ok)throw Error();const x=notificationExtrasSchema.parse(await r.json());setExtras(x);setDigest(x.digest);setPush(x.push);}catch{setExtras(null);}},[]);
 useEffect(()=>{const timer=setTimeout(()=>void loadExtras(),0);return()=>clearTimeout(timer);},[loadExtras]);
 const loadChannels=useCallback(async()=>{try{const r=await fetch('/api/pro/notification-channels',{cache:'no-store'});if(!r.ok)throw Error();const c=notificationChannelsSchema.parse(await r.json());setChannels(c);setWa(c.whatsapp);}catch{setChannels(null);}},[]);
 useEffect(()=>{const timer=setTimeout(()=>void loadChannels(),0);return()=>clearTimeout(timer);},[loadChannels]);
 const [loadedView,setLoadedView]=useState<string|null>(null);
 const load=useCallback(async(after:{at:string;id:string}|null=null)=>{
  const request=++sequence.current;setLoading(true);setError('');
  try{const r=await fetch('/api/pro/notifications?'+new URLSearchParams({view,...(after?{afterAt:after.at,afterId:after.id}:{})}),{cache:'no-store'});const body=await r.json();if(!r.ok)throw Error(body.error);const page=notificationPageSchema.parse(body);
   if(request!==sequence.current)return;setItems(old=>after?[...old,...page.items]:page.items);setNext(page.next);setUnread(page.unread);setLoadedView(view);setSettings(page.settings);setDraft(old=>old&&old.revision===page.settings.revision?old:page.settings);}
  catch{if(request===sequence.current)setError(t('No se pudieron cargar los avisos.','Notifications could not be loaded.'));}
  finally{if(request===sequence.current)setLoading(false);}
 // eslint-disable-next-line react-hooks/exhaustive-deps
 },[view]);
 useEffect(()=>{const timer=setTimeout(()=>void load(),0);return()=>clearTimeout(timer);},[load]);
 async function mark(ids:string[],action:'read'|'unread'|'read_all'){
  setBusy(true);setNotice('');try{await send(action==='read_all'?{action,actionId:crypto.randomUUID()}:{action,actionId:crypto.randomUUID(),ids});await load();}catch{setError(t('No se pudo actualizar. Intente de nuevo.','Could not update. Try again.'));}finally{setBusy(false);}
 }
 async function open(item:NotificationItem){if(!item.read){try{await send({action:'read',actionId:crypto.randomUUID(),ids:[item.id]});}catch{}}openNotification(item,en);}
 async function save(){
  if(!draft)return;setBusy(true);setNotice('');setError('');
  try{if(channels){const prefs=Object.fromEntries(Object.keys(channels.whatsapp).map(event=>[event,{inApp:draft.prefs[event as NotificationEvent]?.inApp??true,email:draft.prefs[event as NotificationEvent]?.email??false,whatsapp:wa[event]??false}]));
    const r=await fetch('/api/pro/notification-channels',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({actionId:crypto.randomUUID(),revision:draft.revision,channelRevision:channels.revision,dueSoonDays:draft.dueSoonDays,overdueGraceDays:draft.overdueGraceDays,prefs})});
    const data=await r.json().catch(()=>({}));if(!r.ok)throw Object.assign(Error(data.error||'error'),{status:r.status});const c=notificationChannelsSchema.parse(data.channels);setChannels(c);setWa(c.whatsapp);setSettings(data.settings);setDraft(data.settings);window.dispatchEvent(new Event(PRO_NOTIFICATIONS_CHANGED));}
   else{const result=await send({action:'settings',actionId:crypto.randomUUID(),revision:draft.revision,dueSoonDays:draft.dueSoonDays,overdueGraceDays:draft.overdueGraceDays,prefs:draft.prefs});setSettings(result.settings);setDraft(result.settings);}
   if(extras&&extrasChanged){const r=await fetch('/api/pro/notification-extras',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({revision:extras.revision,digest,push})});const data=await r.json().catch(()=>({}));if(!r.ok)throw Object.assign(Error(data.error||'error'),{status:r.status});const x=notificationExtrasSchema.parse(data);setExtras(x);setDigest(x.digest);setPush(x.push);}
   setNotice(t('Preferencias guardadas.','Preferences saved.'));await load();}
  catch(e){setError((e as {status?:number}).status===409?t('Sus preferencias cambiaron en otra pestaña. Recargue antes de guardar.','Your preferences changed in another tab. Reload before saving.'):t('No se pudieron guardar las preferencias.','Preferences could not be saved.'));}
  finally{setBusy(false);}
 }
 const shownItems=items.filter(item=>inNotificationTab(item.event,tab)),shownUnread=shownItems.filter(item=>!item.read);
 // A page may bring none of this kind while there are more behind it: keep looking before saying there are none.
 const looking=!shownItems.length&&!!next&&!error;
 useEffect(()=>{if(!looking||loading)return;const timer=setTimeout(()=>void load(next),0);return()=>clearTimeout(timer);},[looking,loading,next,load]);
 const date=(value:string)=>new Intl.DateTimeFormat(en?'en-US':'es-CR',{dateStyle:'medium',timeStyle:'short',timeZone:'America/Costa_Rica'}).format(new Date(value));
 const detail=(item:NotificationItem)=>{
  if(item.event==='invoice_paid'&&/^\d+$/.test(item.body))return proMoney(Number(item.body)/100,en);
  if(item.event==='daily_log_missing'){const logDay=typeof item.link.date==='string'?item.link.date:'';return [item.title,logDay?t('Hubo trabajo el ','There was work on ')+new Intl.DateTimeFormat(en?'en-US':'es-CR',{dateStyle:'medium',timeZone:'UTC'}).format(new Date(logDay+'T12:00:00Z'))+t(' y no hay entrada en la bitácora.',' and there is no daily log entry.'):''].filter(Boolean).join(' · ');}
  if(item.event==='task_due'){const due=typeof item.link.due==='string'?item.link.due:'';const label=due?new Intl.DateTimeFormat(en?'en-US':'es-CR',{dateStyle:'medium',timeZone:'UTC'}).format(new Date(due+'T12:00:00Z')):'';return [item.body,item.link.overdue?t('Vencida','Overdue')+(label?' · '+label:''):t('Vence','Due')+(label?' '+label:'')].filter(Boolean).join(' · ');}
  if(item.event==='selection_decided')return [item.link.decision==='approve'?t('El cliente aprobó una opción','The customer approved an option'):t('El cliente pidió cambios','The customer asked for changes'),item.body].filter(Boolean).join(' · ');
  if(item.event==='payment_plan_due'){const cents=typeof item.link.amountCents==='number'?item.link.amountCents:null;const due=typeof item.link.due==='string'?item.link.due:'';return [item.title,t('Vence','Due')+(due?' '+new Intl.DateTimeFormat(en?'en-US':'es-CR',{dateStyle:'medium',timeZone:'UTC'}).format(new Date(due+'T12:00:00Z')):''),cents!==null?proMoney(cents/100,en):null].filter(Boolean).join(' · ');}
  if(item.event==='invoice_overdue'){const cents=typeof item.link.amountCents==='number'?item.link.amountCents:null;return [t('Vencida','Overdue'),item.body,cents!==null?proMoney(cents/100,en):null].filter(Boolean).join(' · ');}
  return item.body;
 };
 const extrasChanged=!!extras&&notificationEvents.some(event=>(digest[event]??false)!==(extras.digest[event]??false)||(push[event]??false)!==(extras.push[event]??false));
 const changed=extrasChanged||!!draft&&!!settings&&JSON.stringify(draft)!==JSON.stringify(settings)||!!channels&&notificationEvents.some(event=>(wa[event]??false)!==(channels.whatsapp[event]??false));
 return <section data-notification-center className="min-w-0 space-y-6">
  {(messagesOnly?shownUnread.length:unread)>0&&<ProSectionActions><CardActionsMenu key={String(busy)} keyboardNavigation placement="down" label={messagesOnly?t('Opciones de mensajes','Message options'):t('Opciones de avisos','Notification options')} triggerClassName="h-11 w-11 border-0 hover:border-transparent" actions={busy?[]:[{label:t('Marcar todo como leído','Mark all as read'),onClick:()=>void (messagesOnly?mark(shownUnread.slice(0,100).map(item=>item.id),'read'):mark([],'read_all'))}]}/></ProSectionActions>}
  <div className="space-y-2.5">
   <div role="group" aria-label={messagesOnly?t('Mostrar mensajes','Show messages'):t('Mostrar avisos','Show notifications')} data-notification-view><StatusFilterTabs tabs={[{id:'unread'},{id:'all'}]} value={view} onChange={value=>setView(value==='all'?'all':'unread')} labelFor={value=>value==='unread'?t('Sin leer','Unread')+(messagesOnly?shownUnread.length&&!next?` (${shownUnread.length})`:'':unread?` (${unread})`:''):t('Todos','All')} variant="pills" limpiable={false}/></div>
   {!messagesOnly&&<div role="group" aria-label={t('Tipo de aviso','Notification type')} data-notification-tabs><StatusFilterTabs tabs={notificationTabs.map(id=>({id}))} value={tab} onChange={value=>setTab(value as NotificationTab)} counts={Object.fromEntries(notificationTabs.map(value=>[value,items.filter(item=>!item.read&&inNotificationTab(item.event,value)).length]).filter(([,count])=>Number(count)>0))} labelFor={value=>notificationTabLabels[value as NotificationTab][en?1:0]} variant="chips" limpiable={false}/></div>}
  </div>
  {error&&<p role="alert" className="rounded-xl bg-red-50 p-3 text-sm text-red-700">{error} <Button type="button" variant="secondary" onClick={()=>void load()}>{t('Reintentar','Retry')}</Button></p>}
  {(looking||loading&&!items.length&&loadedView!==view)&&<PanelListSkeleton compacto rows={3} />}
  {(!loading||loadedView===view)&&!looking&&!shownItems.length&&!error&&<div data-notification-empty><PanelEmptyState icon={messagesOnly?MessageCircle:Bell} tamano="compacto" title={messagesOnly?view==='unread'?t('No tiene mensajes sin leer','You have no unread messages'):t('Todavía no hay mensajes','No messages yet'):view==='unread'?t('No tiene avisos sin leer','You have no unread notifications'):t('Todavía no hay avisos','No notifications yet')} description={messagesOnly?t('Aquí verá lo que sus clientes le escriban sobre sus proyectos y cotizaciones.','What your customers write about their projects and quotes appears here.'):t('Aquí verá los mensajes de sus clientes, las tareas por vencer y los pagos.','Messages from your customers, tasks that are due and payments appear here.')}/></div>}
  {shownItems.length>0&&<ul data-notification-list className="min-w-0 space-y-2.5">{shownItems.map(item=><li key={item.id} data-notification={item.event} data-notification-read={item.read?'':undefined} className={item.read?undefined:'[&_[data-pro-record-card]]:border-[#9fd9ea] [&_[data-pro-record-card]]:bg-[#f3fbfe]'}>
   <ProRecordCard icon={eventIcons[item.event]} title={readableTitle(item.title,en)} subtitle={<>{eventLabels[item.event][en?1:0]}{detail(item)&&<span className="block">{readableTitle(detail(item),en)}</span>}</>} meta={<>{!item.read&&<span className="font-bold text-[#0077a3]">{t('Sin leer','Unread')} · </span>}{date(item.createdAt)}{item.emailDraft?' · '+t('Borrador de correo guardado (no enviado)','Email draft saved (not sent)'):''}</>} onOpen={()=>void open(item)} openLabel={t('Abrir aviso','Open notification')} actionsLabel={t('Opciones del aviso: ','Notification options: ')+item.title} actions={busy?[]:[{label:item.read?t('Marcar sin leer','Mark unread'):t('Marcar como leído','Mark as read'),onClick:()=>void mark([item.id],item.read?'unread':'read')}]}/>
  </li>)}</ul>}
  {next&&!looking&&<Button type="button" variant="secondary" disabled={loading} onClick={()=>void load(next)}>{t('Ver más','Show more')}</Button>}
  {draft&&!messagesOnly&&<FilaPlegable titulo={t('Preferencias de avisos','Notification preferences')} atributos={{'data-notification-settings':''}}><div className="min-w-0 space-y-4">
   <div><p className="text-sm text-[#52627a]">{tester===false?t('Son solo suyas. Hoy los avisos llegan dentro de la app. Correo, WhatsApp, resumen diario y push: Próximamente.','They are yours only. Today notifications arrive inside the app. E-mail, WhatsApp, daily digest and push: coming soon.'):t('Son solo suyas. Solo los avisos en la app se entregan. El correo guarda un borrador para que usted lo revise y WhatsApp solo guarda su preferencia: ContrataCR no envía correos, mensajes de WhatsApp ni notificaciones push desde aquí.','They are yours only. Only in-app notifications are delivered. Email saves a draft for you to review and WhatsApp only stores your preference: ContrataCR does not send email, WhatsApp messages or push notifications from here.')}</p></div>
   <div className="min-w-0 divide-y divide-[#eef2f6]">{notificationEvents.map(event=>!tester?<div key={event} data-notification-pref={event} className="py-1"><FilaInterruptor titulo={eventLabels[event][en?1:0]} checked={draft.prefs[event]?.inApp??true} onChange={value=>setDraft({...draft,prefs:{...draft.prefs,[event]:{...(draft.prefs[event]??{inApp:true,email:false}),inApp:value}}})}/></div>:<div key={event} data-notification-pref={event} className="flex min-w-0 flex-wrap items-center justify-between gap-2 py-2">
    <span className="min-w-0 break-words text-sm font-semibold">{eventLabels[event][en?1:0]}</span>
    <span className="flex flex-wrap gap-4 text-sm">{(['inApp','email'] as const).map(channel=><label key={channel} className="flex min-h-11 items-center gap-2"><input type="checkbox" className="h-5 w-5" checked={draft.prefs[event]?.[channel]??channel==='inApp'} onChange={e=>setDraft({...draft,prefs:{...draft.prefs,[event]:{...(draft.prefs[event]??{inApp:true,email:false}),[channel]:e.target.checked}}})}/>{channel==='inApp'?t('En la app','In app'):t('Borrador de correo','Email draft')}</label>)}{channels&&<label className="flex min-h-11 items-center gap-2"><input type="checkbox" data-notification-whatsapp={event} className="h-5 w-5" checked={wa[event]??false} onChange={e=>setWa({...wa,[event]:e.target.checked})}/>{t('WhatsApp (no se envía)','WhatsApp (not sent)')}</label>}{extras&&<><label className="flex min-h-11 items-center gap-2"><input type="checkbox" data-notification-digest={event} className="h-5 w-5" checked={digest[event]??false} onChange={e=>setDigest({...digest,[event]:e.target.checked})}/>{t('Resumen diario','Daily digest')}</label><label className="flex min-h-11 items-center gap-2"><input type="checkbox" data-notification-push={event} className="h-5 w-5" checked={push[event]??false} onChange={e=>setPush({...push,[event]:e.target.checked})}/>{t('Push (no se envía)','Push (not sent)')}</label></>}</span>
   </div>)}</div>
   <div className="grid min-w-0 gap-3 sm:grid-cols-2">
    <label className="text-sm font-medium text-[#374151]">{t('Recordar tareas antes del vencimiento','Remind me about tasks before they are due')}<span className="mt-1 block font-normal"><Desplegable aria-label={t('Recordar tareas antes del vencimiento','Remind me about tasks before they are due')} value={draft.dueSoonDays} onChange={e=>setDraft({...draft,dueSoonDays:Number(e.target.value)})}>{[0,1,2,3,5,7,14].map(days=><option key={days} value={days}>{days===0?t('El mismo día','On the due date'):proCount(days,en,['día antes','días antes'],['day before','days before'])}</option>)}</Desplegable></span></label>
    <label className="text-sm font-medium text-[#374151]">{t('Avisar cuotas vencidas después de','Notify overdue installments after')}<span className="mt-1 block font-normal"><Desplegable aria-label={t('Avisar cuotas vencidas después de','Notify overdue installments after')} value={draft.overdueGraceDays} onChange={e=>setDraft({...draft,overdueGraceDays:Number(e.target.value)})}>{[0,1,3,7,15,30].map(days=><option key={days} value={days}>{days===0?t('El día siguiente al vencimiento','The day after it is due'):proCount(days,en,['día de gracia','días de gracia'],['grace day','grace days'])}</option>)}</Desplegable></span></label>
   </div>
   {notice&&<p role="status" className="text-sm text-[#0f7a3d]">{notice}</p>}
   <div className="flex flex-wrap justify-end gap-2"><Button type="button" variant="secondary" disabled={busy||!changed} onClick={()=>{setDraft(settings);if(channels)setWa(channels.whatsapp);if(extras){setDigest(extras.digest);setPush(extras.push);}}}>{t('Descartar cambios','Discard changes')}</Button><Button type="button" disabled={busy||!changed} onClick={()=>void save()}>{busy?t('Guardando…','Saving…'):t('Guardar preferencias','Save preferences')}</Button></div>
  </div></FilaPlegable>}
  {!messagesOnly&&<NotificationSchedule/>}
 </section>;
}
/** Header bell of the Pro space: unread count (polled every 60 s and on focus); opens Avisos. */
export function NotificationBell(){
 const en=useLocale()==='en',[unread,setUnread]=useState<number|null>(null);
 useEffect(()=>{let alive=true;const load=()=>document.visibilityState==='hidden'?undefined:fetch('/api/pro/notifications?view=count',{cache:'no-store'}).then(r=>r.ok?r.json():null).then(body=>{if(alive&&body&&typeof body.unread==='number')setUnread(body.unread);}).catch(()=>{});
  void load();const timer=setInterval(load,60000);window.addEventListener('focus',load);document.addEventListener('visibilitychange',load);window.addEventListener(PRO_NOTIFICATIONS_CHANGED,load);
  return()=>{alive=false;clearInterval(timer);window.removeEventListener('focus',load);document.removeEventListener('visibilitychange',load);window.removeEventListener(PRO_NOTIFICATIONS_CHANGED,load);};},[]);
 const label=en?(unread?`Notifications, ${unread} unread`:'Notifications'):(unread?`Avisos, ${unread} sin leer`:'Avisos');
 return <button type="button" data-pro-notification-bell aria-label={label} onClick={()=>navigatePro('pro_notifications')} className="relative flex h-11 w-11 items-center justify-center rounded-xl border border-[#d7e1ea] bg-white text-[#162543] hover:bg-[#f3f8fb]"><Bell className="h-5 w-5"/>{!!unread&&<span data-pro-notification-count className="absolute -right-1.5 -top-1.5 min-w-5 rounded-full bg-[#e5484d] px-1.5 text-center text-xs font-bold leading-5 text-white">{unread>99?'99+':unread}</span>}</button>;
}
