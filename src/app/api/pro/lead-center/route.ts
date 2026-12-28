import {z} from 'zod';
import {createClient} from '@/lib/supabase/server';
import {safeGetUser} from '@/lib/pro/workspace-user';
import {createAdminClient} from '@/lib/supabase/admin';
import {proAdmin,proProfile} from '@/lib/pro/permission';
import {enforceRateLimit} from '@/lib/rate-limit';
import {leadCenterMutationSchema,leadCenterResultSchema,leadCenterReceiptSchema,leadCenterPageSchema,leadCenterDetailSchema,leadCenterHistoryPageSchema} from '@/lib/pro/lead-center';
import {requestPipelineStageIdSchema} from '@/lib/pro/request-pipeline';
import {leadAssignMutationSchema,leadAssigneeSchema} from '@/lib/pro/team-roles';
import {PRO_ENABLED} from '@/lib/pro/enabled';
import {businessDb} from '@/lib/pro/core/door';
const headers={'Cache-Control':'no-store, private','X-Content-Type-Options':'nosniff'};
const fail=(status:number,error:string)=>Response.json({error},{status,headers});
const dbError=(error:{code?:string})=>fail(['40001','54000','23505'].includes(error.code||'')?409:error.code==='42501'?403:error.code==='P0002'?404:['22023','22007','22008','22021','23514','22P02'].includes(error.code||'')?400:503,error.code==='40001'?'Las solicitudes o etapas cambiaron. Actualice antes de continuar.':'No se pudo completar el cambio.');
async function actor(req:Request){
 const user=await safeGetUser(await createClient());if(!user)return{error:fail(401,'Inicie sesión.')};
 const expected=req.headers.get('x-pro-expected-actor');if(expected!==null&&(!z.string().uuid().safeParse(expected).success||expected!==user.id))return{error:fail(403,'La cuenta cambió.')};
 const db=createAdminClient(),profile=await proProfile(db,user.id);
 if(profile.error)return{error:fail(503,'No se pudo comprobar el acceso.')};
 if(!profile.data||profile.data.is_disabled||profile.data.role==='admin'&&!await proAdmin(profile))return{error:fail(403,'Sin acceso.')};
 return{user,db:await businessDb(db,user.id)};
}
async function bounded(req:Request){
 if(!req.headers.get('content-type')?.toLowerCase().startsWith('application/json'))throw Error();
 const reader=req.body?.getReader();if(!reader)throw Error();let length=0;const chunks:Uint8Array[]=[];
 try{while(true){const part=await reader.read();if(part.done)break;length+=part.value.length;if(length>16*1024){await reader.cancel();throw new RangeError();}chunks.push(part.value);}}finally{reader.releaseLock();}
 const bytes=new Uint8Array(length);let offset=0;for(const chunk of chunks){bytes.set(chunk,offset);offset+=chunk.length;}return JSON.parse(new TextDecoder().decode(bytes));
}
const id=z.string().uuid(),kind=z.enum(['manual','request']);
const querySchema=z.discriminatedUnion('view',[
 z.object({view:z.literal('action'),actionId:id}).strict(),
 // Round 7C: «Asignado a» options (owner + active company members).
 z.object({view:z.literal('assignees')}).strict(),
 z.object({view:z.literal('detail'),kind,id}).strict(),
 z.object({view:z.literal('history'),kind,id,after:id.optional()}).strict(),
 z.object({view:z.literal('list'),status:z.enum(['active','archived']).optional(),stageId:requestPipelineStageIdSchema.optional(),q:z.string().max(100).optional(),after:z.string().regex(/^(manual|request):[a-f0-9-]{36}$/).optional(),atSnapshot:z.string().regex(/^[a-f0-9]{32}$/).optional()}).strict().refine(v=>!v.after||!!v.atSnapshot),
]);
export async function GET(req:Request){
 if(!PRO_ENABLED)return new Response(null,{status:404,headers});
 try{const a=await actor(req);if(a.error)return a.error;const raw:Record<string,string>={};for(const[k,v]of new URL(req.url).searchParams){if(k in raw)return fail(400,'Consulta inválida.');raw[k]=v;}if(!raw.view)raw.view='list';const p=querySchema.safeParse(raw);if(!p.success)return fail(400,'Consulta inválida.');const q=p.data;
  if(q.view==='action'){const r=await a.db.rpc('pro_lead_center_action_read',{p_actor:a.user.id,p_action:q.actionId});if(r.error)return dbError(r.error);return Response.json(leadCenterReceiptSchema.parse(r.data),{headers});}
  if(q.view==='detail'){const r=await a.db.rpc('pro_lead_center_detail',{p_actor:a.user.id,p_kind:q.kind,p_id:q.id});if(r.error)return dbError(r.error);const detail=leadCenterDetailSchema.parse(r.data);if(detail.item.kind!==q.kind||detail.item.id!==q.id)return fail(503,'No se pudo comprobar el origen de la solicitud.');return Response.json(detail,{headers});}
  if(q.view==='history'){const r=await a.db.rpc('pro_lead_center_history_read',{p_actor:a.user.id,p_kind:q.kind,p_id:q.id,p_after:q.after??null});if(r.error)return dbError(r.error);const history=leadCenterHistoryPageSchema.parse(r.data);if(history.items.some(item=>item.after.kind!==q.kind||item.after.id!==q.id))return fail(503,'No se pudo comprobar el origen del historial.');return Response.json(history,{headers});}
  if(q.view==='assignees'){const r=await a.db.rpc('pro_lead_assignees_read',{p_actor:a.user.id});if(r.error)return dbError(r.error);return Response.json({items:z.array(leadAssigneeSchema).parse(r.data)},{headers});}
  const r=await a.db.rpc('pro_lead_center_read',{p_actor:a.user.id,p_status:q.status??'active',p_stage:q.stageId??null,p_query:q.q??'',p_after:q.after??null,p_snapshot:q.atSnapshot??null});if(r.error)return dbError(r.error);return Response.json(leadCenterPageSchema.parse(r.data),{headers});
 }catch{return fail(503,'No se pudieron cargar las solicitudes.');}
}
export async function POST(req:Request){
 if(!PRO_ENABLED)return new Response(null,{status:404,headers});
 if(req.headers.get('origin')!==`${new URL(req.url).protocol}//${req.headers.get('host')||new URL(req.url).host}`)return fail(403,'Origen no autorizado.');
 try{const a=await actor(req);if(a.error)return a.error;const limited=await enforceRateLimit(req,'lead-center-'+a.user.id,30,60000);if(limited)return limited;
  let body;try{body=await bounded(req);}catch(cause){return fail(cause instanceof RangeError?413:400,'Revise la solicitud.');}
  if(body&&typeof body==='object'&&(body as {action?:unknown}).action==='assign'){const parsed=leadAssignMutationSchema.safeParse(body);if(!parsed.success)return fail(400,'Revise la asignación.');const {action:_action,...assign}=parsed.data;void _action;const r=await a.db.rpc('pro_lead_assign',{p_actor:a.user.id,p_input:assign});if(r.error)return dbError(r.error);return Response.json(r.data,{headers});}
  let input;try{input=leadCenterMutationSchema.parse(body);}catch{return fail(400,'Revise la solicitud.');}
  const r=await a.db.rpc('pro_lead_center_mutate',{p_actor:a.user.id,p_input:input});if(r.error)return dbError(r.error);return Response.json(leadCenterResultSchema.parse(r.data),{headers});
 }catch{return fail(503,'No se pudo comprobar el cambio. Reintente la misma operación.');}
}
