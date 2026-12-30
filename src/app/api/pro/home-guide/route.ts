import {enforceRateLimit} from '@/lib/rate-limit';
import {proActor,proBoundedJson,proFail,proQuery,proRouteHeaders as headers,proSameOrigin} from '@/lib/pro/route-common';
import {proWorkspaceMember} from '@/lib/pro/workspace-user';
import {homeGuideSchema,memorySchema} from '@/lib/pro/home-guide';
import {homeAccess,readHomeSteps,readHomeSuggestions} from '@/lib/pro/home-guide-data';
import {PRO_ENABLED} from '@/lib/pro/enabled';

/**
 * The missing steps and the suggestions of the home (read only, from the records of the business), and what each person closed or used.
 * That memory is of the person in that business (table of migration 954). Without the table the browser keeps it: `memory` null, `saved` false.
 */
const NO_TABLE=new Set(['42P01','PGRST205']);
async function who(req:Request){
 const a=await proActor(req);if(a.error)return {error:a.error} as const;
 const session=await proWorkspaceMember(),member=session?.ownerId===a.user.id?session.memberId:null,access=await homeAccess(a.db,a.user.id,member);
 if(access===undefined)return {error:proFail(503,'No se pudo comprobar su rol.')} as const;
 if(!member){
  const allowed=await a.db.rpc('pro_private_work_tools_enabled',{p_actor:a.user.id});
  if(allowed.error)return {error:proFail(503,'No se pudo comprobar el acceso.')} as const;if(!allowed.data)return {error:proFail(403,'Sin acceso.')} as const;
 }
 return {db:a.db,owner:a.user.id,person:member??a.user.id,access,error:null} as const;
}
export async function GET(req:Request){
 if(!PRO_ENABLED)return new Response(null,{status:404,headers});
 try{
  const query=proQuery(req);if(!query||Object.keys(query).length)return proFail(400,'Consulta inválida.');
  const a=await who(req);if(a.error)return a.error;
  const [steps,suggestions,saved]=await Promise.all([readHomeSteps(a.db,a.owner,a.access),readHomeSuggestions(a.db,a.owner,a.access),a.db.from('pro_home_memory').select('memory').eq('owner_id',a.owner).eq('person_id',a.person).maybeSingle()]);
  // Not readable is not empty: null tells the browser to use what it has.
  const memory=saved.error?null:memorySchema.safeParse(saved.data?.memory??{kinds:{},hidden:{}}).data??{kinds:{},hidden:{}};
  return Response.json(homeGuideSchema.parse({scope:a.owner+':'+a.person,steps:memory?.finished?null:steps,suggestions,memory}),{headers});
 }catch{return proFail(503,'No se pudieron cargar las sugerencias.');}
}
export async function POST(req:Request){
 if(!PRO_ENABLED)return new Response(null,{status:404,headers});
 if(!proSameOrigin(req))return proFail(403,'Origen no autorizado.');
 try{
  const a=await who(req);if(a.error)return a.error;
  const limited=await enforceRateLimit(req,'home-guide-'+a.person,60,60000);if(limited)return limited;
  let memory;try{memory=memorySchema.parse(await proBoundedJson(req,32768));}catch{return proFail(400,'Revise los datos.');}
  const {error}=await a.db.from('pro_home_memory').upsert({owner_id:a.owner,person_id:a.person,memory,updated_at:new Date().toISOString()});
  if(error&&!NO_TABLE.has(error.code))return proFail(503,'No se pudo guardar.');
  return Response.json({saved:!error},{headers});
 }catch{return proFail(503,'No se pudo guardar.');}
}
