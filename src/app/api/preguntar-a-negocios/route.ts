import {alLlegar} from '@/lib/datos/puerta';
import {despuesDeResponder} from '@/lib/after-response';
import {drainPushOutbox} from '@/lib/push/worker';
import {createAdminClient} from '@/lib/supabase/admin';
import {writeArea} from '@/lib/data-d1';
import {avisarHilosDeNegocio} from '@/lib/realtime/emitir';
import {createClient} from '@/lib/supabase/server';
import {knownPerson} from '@/lib/supabase/get-user';
import {enforceRateLimit} from '@/lib/rate-limit';
import {proBoundedJson,proSameOrigin} from '@/lib/pro/route-common';
import {closedAccount} from '@/lib/directory/closed-account';
import {restriccion} from '@/lib/moderation/restriccion';
import {MESSAGE_REFUSED,messageTextOk} from '@/lib/directory/place-messages';
import {dirDbError,dirFail,dirHeaders,dirOk} from '@/lib/directory/public-route';
import {ASK_BUSINESSES_ENABLED} from '@/lib/directory/feature-flags';
import {ASK_RUBROS,askCanton,askSchema,isAskRubro} from '@/lib/directory/ask-businesses';
import {askActionId,askPick,askReach,askRecipients} from '@/lib/directory/ask-businesses-server';

// "Preguntar a los negocios" (2026-12-28). The question is an ordinary message to each business (migration 581): private
// between the two, answered in "Mensajes", with the same daily limits, language check and notices. No e-mail and no
// WhatsApp; a business without account gets nothing.
//  GET  ?rubro&canton → {total, reach, places}
//  POST {actionId, rubro, canton, question} → {sent:[{slug,name}], reach}
const off=()=>ASK_BUSINESSES_ENABLED?null:new Response(null,{status:404,headers:dirHeaders});

export async function GET(req:Request){
 const closed=off();if(closed)return closed;
 const limited=await enforceRateLimit(req,'preguntar-negocios-cuantos',60,60_000);if(limited)return limited;
 const query=new URL(req.url).searchParams,rubro=query.get('rubro'),canton=query.get('canton')??'';
 if(!isAskRubro(rubro)||!askCanton(canton))return dirFail(400,'invalid','Revise los datos.');
 const user=await knownPerson(await createClient());
 try{return dirOk(await askReach(createAdminClient(),rubro,canton,user?.id??null));}
 catch{return dirFail(503,'unavailable','No disponible en este momento.');}
}

export async function POST(req:Request){
 const closed=off();if(closed)return closed;
 if(!proSameOrigin(req))return dirFail(403,'origin','Origen no autorizado.');
 const user=await knownPerson(await createClient());if(!user)return dirFail(401,'login','Inicie sesión.');
 const limited=await enforceRateLimit(req,'preguntar-negocios-'+user.id,10,3_600_000);if(limited)return limited;
 let raw:unknown;try{raw=await proBoundedJson(req,4096);}catch{return dirFail(400,'invalid');}
 const body=askSchema.safeParse(raw);if(!body.success||!askCanton(body.data.canton))return dirFail(400,'invalid','Revise la pregunta.');
 const {actionId,rubro,canton,question}=body.data;
 if(!messageTextOk(question))return Response.json({error:MESSAGE_REFUSED.es,errorEn:MESSAGE_REFUSED.en,reason:'offensive'},{status:422,headers:dirHeaders});
 const db=createAdminClient(),disabled=await closedAccount(db,user);if(disabled)return disabled;
 const held=await restriccion(db,user.id);if(held)return Response.json({error:held.es,errorEn:held.en,reason:'restricted'},{status:held.status,headers:dirHeaders});
 let targets;try{targets=askPick(await askRecipients(db,rubro,canton,user.id),actionId);}
 catch{return dirFail(503,'unavailable','No disponible en este momento.');}
 const message=`Busco: ${question}\n\nEs una pregunta para ${ASK_RUBROS[rubro].es.toLowerCase()} de ${askCanton(canton)!.canton.name}. Si lo tiene hoy, responda aquí.`;
 const sent:{slug:string;name:string}[]=[],threads:string[]=[];
 let failed:{code?:string;hint?:string}|null=null;
 for(const place of targets){
  const r=await writeArea('contactos',()=>db.rpc('dir_place_message_send',{p_actor:user.id,
   p_input:{actionId:askActionId(actionId,place.id),slug:place.slug,kind:'message',subject:`Busco: ${question}`.slice(0,120),body:message}}));
  if(r.error){failed=r.error;if(r.error.hint==='dir_message_limit')break;continue;}
  sent.push({slug:place.slug,name:place.name});
  threads.push(...((r.data as {threads?:{threadId:string}[]}|null)?.threads??[]).map(t=>t.threadId));
 }
 // Nothing went out: say why. Part of it went out: say to whom.
 if(!sent.length&&failed)return dirDbError(failed);
 if(sent.length)await alLlegar('buzon',async()=>{despuesDeResponder(drainPushOutbox({limit:10}),'ask-businesses:drain');avisarHilosDeNegocio(db,threads,user.id);});
 return dirOk({sent,reach:targets.length});
}
