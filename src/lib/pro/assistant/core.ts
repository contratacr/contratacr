import {z} from 'zod';
import {clientSchema} from '../business';
import {noteMutationSchema} from '../project-notes';
import {workTaskMutationSchema} from '../work-tasks';
import {clientWriteInputSchema} from '../client-write-recovery';

/**
 * Asistente de Pro (v1): the professional writes a free-text update; the model only EXTRACTS strings through a
 * FIXED set of tools (no IDs, no database rows); the server resolves names against the account's own clients and
 * projects and returns PROPOSED actions. Nothing is written until the professional confirms, and then only
 * through the existing RPCs with p_actor = the signed-in account (SQL re-checks ownership). Nothing is ever sent
 * to a client. This file has no server-only imports so the unit tests can load it.
 */

// ------------------------------------------------------------------ tools the model may call (fixed set)
export const ASSISTANT_TOOL_NAMES=['crear_cliente','anotar_en_proyecto','crear_tarea','preguntar'] as const;
export type AssistantToolName=typeof ASSISTANT_TOOL_NAMES[number];
const s=(description:string)=>({type:'string',description});
const ns=(description:string)=>({type:['string','null'],description});
const tool=(name:AssistantToolName,description:string,properties:Record<string,unknown>)=>({name,description,strict:true,input_schema:{type:'object',properties,required:Object.keys(properties),additionalProperties:false}});
export const ASSISTANT_TOOLS=[
 tool('crear_cliente','Registrar un cliente nuevo del profesional.',{nombre:s('Nombre completo tal como lo escribió el profesional.'),telefono:ns('Teléfono si lo dijo, si no null.'),correo:ns('Correo si lo dijo, si no null.')}),
 tool('anotar_en_proyecto','Anotar en la bitácora privada de un proyecto lo que se hizo o pasó (avance, trabajo terminado, incidente). Nunca se envía al cliente.',{referencia:s('Nombre del cliente o del proyecto como lo dijo el profesional, por ejemplo «Juan Pérez» o «baño de la casa de Ana».'),texto:s('La nota, redactada en primera persona, clara y breve, sin inventar datos.')}),
 tool('crear_tarea','Crear una tarea pendiente en un proyecto: algo por hacer, una visita próxima o un cobro pendiente.',{referencia:s('Nombre del cliente o del proyecto.'),titulo:s('Título corto, por ejemplo «Cobrar ₡50.000» o «Visita a las 9:00».'),fecha:ns('Fecha en formato AAAA-MM-DD calculada desde hoy, o null si no se dijo.'),hora:ns('Hora en formato HH:MM de 24 horas, o null.'),detalle:s('Detalle adicional o texto vacío.')}),
 tool('preguntar','Hacer UNA pregunta corta cuando no se entiende qué quiere el profesional o falta un dato indispensable.',{pregunta:s('La pregunta, tratando al profesional de usted.')}),
];
export function assistantSystemPrompt(today:{date:string;weekday:string}){
 return [
  'Usted es el asistente de «Mi negocio» en ContrataCR para profesionales de servicios y construcción en Costa Rica.',
  'El profesional le escribe una actualización en texto libre. Su único trabajo es convertirla en llamadas a las herramientas disponibles.',
  'Reglas:',
  '1. Use solo las herramientas. Puede llamar varias en la misma respuesta, una por cada cambio.',
  '2. No invente nombres, montos, fechas ni datos que el texto no diga.',
  '3. Un cobro pendiente («cobrar ₡50.000») es una tarea con título «Cobrar ₡50.000». Una visita próxima es una tarea con fecha y hora.',
  '4. Trabajo terminado o avances van con anotar_en_proyecto.',
  '5. Nunca envía mensajes a clientes; el profesional revisa y confirma todo antes de guardar.',
  `6. Hoy es ${today.weekday} ${today.date} (hora de Costa Rica). «El jueves» significa el próximo jueves después de hoy; «mañana» es el día siguiente. Tome las fechas de este calendario, no las calcule: ${upcomingDays(today.date)}.`,
  '7. Si el texto no pide ningún cambio, use preguntar.',
  '8. Una oración puede traer varios cambios (por ejemplo un cliente nuevo y una tarea, una nota y un cobro, o dos clientes): llame una herramienta por cada uno, en la misma respuesta.',
  '9. En «referencia» copie el nombre del cliente y, si lo dijo, el trabajo o lugar («baño de Ana Solís», «cocina de Pedro»).',
  '10. Las horas van en formato de 24 horas: «las 2 de la tarde» es 14:00, «las 7 am» es 07:00. Si no dijo hora, deje la hora vacía y no pregunte por ella.',
 ].join('\n');
}
/** «jueves 2026-12-17; viernes 2026-12-18; …» for the next 14 days, so open models never do date arithmetic. */
export function upcomingDays(today:string){
 const out:string[]=[];
 for(let i=0;i<=14;i++){const date=addDays(today,i),label=(i===0?'hoy, ':i===1?'mañana, ':i===2?'pasado mañana, ':'')+WEEKDAYS[new Date(date+'T00:00:00Z').getUTCDay()]!;out.push(`${label} ${date}`);}
 return out.join('; ');
}

// ------------------------------------------------------------------ validated model output
const ymd=z.string().regex(/^\d{4}-\d{2}-\d{2}$/);
const hm=z.string().regex(/^([01]?\d|2[0-3]):[0-5]\d$/);
export const extractedSchema=z.discriminatedUnion('tool',[
 z.object({tool:z.literal('crear_cliente'),nombre:z.string().trim().min(1).max(160),telefono:z.string().trim().max(30).nullable(),correo:z.string().trim().max(254).nullable()}),
 z.object({tool:z.literal('anotar_en_proyecto'),referencia:z.string().trim().min(1).max(160),texto:z.string().trim().min(1).max(4000)}),
 z.object({tool:z.literal('crear_tarea'),referencia:z.string().trim().min(1).max(160),titulo:z.string().trim().min(1).max(160),fecha:ymd.nullable(),hora:hm.nullable(),detalle:z.string().trim().max(2000)}),
 z.object({tool:z.literal('preguntar'),pregunta:z.string().trim().min(1).max(300)}),
]);
export type Extracted=z.infer<typeof extractedSchema>;
/** Tool calls from the provider ({name,input}) → validated extractions; anything unknown or malformed is dropped. */
export function parseToolCalls(calls:{name:string;input:unknown}[]):Extracted[]{
 const out:Extracted[]=[];
 for(const call of calls.slice(0,10)){
  if(!(ASSISTANT_TOOL_NAMES as readonly string[]).includes(call.name)||!call.input||typeof call.input!=='object')continue;
  const parsed=extractedSchema.safeParse({...(call.input as Record<string,unknown>),tool:call.name});
  if(parsed.success)out.push(parsed.data);
 }
 return out;
}

// ------------------------------------------------------------------ dates (Costa Rica, UTC-6, no DST)
const WEEKDAYS=['domingo','lunes','martes','miércoles','jueves','viernes','sábado'];
export function crToday(now=new Date()){
 const local=new Date(now.getTime()-6*3600000),date=local.toISOString().slice(0,10);
 return {date,weekday:WEEKDAYS[local.getUTCDay()]!};
}
const addDays=(date:string,days:number)=>new Date(Date.parse(date+'T00:00:00Z')+days*86400000).toISOString().slice(0,10);
/** A due date the model proposed is kept only within [today-1y, today+2y]; anything else becomes null (the card lets the pro set it). */
export function saneDate(value:string|null,today:string):string|null{
 if(!value||!ymd.safeParse(value).success)return null;
 const parsed=new Date(value+'T00:00:00Z');if(!Number.isFinite(parsed.getTime())||parsed.toISOString().slice(0,10)!==value)return null;
 return value>=addDays(today,-366)&&value<=addDays(today,731)?value:null;
}

// ------------------------------------------------------------------ fuzzy matching within the account's own data
export const fold=(text:string)=>text.normalize('NFD').replace(/[̀-ͯ]/g,'').toLowerCase().replace(/[^a-z0-9ñ ]+/g,' ').replace(/\s+/g,' ').trim();
const STOP=new Set(['de','del','la','el','los','las','donde','casa','en','para','don','dona','doña','sr','sra','senor','senora','proyecto','cliente','y','a']);
const tokens=(text:string)=>fold(text).split(' ').filter(t=>t.length>1&&!STOP.has(t));
export type OwnClient={id:string;name:string;phone:string;archived:boolean};
export type OwnProject={id:string;service:string;client:string;clientId:string;cancelled:boolean};
/** Score 0..1: share of the reference's tokens found (exact or as prefix) in the candidate's text. */
export function matchScore(reference:string,candidate:string){
 const ref=tokens(reference),cand=tokens(candidate);if(!ref.length||!cand.length)return 0;
 let hit=0;for(const t of ref)if(cand.some(c=>c===t||t.length>=4&&(c.startsWith(t)||t.startsWith(c))))hit++;
 return hit/ref.length;
}
export type ProjectOption={workId:string;label:string};
const projectLabel=(p:OwnProject)=>`${p.service} · ${p.client}`;
/** Projects that match a reference (best score first). Exactly one strong match → resolved; otherwise candidates for a question. */
export function resolveProject(reference:string,projects:OwnProject[]):{workId:string;label:string}|{candidates:ProjectOption[];reason:'ambiguous'|'not_found'}{
 const active=projects.filter(p=>!p.cancelled);
 const scored=active.map(p=>({p,score:Math.max(matchScore(reference,p.client),matchScore(reference,p.service),matchScore(reference,p.service+' '+p.client))})).filter(x=>x.score>=0.5).sort((a,b)=>b.score-a.score);
 if(scored.length){
  const best=scored[0]!.score,top=scored.filter(x=>x.score===best);
  if(top.length===1&&best>=0.99)return {workId:top[0]!.p.id,label:projectLabel(top[0]!.p)};
  return {candidates:scored.slice(0,6).map(x=>({workId:x.p.id,label:projectLabel(x.p)})),reason:'ambiguous'};
 }
 return {candidates:active.slice(0,6).map(p=>({workId:p.id,label:projectLabel(p)})),reason:'not_found'};
}
export function similarClients(name:string,clients:OwnClient[]){return clients.filter(c=>!c.archived&&matchScore(name,c.name)>=0.99&&matchScore(c.name,name)>=0.99);}

// ------------------------------------------------------------------ proposed actions (what the cards show and «Confirmar» sends back)
const uuid=z.string().uuid(),workId=z.string().trim().min(1).max(160);
export const proposedActionSchema=z.discriminatedUnion('kind',[
 z.object({kind:z.literal('create_client'),actionId:uuid,id:uuid,name:z.string().trim().min(1).max(160),phone:z.string().trim().max(30),email:z.union([z.literal(''),z.string().trim().email().max(254)]),duplicateOf:z.string().max(160).nullable()}).strict(),
 z.object({kind:z.literal('add_note'),actionId:uuid,id:uuid,workId:workId.nullable(),workLabel:z.string().max(400),reference:z.string().max(160),candidates:z.array(z.object({workId,label:z.string().max(400)}).strict()).max(6),body:z.string().trim().min(1).max(4000)}).strict(),
 z.object({kind:z.literal('create_task'),actionId:uuid,id:uuid,workId:workId.nullable(),workLabel:z.string().max(400),reference:z.string().max(160),candidates:z.array(z.object({workId,label:z.string().max(400)}).strict()).max(6),title:z.string().trim().min(1).max(160),dueDate:ymd.nullable(),details:z.string().trim().max(2000)}).strict(),
]);
export type ProposedAction=z.infer<typeof proposedActionSchema>;
export type Proposal={actions:ProposedAction[];questions:string[];mode:'mock'|'sandbox'|'production';model:string};
export const applyInputSchema=z.object({action:z.literal('apply'),actions:z.array(proposedActionSchema).min(1).max(8)}).strict();
export const proposeInputSchema=z.object({action:z.literal('propose'),text:z.string().trim().min(3).max(2000)}).strict();

export function buildProposal(extracted:Extracted[],own:{clients:OwnClient[];projects:OwnProject[]},today:string,newId:()=>string):{actions:ProposedAction[];questions:string[]}{
 const actions:ProposedAction[]=[],questions:string[]=[];
 for(const item of extracted){
  if(item.tool==='preguntar'){questions.push(item.pregunta);continue;}
  if(item.tool==='crear_cliente'){
   const email=item.correo&&z.string().email().safeParse(item.correo).success?item.correo:'';
   const dup=similarClients(item.nombre,own.clients)[0];
   actions.push({kind:'create_client',actionId:newId(),id:newId(),name:item.nombre,phone:(item.telefono??'').slice(0,30),email,duplicateOf:dup?dup.name:null});
   continue;
  }
  const resolved=resolveProject(item.referencia,own.projects);
  const target='workId' in resolved?{workId:resolved.workId,workLabel:resolved.label,candidates:[]}:{workId:null,workLabel:'',candidates:resolved.candidates};
  if(item.tool==='anotar_en_proyecto')actions.push({kind:'add_note',actionId:newId(),id:newId(),reference:item.referencia,...target,body:item.texto});
  else{
   const title=item.hora&&!item.titulo.includes(item.hora)?`${item.titulo} (${item.hora})`.slice(0,160):item.titulo;
   actions.push({kind:'create_task',actionId:newId(),id:newId(),reference:item.referencia,...target,title,dueDate:saneDate(item.fecha,today),details:item.detalle});
  }
 }
 return {actions:actions.slice(0,8),questions:questions.slice(0,3)};
}

// ------------------------------------------------------------------ apply (injected db: tests use a fake)
export type AssistantDb={
 ownedWorkIds(owner:string,ids:string[]):Promise<Set<string>>;
 catalogRevision(owner:string):Promise<number>;
 rpc(name:'pro_client_write_record'|'pro_project_notes_mutate'|'pro_work_tasks_mutate',args:Record<string,unknown>):Promise<{data:unknown;error:{code?:string;message?:string}|null}>;
};
export type AppliedResult={actionId:string;kind:ProposedAction['kind'];ok:boolean;label:string;href:string|null;error?:string};
export class AssistantAuthError extends Error{constructor(){super('not_owned');this.name='AssistantAuthError';}}
const base=(locale:string)=>(locale==='en'?'/en':'')+'/dashboard/pro';
export const assistantLinks={
 client:(locale:string,id:string)=>`${base(locale)}?tab=pro_clients&cliente=${encodeURIComponent(id)}`,
 notes:(locale:string,workId:string)=>`${base(locale)}/trabajo/${encodeURIComponent(workId)}/notes`,
 tasks:(locale:string,workId:string)=>`${base(locale)}/trabajo/${encodeURIComponent(workId)}/tasks`,
};
/** RPC inputs built from a confirmed action, validated with the SAME schemas the existing routes use. */
export function rpcInputFor(action:ProposedAction,revision:number){
 if(action.kind==='create_client')return {name:'pro_client_write_record' as const,input:clientWriteInputSchema.parse({kind:'clients',revision,rows:[clientSchema.strict().parse({id:action.id,name:action.name,email:action.email,phone:action.phone,notes:'',archived:false})],movements:[],importing:false,clientActionId:action.actionId,clientWriteMode:'create'})};
 if(!action.workId)throw Error('missing_project');
 if(action.kind==='add_note')return {name:'pro_project_notes_mutate' as const,input:noteMutationSchema.parse({action:'create',actionId:action.actionId,workId:action.workId,id:action.id,kind:'note',body:action.body,occurredAt:null,durationMinutes:null,direction:null,contact:null})};
 return {name:'pro_work_tasks_mutate' as const,input:workTaskMutationSchema.parse({action:'create',workId:action.workId,taskId:action.id,actionId:action.actionId,revision:0,title:action.title,details:action.details,dueDate:action.dueDate,assignee:''})};
}
/**
 * Applies confirmed actions for `owner`. Every project id must belong to the owner (checked BEFORE any write; one
 * foreign id refuses the whole batch). Each RPC also receives p_actor = owner and re-checks ownership in SQL.
 */
export async function applyActions(db:AssistantDb,owner:string,actions:ProposedAction[],locale:string):Promise<AppliedResult[]>{
 const workIds=[...new Set(actions.flatMap(a=>a.kind==='create_client'||!a.workId?[]:[a.workId]))];
 if(workIds.length){const owned=await db.ownedWorkIds(owner,workIds);if(workIds.some(id=>!owned.has(id)))throw new AssistantAuthError();}
 const results:AppliedResult[]=[];
 for(const action of actions){
  const label=action.kind==='create_client'?action.name:action.kind==='add_note'?action.body:action.title;
  if(action.kind!=='create_client'&&!action.workId){results.push({actionId:action.actionId,kind:action.kind,ok:false,label,href:null,error:'Elija el proyecto.'});continue;}
  try{
   let outcome:{data:unknown;error:{code?:string;message?:string}|null}={data:null,error:{code:'none'}};
   for(let round=0;round<2;round++){
    const call=rpcInputFor(action,action.kind==='create_client'?await db.catalogRevision(owner):0);
    outcome=await db.rpc(call.name,{p_actor:owner,p_input:call.input});
    if(!(action.kind==='create_client'&&outcome.error?.code==='40001'))break;
   }
   if(outcome.error){results.push({actionId:action.actionId,kind:action.kind,ok:false,label,href:null,error:outcome.error.code==='42501'||outcome.error.code==='P0002'?'No tiene acceso a ese registro.':outcome.error.code==='23505'?'Ya existe un cliente con esos datos.':'No se pudo guardar este cambio.'});continue;}
   const href=action.kind==='create_client'?assistantLinks.client(locale,action.id):action.kind==='add_note'?assistantLinks.notes(locale,action.workId!):assistantLinks.tasks(locale,action.workId!);
   results.push({actionId:action.actionId,kind:action.kind,ok:true,label,href});
  }catch{results.push({actionId:action.actionId,kind:action.kind,ok:false,label,href:null,error:'Revise los datos de este cambio.'});}
 }
 return results;
}

// ------------------------------------------------------------------ deterministic test double (mock mode, unit tests)
const NAME=/\b([A-ZÁÉÍÓÚÑ][a-záéíóúñ]+(?:\s+(?:de\s+)?[A-ZÁÉÍÓÚÑ][a-záéíóúñ]+){0,3})/;
function nextWeekday(today:string,weekday:number){const current=new Date(today+'T00:00:00Z').getUTCDay();let diff=(weekday-current+7)%7;if(diff===0)diff=7;return addDays(today,diff);}
/**
 * Rule-based stand-in for the model (no network): understands the two canonical sentences of the spec and simple
 * variants. Used when the AI integration is in «simulado» mode and by the unit tests.
 */
export function mockExtract(text:string,today:string):Extracted[]{
 const out:Extracted[]=[],clean=text.replace(/\s+/g,' ').trim();
 const client=clean.match(/(?:agregue|agregar|añada|añadir|registre|registrar)\s+a\s+(.+?)\s+como\s+cliente/i);
 if(client){
  const phone=clean.match(/(?:\+506\s?)?\b(\d{4}[- ]?\d{4})\b/),email=clean.match(/[\w.+-]+@[\w-]+\.[\w.]+/);
  out.push({tool:'crear_cliente',nombre:client[1]!.trim(),telefono:phone?phone[1]!:null,correo:email?email[0]:null});
  return out;
 }
 const refMatch=clean.match(/\b(?:donde|de|para|con)\s+((?:don|doña)\s+)?([A-ZÁÉÍÓÚÑ][a-záéíóúñ]+(?:\s+[A-ZÁÉÍÓÚÑ][a-záéíóúñ]+){0,3})/)??clean.match(NAME);
 const reference=refMatch?(refMatch[2]??refMatch[1]!).trim():'';
 if(!reference){out.push({tool:'preguntar',pregunta:'¿En cuál proyecto o con cuál cliente desea anotar esto?'});return out;}
 for(const part of clean.split(/[,;]\s*|\.(?=\s|$)\s*|\s+y\s+(?=(?:la|el|hay|cobrar|tengo|próxima|proxima)\b)/i).map(p=>p.trim()).filter(Boolean)){
  const money=part.match(/cobrar\s+(₡\s?[\d.,]+|[\d.,]+\s*colones)/i);
  if(money){out.push({tool:'crear_tarea',referencia:reference,titulo:'Cobrar '+money[1]!.replace(/\s+/g,''),fecha:null,hora:null,detalle:''});continue;}
  const visit=part.match(/(?:pr[oó]xima\s+visita|visita|vuelvo|regreso)\b.*?\b(lunes|martes|mi[eé]rcoles|jueves|viernes|s[aá]bado|domingo|mañana|hoy)\b(?:.*?\ba\s+las\s+(\d{1,2})(?::(\d{2}))?)?/i);
  if(visit){
   const word=fold(visit[1]!),index=['domingo','lunes','martes','miercoles','jueves','viernes','sabado'].indexOf(word);
   const date=word==='hoy'?today:word==='manana'?addDays(today,1):nextWeekday(today,index);
   const hour=visit[2]?`${visit[2].padStart(2,'0')}:${visit[3]??'00'}`:null;
   out.push({tool:'crear_tarea',referencia:reference,titulo:'Visita',fecha:date,hora:hour,detalle:''});continue;
  }
  if(/\b(termin[eé]|terminamos|avanc|instal|hicimos|qued[oó]|se\s+hizo|complet)/i.test(part)){
   out.push({tool:'anotar_en_proyecto',referencia:reference,texto:(part.charAt(0).toUpperCase()+part.slice(1)).replace(/\s+(?:donde|de|para|con)\s+(?:don\s+|doña\s+)?[A-ZÁÉÍÓÚÑ][a-záéíóúñ]+(?:\s+[A-ZÁÉÍÓÚÑ][a-záéíóúñ]+){0,3}/,'')+'.'});
  }
 }
 if(!out.length)out.push({tool:'preguntar',pregunta:'No entendí qué desea registrar. ¿Puede decirlo de otra forma?'});
 return out;
}
