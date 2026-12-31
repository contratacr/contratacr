import type {createAdminClient} from '@/lib/supabase/admin';
import {proApiAccess} from '@/lib/pro/api-access';
import {proComingSoon} from '@/lib/pro/coming-soon-server';
import {proAccountRateLimit,proBoundedJson,proFail,proRouteHeaders as headers} from '@/lib/pro/route-common';
import {enforceRateLimitKey} from '@/lib/rate-limit';
import {inObject} from '@/lib/pro/core/door';
import {readSettings,AiError} from '@/lib/pro/ai/service';
import {aiErrorCopy} from '@/lib/pro/ai/features';
import {logOutbound,productionAllowed,providerSecrets,resolveMode} from '@/lib/pro/integrations/server';
import {AssistantAuthError,applyActions,applyInputSchema,buildProposal,crToday,proposeInputSchema,type AssistantDb,type OwnClient,type OwnProject} from '@/lib/pro/assistant/core';
import {anthropicAssistant,assistantDailyCap,chooseAssistantProvider,consentCoversWorkersAi,mockAssistant,utcDay,workersAiAssistant,type AiRunner,type ExtractResult} from '@/lib/pro/assistant/model';

// Asistente de Pro (v1). POST {action:'propose',text} → proposed changes (NOTHING is written);
// POST {action:'apply',actions} → writes the confirmed changes through the existing RPCs with p_actor = the
// signed-in account. Gates: Pro access (proApiAccess: session, same origin, active Pro), «Próximamente» for real
// accounts until launch, the AI data-processing authorization of Integraciones, per-account rate limits and a
// GLOBAL daily cap of real model calls (PRO_ASSISTANT_DAILY_CAP, per UTC day like Cloudflare's free allocation).
// Provider: Cloudflare Workers AI (AI binding, no key) by default; Anthropic only with PRO_ASSISTANT_PROVIDER=anthropic;
// «simulado» when the binding is unavailable (local dev).
// Never sends anything to clients. Logs carry counts only (no text, no names).
type Db=ReturnType<typeof createAdminClient>;
const PROPOSE_PER_MINUTE=10,PROPOSE_PER_DAY=150,APPLY_PER_MINUTE=20;

async function ownData(db:Db,owner:string):Promise<{clients:OwnClient[];projects:OwnProject[]}>{
 if(inObject(db)){const {clientsOf,jobsOf}=await import('@/lib/pro/core/assistant-today'),[clients,projects]=await Promise.all([clientsOf(owner),jobsOf(owner)]);return {clients,projects};}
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
async function storedAiMode(db:Db,owner:string):Promise<'mock'|'sandbox'|'production'|'disabled'>{
 const read=await db.rpc('pro_integration_read',{p_actor:owner});if(read.error)throw Error('integration');
 const row=(read.data as {connections:{provider:string;mode:'mock'|'sandbox'|'production';enabled:boolean}[]}).connections.find(c=>c.provider==='ai');
 return row?(row.enabled?row.mode:'disabled'):'mock';
}
type WorkersAiBinding={run(model:string,inputs:Record<string,unknown>):Promise<unknown>};
/** The Worker's AI binding, or null outside the Worker (local `next dev`) — same pattern as src/lib/cv/ia-servidor.ts. */
async function workersAiBinding():Promise<WorkersAiBinding|null>{
 try{const {getCloudflareContext}=await import('@opennextjs/cloudflare');return (getCloudflareContext().env as {AI?:WorkersAiBinding}).AI??null;}catch{return null;}
}
const DAILY_CAP_COPY='El asistente llegó al límite de hoy, intente mañana.';
const reasonResponse=(reason:string,status:number)=>reason==='daily_cap'?Response.json({error:DAILY_CAP_COPY,reason},{status:429,headers}):Response.json({error:aiErrorCopy[reason]?.es??'El asistente no está disponible en este momento.',reason},{status,headers});
/** One global count per UTC day of real model calls; 429 from the limiter = cap reached (503 = store down, fails closed). */
async function dailyCapReached(){
 const cap=assistantDailyCap(process.env.PRO_ASSISTANT_DAILY_CAP);if(cap===0)return reasonResponse('daily_cap',429);
 const limited=await enforceRateLimitKey('pro-assistant-global:'+utcDay(),cap,86400000);
 return limited?(limited.status===429?reasonResponse('daily_cap',429):limited):null;
}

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
   try{return Response.json({results:await applyActions(inObject(a.db)?(await import('@/lib/pro/core/assistant-today')).assistantDb:assistantDb(a.db),owner,input.data.actions,locale)},{headers});}
   catch(error){if(error instanceof AssistantAuthError)return proFail(404,'Uno de los proyectos no está disponible. No se guardó nada.');throw error;}
  }
  const input=proposeInputSchema.safeParse(raw);if(!input.success)return proFail(400,'Escriba qué desea registrar (de 3 a 2000 caracteres).');
  const limited=await proAccountRateLimit('pro-assistant',owner,PROPOSE_PER_MINUTE,60000)??await enforceRateLimitKey('pro-assistant-day:'+owner,PROPOSE_PER_DAY,86400000);if(limited)return limited;
  const settings=await readSettings(a.db,owner);
  if(!settings.consent)return reasonResponse('consent_required',403);
  const binding=await workersAiBinding();
  const choice=chooseAssistantProvider({stored:await storedAiMode(a.db,owner),envProvider:process.env.PRO_ASSISTANT_PROVIDER,bindingAvailable:!!binding,productionAllowed:productionAllowed()});
  if('refuse' in choice)return reasonResponse(choice.refuse,409);
  const today=crToday();
  let result:ExtractResult,mode=choice.mode;
  if(choice.provider==='mock')result=mockAssistant(input.data.text,today.date);
  else if(choice.provider==='workers-ai'){
   if(!consentCoversWorkersAi(settings.consentVersion))return reasonResponse('consent_outdated',403);
   const capped=await dailyCapReached();if(capped)return capped;
   const run:AiRunner=(model,inputs)=>binding!.run(model,inputs);
   result=await workersAiAssistant(input.data.text,today,run,process.env.PRO_ASSISTANT_WORKERS_MODEL?.trim()||undefined);
   await logOutbound(a.db,owner,{provider:'ai',mode,operation:'ai_assistant',url:'https://workers-ai.cloudflare/'+(result.ok?result.model:'run'),statusCode:result.status||null,outcome:result.ok?'ok':result.reason==='timeout'?'timeout':'error',durationMs:result.durationMs,
    summary:{textChars:input.data.text.length,...(result.ok?{actions:result.extracted.length,inputTokens:result.usage?.inputTokens??null,outputTokens:result.usage?.outputTokens??null,neurons:result.usage?.neurons??null}:{reason:result.reason})}});
  }else{
   const resolved=resolveMode('ai',choice.mode);if(resolved.status!=='ready')return reasonResponse(resolved.status,409);
   mode=resolved.mode;
   if(resolved.mode==='mock')result=mockAssistant(input.data.text,today.date);
   else{
    const secrets=providerSecrets('ai',resolved.mode);if(!secrets)return reasonResponse('missing_keys',409);
    const capped=await dailyCapReached();if(capped)return capped;
    result=await anthropicAssistant(input.data.text,today,{key:secrets.PRO_ANTHROPIC_API_KEY!,model:process.env.PRO_ASSISTANT_MODEL,base:secrets.PRO_ANTHROPIC_BASE_URL});
    await logOutbound(a.db,owner,{provider:'ai',mode:resolved.mode,operation:'ai_assistant',url:'https://api.anthropic.com/v1/messages',statusCode:result.status||null,outcome:result.ok?'ok':result.reason==='timeout'?'timeout':'error',durationMs:result.durationMs,
     summary:{textChars:input.data.text.length,...(result.ok?{actions:result.extracted.length,inputTokens:result.usage?.inputTokens??null,outputTokens:result.usage?.outputTokens??null}:{reason:result.reason})}});
   }
  }
  if(!result.ok)return result.reason==='daily_cap'?reasonResponse('daily_cap',429):reasonResponse('provider_failed',502);
  const own=await ownData(a.db,owner);
  const proposal=buildProposal(result.extracted,own,today.date,()=>crypto.randomUUID());
  return Response.json({...proposal,mode,model:result.model},{headers});
 }catch(error){
  if(error instanceof AiError)return reasonResponse(error.reason,error.status);
  return proFail(503,'No se pudo completar. Reintente; si ya confirmó, revise el historial antes de repetir.');
 }
}
