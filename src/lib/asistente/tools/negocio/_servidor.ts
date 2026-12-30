import type {ToolContext,ToolResult} from '@/lib/asistente/types';
import {proApiAccess} from '@/lib/pro/api-access';
import {emptyBusiness,saveAppointment} from '@/lib/pro/business';
import {readClientRecord} from '@/lib/pro/catalog-records';
import {matchScore,resolveProject,type AssistantDb,type OwnClient,type OwnProject} from '@/lib/pro/assistant/core';
import {homeOf,livesThere,onItsWay} from '@/lib/pro/core/place-today';
import {coreOn} from '@/lib/pro/core/switch';
import {clientesQueCoinciden,preguntaProyecto} from '@/lib/asistente/tools/negocio/_comun';

/**
 * Servidor de las herramientas de «Mi negocio». Solo se carga con import() dentro de propose/apply (el registro sigue
 * puro). Puerta: la MISMA de Pro (proApiAccess: sesión, mismo origen, admin con TOTP verificado) y además la cuenta
 * debe ser la del contexto y administradora (Mi negocio es admin_pro). Todo se lee y escribe con user_id / p_actor =
 * esa cuenta; los RPC vuelven a revisar la propiedad en SQL. Nada se envía a clientes.
 */
export type Db=Exclude<Awaited<ReturnType<typeof proApiAccess>>['db'],undefined>;
export type Acceso={db:Db;owner:string};

export async function acceso(ctx:ToolContext):Promise<Acceso|null>{
 if(!ctx.user||!ctx.req)return null;
 const a=await proApiAccess(ctx.req);
 if(a.error||!a.db||!a.user||a.user.id!==ctx.user.id||!a.isAdmin)return null;
 return {db:a.db,owner:a.user.id};
}

/**
 * Un negocio que vive en su objeto no se lee ni se escribe en la base (docs/infra/negocio-en-objetos.md, sección 5): esto devuelve con qué hacerlo, y null si sigue en la base.
 * Mientras va de un lado al otro, o si no se sabe dónde está, no se hace nada: la herramienta dice que no pudo. Con el interruptor apagado no se pregunta nada.
 */
export async function enObjeto(owner:string){
 if(!coreOn())return null;
 const donde=await homeOf(owner);if(!donde||onItsWay(donde))throw Error('negocio en camino');
 return livesThere(donde)?await import('@/lib/pro/core/assistant-today'):null;
}
export const SOLO_EN_MI_NEGOCIO='Eso todavía no se puede hacer desde aquí. Hágalo en Administrar mi negocio.';

export type Trabajo=OwnProject&{stage:string};
export async function clientes(db:Db,owner:string):Promise<OwnClient[]>{
 const objeto=await enObjeto(owner);if(objeto)return objeto.clientsOf(owner);
 const r=await db.from('pro_clients').select('id,name,phone,archived').eq('user_id',owner).order('position',{ascending:false}).limit(1000);
 if(r.error)throw Error('clientes');
 return (r.data??[]) as OwnClient[];
}
export async function trabajos(db:Db,owner:string):Promise<Trabajo[]>{
 const objeto=await enObjeto(owner);if(objeto)return objeto.jobsOf(owner);
 const r=await db.from('pro_work').select('id,service,client,clientId,cancelled,stage').eq('user_id',owner).order('position',{ascending:false}).limit(1000);
 if(r.error)throw Error('trabajos');
 return (r.data??[]) as Trabajo[];
}
/** Resuelve un nombre contra los clientes ACTIVOS de la cuenta: uno, varios (preguntar) o ninguno. */
export async function buscarCliente(db:Db,owner:string,nombre:string){
 const list=await clientes(db,owner);
 return clientesQueCoinciden(nombre,list,matchScore);
}
/** Un trabajo/proyecto de la cuenta por cliente o servicio (resolveProject del asistente de Pro), o la pregunta. */
export async function resolverTrabajo(db:Db,owner:string,referencia:string,prefer?:(t:Trabajo)=>boolean):Promise<{workId:string;label:string;trabajo:Trabajo}|{question:ToolResult}>{
 const list=await trabajos(db,owner);
 const r=resolveProject(referencia,list);
 if('workId' in r)return {workId:r.workId,label:r.label,trabajo:list.find(t=>t.id===r.workId)!};
 // Varios: si solo uno cumple la preferencia (p. ej. trabajo terminado para facturar), ese.
 if(prefer&&r.reason==='ambiguous'){const picked=r.candidates.map(c=>list.find(t=>t.id===c.workId)!).filter(t=>t&&prefer(t));if(picked.length===1)return {workId:picked[0]!.id,label:`${picked[0]!.service} · ${picked[0]!.client}`,trabajo:picked[0]!};}
 return {question:preguntaProyecto(referencia,r.candidates,r.reason)};
}
/** El cliente (activo) por id, de la cuenta. */
export async function clientePorId(db:Db,owner:string,id:string){
 const objeto=await enObjeto(owner);if(objeto){const c=await objeto.clientOf(owner,id);return c&&!c.archived?c as Record<string,unknown>&{id:string;name:string;phone:string|null}:null;}
 const r=await db.from('pro_clients').select('*').eq('user_id',owner).eq('id',id).maybeSingle();
 if(r.error)throw Error('cliente');
 return r.data&&!r.data.archived?r.data as Record<string,unknown>&{id:string;name:string;phone:string|null}:null;
}
export async function trabajoPorId(db:Db,owner:string,id:string){
 const objeto=await enObjeto(owner);if(objeto)return await objeto.jobOf(owner,id) as Trabajo|null;
 const r=await db.from('pro_work').select('id,service,client,clientId,cancelled,stage').eq('user_id',owner).eq('id',id).maybeSingle();
 if(r.error)throw Error('trabajo');
 return (r.data as Trabajo|null)??null;
}

/** Igual que el AssistantDb de /api/pro/assistant: el asistente de Pro aplica con estas mismas funciones. */
export async function assistantDb(db:Db,owner:string):Promise<AssistantDb>{
 const objeto=await enObjeto(owner);if(objeto)return objeto.assistantDb;
 return {
  async ownedWorkIds(owner,ids){const r=await db.from('pro_work').select('id').eq('user_id',owner).in('id',ids);if(r.error)throw Error('owned');return new Set((r.data??[]).map(row=>String(row.id)));},
  async catalogRevision(owner){const r=await db.from('pro_workspace_core').select('revision').eq('user_id',owner).maybeSingle();if(r.error)throw Error('revision');return Number(r.data?.revision??0);},
  async rpc(name,args){const r=await db.rpc(name,args);return {data:r.data,error:r.error?{code:r.error.code,message:r.error.message}:null};},
 };
}

/**
 * Crea un trabajo o una cita por el mismo camino que «Nuevo proyecto» y la Agenda (PATCH /api/pro/agenda):
 * saveAppointment() valida, y pro_patch_core('work') guarda con la revisión. Un reintento si la revisión cambió.
 * El id viene de la tarjeta: confirmar dos veces no duplica (el segundo intento encuentra el trabajo y no hace nada).
 */
export async function guardarTrabajo(db:Db,owner:string,work:{id:string;clientId:string;service:string;start:string;end:string;stage:'new'|'scheduled'}):Promise<{ok:true}|{ok:false;error:string}>{
 const existing=await trabajoPorId(db,owner,work.id);
 if(existing)return existing.clientId===work.clientId?{ok:true}:{ok:false,error:'Ese registro ya existe con otro cliente.'};
 const customer=await clientePorId(db,owner,work.clientId);
 if(!customer)return {ok:false,error:'El cliente ya no está disponible.'};
 const previous=emptyBusiness();previous.clients=[readClientRecord(customer)];
 const row={id:work.id,client:customer.name,service:work.service,stage:work.stage,start:work.start,end:work.end,clientId:work.clientId,cancelled:false};
 let next;try{next=saveAppointment(previous,row);}catch(e){return {ok:false,error:e instanceof Error?e.message:'Revise los datos.'};}
 const saved=next.work.find(w=>w.id===work.id)!;
 const objeto=await enObjeto(owner),enLaBase=async()=>{
  const stored=await db.from('pro_workspace_core').select('revision').eq('user_id',owner).maybeSingle();
  if(stored.error)throw Error('revision');
  return db.rpc('pro_patch_core',{p_user:owner,p_section:'work',p_row:saved,p_revision:Number(stored.data?.revision??0)});
 };
 for(let round=0;round<2;round++){
  const r=objeto?await objeto.saveJob(owner,saved,await objeto.revisionOf(owner)):await enLaBase();
  if(!r.error)return {ok:true};
  if(r.error.code==='40001'&&round===0)continue;
  if(r.error.code==='23514'&&['Leave the configured time between visits','Respect the configured advance notice'].includes(r.error.message))return {ok:false,error:'Respete el tiempo entre visitas y la anticipación configurados en Agenda.'};
  if(r.error.code==='22023')return {ok:false,error:'Revise el horario y el cliente. Puede que ya tenga una cita en ese horario.'};
  return {ok:false,error:'No se pudo guardar. Revise Mi negocio antes de repetir.'};
 }
 return {ok:false,error:'Los datos cambiaron mientras se guardaba. Intente de nuevo.'};
}

/** ¿El último avance del seguimiento ya es este estado con esta nota? (evita repetirlo si se confirma dos veces) */
export async function ultimoAvanceIgual(db:Db,owner:string,workId:string,estado:string,nota:string){
 const r=await db.from('pro_work_tracking_events').select('status,note').eq('user_id',owner).eq('work_id',workId).order('created_at',{ascending:false}).limit(1);
 const last=r.data?.[0];return !r.error&&!!last&&last.status===estado&&last.note===nota;
}

const base='/dashboard/pro';
export const enlaces={
 trabajo:(id:string,section?:string)=>`${base}/trabajo/${encodeURIComponent(id)}${section?'/'+section:''}`,
 cliente:(id:string)=>`${base}?tab=pro_clients&cliente=${encodeURIComponent(id)}`,
};
