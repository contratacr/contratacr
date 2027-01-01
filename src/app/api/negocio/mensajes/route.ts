import {alLlegar} from '@/lib/datos/puerta';
import {z} from 'zod';
import {enforceRateLimit} from '@/lib/rate-limit';
import {proBoundedJson,proSameOrigin} from '@/lib/pro/route-common';
import {avisarHilosDeNegocio} from '@/lib/realtime/emitir';
import {writeArea} from '@/lib/data-d1';
import {readContacts} from '@/lib/directory/d1/contacts';
import {businessContext} from '@/lib/directory/business-access';
import {suspendedBusiness} from '@/lib/directory/suspended-business';
import {MESSAGE_REFUSED,messageTextOk,reviewerMessageSchema} from '@/lib/directory/place-messages';
import {dirDbError,dirEnabledOnly,dirFail,dirOk} from '@/lib/directory/public-route';

// Yelp parity Y20/Y21/Y33 (migration 581): «Mi negocio › Mensajes». Owner/managers of a claimed place (as themselves).
//  GET ?placeId=<uuid>                → {threads} of that place (messages, quote requests, private review messages)
//  POST {actionId, reviewId, body}    → private message to the author (with an account) of a review of the place;
//                                       one message until the author answers. Replies to a conversation use /api/mis-mensajes.
export async function GET(req:Request){
 const off=dirEnabledOnly();if(off)return off;
 const c=await businessContext(req);if(c.error)return c.error;const {db,actor}=c.ctx;
 const limited=await enforceRateLimit(req,'dir-business-messages-'+actor,120,60_000);if(limited)return limited;
 const placeId=new URL(req.url).searchParams.get('placeId');
 if(!z.string().uuid().safeParse(placeId).success)return dirFail(400,'invalid');
 const r=await readContacts(db).rpc('dir_place_threads_list',{p_actor:actor,p_side:'business',p_place:placeId});
 return r.error?dirDbError(r.error):dirOk({threads:r.data??[]});
}
export async function POST(req:Request){
 const off=dirEnabledOnly();if(off)return off;
 if(!proSameOrigin(req))return dirFail(403,'origin','Origen no autorizado.');
 const c=await businessContext(req);if(c.error)return c.error;const {db,actor}=c.ctx;
 const limited=await enforceRateLimit(req,'dir-business-reviewer-'+actor,20,60_000);if(limited)return limited;
 let raw:unknown;try{raw=await proBoundedJson(req,8192);}catch{return dirFail(400,'invalid');}
 const body=reviewerMessageSchema.safeParse(raw);if(!body.success)return dirFail(400,'invalid','Revise el mensaje.');
 if(!messageTextOk(body.data.body))return Response.json({error:MESSAGE_REFUSED.es,errorEn:MESSAGE_REFUSED.en,reason:'offensive'},{status:422,headers:{'Cache-Control':'no-store, private'}});
 const suspended=await suspendedBusiness(req,actor);if(suspended)return suspended;
 const r=await writeArea('contactos',()=>db.rpc('dir_place_message_to_reviewer',{p_actor:actor,p_input:body.data}));
 if(!r.error)await alLlegar('buzon',async()=>avisarHilosDeNegocio(db,[(r.data as {threadId?:unknown}|null)?.threadId],actor));
 return r.error?dirDbError(r.error):dirOk(r.data);
}
