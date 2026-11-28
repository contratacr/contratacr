// Logs: daily logs (Bitácora) with manual weather and the crew taken from the team (pro_daily_log_crew_save, which
// also writes the crew summary through the journal writer), and progress entries (Avances), through the same RPCs
// and zod schemas as /api/pro/daily-logs, /api/pro/daily-log-crew and /api/pro/work-updates.
// Avances are private except ONE published to the linked client of p1 (row 19): the publish writer only stores an
// immutable version (no notification, e-mail or push row is written; the e-mail lives only in the /api route).
// Skipped: work messages (/api/pro/work-messages posts into a customer thread: client.mjs/finance own that side).
import {must,uuid,appModules} from '../lib.mjs';

// [project, key, days before today, title, summary, weather [condition, °C, note], crew [[team key|'owner', minutes]]]
const LOGS=[
 ['p5','d1',115,'Trazo y excavación','Se hizo el trazo de ejes con el topógrafo y se excavaron las zanjas de la placa corrida. Cuadrilla de cinco personas.',['clear',28,'Soleado y seco.'],[['supervisor',540],['owner',120]]],
 ['p5','d2',100,'Colado de placa corrida','Colado de 18 m³ de concreto de 210 kg/cm² con bomba. Se curará durante siete días.',['clear',29,'Buen día para colar.'],[['supervisor',600],['owner',240]]],
 ['p5','d3',85,'Paredes de block','Se levantaron las paredes del dormitorio principal y la sala hasta la altura de ventanas.',['cloudy',25,'Nublado parcial.'],[['supervisor',540]]],
 ['p5','d4',65,'Paredes a nivel de vigas','Paredes completas a nivel de vigas de amarre en todo el perímetro. Se armaron los aros de las columnas de esquina.',['rain',22,'Lluvia por la tarde; se cubrió el acero con plástico.'],[['supervisor',480]]],
 ['p5','d5',48,'Inspección de vigas de amarre','El ingeniero responsable revisó el armado de las vigas y aprobó el colado.',['cloudy',24,'Nublado, sin lluvia.'],[['supervisor',480],['gerencia',90]]],
 ['p5','d6',40,'Colado de vigas de amarre','Se colaron las vigas de amarre con concreto premezclado. Sin contratiempos.',['clear',27,'Mañana soleada.'],[['supervisor',600],['owner',180]]],
 ['p5','d7',25,'Estructura de techo','Se montaron las cerchas metálicas y los clavadores. Falta la soldadura de los tensores.',['rain',21,'Aguacero a partir de las 2 p. m.; se suspendió la soldadura.'],[['supervisor',420]]],
 ['p5','d8',12,'Cubierta de teja','Se colocó el 80 % de la teja y las canoas del frente.',['cloudy',23,''],[['supervisor',540]]],
 ['p5','d9',5,'Entubado eléctrico','Entubado de paredes y cajas eléctricas en dormitorios. Inicio de repellos en la fachada.',['clear',26,''],[['supervisor',540],['gerencia',60]]],
 ['p1','d1',44,'Inicio y demolición de cocina','Se protegieron los pisos y se retiraron muebles, enchape y fregadero. Escombros al contenedor.',['clear',27,'Mañana soleada.'],[['supervisor',480],['owner',90]]],
 ['p1','d2',38,'Demolición del baño principal','Se retiraron enchapes y piezas sanitarias. Se encontró una tubería de hierro galvanizado que se cambiará completa.',['cloudy',24,'Nublado.'],[['supervisor',480]]],
 ['p1','d3',30,'Fontanería nueva','Tubería de agua fría y caliente de la cocina y desagüe del baño. Prueba de presión sin fugas.',['rain',21,'Lluvia; se trabajó solo en interiores.'],[['supervisor',480],['gerencia',60]]],
 ['p1','d4',20,'Repellos y nivelación','Repello de las paredes intervenidas y autonivelante en el piso del baño.',['cloudy',23,''],[['supervisor',420]]],
 ['p1','d5',10,'Enchape del baño','Avance del 60 % del enchape de paredes. La franja decorativa llega el lunes.',['rain',20,'Aguacero por la tarde.'],[['supervisor',480],['diseno',60]]],
 ['p1','d6',3,'Grifería y pruebas','Instalación de inodoro y grifería de la ducha. Pendiente el lavatorio por un acople equivocado.',['clear',25,''],[['supervisor',420]]],
 ['p2','d1',18,'Fundaciones de la terraza','Excavación y colado de las cuatro fundaciones aisladas.',['clear',28,''],[['supervisor',480]]],
 ['p2','d2',12,'Placas de anclaje','Se nivelaron y fijaron las placas de anclaje sobre las fundaciones.',['cloudy',25,''],[['supervisor',360]]],
 ['p2','d3',4,'Montaje de columnas','Se montaron las columnas y dos de las cuatro vigas principales.',['rain',22,'Lluvia leve al mediodía.'],[['supervisor',480],['owner',60]]],
 ['p9','d1',93,'Demolición del baño de visitas','Retiro de enchapes y piezas sanitarias.',['clear',27,''],[['supervisor',480]]],
 ['p9','d2',76,'Entrega del baño','Recorrido con la Sra. Campos y entrega del baño terminado.',['cloudy',24,''],[['supervisor',120],['gerencia',60]]],
];
// [project, key, title, text, publish to the linked client]
const UPDATES=[
 ['p1','u1','Avance de la semana','La demolición terminó y la fontanería nueva quedó probada. Esta semana se avanza con repellos y nivelación del baño.',false],
 ['p1','u2','Avance de su remodelación','Estimada Sra. Rojas: el enchape del baño va en un 60 % y los muebles de cocina se están fabricando en el taller. La instalación del sobre de cuarzo está prevista para las próximas dos semanas.',true],
 ['p2','u1','Permiso aprobado','La municipalidad aprobó el permiso de construcción. La estructura metálica se fabrica en taller.',false],
 ['p5','u1','Obra gris terminada','Las paredes y vigas de amarre quedaron coladas e inspeccionadas por el ingeniero responsable.',false],
 ['p5','u2','Casa techada','La estructura de techo y la cubierta de teja están terminadas. Sigue el entubado eléctrico y los repellos.',false],
];

export async function seed(ctx){
 const {db,apply,owner,anchor,log}=ctx,S='logs';
 const app=appModules("export {dailyLogMutationSchema} from './src/lib/pro/daily-logs';export {dailyLogCrewSaveSchema} from './src/lib/pro/operations';export {workUpdateMutationSchema} from './src/lib/pro/work-updates';");
 const today=new Date(Date.now()-6*3600000).toISOString().slice(0,10),base=anchor<today?anchor:today;
 const day=n=>new Date(new Date(`${base}T00:00:00Z`).getTime()-n*86400000).toISOString().slice(0,10);
 const rpc=(label,fn,args)=>must(label,db.rpc(fn,args));
 const team=ctx.team??{},key=k=>`person:${k==='owner'?owner:team[k]?.userId}`;
 const works=new Set((await must('works',db.from('pro_work').select('id').eq('user_id',owner))).map(r=>r.id));
 const logs=LOGS.filter(([k])=>works.has(`ejemplo-${k}`)),updates=UPDATES.filter(([k])=>works.has(`ejemplo-${k}`));
 const done={logs:0,crew:0,updates:0,published:0};

 // Daily logs: capture an empty snapshot (weather section only) to get the fingerprint the writer checks.
 const ids=logs.map(([k,d])=>uuid(`logs:${k}:${d}`));
 const have=Object.fromEntries((await must('daily logs',db.from('pro_daily_logs').select('id,revision').eq('owner_id',owner).in('id',ids))).map(r=>[r.id,r]));
 const crewDone=new Set((await must('crew',db.from('pro_daily_log_crew').select('log_id').eq('owner_id',owner).in('log_id',ids))).map(r=>r.log_id));
 for(const [k,d,ago,title,summary,[condition,temperatureC,note],crew] of logs){
  const workId=`ejemplo-${k}`,logId=uuid(`logs:${k}:${d}`),date=day(ago);let row=have[logId];
  if(!row){done.logs++;if(!apply){done.crew++;continue;}
   const snapshot=await rpc('snapshot','pro_daily_log_snapshot',{p_actor:owner,p_work:workId,p_grant:null,p_date:date,p_tasks:[],p_plan:[],p_time:false});
   const r=await rpc('daily log '+k+d,'pro_daily_logs_mutate',{p_actor:owner,p_input:app.dailyLogMutationSchema.parse({action:'create',workId,grantId:null,actionId:uuid(`logs:${k}:${d}:create`),logId,revision:0,
    date,title,summary,sections:{weather:true,plan:false,tasks:false,time:false},weather:{condition,temperatureC,note},source:{mode:'capture',taskIds:[],planTaskIds:[],fingerprint:snapshot.fingerprint}})});
   row={revision:r.log.revision};
  }
  if(crewDone.has(logId))continue;done.crew++;if(!apply)continue;
  const people=new Set((await rpc('crew read','pro_daily_log_crew_read',{p_owner:owner,p_work:workId,p_log:logId})).people.map(p=>p.key));
  const list=crew.map(([m,minutes])=>({personKey:key(m),minutes})).filter(c=>people.has(c.personKey));
  await rpc('crew '+k+d,'pro_daily_log_crew_save',{p_owner:owner,p_input:app.dailyLogCrewSaveSchema.parse({actionId:uuid(`logs:${k}:${d}:crew-save:r${row.revision}`),workId,logId,revision:row.revision,crew:list})});
 }

 // Avances: private entries; the database mirrors each one into the Bitácora as a private entry. One is published.
 const uids=updates.map(([k,u])=>uuid(`logs:update:${k}:${u}`));
 const haveUpdates=Object.fromEntries((await must('updates',db.from('pro_work_updates').select('id,revision,published_revision').eq('owner_id',owner).in('id',uids))).map(r=>[r.id,r]));
 for(const [k,u,title,text,publish] of updates){
  const workId=`ejemplo-${k}`,entryId=uuid(`logs:update:${k}:${u}`);let row=haveUpdates[entryId];
  if(!row){done.updates++;if(apply)row=(await rpc('update '+k+u,'pro_work_updates_mutate',{p_actor:owner,p_input:app.workUpdateMutationSchema.parse({action:'create',workId,entryId,actionId:uuid(`logs:update:${k}:${u}:create`),revision:0,title,text})})).entry;}
  if(!publish||row?.published_revision!=null||row?.publishedRevision!=null)continue;done.published++;if(!apply)continue;
  const page=await rpc('updates read','pro_work_updates_read',{p_actor:owner,p_work:workId,p_after:null,p_entry:null});
  if(!page.canShare||!page.recipientId){log(S,`${workId}: no linked client to publish to; left private`);continue;}
  await rpc('publish '+k+u,'pro_work_updates_mutate',{p_actor:owner,p_input:app.workUpdateMutationSchema.parse({action:'publish',workId,entryId,actionId:uuid(`logs:update:${k}:${u}:publish`),recipientId:page.recipientId,revision:row.revision})});
 }
 Object.assign(ctx.counts,{logs_daily:logs.length,logs_crew:logs.length,logs_updates:updates.length,logs_published:updates.filter(u=>u[4]).length});
 log(S,`${apply?'written':'would write'}: ${JSON.stringify(done)}`);
}
