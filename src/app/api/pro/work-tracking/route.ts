import {z} from 'zod';
import {enforceRateLimit} from '@/lib/rate-limit';
import {proApiAccess} from '@/lib/pro/api-access';
import {proBoundedJson,proFail,proRouteHeaders} from '@/lib/pro/route-common';
import {trackingOpen,trackingReady,trackingToken} from '@/lib/pro/field-flow';
import {loadFieldFlowPrefs} from '@/lib/pro/field-flow-server';
import {inObject} from '@/lib/pro/core/door';

// Seguimiento del trabajo (2026-12-16): one private public link per job (/seguimiento/<token>) and its status history.
const workId=z.string().trim().min(1).max(160);
const day=z.string().regex(/^\d{4}-\d{2}-\d{2}$/).nullable().optional();
const mutationSchema=z.discriminatedUnion('action',[
 z.object({action:z.literal('enable'),workId,description:z.string().max(1000).optional(),promisedOn:day,showBalance:z.boolean().optional()}).strict(),
 z.object({action:z.literal('settings'),workId,description:z.string().max(1000),promisedOn:day,showBalance:z.boolean()}).strict(),
 z.object({action:z.literal('status'),workId,status:z.string().trim().min(1).max(60),note:z.string().trim().max(500).optional()}).strict(),
 z.object({action:z.literal('revoke'),workId}).strict(),
]);
const origin=(req:Request)=>`${new URL(req.url).protocol}//${req.headers.get('host')||new URL(req.url).host}`;
const balance=async(db:Awaited<ReturnType<typeof proApiAccess>>['db'],user:string,work:string)=>{const r=await db!.rpc('pro_work_tracking_balance',{p_user:user,p_work:work});return r.error?null:(r.data as number|null);};

export async function GET(req:Request){
 const a=await proApiAccess(req);if(a.error)return a.error;
 const params=new URL(req.url).searchParams;
 try{
  if(inObject(a.db)){
   const open=params.get('open')==='1',work=workId.safeParse(params.get('work'));if(!open&&!work.success)return proFail(400,'Consulta inválida.');
   return await (await import('@/lib/pro/core/work-tracking-today')).readTracking(a.user.id,open?null:work.data!,origin(req));
  }
  const prefs=await loadFieldFlowPrefs(a.db,a.user),statuses=prefs.trackingStatuses;
  if(params.get('open')==='1'){
   const rows=await a.db.from('pro_work_tracking').select('work_id,status,updated_at').eq('user_id',a.user.id).is('revoked_at',null).order('updated_at',{ascending:false}).limit(200);
   if(rows.error)return proFail(503,'No se pudieron cargar las órdenes.');
   const open=(rows.data??[]).filter(row=>trackingOpen(statuses,row.status)).slice(0,50);
   const works=open.length?await a.db.from('pro_work').select('id,service,client,clientId,cancelled').eq('user_id',a.user.id).in('id',open.map(row=>row.work_id)):{data:[],error:null};
   if(works.error)return proFail(503,'No se pudieron cargar las órdenes.');
   const byId=new Map((works.data??[]).map(w=>[w.id as string,w]));
   const orders=await Promise.all(open.filter(row=>byId.has(row.work_id)&&!byId.get(row.work_id)!.cancelled).map(async row=>{const w=byId.get(row.work_id)!;return {workId:row.work_id,service:w.service as string,client:w.client as string,status:row.status,ready:trackingReady(statuses,row.status),updatedAt:row.updated_at,balanceCents:await balance(a.db,a.user.id,row.work_id)};}));
   return Response.json({statuses,orders,pendingCents:orders.reduce((sum,o)=>sum+(o.balanceCents??0),0),readyCount:orders.filter(o=>o.ready).length},{headers:proRouteHeaders});
  }
  const parsed=workId.safeParse(params.get('work'));if(!parsed.success)return proFail(400,'Consulta inválida.');
  const work=await a.db.from('pro_work').select('id,client,clientId').eq('user_id',a.user.id).eq('id',parsed.data).maybeSingle();
  if(work.error)return proFail(503,'No se pudo cargar el trabajo.');
  if(!work.data)return proFail(404,'Trabajo no disponible.');
  const [tracking,events,client]=await Promise.all([
   a.db.from('pro_work_tracking').select('token,status,description,promised_on,show_balance,revoked_at,created_at').eq('user_id',a.user.id).eq('work_id',parsed.data).maybeSingle(),
   a.db.from('pro_work_tracking_events').select('id,status,note,created_at').eq('user_id',a.user.id).eq('work_id',parsed.data).order('created_at',{ascending:false}).limit(50),
   work.data.clientId?a.db.from('pro_clients').select('name,phone').eq('user_id',a.user.id).eq('id',work.data.clientId).maybeSingle():Promise.resolve({data:null,error:null}),
  ]);
  if(tracking.error||events.error)return proFail(503,'No se pudo cargar el seguimiento.');
  const t=tracking.data&&!tracking.data.revoked_at?tracking.data:null;
  return Response.json({statuses,clientId:work.data.clientId??null,client:client.data?{name:client.data.name,phone:client.data.phone??''}:null,
   tracking:t?{status:t.status,description:t.description,promisedOn:t.promised_on,showBalance:t.show_balance,createdAt:t.created_at,url:origin(req)+'/seguimiento/'+t.token}:null,
   events:t?(events.data??[]).filter(e=>e.created_at>=t.created_at):[]},{headers:proRouteHeaders});
 }catch{return proFail(503,'No se pudo cargar el seguimiento. Reintente.');}
}

export async function POST(req:Request){
 const a=await proApiAccess(req);if(a.error)return a.error;
 const limited=await enforceRateLimit(req,'pro-work-tracking-'+a.user.id,60,60000);if(limited)return limited;
 let input;try{input=mutationSchema.parse(await proBoundedJson(req,8192));}catch{return proFail(400,'Revise los datos.');}
 try{
  if(inObject(a.db))return await (await import('@/lib/pro/core/work-tracking-today')).writeTracking(a.user.id,input);
  const work=await a.db.from('pro_work').select('id').eq('user_id',a.user.id).eq('id',input.workId).maybeSingle();
  if(work.error)return proFail(503,'No se pudo comprobar el trabajo.');
  if(!work.data)return proFail(404,'Trabajo no disponible.');
  const statuses=(await loadFieldFlowPrefs(a.db,a.user)).trackingStatuses,now=new Date().toISOString();
  const current=await a.db.from('pro_work_tracking').select('status,revoked_at').eq('user_id',a.user.id).eq('work_id',input.workId).maybeSingle();
  if(current.error)return proFail(503,'No se pudo comprobar el seguimiento.');
  if(input.action==='enable'){
   if(current.data&&!current.data.revoked_at)return Response.json({ok:true},{headers:proRouteHeaders});
   const token=trackingToken(crypto.getRandomValues(new Uint8Array(32))),status=statuses[0];
   const row={user_id:a.user.id,work_id:input.workId,token,status,description:input.description??'',promised_on:input.promisedOn??null,show_balance:input.showBalance??false,revoked_at:null,updated_at:now};
   const saved=current.data?await a.db.from('pro_work_tracking').update({...row,created_at:now}).eq('user_id',a.user.id).eq('work_id',input.workId):await a.db.from('pro_work_tracking').insert(row);
   if(saved.error)return proFail(saved.error.code==='23505'?409:503,'No se pudo crear el enlace. Reintente.');
   await a.db.from('pro_work_tracking_events').insert({user_id:a.user.id,work_id:input.workId,status,note:''});
   return Response.json({ok:true},{headers:proRouteHeaders});
  }
  if(!current.data||current.data.revoked_at)return proFail(404,'Active primero el seguimiento.');
  if(input.action==='revoke'){
   const saved=await a.db.from('pro_work_tracking').update({revoked_at:now,updated_at:now}).eq('user_id',a.user.id).eq('work_id',input.workId);
   return saved.error?proFail(503,'No se pudo desactivar el enlace.'):Response.json({ok:true},{headers:proRouteHeaders});
  }
  if(input.action==='settings'){
   const saved=await a.db.from('pro_work_tracking').update({description:input.description,promised_on:input.promisedOn??null,show_balance:input.showBalance,updated_at:now}).eq('user_id',a.user.id).eq('work_id',input.workId);
   return saved.error?proFail(503,'No se pudieron guardar los datos.'):Response.json({ok:true},{headers:proRouteHeaders});
  }
  if(!statuses.includes(input.status))return proFail(400,'Elija un estado de la lista.');
  const saved=await a.db.from('pro_work_tracking').update({status:input.status,updated_at:now}).eq('user_id',a.user.id).eq('work_id',input.workId);
  if(saved.error)return proFail(503,'No se pudo cambiar el estado.');
  const event=await a.db.from('pro_work_tracking_events').insert({user_id:a.user.id,work_id:input.workId,status:input.status,note:input.note??''});
  return event.error?proFail(503,'El estado cambió, pero no se guardó el avance. Reintente.'):Response.json({ok:true},{headers:proRouteHeaders});
 }catch{return proFail(503,'No se pudo comprobar el guardado. Reintente.');}
}
