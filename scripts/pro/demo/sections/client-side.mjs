// Client side of p1 (Gabriela Rojas Vargas, the linked client account; client.mjs creates the link): the customer
// view configured and shared (/api/pro/client-dashboard), progress updates shared with her (/api/pro/work-updates),
// a message thread written by both sides as each account (/api/pro/work-messages), her decisions on the published
// selections (approve / request changes, as the client with her requestId, /api/pro/selections), the orders and
// the allowance the owner records after her approval (/api/pro/selections-tracking, /api/pro/allowances), and the
// final delivery report (/api/pro/work-delivery). Runs after selections. Every writer stores rows only; none sends
// e-mail, push or SMS (the other side sees it in the app). Messages, updates and approvals carry the database time
// (now()): they cannot be backdated through the writers, so they are posted in conversation order.
// Delivery: publishing needs a completed project, and p1 is in progress, so p1 gets a draft. If the workspace has a
// completed project of the same client (c1), it is linked the same way client.mjs does it and its final report is
// published and acknowledged by the client.
import crypto from 'node:crypto';
import {uuid,tid,must,crDate,appModules} from '../lib.mjs';
import {loadClientLinks} from './client.mjs';
import {k as selKey} from './selections.mjs';

const S='client-side';
const k=(...p)=>uuid([S,...p].join(':'));
const canon=v=>Array.isArray(v)?v.map(canon):v&&typeof v==='object'?Object.fromEntries(Object.keys(v).sort().map(key=>[key,canon(v[key])])):v;
const same=(a,b)=>JSON.stringify(canon(a))===JSON.stringify(canon(b));
const h=v=>crypto.createHash('sha256').update(JSON.stringify(v)).digest('hex').slice(0,16);
const C=colones=>Math.round(colones*100);
const P1=tid('p1');
const DASHBOARD={showUpdates:true,showDailyLogs:true,showFiles:true,showAllowances:true,showSelections:true,showSchedule:true,showPunchlist:true,showContracts:true,showMoodBoards:true,showFinances:true,showPaymentPlan:true,
 welcomeText:'Bienvenida, doña Gabriela. Aquí puede revisar los avances de la cocina y el baño principal, aprobar los acabados en Selecciones y consultar los archivos, el cronograma y los pagos del proyecto. Si tiene alguna consulta, escríbanos en Mensajes.'};
const COLS={showUpdates:'show_updates',showDailyLogs:'show_daily_logs',showFiles:'show_files',showAllowances:'show_allowances',showSelections:'show_selections',showSchedule:'show_schedule',showPunchlist:'show_punchlist',showContracts:'show_contracts',showMoodBoards:'show_mood_boards',showFinances:'show_finances',showPaymentPlan:'show_payment_plan',welcomeText:'welcome_text'};
const UPDATES=[
 {key:'demolicion',title:'Demolición terminada',text:'Se retiraron los muebles antiguos de la cocina, el enchape del baño principal y todos los escombros. El área quedó limpia y protegida para empezar la fontanería.',publish:true},
 {key:'instalaciones',title:'Fontanería y electricidad de la cocina',text:'Se cambiaron las tuberías de agua fría y caliente y se instalaron los circuitos nuevos de la cocina. Las tuberías se probaron a presión durante 24 horas sin fugas.',publish:true},
 {key:'enchape',title:'Enchape del baño en proceso',text:'Se impermeabilizó el piso de la ducha y empezó el enchape de las paredes. Mientras usted confirma el tono final, avanzamos con la base y las esquineras.',publish:true},
 {key:'cuarzo',title:'Fecha de entrega del cuarzo',text:'Confirmar con el taller la fecha de corte e instalación del sobre de cuarzo antes de avisar a la clienta.',publish:false},
];
const MESSAGES=[
 ['owner','Buenos días, doña Gabriela. Ya puede ver en Selecciones las opciones del sobre, los muebles, el piso de la cocina y el enchape del baño. Cuando pueda, revíselas y nos indica cuál prefiere.'],
 ['client','Buenos días. Ya aprobé el cuarzo blanco y los muebles en blanco mate. Para el baño quisiera ver algo un poco más cálido.'],
 ['owner','Con gusto. Valeria le preparará esta semana opciones en tonos beige para el baño y se las publicamos en la misma sección.'],
 ['client','Perfecto, muchas gracias. ¿El jueves pueden empezar desde las 8 a. m.? Ese día salgo temprano.'],
 ['owner','Sí, el equipo de Esteban llega a las 8 a. m. y deja todo limpio antes de las 4 p. m.'],
];
// Client decisions on published items, then what the owner records after them.
const DECISIONS=[
 {item:'sobre',approve:0,order:'SOB'},
 {item:'muebles',approve:1,order:'MUE',allowance:{key:'muebles',choiceDescription:'Melamina blanco mate con cierre suave',supplier:'Muebles y Diseño Santa Ana',quantity:1,actual:1720000}},
 {item:'enchape',comment:'Me gusta el porcelanato, pero quisiera un tono más cálido, tipo beige o arena. ¿Me pueden mostrar dos opciones más?'},
];
const DELIVERY_P1={content:{summary:'Remodelación de la cocina y el baño principal en Barrio Los Ángeles, Escazú. Informe en preparación: se completará al terminar la instalación del sobre y el enchape.',
 checklist:[{label:'Demolición y retiro de escombros',done:true},{label:'Fontanería y electricidad de la cocina',done:true},{label:'Muebles de cocina instalados y nivelados',done:false},{label:'Sobre de cuarzo instalado y sellado',done:false},{label:'Enchape y grifería del baño',done:false},{label:'Limpieza final y recorrido con la clienta',done:false}],
 recommendations:'Limpiar el cuarzo con jabón neutro; no usar cloro ni abrasivos. Revisar el sellado de la ducha cada 12 meses.',photoIds:[]},internalNote:'Publicar cuando la obra quede como terminada y la clienta haga el recorrido final.'};
const deliveryDone=service=>({content:{summary:`${service}: trabajo terminado y entregado a la clienta. Se revisó cada partida en el recorrido final.`,
 checklist:[{label:'Trabajos terminados según la cotización aceptada',done:true},{label:'Limpieza final del área',done:true},{label:'Recorrido final con la clienta',done:true},{label:'Garantía de mano de obra por 12 meses',done:true}],
 recommendations:'Ante cualquier detalle durante la garantía, escríbanos desde Mensajes del proyecto.',photoIds:[]},internalNote:'Entregado sin pendientes.'});

export async function seed(ctx){
 const {db,apply,owner,anchor,log}=ctx;
 const client=ctx.accounts?.cliente;
 const links=ctx.clientLinks||await loadClientLinks(ctx),rid=links[P1];
 let writes=0;const plan={};const bump=key=>{plan[key]=(plan[key]||0)+1;writes++;};
 if(!rid||!client){
  if(apply)throw new Error('p1 has no linked client (run client first)');
  Object.assign(ctx.counts,{client_dashboard:1,client_updates:UPDATES.length,client_updates_shared:UPDATES.filter(u=>u.publish).length,client_messages:MESSAGES.length,client_selection_decisions:DECISIONS.length,client_delivery_drafts:1});
  log(S,'dry run: no client link yet');return;
 }
 const app=appModules("export {clientDashboardMutationSchema} from './src/lib/pro/client-dashboard';export {workUpdateMutationSchema} from './src/lib/pro/work-updates';export {workMessageMutationSchema} from './src/lib/pro/work-messages';export {selectionClientMutationSchema} from './src/lib/pro/selections';export {allowanceMutationSchema} from './src/lib/pro/allowances';export {selectionTrackingInputSchema} from './src/lib/pro/round10';export {deliveryMutationSchema} from './src/lib/pro/work-delivery';");
 const rpc=(name,args)=>must(name,db.rpc(name,args));
 const one=(table,f)=>must(table,f(db.from(table).select('*')).maybeSingle());
 const today=new Date(Date.now()-6*3600000).toISOString().slice(0,10),past=off=>{const d=crDate(anchor,off);return d<today?d:today;};

 // 1. Customer view of p1: every section on, welcome message (row 33). Must come before her selection decisions.
 const dash=await one('pro_client_dashboards',q=>q.eq('owner_id',owner).eq('work_id',P1));
 if(!dash||Object.entries(COLS).some(([key,col])=>dash[col]!==DASHBOARD[key])){
  bump('dashboard');
  if(apply)await rpc('pro_client_dashboard_mutate',{p_actor:owner,p_input:app.clientDashboardMutationSchema.parse({workId:P1,actionId:k('dashboard',dash?.revision??0,h(DASHBOARD)),revision:dash?.revision??0,...DASHBOARD})});
 }
 // 2. Progress updates shared with her (row 32): create, then publish to the linked client.
 for(const u of UPDATES){
  const entryId=k('update',u.key);let cur=await one('pro_work_updates',q=>q.eq('owner_id',owner).eq('id',entryId));
  if(!cur){bump('updates');if(apply){await rpc('pro_work_updates_mutate',{p_actor:owner,p_input:app.workUpdateMutationSchema.parse({action:'create',workId:P1,entryId,actionId:k('update',u.key,'create'),revision:0,title:u.title,text:u.text})});cur=await one('pro_work_updates',q=>q.eq('owner_id',owner).eq('id',entryId));}}
  else if(cur.title!==u.title||cur.text!==u.text){bump('updates');if(apply){await rpc('pro_work_updates_mutate',{p_actor:owner,p_input:app.workUpdateMutationSchema.parse({action:'update',workId:P1,entryId,actionId:k('update',u.key,'update',h(u)),revision:cur.revision,title:u.title,text:u.text})});cur=await one('pro_work_updates',q=>q.eq('owner_id',owner).eq('id',entryId));}}
  if(u.publish&&(!cur||cur.published_revision!==cur.revision)){bump('updates_publish');if(apply)await rpc('pro_work_updates_mutate',{p_actor:owner,p_input:app.workUpdateMutationSchema.parse({action:'publish',workId:P1,entryId,actionId:k('update',u.key,'publish',cur.revision),revision:cur.revision,recipientId:client.id})});}
 }
 // 3. Message thread of p1, each side as its own account (the message id is the action id).
 for(const [n,[side,body]] of MESSAGES.entries()){
  const aid=k('message',n);if(await one('pro_work_messages',q=>q.eq('id',aid)))continue;
  bump('messages');if(apply)await rpc('pro_work_messages_mutate',{p_actor:side==='owner'?owner:client.id,p_input:app.workMessageMutationSchema.parse({action:'post',actionId:aid,requestId:rid,body})});
 }
 // 4. Her decisions on published selections (as the client, with her requestId), then the owner's orders/allowance.
 for(const d of DECISIONS){
  const id=selKey('item',d.item),item=await one('pro_work_selection_items',q=>q.eq('owner_id',owner).eq('id',id));
  if(!item?.published){if(!apply)bump('selection_decisions');continue;}
  const want=d.comment?'changes_requested':'approved';
  if(item.status!==want&&!(want==='changes_requested'&&item.status!=='open')){
   bump('selection_decisions');
   if(apply)await rpc('pro_work_selections_client_mutate',{p_actor:client.id,p_input:app.selectionClientMutationSchema.parse(d.comment
    ?{action:'request_changes',actionId:k('decision',d.item),requestId:rid,id,revision:item.revision,comment:d.comment}
    :{action:'approve',actionId:k('decision',d.item),requestId:rid,id,revision:item.revision,optionId:selKey('item',d.item,'option',d.approve)})});
  }
  if(!d.order)continue;
  const t=await one('pro_work_selection_tracking',q=>q.eq('owner_id',owner).eq('item_id',id));
  if(!t||t.status==='not_ordered'){bump('selection_orders');if(apply)await rpc('pro_work_selection_tracking_mutate',{p_owner:owner,p_input:app.selectionTrackingInputSchema.parse({action:'tracking_set',actionId:k('order',d.item,t?.revision??0),workId:P1,itemId:id,revision:t?.revision??0,status:'ordered',orderedOn:past(0),deliveredOn:null,supplierRef:`Pedido ${d.order}-2611`})});}
  if(d.allowance){
   const aid=selKey('allowance',d.allowance.key),a=await one('pro_work_allowances',q=>q.eq('owner_id',owner).eq('id',aid));
   if(a&&a.status!=='decided'){bump('allowance_decide');if(apply)await rpc('pro_work_allowances_mutate',{p_actor:owner,p_input:app.allowanceMutationSchema.parse({action:'decide',actionId:k('allowance',d.allowance.key,a.revision),workId:P1,id:aid,revision:a.revision,choiceDescription:d.allowance.choiceDescription,supplier:d.allowance.supplier,quantity:d.allowance.quantity,actualCents:C(d.allowance.actual)})});}
  }
 }
 // 5. Final delivery report (row 34): draft on p1; published and acknowledged on any completed project of c1.
 const delivery=async(workId,body,publish)=>{
  const draft=await one('pro_work_delivery_drafts',q=>q.eq('owner_id',owner).eq('work_id',workId));
  if(!draft||!same(draft.content,body.content)||draft.internal_note!==body.internalNote){
   const version=await one('pro_work_delivery_versions',q=>q.eq('owner_id',owner).eq('work_id',workId).eq('version',1));
   if(!version){bump('delivery_drafts');if(apply)await rpc('pro_work_delivery_mutate',{p_actor:owner,p_input:app.deliveryMutationSchema.parse({action:'save',workId,actionId:k('delivery',workId,'save',draft?.revision??0),revision:draft?.revision??0,...body})});}
  }
  if(!publish)return;
  let v=await one('pro_work_delivery_versions',q=>q.eq('owner_id',owner).eq('work_id',workId).eq('version',1));
  if(!v){bump('delivery_published');if(apply){const d=await one('pro_work_delivery_drafts',q=>q.eq('owner_id',owner).eq('work_id',workId));await rpc('pro_work_delivery_mutate',{p_actor:owner,p_input:app.deliveryMutationSchema.parse({action:'publish',workId,actionId:k('delivery',workId,'publish'),revision:d.revision})});v=await one('pro_work_delivery_versions',q=>q.eq('owner_id',owner).eq('work_id',workId).eq('version',1));}}
  if(!v?.acknowledged_at){bump('delivery_acknowledged');if(apply)await rpc('pro_work_delivery_mutate',{p_actor:client.id,p_input:app.deliveryMutationSchema.parse({action:'acknowledge',requestId:publish,version:1,actionId:k('delivery',workId,'ack')})});}
 };
 await delivery(P1,DELIVERY_P1,null);
 const ws=await must('workspace',db.from('pro_workspaces').select('document').eq('user_id',owner).maybeSingle());
 const done=(ws?.document?.work||[]).filter(w=>w.clientId===tid('c1')&&w.stage==='completed'&&!w.cancelled);
 for(const w of done){
  let req=(await loadClientLinks(ctx))[w.id];
  if(!req){ // same invitation create/accept writers as client.mjs (no e-mail: the RPCs send nothing)
   bump('client_links');if(!apply)continue;
   const t=crypto.createHash('sha256').update(`contratacr:pro-demo:v1:client-side-token:${w.id}`).digest('base64url'),hash=crypto.createHash('sha256').update('ccr-work-invite:v1:'+t,'utf8').digest('hex');
   const invitationId=k('invite',w.id);
   if(!await one('pro_work_client_invitations',q=>q.eq('id',invitationId)))await rpc('pro_work_client_invitations_mutate',{p_actor:owner,p_input:{action:'create',actionId:k('invite-action',w.id),workId:w.id,invitationId,expiresInDays:30,tokenHash:hash}});
   await rpc('pro_work_client_invitation_accept',{p_actor:client.id,p_input:{action:'accept',actionId:k('accept',w.id),tokenHash:hash}});
   req=(await loadClientLinks(ctx))[w.id];
  }
  await delivery(w.id,deliveryDone(w.service),req);
 }
 // Counts (stored state; the dry run reports the pending writes instead).
 const count=async(table,f)=>{const {count:n,error}=await f(db.from(table).select('*',{count:'exact',head:true}));if(error)throw new Error(`${table}: ${error.message}`);return n;};
 if(!apply){Object.assign(ctx.counts,Object.fromEntries(Object.entries(plan).map(([key,n])=>[`client_pending_${key}`,n])));log(S,`dry run: ${writes} writes pending`);return;}
 Object.assign(ctx.counts,{
  client_dashboard:await count('pro_client_dashboards',q=>q.eq('owner_id',owner).eq('work_id',P1).eq('show_selections',true)),
  client_updates:await count('pro_work_updates',q=>q.eq('owner_id',owner).eq('work_id',P1)),
  client_updates_shared:await count('pro_work_update_versions',q=>q.eq('owner_id',owner).eq('work_id',P1).eq('client_user_id',client.id)),
  client_messages:await count('pro_work_messages',q=>q.eq('request_id',rid)),
  client_selection_approved:await count('pro_work_selection_items',q=>q.eq('owner_id',owner).eq('work_id',P1).eq('status','approved')),
  client_selection_changes:await count('pro_work_selection_items',q=>q.eq('owner_id',owner).eq('work_id',P1).eq('status','changes_requested')),
  client_selection_ordered:await count('pro_work_selection_tracking',q=>q.eq('owner_id',owner).eq('work_id',P1).eq('status','ordered')),
  client_allowances_decided:await count('pro_work_allowances',q=>q.eq('owner_id',owner).eq('work_id',P1).eq('status','decided')),
  client_delivery_drafts:await count('pro_work_delivery_drafts',q=>q.eq('owner_id',owner)),
  client_delivery_published:await count('pro_work_delivery_versions',q=>q.eq('owner_id',owner).eq('client_user_id',client.id)),
  client_delivery_acknowledged:await count('pro_work_delivery_versions',q=>q.eq('owner_id',owner).eq('client_user_id',client.id).not('acknowledged_at','is',null)),
 });
 log(S,`${writes} writes`);
}
