// Operations (team-side extras, runs right after team): fine module permissions per role (team-roles/modules),
// working weekdays and days off per person (person-workdays), notification preferences per person
// (notification-channels: in-app only, e-mail and WhatsApp off; notification-extras: digest contents, push off;
// notification-schedule: quiet hours), saved task-centre views (task-views) and the job overview widget layout
// (overview-layout), with the same RPCs and zod schemas as those routes. Gated routes run as the workspace owner
// with p_person = the person's own user id (what the signed gate headers carry); team-roles runs as the owner.
// Nothing is sent: the digest FREQUENCY stays "off" for everyone on purpose (any other value makes the scheduled
// pro_notification_digest_tick write rows into pro_notification_outbox); never calls pro_notification_digest_simulate.
import {must,uuid,tid,appModules,crDate,TARGET} from '../lib.mjs';
import {loadTeam} from './team.mjs';

const S='operations';
// Denied actions per custom role name (the administrator can only deny; jobs can never be hidden).
const DENIES={'Supervisor de obra':{finance:['view','edit','delete','export'],sales:['delete','export'],price:['edit']},
 'Diseño':{finance:['edit','delete','export'],sales:['delete']},'Solo lectura':{finance:['export'],sales:['export'],lead:['export']},'Administración':{settings:['edit','delete']}};
// Working weekdays (0 = Sunday) and days off (offsets from the anchor) per person ('owner' or team key).
const WORKDAYS={owner:[1,2,3,4,5,6],supervisor:[1,2,3,4,5,6],diseno:[1,2,3,4],administracion:null,gerencia:null,lectura:null};
const DAYS_OFF={supervisor:[26,33],diseno:[22,23,24,25],administracion:[-14],gerencia:[30,31]};
const EVENTS=['task_assigned','task_due','client_message','quote_accepted','quote_changes','invoice_paid','invoice_overdue','bid_received','daily_log_missing','payment_plan_due','selection_decided'];
// In-app events per person (everything else off) and the events summarised in the (unsent) digest.
const NOTIFY={owner:{inApp:EVENTS,digest:['quote_accepted','invoice_paid','invoice_overdue','payment_plan_due'],quiet:['19:00','06:30',true]},
 gerencia:{inApp:EVENTS,digest:['task_due','invoice_overdue','daily_log_missing'],quiet:['20:00','06:00',true]},
 administracion:{inApp:['quote_accepted','quote_changes','invoice_paid','invoice_overdue','payment_plan_due','bid_received'],digest:['invoice_overdue','payment_plan_due'],quiet:['18:00','07:00',true]},
 supervisor:{inApp:['task_assigned','task_due','daily_log_missing','selection_decided'],digest:['task_due'],quiet:['18:30','05:30',false]},
 diseno:{inApp:['task_assigned','task_due','client_message','selection_decided'],digest:['selection_decided'],quiet:['19:00','07:00',true]},
 lectura:{inApp:['task_assigned'],digest:[],quiet:['18:00','08:00',true]}};
const all=s=>({status:'open',timing:'all',q:'',job:'',assignee:'',...s});
const VIEWS={owner:[['atrasadas','Tareas atrasadas',all({timing:'overdue'})],['grecia','Casa en Grecia',all({job:tid('p5')})],['esteban','Tareas de Esteban',all({assignee:'Esteban Vargas Solano'})],['hechas','Terminadas',all({status:'done'})]],
 supervisor:[['mias','Mis tareas abiertas',all({assignee:'Esteban Vargas Solano'})],['semana','Próximas tareas',all({timing:'upcoming'})]],
 gerencia:[['entregas','Entregas',all({q:'entrega'})],['atrasadas','Atrasadas',all({timing:'overdue'})]],
 diseno:[['mias','Mis tareas',all({assignee:'Valeria Mora Céspedes'})]]};
const LAYOUTS={owner:{order:['next','finance','schedule','client','activity','open'],hidden:[]},
 supervisor:{order:['schedule','next','open','activity','client','finance'],hidden:['finance']},
 administracion:{order:['finance','client','open','next','schedule','activity'],hidden:[]},
 diseno:{order:['next','schedule','open','client','activity','finance'],hidden:['finance']}};

export async function seed(ctx){
 const {db,apply,owner,anchor,log}=ctx;
 const app=appModules("export {modulePermissionsMutationSchema,normalizeDenies} from './src/lib/pro/module-permissions';export {personWorkdaysMutationSchema} from './src/lib/pro/work-calendar';export {notificationChannelsSaveSchema,taskViewMutationSchema} from './src/lib/pro/operations';export {scheduleSaveSchema} from './src/lib/pro/notification-adapters';export {notificationExtrasSaveSchema} from './src/lib/pro/notification-extras';export {overviewLayoutInputSchema} from './src/lib/pro/round8';");
 const team=ctx.team??await loadTeam(ctx);
 // Target mode: the owner's own working days, notification settings and overview layout are personal settings of a real
 // account, so they are left as they are (saved views are added, never replaced).
 const who=k=>k==='owner'?owner:team[k]?.memberId?team[k].userId:null;
 const personal=k=>!(TARGET&&k==='owner');// only active company members (dry run before team applies)
 const rpc=(label,fn,args)=>must(label,db.rpc(fn,args));
 const done={permissions:0,workdays:0,daysOff:0,notify:0,views:0,layouts:0};const counts={};
 const same=(a,b)=>JSON.stringify(a)===JSON.stringify(b);

 // 1. Module permissions (one company document; subjects keyed by custom role id).
 const perms=await rpc('permissions read','pro_module_permissions_read',{p_actor:owner,p_owner:owner});
 const want={...perms.denies};for(const [name,mods] of Object.entries(DENIES)){const s=perms.subjects.find(x=>x.kind==='custom'&&x.name===name);if(s)want[s.key]=mods;}
 const denies=app.normalizeDenies(want);counts.operations_permission_roles=Object.keys(DENIES).length;
 const canon=d=>Object.fromEntries(Object.entries(d).sort().map(([k,v])=>[k,Object.fromEntries(Object.entries(v).sort().map(([m,a])=>[m,[...a].sort()]))]));
 if(!same(canon(denies),canon(app.normalizeDenies(perms.denies)))){done.permissions++;
  if(apply)await rpc('permissions','pro_module_permissions_mutate',{p_actor:owner,p_owner:owner,p_input:app.modulePermissionsMutationSchema.parse({action:'save',actionId:uuid(`${S}:permissions:r${perms.revision}`),revision:perms.revision,denies})});}

 // 2. Working weekdays and days off (owner writes for everyone; the person list comes from the reader).
 const people=(await rpc('workdays read','pro_person_workdays_read',{p_owner:owner,p_person:owner})).people;
 let daysOffAvailable=true;
 for(const [k,days] of Object.entries(WORKDAYS)){if(!personal(k))continue;const p=people.find(x=>x.personId===who(k));if(!p||!days)continue;
  if(!same(p.workDays,days)){done.workdays++;if(apply)await rpc('workdays '+k,'pro_person_workdays_save',{p_owner:owner,p_person:owner,p_input:app.personWorkdaysMutationSchema.parse({action:'set',personId:p.personId,revision:p.revision,workDays:days})});}}
 for(const [k,offsets] of Object.entries(DAYS_OFF)){if(!personal(k))continue;const p=people.find(x=>x.personId===who(k));if(!p)continue;
  const list=offsets.map(o=>crDate(anchor,o)).sort();if(same([...(p.daysOff??[])].sort(),list))continue;done.daysOff++;if(!apply||!daysOffAvailable)continue;
  const {error}=await db.rpc('pro_person_days_off_save',{p_owner:owner,p_person:owner,p_input:app.personWorkdaysMutationSchema.parse({action:'days_off',personId:p.personId,revision:p.daysOffRevision??0,daysOff:list})});
  if(error?.code==='PGRST202'||error?.code==='42883'){daysOffAvailable=false;log(S,'days off writer missing on this database (migration 561); skipped');continue;}if(error)throw new Error(`days off ${k}: ${error.message}`);}
 counts.operations_workdays=Object.values(WORKDAYS).filter(Boolean).length;counts.operations_days_off=Object.keys(DAYS_OFF).length;

 // 3. Notification preferences per person (stored only: in-app on/off, e-mail/WhatsApp/push always off, digest frequency off).
 for(const [k,n] of Object.entries(NOTIFY)){const person=personal(k)?who(k):null;if(!person)continue;
  const settings=await rpc('settings read','pro_notification_settings_json',{p_owner:owner,p_person:person});
  const channels=await rpc('channels read','pro_notification_channels_read',{p_owner:owner,p_person:person});
  const prefs=Object.fromEntries(EVENTS.map(e=>[e,{inApp:n.inApp.includes(e),email:false,whatsapp:false}]));
  const curPrefs=Object.fromEntries(EVENTS.map(e=>[e,{inApp:!!settings.prefs?.[e]?.inApp,email:!!settings.prefs?.[e]?.email,whatsapp:!!channels.whatsapp?.[e]}]));
  if(!same(prefs,curPrefs)||settings.dueSoonDays!==2||settings.overdueGraceDays!==1){done.notify++;
   if(apply)await rpc('channels '+k,'pro_notification_channels_save',{p_owner:owner,p_person:person,p_input:app.notificationChannelsSaveSchema.parse({actionId:uuid(`${S}:channels:${k}:r${settings.revision}:${channels.revision}`),revision:settings.revision,channelRevision:channels.revision,dueSoonDays:2,overdueGraceDays:1,prefs})});}
  const sched=await rpc('schedule read','pro_notification_schedule_read',{p_owner:owner,p_person:person});
  const [qs,qe,qw]=n.quiet;
  if(!sched.quietEnabled||sched.quietStart!==qs||sched.quietEnd!==qe||sched.quietWeekends!==qw||sched.digestFrequency!=='off'){done.notify++;
   if(apply)await rpc('schedule '+k,'pro_notification_schedule_save',{p_owner:owner,p_person:person,p_input:app.scheduleSaveSchema.parse({actionId:uuid(`${S}:schedule:${k}:r${sched.revision}`),revision:sched.revision,quietEnabled:true,quietStart:qs,quietEnd:qe,quietWeekends:qw,digestFrequency:'off',digestHour:7,digestWeekday:1})});}
  const extras=await rpc('extras read','pro_notification_extras_read',{p_owner:owner,p_person:person});
  const digest=Object.fromEntries(EVENTS.map(e=>[e,n.digest.includes(e)])),push=Object.fromEntries(EVENTS.map(e=>[e,false]));
  if(!same(EVENTS.map(e=>!!extras.digest?.[e]),EVENTS.map(e=>digest[e]))||EVENTS.some(e=>extras.push?.[e])){done.notify++;
   if(apply)await rpc('extras '+k,'pro_notification_extras_save',{p_owner:owner,p_person:person,p_input:app.notificationExtrasSaveSchema.parse({revision:extras.revision,digest,push})});}
 }
 counts.operations_notification_people=Object.keys(NOTIFY).length;

 // 4. Saved task-centre views per person.
 for(const [k,views] of Object.entries(VIEWS)){const person=who(k);if(!person)continue;
  let cur=await rpc('views read','pro_task_views_read',{p_owner:owner,p_person:person});
  for(const [vk,name,filters] of views){const viewId=uuid(`${S}:view:${k}:${vk}`);if(cur.items.some(v=>v.id===viewId))continue;done.views++;if(!apply)continue;
   const r=await rpc('view '+k+vk,'pro_task_views_mutate',{p_owner:owner,p_person:person,p_input:app.taskViewMutationSchema.parse({action:'save',actionId:uuid(`${S}:view:${k}:${vk}:save`),viewId,revision:cur.revision,name,filters})});
   cur={...cur,revision:r.revision};}
 }
 counts.operations_task_views=Object.values(VIEWS).flat().length;

 // 5. Job overview widget layout per person.
 for(const [k,layout] of Object.entries(LAYOUTS)){const person=personal(k)?who(k):null;if(!person)continue;
  const cur=await rpc('layout read','pro_overview_layout_read',{p_actor:owner,p_person:person});
  if(cur.custom&&same(cur.layout,layout))continue;done.layouts++;
  if(apply)await rpc('layout '+k,'pro_overview_layout_save',{p_actor:owner,p_person:person,p_input:app.overviewLayoutInputSchema.parse({action:'save',actionId:uuid(`${S}:layout:${k}:r${cur.revision}`),revision:cur.revision,layout})});
 }
 counts.operations_layouts=Object.keys(LAYOUTS).length;
 Object.assign(ctx.counts,counts);
 log(S,`${apply?'written':'would write'}: ${JSON.stringify(done)}`);
}
