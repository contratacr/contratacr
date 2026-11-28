// Schedule: job tasks (Tareas), phases, planned periods with dependencies, milestones, baselines (Cronograma), punch
// list, the REAL task assignment to team members (Equipo grants), task completion and task comments/mentions written
// by the members themselves. Same RPCs and zod schemas as /api/pro/work-tasks, work-schedule, project-schedule,
// work-punchlist, project-extras (tags), team (assign/complete/comment: ungated, p_actor = the member) and
// team-task-discussion (comment with mentions: p_actor = the member, grant of that job). Mentions create in-app
// Equipo notices for the demo accounts only (pro_team_task_notices); nothing is e-mailed or pushed.
// Task status follows the dates: planned end before today = done; the rest stays open.
// p4/p8/p9 (finished) have no job grants in team.mjs, so their responsible person is the legacy text only.
import {must,uuid,appModules,crDate} from '../lib.mjs';
import {PROJECTS} from './core.mjs';
import {loadTeam} from './team.mjs';

// tasks: [key, phase, title, startOffset, endOffset, deps, assignee (team key), tags, details]
// milestones: [key, title, offset, notes]; punch: [key, title, dueOffset, assignee]; delay: [task, days] after the baseline.
export const PLANS={
 p1:{phases:[['f1','Demolición y preparación'],['f2','Instalaciones'],['f3','Acabados']],
  tasks:[
   ['t1','f1','Protección de áreas y demolición de cocina',0,6,[],'supervisor','Demolición','Retirar muebles, enchapes y fregadero; escombros al contenedor. Proteger el piso de madera del pasillo.'],
   ['t2','f1','Demolición de enchapes y piezas del baño principal',3,8,[],'supervisor','Demolición,Baño',''],
   ['t3','f2','Fontanería nueva de cocina y baño',9,18,['t1','t2'],'supervisor','Fontanería','Tubería PVC de 1/2" y desagües nuevos según plano. Prueba de presión antes de cerrar.'],
   ['t4','f2','Circuito eléctrico independiente para la cocina',9,20,['t1'],'supervisor','Electricidad','Tomacorrientes a 1,10 m sobre el sobre; circuito de 20 A para el horno.'],
   ['t5','f2','Repellos y nivelación de pisos',19,28,['t3'],'supervisor','Obra gris',''],
   ['t6','f3','Enchape de baño en porcelanato 60×60',29,40,['t5'],'supervisor','Acabados,Baño',''],
   ['t7','f3','Diseño final y fabricación de muebles de cocina',20,50,['t4'],'diseno','Cocina','Melamina blanca con herrajes de cierre suave; confirmar medidas del sobre de cuarzo.'],
   ['t8','f3','Instalación de muebles y sobre de cuarzo',51,60,['t6','t7'],'supervisor','Acabados,Cocina','Verificar niveles antes de colocar el sobre.'],
   ['t9','f3','Grifería, piezas sanitarias y pruebas',41,55,['t6'],'supervisor','Fontanería,Baño',''],
   ['t10','f3','Limpieza final y entrega a la clienta',70,75,['t8','t9'],'gerencia','Entrega','Recorrido con la Sra. Rojas y firma de la constancia de entrega.'],
  ],
  milestones:[['m1','Fin de demolición',8,'Revisión con la clienta.'],['m2','Instalaciones aprobadas',28,'Prueba de presión y revisión eléctrica.'],['m3','Entrega de cocina y baño',75,'Firma de constancia de entrega.']],
  punch:[['k1','Sellar unión del lavatorio con silicón',72,'supervisor'],['k2','Ajustar bisagra del mueble aéreo',72,'diseno'],['k3','Retocar pintura junto al tomacorriente',73,'supervisor']],
  baseline:'Línea base inicial',delay:['t8',3],
  comments:[['c1','t3','supervisor','Prueba de presión hecha a 100 psi durante 2 horas, sin fugas. Ya se puede cerrar la pared.',['gerencia']],
   ['c2','t7','diseno','Los planos de taller de los muebles quedaron aprobados por la clienta. El taller entrega en 12 días hábiles.',['supervisor']],
   ['c3','t6','gerencia','Por favor confirmar el sobrante de porcelanato antes de devolverlo a la ferretería.',['supervisor']],
   ['c4','t9','supervisor','La grifería del lavatorio llegó con un acople distinto; ya se pidió el cambio al proveedor.',[]]]},
 p2:{phases:[['f1','Permisos y fabricación'],['f2','Estructura y cubierta'],['f3','Acabados']],
  tasks:[
   ['t1','f1','Visado del CFIA y permiso municipal',0,8,[],'gerencia','Permisos','Trámite ante la Municipalidad de Curridabat.'],
   ['t2','f1','Fabricación de la estructura metálica en taller',5,18,['t1'],'supervisor','Estructura',''],
   ['t3','f2','Fundaciones y placas de anclaje',9,16,['t1'],'supervisor','Estructura',''],
   ['t4','f2','Montaje de columnas y vigas',19,25,['t2','t3'],'supervisor','Estructura',''],
   ['t5','f2','Cubierta de policarbonato y canoas',26,31,['t4'],'supervisor','Cubierta','Policarbonato color bronce de 8 mm, según la muestra aprobada.'],
   ['t6','f3','Piso de concreto lujado',30,35,['t4'],'supervisor','Acabados',''],
   ['t7','f3','Iluminación LED e interruptor exterior',33,37,['t5'],'supervisor','Electricidad',''],
   ['t8','f3','Limpieza y entrega de la terraza',38,40,['t6','t7'],'gerencia','Entrega',''],
  ],
  milestones:[['m1','Permiso aprobado',8,''],['m2','Estructura montada',25,''],['m3','Terraza terminada',40,'Entrega a la clienta.']],
  punch:[],baseline:'Línea base del contrato',delay:['t5',2],
  comments:[['c1','t3','supervisor','Las placas de anclaje quedaron niveladas; el concreto se cura hasta el lunes.',['gerencia']],
   ['c2','t1','gerencia','El permiso municipal salió aprobado. Se archivó la copia en Archivos del proyecto.',['supervisor']]]},
 p5:{phases:[['f1','Preliminares'],['f2','Obra gris'],['f3','Techo'],['f4','Instalaciones'],['f5','Acabados']],
  tasks:[
   ['t1','f1','Trazo, limpieza del lote y excavación',0,10,[],'supervisor','Obra gris',''],
   ['t2','f2','Fundaciones y placa corrida',11,30,['t1'],'supervisor','Obra gris','Concreto de 210 kg/cm².'],
   ['t3','f2','Paredes de block y columnas',31,70,['t2'],'supervisor','Obra gris',''],
   ['t4','f2','Vigas de amarre y colado',71,85,['t3'],'supervisor','Obra gris','Requiere la inspección del ingeniero responsable antes del colado.'],
   ['t5','f3','Estructura metálica de techo',86,105,['t4'],'supervisor','Techo',''],
   ['t6','f3','Cubierta de teja, canoas y bajantes',106,118,['t5'],'supervisor','Techo',''],
   ['t7','f4','Instalación eléctrica: entubado y cableado',90,135,['t4'],'supervisor','Electricidad',''],
   ['t8','f4','Fontanería y desagües',90,130,['t4'],'supervisor','Fontanería',''],
   ['t9','f5','Repellos y cielos',119,150,['t6'],'supervisor','Acabados',''],
   ['t10','f5','Enchapes de pisos y baños',145,175,['t9','t8'],'supervisor','Acabados',''],
   ['t11','f5','Selección final de acabados con el cliente',120,140,['t6'],'diseno','Diseño','Pisos, enchapes de baños, grifería y colores de pintura.'],
   ['t12','f5','Puertas, ventanas y muebles',160,190,['t9','t11'],'supervisor','Acabados',''],
   ['t13','f5','Pintura interior y exterior',176,200,['t10'],'supervisor','Acabados',''],
   ['t14','f5','Limpieza y entrega de llaves',201,210,['t12','t13'],'gerencia','Entrega',''],
  ],
  milestones:[['m1','Permiso de construcción aprobado',-5,''],['m2','Colado de vigas de amarre',85,'Inspección del ingeniero aprobada.'],['m3','Casa techada',118,''],['m4','Entrega de llaves',210,'']],
  punch:[],baseline:'Línea base del contrato',delay:['t9',5],
  comments:[['c1','t4','supervisor','El ingeniero aprobó el armado de las vigas. Colado programado para el jueves a las 7 a. m.',['gerencia']],
   ['c2','t6','supervisor','La cubierta quedó terminada. Faltan dos bajantes que llegan el lunes.',[]],
   ['c3','t11','gerencia','El Sr. Mora eligió porcelanato gris claro para la sala y blanco mate para los baños. Ya se cotizó con el proveedor.',['administracion']],
   ['c4','t7','gerencia','Revisar con el electricista la ubicación del tablero antes de repellar.',['supervisor']],
   ['c5','t8','supervisor','Prueba de desagües del baño principal sin fugas.',[]]]},
 p10:{phases:[['f1','Preparación'],['f2','Estructura y piso'],['f3','Portón']],
  tasks:[
   ['t1','f1','Trazo y excavación de fundaciones',0,3,[],'supervisor','Obra gris',''],
   ['t2','f1','Fundaciones y columnas',4,9,['t1'],'supervisor','Estructura',''],
   ['t3','f2','Estructura metálica y techo de la cochera',10,16,['t2'],'supervisor','Estructura,Techo',''],
   ['t4','f2','Piso de adoquín',14,20,['t2'],'supervisor','Acabados',''],
   ['t5','f3','Portón corredizo y motor',17,22,['t3'],'supervisor','Portón','Motor con dos controles y fotocelda.'],
   ['t6','f3','Pruebas y entrega al cliente',23,25,['t4','t5'],'gerencia','Entrega',''],
  ],
  milestones:[['m1','Inicio de obra',0,''],['m2','Entrega de la cochera',25,'']],punch:[],baseline:'Línea base inicial',delay:null,comments:[]},
 p4:{phases:[['f1','Fachadas'],['f2','Mantenimiento']],
  tasks:[
   ['t1','f1','Lavado a presión de fachadas',0,4,[],'Esteban Vargas Solano','Pintura',''],
   ['t2','f1','Pintura de fachadas',5,20,['t1'],'Esteban Vargas Solano','Pintura',''],
   ['t3','f2','Limpieza y sellado de canoas',3,8,[],'Esteban Vargas Solano','Mantenimiento',''],
   ['t4','f2','Revisión de bombas de agua',9,10,[],'Esteban Vargas Solano','Mantenimiento',''],
   ['t5','f2','Reparación de aceras',12,24,[],'Esteban Vargas Solano','Mantenimiento',''],
   ['t6','f2','Recorrido con la administración y entrega',28,30,['t2','t3','t4','t5'],'Daniela Araya Castro','Entrega',''],
  ],milestones:[['m1','Entrega a la administración',30,'Acta firmada por la administración del condominio.']],punch:[],baseline:null,delay:null,comments:[]},
 p8:{phases:[['f1','Divisiones'],['f2','Instalaciones'],['f3','Acabados']],
  tasks:[
   ['t1','f1','Desmontaje de divisiones existentes',0,4,[],'Esteban Vargas Solano','Demolición',''],
   ['t2','f1','Divisiones livianas en gypsum',5,18,['t1'],'Esteban Vargas Solano','Divisiones',''],
   ['t3','f2','Cableado de red categoría 6',10,22,['t1'],'Esteban Vargas Solano','Electricidad',''],
   ['t4','f2','Cielo suspendido e iluminación',19,30,['t2'],'Esteban Vargas Solano','Acabados',''],
   ['t5','f3','Piso vinílico',31,38,['t4'],'Esteban Vargas Solano','Acabados',''],
   ['t6','f3','Pintura y limpieza final',39,43,['t5'],'Esteban Vargas Solano','Acabados',''],
   ['t7','f3','Entrega de oficinas',44,45,['t6'],'Daniela Araya Castro','Entrega',''],
  ],milestones:[['m1','Entrega de oficinas',45,'']],punch:[],baseline:'Línea base del contrato',delay:null,comments:[]},
 p9:{phases:[['f1','Obra'],['f2','Acabados']],
  tasks:[
   ['t1','f1','Demolición de enchapes',0,2,[],'Esteban Vargas Solano','Demolición',''],
   ['t2','f1','Fontanería y desagües',3,6,['t1'],'Esteban Vargas Solano','Fontanería',''],
   ['t3','f2','Enchape de paredes y piso',7,13,['t2'],'Esteban Vargas Solano','Acabados',''],
   ['t4','f2','Inodoro, lavatorio y grifería',14,16,['t3'],'Esteban Vargas Solano','Fontanería',''],
   ['t5','f2','Mueble flotante y espejo',16,17,['t3'],'Valeria Mora Céspedes','Acabados',''],
   ['t6','f2','Limpieza y entrega',18,20,['t4','t5'],'Daniela Araya Castro','Entrega',''],
  ],milestones:[['m1','Entrega del baño',20,'']],punch:[],baseline:null,delay:null,comments:[]},
};

export async function seed(ctx){
 const {db,apply,owner,anchor,log}=ctx,S='schedule';
 const app=appModules("export {workTaskMutationSchema} from './src/lib/pro/work-tasks';export {workScheduleMutationSchema} from './src/lib/pro/work-schedule';export {baselineMutationSchema} from './src/lib/pro/project-schedule';export {punchMutationSchema} from './src/lib/pro/work-punchlist';export {taskExtrasSchema} from './src/lib/pro/project-extras';export {teamMutationSchema} from './src/lib/pro/team';export {teamTaskDiscussionMutationSchema} from './src/lib/pro/team-task-discussion';");
 const rpc=(label,fn,args)=>must(label,db.rpc(fn,args));
 const team=ctx.team??await loadTeam(ctx);
 const realToday=new Date(Date.now()-6*3600000).toISOString().slice(0,10);
 const works=new Set((await must('works',db.from('pro_work').select('id').eq('user_id',owner))).map(r=>r.id));
 const done={phases:0,tasks:0,assigned:0,completed:0,plans:0,tags:0,milestones:0,baselines:0,punch:0,comments:0};
 const totals={schedule_phases:0,schedule_tasks:0,schedule_dependencies:0,schedule_milestones:0,schedule_baselines:0,schedule_punch:0,schedule_assigned:0,schedule_done:0,schedule_comments:0};
 const readTask=id=>must('task',db.from('pro_work_tasks').select('id,status,revision,archived,assignee').eq('owner_id',owner).eq('id',id).maybeSingle());
 for(const [k,plan] of Object.entries(PLANS)){
  const workId=`ejemplo-${k}`;if(!works.has(workId)){log(S,`${workId} missing (core not applied?)`);continue;}
  const start=PROJECTS.find(p=>p.key===k).day,day=o=>crDate(anchor,start+o),past=o=>day(o)<realToday;
  const id=(kind,key)=>uuid(`schedule:${k}:${kind}:${key}`);
  const q=t=>must(t,db.from(t).select('id').eq('owner_id',owner).eq('work_id',workId));
  let rev=(await must('head',db.from('pro_work_schedule_heads').select('revision').eq('owner_id',owner).eq('work_id',workId).maybeSingle()))?.revision??0;
  const schedule=async(label,input)=>{const r=await rpc(label,input.action.startsWith('milestone_')?'pro_work_milestones_mutate':'pro_work_schedule_mutate',{p_actor:owner,p_input:app.workScheduleMutationSchema.parse({...input,workId,revision:rev})});rev=r.revision;return r;};
  // Who is responsible: a team member with a contributor grant on this job (real assignment + same name as text), or a plain name.
  const person=a=>{const m=team[a];return m?{name:m.name,grant:m.grants[workId]??null,userId:m.userId,email:m.email}:{name:a,grant:null};};
  totals.schedule_phases+=plan.phases.length;totals.schedule_tasks+=plan.tasks.length+plan.punch.length;totals.schedule_milestones+=plan.milestones.length;
  totals.schedule_dependencies+=plan.tasks.reduce((n,t)=>n+t[5].length,0);totals.schedule_baselines+=plan.baseline?1:0;totals.schedule_punch+=plan.punch.length;
  totals.schedule_done+=plan.tasks.filter(t=>past(t[4])).length;totals.schedule_comments+=plan.comments.filter(c=>person(c[2]).grant).length;
  totals.schedule_assigned+=[...plan.tasks.map(t=>t[6]),...plan.punch.map(p=>p[3])].filter(a=>person(a).grant).length;

  const phases=new Set((await q('pro_work_schedule_phases')).map(r=>r.id));
  for(const [pk,title] of plan.phases)if(!phases.has(id('phase',pk))){done.phases++;
   if(apply)await schedule('phase '+pk,{action:'phase_save',actionId:id('phase-action',pk),phaseId:id('phase',pk),title,position:plan.phases.findIndex(p=>p[0]===pk)});}
  const tasks=Object.fromEntries((await must('tasks',db.from('pro_work_tasks').select('id,status,revision,archived').eq('owner_id',owner).eq('work_id',workId))).map(r=>[r.id,r]));
  const plans=new Set((await must('plans',db.from('pro_work_schedule_plans').select('task_id').eq('owner_id',owner).eq('work_id',workId))).map(r=>r.task_id));
  const tagged=new Set((await must('extras',db.from('pro_work_extras').select('key').eq('owner_id',owner).eq('work_id',workId).eq('kind','task'))).map(r=>r.key));
  const assigned=Object.fromEntries((await must('assignments',db.from('pro_team_task_assignments').select('task_id,grant_id').eq('owner_id',owner).eq('work_id',workId))).map(r=>[r.task_id,r.grant_id]));
  // Real assignment by the owner (pro_team_task_assign), then completion; a member with the job grant completes its own task.
  const assign=async(taskId,who,key)=>{if(!who.grant||assigned[taskId]===who.grant)return;done.assigned++;if(!apply)return;
   const t=await readTask(taskId);
   await rpc('assign '+key,'pro_team_task_assign',{p_actor:owner,p_input:app.teamMutationSchema.parse({action:'assign',actionId:id(`assign-r${t.revision}`,key),workId,taskId,revision:t.revision,assigneeGrantId:who.grant})});};
  const complete=async(taskId,who,key,punch)=>{let t=apply?await readTask(taskId):tasks[taskId];if(t&&(t.status!=='open'||t.archived))return;done.completed++;if(!apply)return;
   if(punch)return rpc('punch done '+key,'pro_work_punchlist_mutate',{p_actor:owner,p_input:app.punchMutationSchema.parse({action:'complete',actionId:id(`punch-done-r${t.revision}`,key),workId,taskId,taskRevision:t.revision})});
   if(who.grant)return rpc('member complete '+key,'pro_team_mutate',{p_actor:who.userId,p_input:app.teamMutationSchema.parse({action:'complete',actionId:id(`member-complete-r${t.revision}`,key),grantId:who.grant,taskId,revision:t.revision}),p_verified_email:who.email});
   return rpc('complete '+key,'pro_work_tasks_mutate',{p_actor:owner,p_input:app.workTaskMutationSchema.parse({action:'complete',workId,taskId,actionId:id(`complete-action-r${t.revision}`,key),revision:t.revision})});};
  for(const [tk,pk,title,s,e,deps,a,tags,details] of plan.tasks){
   const taskId=id('task',tk),who=person(a);
   if(!tasks[taskId]){done.tasks++;if(apply)await rpc('task '+tk,'pro_work_tasks_mutate',{p_actor:owner,p_input:app.workTaskMutationSchema.parse({action:'create',workId,taskId,actionId:id('task-action',tk),revision:0,title,details,dueDate:day(e),assignee:who.name})});}
   if(!plans.has(taskId)){done.plans++;if(apply)await schedule('plan '+tk,{action:'task_plan',actionId:id('plan-action',tk),taskId,phaseId:id('phase',pk),plannedStart:day(s),plannedEnd:day(e),dependsOn:deps.map(d=>id('task',d))});}
   if(tags&&!tagged.has(taskId)){done.tags++;if(apply)await rpc('tags '+tk,'pro_work_extras_set',{p_actor:owner,p_work:workId,p_kind:'task',p_key:taskId,p_revision:0,p_data:app.taskExtrasSchema.parse({tags:tags.split(',')})});}
   await assign(taskId,who,tk);
   if(past(e))await complete(taskId,who,tk,false);
  }
  const milestones=new Set((await q('pro_work_schedule_milestones')).map(r=>r.id));
  for(const [mk,title,o,notes] of plan.milestones)if(!milestones.has(id('milestone',mk))){done.milestones++;
   if(apply)await schedule('milestone '+mk,{action:'milestone_save',actionId:id('milestone-action',mk),milestoneId:id('milestone',mk),title,date:day(o),notes});}
  // Baseline (captures the plan as it is now); on its first creation one task is re-planned later to show a variance.
  if(plan.baseline){
   const have=await must('baselines',db.from('pro_work_schedule_baselines').select('id').eq('owner_id',owner).eq('work_id',workId).eq('title',plan.baseline));
   if(!have.length){done.baselines++;
    if(apply){await rpc('baseline '+k,'pro_work_schedule_baseline_mutate',{p_actor:owner,p_input:app.baselineMutationSchema.parse({action:'baseline_save',actionId:id('baseline-action','b1'),workId,revision:rev,title:plan.baseline})});
     if(plan.delay){const [tk,days]=plan.delay,t=plan.tasks.find(x=>x[0]===tk);
      await schedule('delay '+tk,{action:'task_plan',actionId:id('delay-action',tk),taskId:id('task',tk),phaseId:id('phase',t[1]),plannedStart:day(t[3]+days),plannedEnd:day(t[4]+days),dependsOn:t[5].map(d=>id('task',d))});}}}
  }
  // Punch list (closing items; no photo, nothing is shared with the client).
  const punch=new Set((await must('punch',db.from('pro_work_punch_items').select('task_id').eq('owner_id',owner).eq('work_id',workId))).map(r=>r.task_id));
  for(const [pk,title,o,a] of plan.punch){
   const taskId=id('punch',pk),who=person(a);
   if(!punch.has(taskId)){done.punch++;if(apply)await rpc('punch '+pk,'pro_work_punchlist_mutate',{p_actor:owner,p_input:app.punchMutationSchema.parse({action:'create',actionId:id('punch-action',pk),workId,taskId,title,details:'',dueDate:day(o),assignee:who.name,photoFileId:null,photoRequired:false})});}
   await assign(taskId,who,pk);
   if(past(o))await complete(taskId,who,pk,true);
  }
  // Task comments written by the members (their own account and job grant), with explicit mentions.
  const commented=new Set((await must('comment actions',db.from('pro_team_task_comment_actions').select('action_id').eq('owner_id',owner).eq('work_id',workId))).map(r=>r.action_id));
  for(const [ck,tk,a,text,mentionKeys] of plan.comments){
   const actionId=id('comment',ck),who=person(a);if(commented.has(actionId)||!who.grant)continue;done.comments++;if(!apply)continue;
   const taskId=id('task',tk);
   const targets=(await rpc('mention targets','pro_team_task_mention_targets',{p_actor:who.userId,p_grant:who.grant,p_task:taskId,p_after:null})).items;
   const mentions=mentionKeys.map(m=>targets.find(x=>x.userId===team[m]?.userId)).filter(Boolean).map(({userId,grantId,sourceInviteId})=>({userId,grantId,sourceInviteId}));
   await rpc('comment '+ck,'pro_team_task_comment_with_mentions',{p_actor:who.userId,p_input:app.teamTaskDiscussionMutationSchema.parse({action:'comment',actionId,grantId:who.grant,taskId,text,...mentions.length?{mentions}:{}})});
  }
 }
 for(const [k,v] of Object.entries(totals))ctx.counts[k]=v;
 log(S,`${apply?'written':'would write'}: ${JSON.stringify(done)}`);
}
