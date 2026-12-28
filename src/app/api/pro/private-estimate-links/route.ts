import {createHash} from 'node:crypto';
import {PRO_ENABLED} from '@/lib/pro/enabled';
import {proActor,proBoundedJson,proFail,proRequestOrigin,proRouteHeaders,proSameOrigin} from '@/lib/pro/route-common';
import {privateEstimateLinkInputSchema} from '@/lib/pro/private-estimate-publications';
import {sendTransactionalEmail,settleTransactionalEmail,transactionalEmailLocaleOf} from '@/lib/pro/transactional-email';
import {enforceRateLimit} from '@/lib/rate-limit';
import {codigoDeCotizacion} from '@/lib/quotes';
import {sin950,type AnswerResult} from '@/lib/quote-answers';
import {prefijoDeIdioma} from '@/lib/prefijo-de-idioma';
import {auditUserAction} from '@/lib/audit/user-action';
import {outside} from '@/lib/pro/core/door';

// A quote of «Mi negocio» shared by its link (migration 950): no e-mail and no code of access; if there is an e-mail, the link is also sent there. And the
// acceptance that the business writes down itself. The version, its number and what it replaces are those of private-estimate-publications.
const ANSWER={not_found:[404,'No disponible.'],account:[409,'El cliente de esta cotización tiene una cuenta: la responde desde ahí.'],answered:[409,'Esta cotización ya se respondió o ya no está vigente. Actualice la página.'],in_use:[409,'Esta cotización ya es parte de un trabajo y no se puede deshacer.']} as const;
export async function POST(req:Request){
 if(!PRO_ENABLED)return new Response(null,{status:404,headers:proRouteHeaders});
 if(!proSameOrigin(req))return proFail(403,'Origen no autorizado.');
 const a=await proActor(req);if(a.error)return a.error;
 const limited=await enforceRateLimit(req,'private-estimate-links-'+a.user.id,60,60000);if(limited)return limited;
 let input;try{input=privateEstimateLinkInputSchema.parse(await proBoundedJson(req,4096));}catch{return proFail(400,'Revise los datos.');}
 try{
  if(input.action==='share'){
   const shared=await a.db.rpc('pro_estimate_link_publish',{p_actor:a.user.id,p_estimate:input.estimateId,p_revision:input.estimateRevision,p_code:codigoDeCotizacion(),p_email:input.email});
   if(shared.error){const code=shared.error.code;return shared.error.hint==='account'?proFail(409,ANSWER.account[1]):sin950(shared.error)?proFail(503,'Esto todavía no está disponible.'):code==='42501'?proFail(403,'Sin acceso.'):code==='P0002'?proFail(404,'No disponible.'):code==='40001'||code==='PT409'||code==='23505'?proFail(409,'Los datos cambiaron. Revise la cotización antes de compartirla.'):proFail(code==='22023'?400:503,'No se pudo compartir la cotización.');}
   const {publicationId,code}=shared.data as {publicationId:string;code:string},email=input.email;
   const locale=transactionalEmailLocaleOf(req),link=proRequestOrigin(req)+prefijoDeIdioma(locale)+'/cotizacion/'+code;
   const sent=email?await settleTransactionalEmail(async()=>{
    const v=await a.db.from('pro_private_estimate_publications').select('content').eq('id',publicationId).maybeSingle(),content=v.data?.content as {title:string;issuer:{issuerName:string}}|undefined;
    // The same version to the same address is one e-mail; to another address, another one.
    const eventId=publicationId+':'+createHash('sha256').update(email).digest('hex').slice(0,24);
    return sendTransactionalEmail({kind:'quote_link',eventId,to:content?email:null,locale,actorId:a.user.id,revealRecipient:true,data:{actorName:content?.issuer.issuerName??'',subjectName:content?.title??'',link}});
   }):null;
   return Response.json({publicationId,code},{headers:{...proRouteHeaders,...(sent?{'X-Pro-Email':sent.mode+':'+sent.status}:{})}});
  }
  const {action,publicationId}=input,method='method' in input?input.method:null;
  const saved=await a.db.rpc('pro_estimate_business_answer',{p_actor:a.user.id,p_publication:publicationId,p_action:action,p_method:method});
  if(saved.error)return sin950(saved.error)?proFail(503,'Esto todavía no está disponible.'):saved.error.code==='42501'?proFail(403,'Sin acceso.'):proFail(503,'No se pudo guardar. Inténtelo de nuevo.');
  const result=saved.data as AnswerResult;
  if(!result.ok){const [status,text]=ANSWER[result.reason as keyof typeof ANSWER]??ANSWER.answered;return proFail(status,text);}
  if(!result.repeated)await auditUserAction(outside(a.db),req,{actorUserId:a.user.id,actorRole:'professional',action:`quote.business_${action}`,entityTable:'pro_private_estimate_publications',entityId:publicationId,entityOwnerUserId:a.user.id,afterData:{method}});
  return Response.json({ok:true},{headers:proRouteHeaders});
 }catch{return proFail(503,'No se pudo guardar. Inténtelo de nuevo.');}
}
