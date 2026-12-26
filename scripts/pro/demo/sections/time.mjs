// Time: activities with hourly rate/cost (POST /api/pro/time-tracking activity_save), billing defaults
// (time-activity-defaults), who may log each activity (time-activity-members), the owner's manual entries
// (pro_time_mutate_person, which also posts the job cost line), the team's clock entries and weekly timesheets.
// Team hours go through the time clock exactly like a member's own session (gated route: p_owner = owner,
// p_person = the member's user id): pro_time_clock_in (with the task) -> pro_work_timer_mutate stop -> save with the
// worked minutes and the past day (the writer accepts up to 366 days back). No timer is ever left running.
// Timesheet approvals are decided by Daniela (Gerencia, company admin) for fully past weeks; last week stays pending.
// Finished projects get no hours (they are fully invoiced). GPS stays off.
import {must,uuid,tid,crDate,appModules} from '../lib.mjs';
import {PROJECTS} from './core.mjs';
import {PLANS} from './schedule.mjs';
import {loadTeam} from './team.mjs';

const S='time';
const ACTIVITIES=[
 {key:'obra',name:'Mano de obra general',rate:6500,cost:4500,billable:true,defaults:{markupBps:1000,taxable:true}},
 {key:'supervision',name:'Supervisión de obra',rate:9500,cost:7000,billable:true,defaults:{markupBps:0,taxable:true},members:['gerencia','supervisor']},
 {key:'visita',name:'Visita técnica',rate:0,cost:3500,billable:false},
 {key:'diseno',name:'Diseño y planos de taller',rate:12000,cost:8000,billable:true,members:['diseno']},
];
// Owner manual entries: [key, project, activity, day offset from the anchor, minutes, billable, note]
const ENTRIES=[
 ['e1','p1','visita',-50,90,false,'Levantamiento de medidas de cocina y baño.'],
 ['e2','p1','supervision',-40,120,true,'Revisión de la demolición con la clienta.'],
 ['e3','p1','supervision',-26,90,true,'Revisión de niveles antes del enchape.'],
 ['e4','p2','visita',-24,60,false,'Visita técnica para medir la terraza.'],
 ['e5','p5','supervision',-100,180,true,'Revisión del colado de la placa corrida.'],
 ['e6','p5','supervision',-48,150,true,'Acompañamiento de la inspección de vigas de amarre.'],
 ['e7','p5','supervision',-12,120,true,'Revisión de avance con el cliente.'],
];
// Weekly clock pattern of the team: [team key, weekday 1-5, project, activity, minutes, note]
const WEEK=[
 ['supervisor',1,'p5','obra',480,'Jornada en obra'],['supervisor',2,'p1','obra',450,'Jornada en obra'],['supervisor',3,'p5','obra',480,'Jornada en obra'],
 ['supervisor',4,'p2','obra',420,'Jornada en obra'],['supervisor',5,'p5','supervision',300,'Coordinación de cuadrilla y materiales'],
 ['gerencia',2,'p5','supervision',120,'Visita de control de avance'],['gerencia',4,'p1','supervision',90,'Revisión con la clienta'],
 ['diseno',3,'p1','diseno',240,'Planos de taller de muebles de cocina'],
];
const WEEKS=6;

export async function seed(ctx){
 const {db,apply,anchor,owner,log}=ctx;
 const app=appModules("export {timeMutationSchema} from './src/lib/pro/time-tracking';export {activityDefaultsSaveSchema,activityMembersSaveSchema} from './src/lib/pro/time-activity-defaults';export {timeClockInSchema,timesheetDecisionSchema,weekStartOf} from './src/lib/pro/operations';export {timerInputSchema} from './src/lib/pro/round8';");
 const team=ctx.team??await loadTeam(ctx);
 const today=new Date(Date.now()-6*3600000).toISOString().slice(0,10);// past entries may not be in the future
 const one=(table,filters)=>{let q=db.from(table).select('*');for(const [k,v] of Object.entries(filters))q=q.eq(k,v);return must(table,q.maybeSingle());};
 const retry=async(label,fn,args)=>{for(let attempt=0;;attempt++){const {data,error}=await db.rpc(fn,args);if(!error)return data;if(!['40001','PT409'].includes(error.code)||attempt>2)throw new Error(`${label}: ${error.message}`);}};
 const mutate=input=>retry('pro_time_mutate_person','pro_time_mutate_person',{p_actor:owner,p_input:app.timeMutationSchema.parse(input)});
 let writes=0;const activityId=k=>uuid(`${S}:activity:${k}`);
 for(const a of ACTIVITIES){
  const id=activityId(a.key);
  if(!await one('pro_time_activities',{owner_id:owner,id})){writes++;if(apply)await mutate({action:'activity_save',actionId:uuid(`${S}:activity:${a.key}:save`),activityId:id,revision:0,name:a.name,rateCents:a.rate*100,costCents:a.cost*100,billable:a.billable});}
  if(a.defaults&&!await one('pro_time_activity_defaults',{owner_id:owner,activity_id:id})){writes++;
   if(apply)await must('pro_time_activity_defaults_save',db.rpc('pro_time_activity_defaults_save',{p_actor:owner,p_input:app.activityDefaultsSaveSchema.parse({activityId:id,revision:0,...a.defaults})}));}
  if(a.members){const want=a.members.map(m=>team[m]?.userId).filter(Boolean).sort();
   const cur=(await must('activity members',db.from('pro_time_activity_members').select('member_user_id').eq('owner_id',owner).eq('activity_id',id))).map(r=>r.member_user_id).sort();
   if(want.length&&JSON.stringify(want)!==JSON.stringify(cur)){writes++;if(apply)await must('pro_time_activity_members_save',db.rpc('pro_time_activity_members_save',{p_actor:owner,p_input:app.activityMembersSaveSchema.parse({activityId:id,memberUserIds:want})}));}}
 }
 for(const [key,project,activity,day,minutes,billable,note] of ENTRIES){
  const entryId=uuid(`${S}:entry:${key}`);if(await one('pro_time_entries',{owner_id:owner,id:entryId}))continue;writes++;if(!apply)continue;
  await mutate({action:'manual',actionId:uuid(`${S}:entry:${key}:manual`),entryId,workId:tid(project),activityId:activityId(activity),billable,date:[crDate(anchor,day),today].sort()[0],minutes,note,personGrantId:null});
 }
 // Team clock entries over the last WEEKS full weeks (Monday-based), only on days the project was already running.
 const base=anchor<today?anchor:today,thisWeek=app.weekStartOf(base);
 const addDays=(iso,n)=>new Date(Date.parse(iso+'T12:00:00Z')+n*86400000).toISOString().slice(0,10);
 const clocks=[];
 for(let w=1;w<=WEEKS;w++)for(const [m,wd,project,activity,minutes,note] of WEEK){
  const date=addDays(thisWeek,-7*w+wd-1),p=PROJECTS.find(x=>x.key===project),offset=Math.round((Date.parse(date)-Date.parse(crDate(anchor,p.day)))/86400000);
  if(offset<0||date>=today||!team[m])continue;
  const task=PLANS[project]?.tasks.find(t=>t[3]<=offset&&offset<=t[4]+3)??null;
  clocks.push({key:`${m}:${date}:${project}`,person:team[m].userId,workId:tid(project),activity,minutes,date,billable:true,note:task?`${note}: ${task[2].toLowerCase()}`:note,taskId:task?uuid(`schedule:${project}:task:${task[0]}`):null,week:addDays(thisWeek,-7*w)});
 }
 const timer=(person,input)=>retry('pro_work_timer_mutate','pro_work_timer_mutate',{p_actor:owner,p_person:person,p_input:app.timerInputSchema.parse(input)});
 for(const c of clocks){
  const ids={in:uuid(`${S}:clock:${c.key}:in`),stop:uuid(`${S}:clock:${c.key}:stop`),save:uuid(`${S}:clock:${c.key}:save`)};
  if(await one('pro_work_timer_actions',{owner_id:owner,person_id:c.person,action_id:ids.save}))continue;writes++;if(!apply)continue;
  let t=await one('pro_work_timers',{owner_id:owner,id:ids.in});
  if(!t){await retry('pro_time_clock_in','pro_time_clock_in',{p_owner:owner,p_person:c.person,p_input:app.timeClockInSchema.parse({action:'clock_in',actionId:ids.in,workId:c.workId,taskId:c.taskId,activityId:activityId(c.activity),billable:c.billable,note:c.note,gps:null})});
   t=await one('pro_work_timers',{owner_id:owner,id:ids.in});}
  if(t.status==='running'){await timer(c.person,{action:'stop',actionId:ids.stop,timerId:ids.in,revision:t.revision});t=await one('pro_work_timers',{owner_id:owner,id:ids.in});}
  if(t.status==='stopped')await timer(c.person,{action:'save',actionId:ids.save,timerId:ids.in,revision:t.revision,activityId:activityId(c.activity),billable:c.billable,note:c.note,minutes:c.minutes,date:c.date});
 }
 // Timesheet approvals: weeks 2..WEEKS ago, decided by the company admin; already approved (same digest) is skipped.
 let approvals=0;const approver=team.gerencia?.memberId?team.gerencia.userId:null;
 if(approver)for(let w=2;w<=WEEKS;w++){
  const week=addDays(thisWeek,-7*w);
  const sheet=await must('timesheet',db.rpc('pro_timesheet_read',{p_owner:owner,p_person:approver,p_week:week}));
  for(const p of sheet.people){
   if(!p.totalMinutes||!p.personKey.startsWith('person:')||p.personKey===`person:${owner}`)continue;approvals++;// team members only
   if(p.decision?.decision==='approved'&&!p.decision.stale)continue;writes++;if(!apply)continue;
   await must('pro_timesheet_decide',db.rpc('pro_timesheet_decide',{p_owner:owner,p_person:approver,p_input:app.timesheetDecisionSchema.parse({action:'approve',actionId:uuid(`${S}:timesheet:${p.personKey}:${week}:${p.digest}`),personKey:p.personKey,weekStart:week,digest:p.digest,note:'Horas revisadas contra la bitácora.'})}));
  }
 }
 const count=async(table,col,list,intended=list.length)=>{if(!apply)return intended;const {count:n,error}=await db.from(table).select('*',{count:'exact',head:true}).eq('owner_id',owner).in(col,list);if(error)throw new Error(error.message);return n;};
 ctx.counts.time_activities=await count('pro_time_activities','id',ACTIVITIES.map(a=>activityId(a.key)));
 ctx.counts.time_activity_defaults=await count('pro_time_activity_defaults','activity_id',ACTIVITIES.map(a=>activityId(a.key)),ACTIVITIES.filter(a=>a.defaults).length);
 ctx.counts.time_manual_entries=await count('pro_time_entries','id',ENTRIES.map(([k])=>uuid(`${S}:entry:${k}`)));
 ctx.counts.time_clock_entries=await count('pro_work_timers','id',clocks.map(c=>uuid(`${S}:clock:${c.key}:in`)),clocks.length);
 ctx.counts.time_timesheet_approvals=approvals;
 log(S,apply?`${writes} writes`:`dry run: ${writes} writes pending`);
}
