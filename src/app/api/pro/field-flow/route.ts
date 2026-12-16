import {z} from 'zod';
import {enforceRateLimit} from '@/lib/rate-limit';
import {proApiAccess} from '@/lib/pro/api-access';
import {proBoundedJson,proFail,proRouteHeaders} from '@/lib/pro/route-common';
import {decodeCursor,encodeCursor} from '@/lib/pro/panel-queries';
import {mergeTimeline,reviewRequestAllowed,templatesToStore,resolveTrackingStatuses,WHATSAPP_TEMPLATE_KEYS,type TimelineRow} from '@/lib/pro/field-flow';
import {lastReviewRequest,loadFieldFlowBusiness,loadFieldFlowPrefs} from '@/lib/pro/field-flow-server';

// «Administrar mi negocio» sencillo (2026-12-16): preferences (Modo sencillo, WhatsApp templates, tracking statuses),
// the WhatsApp log of a client, the review throttle and the client timeline. One route to keep the aux Worker small.
const clientId=z.string().trim().min(1).max(160);
const querySchema=z.object({client:clientId.optional(),timeline:z.literal('1').optional(),after:z.string().max(1000).optional()}).strict();
const cursorSchema=z.object({at:z.string().max(40),key:z.string().min(1).max(200)});
const mutationSchema=z.discriminatedUnion('action',[
 z.object({action:z.literal('log'),clientId,workId:z.string().max(160).optional(),template:z.enum(WHATSAPP_TEMPLATE_KEYS),body:z.string().trim().min(1).max(3900)}).strict(),
 z.object({action:z.literal('prefs'),simpleMode:z.boolean().optional(),templates:z.record(z.string(),z.string().max(1000)).optional(),trackingStatuses:z.array(z.string().max(60)).max(12).optional()}).strict(),
]);
const origin=(req:Request)=>`${new URL(req.url).protocol}//${req.headers.get('host')||new URL(req.url).host}`;

export async function GET(req:Request){
 const a=await proApiAccess(req);if(a.error)return a.error;
 const parsed=querySchema.safeParse(Object.fromEntries(new URL(req.url).searchParams));if(!parsed.success)return proFail(400,'Consulta inválida.');
 const {client,timeline,after}=parsed.data;
 try{
  if(timeline){
   if(!client)return proFail(400,'Consulta inválida.');
   let cursor:z.infer<typeof cursorSchema>|null;try{cursor=decodeCursor(after,cursorSchema);}catch{return proFail(400,'Consulta inválida.');}
   const result=await a.db.rpc('pro_client_timeline_sources',{p_user:a.user.id,p_client:client,p_after_at:cursor?.at??null,p_after_key:cursor?.key??null,p_limit:20});
   if(result.error)return proFail(503,'No se pudo cargar el historial.');
   const page=mergeTimeline(result.data as Record<string,TimelineRow[]>,20,cursor);
   return Response.json({items:page.items,nextCursor:encodeCursor(page.nextCursor)},{headers:proRouteHeaders});
  }
  const [prefs,business]=await Promise.all([loadFieldFlowPrefs(a.db,a.user),loadFieldFlowBusiness(a.db,a.user.id,origin(req))]);
  let customer=null;
  if(client){
   const row=await a.db.from('pro_clients').select('name,phone').eq('user_id',a.user.id).eq('id',client).maybeSingle();
   if(row.error)return proFail(503,'No se pudo cargar el cliente.');
   if(!row.data)return proFail(404,'Cliente no disponible.');
   const lastReviewAt=await lastReviewRequest(a.db,a.user.id,client);
   customer={name:row.data.name as string,phone:(row.data.phone as string)??'',lastReviewAt,reviewAllowed:reviewRequestAllowed(lastReviewAt)};
  }
  return Response.json({...prefs,business,client:customer},{headers:proRouteHeaders});
 }catch{return proFail(503,'No se pudo cargar la información. Reintente.');}
}

export async function POST(req:Request){
 const a=await proApiAccess(req);if(a.error)return a.error;
 const limited=await enforceRateLimit(req,'pro-field-flow-'+a.user.id,60,60000);if(limited)return limited;
 let input;try{input=mutationSchema.parse(await proBoundedJson(req,32768));}catch{return proFail(400,'Revise los datos.');}
 try{
  if(input.action==='log'){
   const review=input.template==='review';
   if(review&&!reviewRequestAllowed(await lastReviewRequest(a.db,a.user.id,input.clientId)))return proFail(409,'Ya se pidió una reseña a este cliente en los últimos 6 meses.');
   const saved=await a.db.from('pro_client_activity').insert({user_id:a.user.id,client_id:input.clientId,work_id:input.workId||null,kind:review?'review_request':'whatsapp',template:input.template,body:input.body}).select('id,created_at').single();
   if(saved.error)return proFail(saved.error.code==='23503'?404:503,saved.error.code==='23503'?'Cliente no disponible.':'No se pudo guardar en el historial.');
   return Response.json({ok:true,id:saved.data.id,at:saved.data.created_at},{headers:proRouteHeaders});
  }
  const current=await loadFieldFlowPrefs(a.db,a.user);
  const patch:Record<string,unknown>={updated_at:new Date().toISOString(),simple_mode:input.simpleMode??current.simpleMode};
  if(input.templates)patch.whatsapp_templates=templatesToStore(input.templates);
  if(input.trackingStatuses)patch.tracking_statuses=resolveTrackingStatuses(input.trackingStatuses);
  const saved=await a.db.from('pro_business_prefs').upsert({user_id:a.user.id,...patch},{onConflict:'user_id'});
  if(saved.error)return proFail(503,'No se pudo guardar la configuración.');
  return Response.json(await loadFieldFlowPrefs(a.db,a.user),{headers:proRouteHeaders});
 }catch{return proFail(503,'No se pudo comprobar el guardado. Reintente.');}
}
