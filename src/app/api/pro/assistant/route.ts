import type {createAdminClient} from '@/lib/supabase/admin';
import {proApiAccess} from '@/lib/pro/api-access';
import {proComingSoon} from '@/lib/pro/coming-soon-server';
import {proAccountRateLimit,proBoundedJson,proFail,proRouteHeaders as headers} from '@/lib/pro/route-common';
import {enforceRateLimitKey} from '@/lib/rate-limit';
import {readSettings,AiError} from '@/lib/pro/ai/service';
import {aiErrorCopy} from '@/lib/pro/ai/features';
import {logOutbound,providerSecrets,resolveMode} from '@/lib/pro/integrations/server';
import {AssistantAuthError,applyActions,applyInputSchema,buildProposal,crToday,proposeInputSchema,type AssistantDb,type OwnClient,type OwnProject} from '@/lib/pro/assistant/core';
import {anthropicAssistant,mockAssistant} from '@/lib/pro/assistant/model';

// Asistente de Pro (v1). POST {action:'propose',text} → proposed changes (NOTHING is written);
// POST {action:'apply',actions} → writes the confirmed changes through the existing RPCs with p_actor = the
// signed-in account. Gates: Pro access (proApiAccess: session, same origin, active Pro), «Próximamente» for real
// accounts until launch, the AI data-processing authorization of Integraciones, per-account rate limits.
// Never sends anything to clients. Logs carry counts only (no text, no names).
type Db=ReturnType<typeof createAdminClient>;
const PROPOSE_PER_MINUTE=10,PROPOSE_PER_DAY=150,APPLY_PER_MINUTE=20;

async function ownData(db:Db,owner:string):Promise<{clients:OwnClient[];projects:OwnProject[]}>{
 const [clients,projects]=await Promise.all([
  db.from('pro_clients').select('id,name,phone,archived').eq('user_id',owner).order('position',{ascending:false}).limit(1000),
  db.from('pro_work').select('id,service,client,clientId,cancelled').eq('user_id',owner).order('position',{ascending:false}).limit(1000),
 ]);
 if(clients.error||projects.error)throw Error('own data');
 return {clients:(clients.data??[]) as OwnClient[],projects:(projects.data??[]) as OwnProject[]};
}
function assistantDb(db:Db):AssistantDb{
 return {
  async ownedWorkIds(owner,ids){const r=await db.from('pro_work').select('id').eq('user_id',owner).in('id',ids);if(r.error)throw Error('owned');return new Set((r.data??[]).map(row=>String(row.id)));},
  async catalogRevision(owner){const r=await db.from('pro_workspace_core').select('revision').eq('user_id',owner).maybeSingle();if(r.error)throw Error('revision');return Number(r.data?.revision??0);},
  async rpc(name,args){const r=await db.rpc(name,args);return {data:r.data,error:r.error?{code:r.error.code,message:r.error.message}:null};},
 };
}
async function aiMode(db:Db,owner:string){
 const read=await db.rpc('pro_integration_read',{p_actor:owner});if(read.error)throw Error('integration');
 const row=(read.data as {connections:{provider:string;mode:'mock'|'sandbox'|'production';enabled:boolean}[]}).connections.find(c=>c.provider==='ai');
 return resolveMode('ai',row?(row.enabled?row.mode:'disabled'):'mock');
}
const reasonResponse=(reason:string,status:number)=>Response.json({error:aiErrorCopy[reason]?.es??'El asistente no está disponible en este momento.',reason},{status,headers});

export async function POST(req:Request){
 const a=await proApiAccess(req);if(a.error)return a.error;
 const owner=a.user.id;
 try{
  const soon=await proComingSoon(a.db,a.user);if(soon)return soon;
  let raw:unknown;try{raw=await proBoundedJson(req,65536);}catch(cause){return proFail(cause instanceof RangeError?413:400,'Revise la solicitud.');}
  const kind=(raw as {action?:unknown})?.action;
  if(kind==='apply'){
   const limited=await proAccountRateLimit('pro-assistant-apply',owner,APPLY_PER_MINUTE,60000);if(limited)return limited;
   const input=applyInputSchema.safeParse(raw);if(!input.success)return proFail(400,'Revise los cambios antes de confirmar.');
   const locale=new URL(req.url).searchParams.get('locale')==='en'?'en':'es';
   try{return Response.json({results:await applyActions(assistantDb(a.db),owner,input.data.actions,locale)},{headers});}
   catch(error){if(error instanceof AssistantAuthError)return proFail(404,'Uno de los proyectos no está disponible. No se guardó nada.');throw error;}
  }
  const input=proposeInputSchema.safeParse(raw);if(!input.success)return proFail(400,'Escriba qué desea registrar (de 3 a 2000 caracteres).');
  const limited=await proAccountRateLimit('pro-assistant',owner,PROPOSE_PER_MINUTE,60000)??await enforceRateLimitKey('pro-assistant-day:'+owner,PROPOSE_PER_DAY,86400000);if(limited)return limited;
  const settings=await readSettings(a.db,owner);
  if(!settings.consent)return reasonResponse('consent_required',403);
  const resolved=await aiMode(a.db,owner);if(resolved.status!=='ready')return reasonResponse(resolved.status,409);
  const today=crToday();
  let result;
  if(resolved.mode==='mock')result=mockAssistant(input.data.text,today.date);
  else{
   const secrets=providerSecrets('ai',resolved.mode);if(!secrets)return reasonResponse('missing_keys',409);
   result=await anthropicAssistant(input.data.text,today,{key:secrets.PRO_ANTHROPIC_API_KEY!,model:process.env.PRO_ASSISTANT_MODEL,base:secrets.PRO_ANTHROPIC_BASE_URL});
   await logOutbound(a.db,owner,{provider:'ai',mode:resolved.mode,operation:'ai_assistant',url:'https://api.anthropic.com/v1/messages',statusCode:result.status||null,outcome:result.ok?'ok':result.ok===false&&result.reason==='timeout'?'timeout':'error',durationMs:result.durationMs,
    summary:{textChars:input.data.text.length,...(result.ok?{actions:result.extracted.length,inputTokens:result.usage?.inputTokens??null,outputTokens:result.usage?.outputTokens??null}:{reason:result.reason})}});
  }
  if(!result.ok)return reasonResponse('provider_failed',502);
  const own=await ownData(a.db,owner);
  const proposal=buildProposal(result.extracted,own,today.date,()=>crypto.randomUUID());
  return Response.json({...proposal,mode:resolved.mode,model:result.model},{headers});
 }catch(error){
  if(error instanceof AiError)return reasonResponse(error.reason,error.status);
  return proFail(503,'No se pudo completar. Reintente; si ya confirmó, revise el historial antes de repetir.');
 }
}
