import {z} from 'zod';
import {createAdminClient} from '@/lib/supabase/admin';
import {createClient} from '@/lib/supabase/server';
import {safeGetUser} from '@/lib/supabase/get-user';
import {enforceRateLimit} from '@/lib/rate-limit';
import {proBoundedJson,proSameOrigin} from '@/lib/pro/route-common';
import {MESSAGE_REFUSED,messageTextOk,placeMessageReplySchema} from '@/lib/directory/place-messages';
import {dirDbError,dirEnabledOnly,dirFail,dirOk} from '@/lib/directory/public-route';

// Yelp parity Y20 (migration 581): conversations with businesses, for both sides. The SQL decides the side: the
// customer of the conversation or an active manager of its place; anybody else gets 403 not_party.
//  GET                  → {threads} of the signed-in person as a customer
//  GET ?conversacion=id → the conversation with its messages (marks it read for the reader's side)
//  POST {actionId, threadId, body} → reply (idempotent by actionId); an in-app notice for the other side only.
const uuid=z.string().uuid();
export async function GET(req:Request){
 const off=dirEnabledOnly();if(off)return off;
 const user=await safeGetUser(await createClient());if(!user)return dirFail(401,'login','Inicie sesión.');
 const limited=await enforceRateLimit(req,'dir-messages-read-'+user.id,120,60_000);if(limited)return limited;
 const id=new URL(req.url).searchParams.get('conversacion'),db=createAdminClient();
 if(id){
  if(!uuid.safeParse(id).success)return dirFail(400,'invalid');
  const r=await db.rpc('dir_place_thread_read',{p_actor:user.id,p_thread:id});
  return r.error?dirDbError(r.error):dirOk(r.data);
 }
 const r=await db.rpc('dir_place_threads_list',{p_actor:user.id,p_side:'customer',p_place:null});
 return r.error?dirDbError(r.error):dirOk({threads:r.data??[]});
}
export async function POST(req:Request){
 const off=dirEnabledOnly();if(off)return off;
 if(!proSameOrigin(req))return dirFail(403,'origin','Origen no autorizado.');
 const user=await safeGetUser(await createClient());if(!user)return dirFail(401,'login','Inicie sesión.');
 const limited=await enforceRateLimit(req,'dir-messages-reply-'+user.id,30,60_000);if(limited)return limited;
 let raw:unknown;try{raw=await proBoundedJson(req,8192);}catch{return dirFail(400,'invalid');}
 const body=placeMessageReplySchema.safeParse(raw);if(!body.success)return dirFail(400,'invalid','Revise el mensaje.');
 if(!messageTextOk(body.data.body))return Response.json({error:MESSAGE_REFUSED.es,errorEn:MESSAGE_REFUSED.en,reason:'offensive'},{status:422,headers:{'Cache-Control':'no-store, private'}});
 const r=await createAdminClient().rpc('dir_place_message_reply',{p_actor:user.id,p_input:body.data});
 return r.error?dirDbError(r.error):dirOk(r.data);
}
