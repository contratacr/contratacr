// Leads and sales (Houzz «Leads», «Estimates» client side): every write goes through the RPC the /api/pro route calls,
// with the route's zod schema and deterministic action ids (a rerun finds the receipt and skips).
// 1. Manual leads across the six stages, with origin channel, an assignee from the team (owner, Gerencia,
//    Administración, Diseño), expected close date (set as that member: p_member), notes/calls, tags, follow-ups, a
//    snooze, won/lost outcomes and stage follow-up rules. p3/p6/p7 are the projects being quoted; p1/p2/p5/p10 are the
//    won leads behind the running projects (the convert writer always creates a NEW work, so they keep the outcome
//    and a note instead of a link); c2's pergola and c9's meeting room are lost (c8's declined
//    retaining wall has no lead: c8 is archived and the lead writer only accepts active clients).
// 2. One won lead converted into a new work (Solicitudes › Convertir en trabajo) and one quote created from a lead.
// 3. A CSV lead import (fair visitors list): preview first, then the same import writer (history in Solicitudes).
// 4. Appointment requests by the linked client (Gabriela): a visit she asks for, confirmed and then rescheduled
//    (proposal accepted by her), one pending proposal and one she cancelled. No weekly hours (keeps confirmation
//    manual); new requests are switched on only while writing and switched off again. Appointment reminders stay off
//    (no rollout/preference rows), so no reminder is ever due.
// 5. Rows 37/39 on p1: a private estimate for extra work shared with the linked client, her change request without
//    rejecting it and the owner's answer, version 2, her per-line approvals and her formal line response.
// None of these writers enqueues notifications, reminders or e-mail (route-level e-mails do not run here). Created
// dates are the database time of the run: the time spread lives in close dates, expected starts and the texts.
// Contact-form and website leads are created by marketing.mjs.
import crypto from 'node:crypto';
import {uuid,tid,seedKey,must,crDate,appModules,DEMO_NAME,TARGET} from '../lib.mjs';
import {loadTeam} from './team.mjs';
import {loadClientLinks} from './client.mjs';

const S='leads';
const CHANNEL={id:uuid('leads:channel:feria'),name:'Feria de Vivienda Heredia 2026'};
// key,client,title,stage,channel,revenue CRC,type,close day,tags,notes,followup [day,note]|null,assignee,extra
const LEADS=[
 ['p3','c3','Adecuación de local comercial','meeting_scheduled','website',4650000,'Comercial',12,['Comercial','Fuera de horario'],['Solicitud recibida por el sitio web: local de 85 m² en Heredia centro para una cafetería.','Visita técnica realizada: se midieron el cielo raso y el área de la barra.'],[3,'Revisar con el cliente el diseño de la barra antes de cerrar la cotización.'],'gerencia'],
 ['p6','c6','Pisos de porcelanato y pintura interior','followed_up','referral',3150000,'Pisos',25,['Residencial'],['Referida por un cliente anterior. Desea cambiar el piso de sala, comedor y dos dormitorios.'],[2,'Confirmar si prefiere porcelanato beige o gris claro.'],'diseno'],
 ['p7','c7','Adecuación de consultorio dental','estimate_sent','referral',5400000,'Salud',30,['Comercial','Salud'],['La gerente de la clínica pidió un segundo consultorio con aislamiento acústico.','Se presentó la propuesta inicial; falta el visto bueno del Ministerio de Salud.'],[5,'Consultar si ya cuentan con el permiso sanitario.'],'gerencia'],
 ['p1','c1','Remodelación de cocina y baño principal','estimate_sent','referral',6700000,'Cocinas',-50,['Residencial','Cliente recurrente'],['Referida por la familia Solís Chaves. Cocina en forma de L y baño principal.','Aceptó la cotización; el inicio de obra quedó para mediados de octubre.'],null,'owner',{won:['referral','Firmó el contrato; el proyecto está en ejecución.']}],
 ['p2','c2','Terraza techada de 32 m²','estimate_sent','social',1950000,'Exteriores',-25,['Residencial'],['Escribió por la página de Facebook después de ver una terraza terminada.'],null,'administracion',{won:['price','Aceptó la cotización con el policarbonato de 8 mm.']}],
 ['p5','c5','Construcción de casa de 140 m²','estimate_sent','direct',65000000,'Obra nueva',-130,['Residencial','Obra nueva'],['Visitó la oficina con los planos aprobados y la carta del banco.','Se ajustó el presupuesto a los desembolsos del crédito.'],null,'owner',{won:['relationship','Contrato firmado; la obra avanza por etapas según los desembolsos.']}],
 ['p10','c11','Cochera techada y portón eléctrico','estimate_sent','website',3700000,'Exteriores',-8,['Residencial'],['Llenó el formulario del sitio web con fotos del frente de la casa.'],null,'administracion',{won:['speed','Aceptó la cotización; inicio programado para enero.']}],
 ['pergola','c2','Pérgola de madera en el jardín','estimate_sent','referral',1850000,'Exteriores',-60,['Residencial','Referido'],['Pérgola de 12 m² en madera de teca junto a la terraza.'],null,'diseno',{lost:['timing','Decidió dejarla para después de terminar la terraza.']}],
 ['sala','c9','Remodelación de sala de reuniones','estimate_sent','direct',2400000,'Oficinas',-40,['Comercial','Cliente frecuente'],['Cliente frecuente: desea renovar la sala de reuniones con divisiones de vidrio.'],null,'gerencia',{lost:['competitor','Contrató a la empresa que hizo las divisiones del edificio.']}],
 ['techos','c4','Impermeabilización de techos del condominio','meeting_scheduled','feria',7900000,'Techos',35,['Condominios','Prioridad alta'],['Se conocieron en la feria de vivienda; reportan filtraciones en cuatro casas.','Reunión con la junta directiva para revisar las filtraciones.'],[6,'Llevar muestras de membrana asfáltica a la reunión.'],'gerencia'],
 ['parrilla','c1','Cocina exterior con parrilla','new','referral',4100000,'Cocinas',60,['Residencial','Cliente recurrente'],['La clienta pidió una visita para una cocina exterior junto a la terraza.'],[4,'Preparar dos opciones de sobre para la visita.'],'diseno'],
 ['portón','c5','Muro perimetral y portón eléctrico','connected','direct',5600000,'Exteriores',45,['Residencial'],['Desea cerrar el lote cuando termine la casa; pidió comparar portón corredizo y abatible.'],null,'administracion'],
 ['cochera','c10','Cochera para dos vehículos','followed_up','referral',2900000,'Exteriores',40,['Residencial'],['Cliente anterior (baño de visitas). Pidió presupuesto para la cochera.'],[3,'Enviar referencias de estructuras de cochera terminadas.'],'owner'],
 ['fogon','c12','Ampliación de cocina industrial','connected','advertising',9800000,'Comercial',55,['Comercial'],['Llegó por el anuncio en redes. Requiere extracción de humo y piso antideslizante.'],null,'gerencia'],
 ['ventanas','c6','Cambio de ventanería','connected','other',2300000,'Ventanas',80,['Residencial'],['Pidió retomar el tema después de las vacaciones de fin de año.'],null,'diseno',{snooze:[21,'Retomar en enero, cuando regrese de vacaciones.']}],
 ['mant','c3','Mantenimiento preventivo del local','estimate_sent','website',1500000,'Mantenimiento',-5,['Comercial','Contrato anual'],['Mantenimiento trimestral de pintura, cielos e instalaciones del local.'],null,'administracion',{won:['relationship','Aceptó el mantenimiento trimestral.'],convert:true}],
];
const RULES=[['new',2],['followed_up',5],['meeting_scheduled',3],['estimate_sent',7]];
// Fair visitors list (Feria de Vivienda Heredia): two new prospects and one existing client (reused, never duplicated).
const IMPORT_CSV=['nombre,correo,servicio,tipo_proyecto,canal,direccion,descripcion',
 'Marcela Ugalde Porras,marcela.ugalde.demo@contratacr.test,Remodelación de baño principal,Baños,Feria de Vivienda Heredia 2026,"Santo Domingo, Heredia",Baño de 5 m² con ducha a nivel de piso.',
 'Ricardo Benavides Soto,ricardo.benavides.demo@contratacr.test,Segundo piso sobre losa existente,Ampliaciones,Feria de Vivienda Heredia 2026,"San Pablo, Heredia",Desea agregar dos dormitorios en una segunda planta.',
 'Restaurante El Fogón de Doña Rosa,c12.cliente.demo@contratacr.test,Techo para área de mesas exteriores,Comercial,Feria de Vivienda Heredia 2026,"Carretera a Poás, Alajuela",Cubierta para 40 m² de mesas al aire libre.'].join('\r\n');
const sha=v=>crypto.createHash('sha256').update(v).digest('hex');

export async function seed(ctx){
 const {db,apply,anchor,owner,log}=ctx;
 const app=appModules(`export {leadCenterMutationSchema} from './src/lib/pro/lead-center';export {leadOriginMutationSchema} from './src/lib/pro/lead-origins';
export {leadAssignMutationSchema} from './src/lib/pro/team-roles';export {closeDateInputSchema,stageRulesInputSchema} from './src/lib/pro/sales-pipeline';
export {leadLogInputSchema} from './src/lib/pro/lead-log';export {leadFollowupMutationSchema} from './src/lib/pro/lead-followups';
export {leadSnoozeMutationSchema,leadImportRequestSchema,parseLeadImportCsv} from './src/lib/pro/lead-inboxes';export {leadBoardInputSchema,contactsInputSchema} from './src/lib/pro/round10';
export {manualLeadWorkInputSchema} from './src/lib/pro/manual-lead-work';export {manualLeadQuoteInputSchema} from './src/lib/pro/manual-lead-quotes';
export {directProjectPublicCode} from './src/lib/pro/direct-project-quotes';export {appointmentMutationSchema} from './src/lib/pro/appointment-requests';
export {appointmentRescheduleMutation} from './src/lib/pro/appointment-reschedule';export {privateEstimateMutationSchema,privateEstimateIssuerSchema} from './src/lib/pro/private-estimates';
export {privateEstimatePublicationMutationSchema,canonicalPrivateEstimatePublicationInput} from './src/lib/pro/private-estimate-publications';
export {quoteLineDecideSchema} from './src/lib/pro/quote-line-decisions';export {lineResponseInputSchema} from './src/lib/pro/quote-recorded-acceptance';`);
 const team=ctx.team&&Object.keys(ctx.team).length?ctx.team:await loadTeam(ctx);
 const userOf=k=>k==='owner'?owner:team[k]?.userId;
 // Writers that share the workspace revision with other sections retry on 40001 (each try re-reads its state).
 const rpc=async(name,args)=>{for(let i=0;;i++){const {data,error}=await db.rpc(name,args);if(!error)return data;if(!['40001','PT409'].includes(error.code)||i>=4)throw new Error(`${name}: ${error.message}${error.details?` (${error.details})`:''}`);await new Promise(r=>setTimeout(r,300*(i+1)));}};
 const exists=async(table,filters)=>{let q=db.from(table).select('*',{count:'exact',head:true});for(const [k,v] of Object.entries(filters))q=q.eq(k,v);const {count,error}=await q;if(error)throw new Error(`${table}: ${error.message}`);return count>0;};
 let made=0,kept=0;
 const c={leads:0,leadOrigins:0,leadAssignees:0,leadCloseDates:0,leadNotes:0,leadTags:0,leadFollowups:0,leadSnoozed:0,leadOutcomes:0,leadChannels:0,leadStageRules:0,leadImports:0,leadConverted:0,leadQuotes:0,
  leadAppointments:0,leadReschedules:0,leadEstimateVersions:0,leadChangeRequests:0,leadLineDecisions:0,leadLineResponses:0};
 // Runs a step once: `done` says whether its result is already stored; dry run counts it as pending.
 const step=async(key,done,run)=>{c[key]++;if(await done()){kept++;return false;}if(!apply)return false;await run();made++;return true;};
 const receipt=(table,aid,col='owner_id',who=owner)=>()=>exists(table,{[col]:who,action_id:aid});
 const catalogRevision=async()=>(await rpc('pro_lead_origin_stage_catalog',{p_actor:owner})).revision;

 // 1. Custom origin channel and stage follow-up rules.
 await step('leadChannels',receipt('pro_lead_origin_actions',uuid('leads:channel:create')),()=>rpc('pro_lead_origin_mutate',{p_actor:owner,p_input:app.leadOriginMutationSchema.parse({action:'channel_create',actionId:uuid('leads:channel:create'),channelId:CHANNEL.id,revision:0,name:CHANNEL.name})}));
 // Target mode: the company's follow-up rules are its own settings; they are not replaced.
 for(const [stageId,days] of TARGET?[]:RULES){const aid=uuid(`leads:rule:${stageId}`);
  await step('leadStageRules',receipt('pro_lead_stage_rule_actions',aid),async()=>{const {revision}=await rpc('pro_lead_stage_rules_read',{p_owner:owner});
   await rpc('pro_lead_stage_rules_mutate',{p_owner:owner,p_input:app.stageRulesInputSchema.parse({action:'set',actionId:aid,revision,stageId,days}),p_member:team.gerencia?.userId??null});});}
 const channels={};
 if(apply)for(const ch of (await rpc('pro_lead_origin_channels_read',{p_actor:owner,p_status:'active',p_query:'',p_after:null,p_snapshot:null})).items)channels[ch.id]=ch.revision;

 // 2. Manual leads.
 for(const [key,client,title,stage,channel,revenue,type,closeDay,tags,notes,followup,who,extra={}] of LEADS){
  const id=uuid(`leads:${key}`),a=s=>uuid(`leads:${key}:${s}`),member=who==='owner'?null:userOf(who)??null;
  await step('leads',receipt('pro_lead_center_actions',a('create')),async()=>rpc('pro_lead_center_mutate',{p_actor:owner,p_input:app.leadCenterMutationSchema.parse({action:'create',actionId:a('create'),kind:'manual',id,revision:0,catalogRevision:await catalogRevision(),
   clientId:tid(client),title,description:notes[0],address:'',sourceLabel:'',forecast:{projectType:type,expectedStart:crDate(anchor,closeDay+15),currency:'CRC',revenueCents:revenue*100,budgetCents:Math.round(revenue*0.72)*100,profitCents:Math.round(revenue*0.28)*100},stageMode:'manual',stageId:stage})}));
  const chId=channel==='feria'?CHANNEL.id:channel;
  await step('leadOrigins',receipt('pro_lead_origin_actions',a('origin')),()=>rpc('pro_lead_origin_mutate',{p_actor:owner,p_input:app.leadOriginMutationSchema.parse({action:'assign',actionId:a('origin'),kind:'manual',id,revision:0,channelId:chId,channelRevision:channels[chId]??0})}));
  await step('leadAssignees',receipt('pro_lead_assignment_actions',a('assign')),()=>{const {action:_x,...input}=app.leadAssignMutationSchema.parse({action:'assign',actionId:a('assign'),kind:'manual',id,assigneeId:userOf(who),revision:0});return rpc('pro_lead_assign',{p_actor:owner,p_input:input});});
  await step('leadCloseDates',receipt('pro_lead_close_date_actions',a('close')),()=>rpc('pro_lead_close_date_mutate',{p_owner:owner,p_input:app.closeDateInputSchema.parse({actionId:a('close'),kind:'manual',id,revision:0,closeOn:crDate(anchor,closeDay)}),p_member:member}));
  const entries=[...notes.map((body,n)=>[`note${n}`,{entry:'note',outcome:null,body}]),...(key==='p7'?[['call',{entry:'call',outcome:'good_discussion',body:'Llamada de 15 minutos con la gerente: se acordó enviar dos opciones de aislamiento.'}]]:[]),
   ...(key==='techos'?[['call',{entry:'call',outcome:'call_later',body:'La administradora pidió llamar de nuevo el lunes para confirmar la fecha de la reunión.'}]]:[])];
  for(const [s,e] of entries)await step('leadNotes',()=>exists('pro_lead_log',{owner_id:owner,action_id:a(s)}),()=>rpc('pro_lead_log_mutate',{p_owner:owner,p_input:app.leadLogInputSchema.parse({action:'add',actionId:a(s),id:a(`${s}:entry`),kind:'manual',leadId:id,...e})}));
  const have=new Set((await must('lead tags',db.from('pro_lead_tags').select('tag').eq('owner_id',owner).eq('lead_id',id))).map(t=>t.tag));
  for(const tag of tags)await step('leadTags',async()=>have.has(tag),()=>rpc('pro_lead_log_mutate',{p_owner:owner,p_input:app.leadLogInputSchema.parse({action:'tag_add',kind:'manual',leadId:id,tag})}));
  if(followup)await step('leadFollowups',receipt('pro_lead_followup_actions',a('followup')),()=>rpc('pro_lead_followup_mutate',{p_actor:owner,p_input:app.leadFollowupMutationSchema.parse({action:'save',leadId:id,actionId:a('followup'),revision:0,dueDate:crDate(anchor,followup[0]),note:followup[1]})}));
  if(extra.snooze)await step('leadSnoozed',receipt('pro_lead_inbox_actions',a('snooze')),()=>rpc('pro_lead_inbox_mutate',{p_actor:owner,p_input:app.leadSnoozeMutationSchema.parse({action:'snooze',actionId:a('snooze'),kind:'manual',id,revision:0,until:crDate(anchor,extra.snooze[0]),note:extra.snooze[1]})}));
  const outcome=extra.lost?['lost',...extra.lost]:extra.won?['won',...extra.won]:null;
  if(outcome)await step('leadOutcomes',receipt('pro_lead_outcome_actions',a('outcome')),()=>rpc('pro_lead_board_mutate',{p_owner:owner,p_input:app.leadBoardInputSchema.parse({action:'outcome',actionId:a('outcome'),kind:'manual',id,revision:0,outcome:outcome[0],reason:outcome[1],note:outcome[2]}),p_member:member}));
  // Won maintenance contract → a new work in Proyectos (stage «Nuevo», no date yet).
  if(extra.convert)await step('leadConverted',()=>exists('pro_manual_lead_works',{owner_id:owner,lead_id:id}),async()=>{
   const lead=await must('lead',db.from('pro_lead_center_records').select('revision').eq('owner_id',owner).eq('id',id).single());
   await rpc('pro_manual_lead_work_convert',{p_actor:owner,p_input:app.manualLeadWorkInputSchema.parse({action:'convert',actionId:a('convert'),leadId:id,leadRevision:lead.revision,workId:uuid(`leads:${key}:work`)})});});
 }
 // Quote created from the condominium roofing lead (Solicitudes › Cotizar): the client card is reused.
 {const id=uuid('leads:techos');
  await step('leadQuotes',()=>exists('pro_manual_lead_quotes',{owner_id:owner,lead_id:id}),async()=>{
   const lead=await must('lead',db.from('pro_lead_center_records').select('revision').eq('owner_id',owner).eq('id',id).single());
   const code=app.directProjectPublicCode(crypto.createHash('sha256').update(seedKey('quote-code:techos')).digest().subarray(0,12));
   const input=app.manualLeadQuoteInputSchema.parse({context:'direct',clientActionId:uuid('leads:techos:quote'),proClientId:tid('c4'),sourceManualLeadId:id,sourceManualLeadRevision:lead.revision,
    clientName:'Condominio Vista Real',clientPhone:null,clientCedula:null,clientEmail:'c4.cliente.demo@contratacr.test',title:'Impermeabilización de techos, cuatro casas',
    notes:'Incluye limpieza, imprimante y membrana asfáltica con acabado de aluminio. Garantía de cinco años.',items:[{description:'Limpieza y reparación de fisuras en losa',quantity:320,unit_price:1800},
     {description:'Membrana asfáltica de 4 mm con acabado de aluminio',quantity:320,unit_price:14500},{description:'Sellado de canoas y bajantes',quantity:4,unit_price:65000}],taxMode:'mas_iva',validDays:30});
   await rpc('pro_manual_lead_quote_create',{p_actor:owner,p_input:input,p_source:{created_source_host:ctx.target==='test'?'test.contratacr.com':'localhost',created_app_environment:'pro-demo',created_supabase_project_ref:ctx.target==='test'?'oqheayqqprpciqdvdaqo':'local',public_code:code}});});}

 // 3. CSV import of fair visitors (Solicitudes › Importar): preview must be clean, then the import writer.
 const importId=uuid('leads:import:feria');
 await step('leadImports',()=>exists('pro_lead_imports',{owner_id:owner,id:importId}),async()=>{
  const req=app.leadImportRequestSchema.parse({action:'import',actionId:importId,fileName:'visitantes-feria-vivienda-heredia.csv',csv:IMPORT_CSV});const rows=app.parseLeadImportCsv(req.csv);
  const preview=await rpc('pro_lead_import_preview',{p_actor:owner,p_rows:rows});
  if(preview.rows.some(r=>r.status==='error'||r.status==='duplicate'))throw new Error(`lead import preview: ${JSON.stringify(preview.rows.map(r=>[r.status,r.errors]))}`);
  await rpc('pro_lead_import_mutate',{p_actor:owner,p_input:{action:'import',actionId:importId,fileName:req.fileName,rows}});});

 // 4. Appointment requests from the linked client (Citas; the client sees them in her account).
 const client=ctx.accounts?.cliente;
 if(client){
  const A=k=>uuid(`leads:appt:${k}`),req=k=>must('request',db.from('pro_appointment_requests').select('id,revision,status,work_id').eq('id',A(k)).maybeSingle());
  const pro=await must('professional',db.from('professionals').select('id').eq('profile_id',owner).single());
  const plan=[['visita','create'],['visita','confirm'],['garantia','create'],['garantia','propose'],['pintura','create'],['pintura','cancel']];
  const pending=[];for(const [k,s] of plan)if(!await exists('pro_appointment_actions',{action_id:uuid(`leads:appt:${k}:${s}`)}))pending.push(`${k}:${s}`);
  const resched=uuid('leads:appt:visita:reschedule');
  const reschedDone=await exists('pro_appointment_reschedule_actions',{action_id:uuid('leads:appt:visita:reschedule:accept')});
  c.leadAppointments+=3;c.leadReschedules++;kept+=plan.length-pending.length+(reschedDone?1:0);
  if(apply&&(pending.length||!reschedDone)){
   const free=[];for(let d=1;d<=40&&free.length<4;d++){const day=crDate(new Date().toISOString().slice(0,10),d);const {slots}=await rpc('pro_appointment_slots',{p_owner:owner,p_day:day,p_duration:60});
    const s=slots.find(x=>x.start.slice(11,16)==='14:00');if(s)free.push(s.start);}
   if(free.length<4)throw new Error('appointment slots: not enough free availability');
   const prefs=await rpc('pro_appointment_preferences_record',{p_actor:owner,p_input:null});
   if(!prefs.enabled)await rpc('pro_appointment_preferences_record',{p_actor:owner,p_input:{enabled:true,revision:prefs.revision,actionId:uuid(`leads:appt:prefs:on:${prefs.revision}`)}});
   try{
    const act=async(k,s,actor,body)=>{if(!pending.includes(`${k}:${s}`))return;const r=s==='create'?null:await req(k);
     await rpc('pro_appointment_mutate',{p_actor:actor,p_input:app.appointmentMutationSchema.parse({action:s,id:A(k),actionId:uuid(`leads:appt:${k}:${s}`),...(r?{revision:r.revision}:{}),...body})});made++;};
    const create=(service,note,extra)=>({professionalId:pro.id,service,durationMinutes:60,locationKind:'customer',locationText:'Barrio Los Ángeles, San Rafael de Escazú, San José',note,preference:'',start:null,preferredDay:null,...extra});
    await act('visita','create',client.id,create('Visita técnica: cocina exterior con parrilla','Me gustaría revisar el espacio junto a la terraza para la cocina exterior.',{start:free[0]}));
    await act('visita','confirm',owner,{});
    await act('garantia','create',client.id,create('Revisión de la grifería del baño principal','La llave del lavatorio gotea un poco desde la semana pasada.',{preferredDay:free[2].slice(0,10),preference:'Por la mañana, antes de las 11'}));
    await act('garantia','propose',owner,{start:free[2],durationMinutes:60,note:'En la mañana no tenemos espacio esa semana; le proponemos a las 2 p. m.'});
    await act('pintura','create',client.id,create('Cotización de pintura exterior','Quisiera pintar la fachada antes de fin de año.',{preferredDay:free[3].slice(0,10),preference:'Cualquier día entre semana'}));
    await act('pintura','cancel',client.id,{note:'Lo vamos a dejar para el próximo año. Gracias.'});
    // Reschedule of the confirmed visit: the owner proposes, the client accepts (Citas › Reprogramar, history kept).
    if(!reschedDone){
     if(!await exists('pro_appointment_reschedule_actions',{action_id:uuid('leads:appt:visita:reschedule:propose')})){const r=await req('visita');
      await rpc('pro_appointment_reschedule_mutate',{p_actor:owner,p_input:app.appointmentRescheduleMutation.parse({action:'propose',requestId:A('visita'),id:resched,actionId:uuid('leads:appt:visita:reschedule:propose'),requestRevision:r.revision,start:free[1],durationMinutes:60,note:'El maestro de obras estará en Grecia ese día; ¿le sirve este otro horario?'})});}
     const p=await must('reschedule',db.from('pro_appointment_reschedules').select('revision').eq('id',resched).single());
     await rpc('pro_appointment_reschedule_mutate',{p_actor:client.id,p_input:app.appointmentRescheduleMutation.parse({action:'accept',requestId:A('visita'),id:resched,actionId:uuid('leads:appt:visita:reschedule:accept'),revision:p.revision})});made++;
    }
   }finally{const now=await rpc('pro_appointment_preferences_record',{p_actor:owner,p_input:null});
    if(now.enabled&&!prefs.enabled)await rpc('pro_appointment_preferences_record',{p_actor:owner,p_input:{enabled:false,revision:now.revision,actionId:uuid(`leads:appt:prefs:off:${now.revision}`)}});}
  }
  // The confirmed visit creates the booking contact «reservation-<client>» the app uses for bookings; merging it into
  // c1 is refused by the database (a booking work is locked to its contact), so it stays as the app leaves it.
 }

 // 5. Extras estimate on p1 shared with the linked client: change request, version 2, per-line approval, response.
 const links=ctx.clientLinks&&Object.keys(ctx.clientLinks).length?ctx.clientLinks:await loadClientLinks(ctx);
 const requestId=links[tid('p1')];
 if(client&&requestId){
  const E=uuid('leads:estimate:p1-extras'),V1=uuid('leads:estimate:p1-extras:v1'),V2=uuid('leads:estimate:p1-extras:v2');
  const L=k=>uuid(`leads:estimate:p1-extras:line:${k}`);
  const line=(k,description,unit,qty,price,group)=>({id:L(k),description,unit,qtyMilli:qty*1000,unitPriceCents:price*100,discountBps:0,taxBps:1300,catalogProductId:null,group});
  const V1_LINES=[line('led','Iluminación LED bajo los gabinetes superiores, con sensor','m',4,38000,'Cocina'),line('alacena','Alacena alta sobre la refrigeradora en melamina blanca','unidad',1,265000,'Cocina'),
   line('cuarzo','Salpicadero en cuarzo blanco, a juego con el sobre','m²',2,145000,'Cocina'),line('repisa','Repisa flotante en el baño principal, madera de teca','unidad',1,68000,'Baño'),line('toallero','Toallero eléctrico de pared','unidad',1,124000,'Baño')];
  const V2_LINES=[V1_LINES[0],V1_LINES[1],line('cuarzo','Salpicadero en porcelanato tipo mármol 30×60','m²',2,52000,'Cocina'),V1_LINES[3],V1_LINES[4]];
  const pub=id=>must('publication',db.from('pro_private_estimate_publication_states').select('revision,status').eq('publication_id',id).maybeSingle());
  const hash=async id=>(await must('publication',db.from('pro_private_estimate_publications').select('content_hash').eq('id',id).single())).content_hash;
  const pubMutate=(actor,email,input)=>{const parsed=app.privateEstimatePublicationMutationSchema.parse(input);
   return rpc('pro_private_estimate_publication_mutate',{p_actor:actor,p_input:parsed,p_input_hash:sha(app.canonicalPrivateEstimatePublicationInput(parsed)),p_verified_email:email});};
  const save=async(aid,revision,lines,notes)=>{const ctxt=await rpc('pro_private_estimate_context',{p_actor:owner,p_client:tid('c1'),p_kind:'work',p_id:tid('p1')});
   const issuer=app.privateEstimateIssuerSchema.parse({...ctxt.issuer,issuerName:ctxt.issuer.issuerName||DEMO_NAME});
   await rpc('pro_private_estimate_mutate',{p_actor:owner,p_input:app.privateEstimateMutationSchema.parse({action:'save',actionId:aid,estimateId:E,revision,clientId:tid('c1'),refreshClient:false,clientFingerprint:ctxt.clientFingerprint,
    source:ctxt.source,issuer,title:'Extras de cocina y baño principal',notes,currency:'CRC',validUntil:crDate(anchor,30),lines})});};
  const recipient={kind:'linked',requestId,recipientId:client.id};
  const peAct=aid=>()=>exists('pro_private_estimate_actions',{actor_id:owner,action_id:aid});
  const pubAct=(aid,who=owner)=>()=>exists('pro_private_estimate_publication_actions',{actor_id:who,action_id:aid});
  await step('leadEstimateVersions',peAct(uuid('leads:estimate:save1')),()=>save(uuid('leads:estimate:save1'),0,V1_LINES,'Trabajos adicionales que la clienta pidió durante la obra. Se ejecutan junto con la etapa de acabados.'));
  await step('leadEstimateVersions',pubAct(uuid('leads:estimate:publish1')),()=>pubMutate(owner,ctx.accounts.owner.email,{action:'publish',actionId:uuid('leads:estimate:publish1'),publicationId:V1,estimateId:E,estimateRevision:1,recipient}));
  await step('leadChangeRequests',pubAct(uuid('leads:estimate:changes'),client.id),async()=>{const s=await pub(V1);
   await pubMutate(client.id,client.email,{action:'request_changes',actionId:uuid('leads:estimate:changes'),publicationId:V1,revision:s.revision,contentHash:await hash(V1),note:'¿Se podría cotizar el salpicadero en porcelanato en lugar de cuarzo? El resto me parece bien.'});});
  await step('leadChangeRequests',pubAct(uuid('leads:estimate:answer')),async()=>{const s=await pub(V1);
   await pubMutate(owner,ctx.accounts.owner.email,{action:'respond_changes',actionId:uuid('leads:estimate:answer'),publicationId:V1,revision:s.revision,contentHash:await hash(V1),note:'Con gusto. Le enviamos la versión 2 con porcelanato tipo mármol 30×60; baja ₡186 000 antes de IVA.'});});
  await step('leadEstimateVersions',peAct(uuid('leads:estimate:save2')),()=>save(uuid('leads:estimate:save2'),1,V2_LINES,'Versión 2: salpicadero en porcelanato tipo mármol, según lo conversado con la clienta.'));
  await step('leadEstimateVersions',pubAct(uuid('leads:estimate:publish2')),()=>pubMutate(owner,ctx.accounts.owner.email,{action:'publish',actionId:uuid('leads:estimate:publish2'),publicationId:V2,estimateId:E,estimateRevision:2,recipient}));
  // Her decision per line on version 2 (Cotizaciones › Propuesta por partidas), then her formal response.
  const DECISIONS=[['led','approved','Sí, con sensor.'],['alacena','approved',''],['cuarzo','approved','El porcelanato está perfecto.'],['repisa','declined','La repisa la compramos nosotros.'],['toallero','approved','']];
  for(const [k,decision,note] of DECISIONS){const aid=uuid(`leads:estimate:decide:${k}`);
   await step('leadLineDecisions',()=>exists('pro_quote_line_decision_actions',{actor_id:client.id,action_id:aid}),async()=>{
    const d=await must('decision',db.from('pro_quote_line_decisions').select('revision').eq('publication_id',V2).eq('line_id',L(k)).maybeSingle());
    await rpc('pro_quote_line_decide',{p_actor:client.id,p_input:app.quoteLineDecideSchema.parse({actionId:aid,publicationId:V2,lineId:L(k),decision,note,revision:d?.revision??0})});});}
  await step('leadLineResponses',()=>exists('pro_quote_line_responses',{publication_id:V2}),()=>rpc('pro_quote_line_respond',{p_actor:client.id,p_input:app.lineResponseInputSchema.parse({actionId:uuid('leads:estimate:respond'),publicationId:V2,note:'Aprobado todo menos la repisa. Pueden coordinar la instalación con la etapa de acabados.'})}));
 }
 for(const [k,v] of Object.entries(c))ctx.counts[k]=v;
 log(S,apply?`${made} writes, ${kept} already present`:`dry run: ${kept} steps already present, the rest would be written`);
}
