import {alLlegar} from '@/lib/datos/puerta';
import {despuesDeResponder} from '@/lib/after-response';
import {drainPushOutbox} from '@/lib/push/worker';
import {createAdminClient} from '@/lib/supabase/admin';
import {writeArea} from '@/lib/data-d1';
import {readContacts} from '@/lib/directory/d1/contacts';
import {avisarHilosDeNegocio} from '@/lib/realtime/emitir';
import {createClient} from '@/lib/supabase/server';
import {knownPerson} from '@/lib/supabase/get-user';
import {enforceRateLimit} from '@/lib/rate-limit';
import {proBoundedJson,proSameOrigin} from '@/lib/pro/route-common';
import {closedAccount} from '@/lib/directory/closed-account';
import {placeSlugSchema} from '@/lib/directory/schemas';
import {MESSAGE_REFUSED,messageTextOk,placeMessageSendSchema} from '@/lib/directory/place-messages';
import {dirDbError,dirDeviceId,dirEnabledOnly,dirFail,dirOk,dirPepper,hmacHex} from '@/lib/directory/public-route';
import {countVisit} from '@/lib/counters/server';

// Yelp parity Y20/Y21 (migration 581): a signed-in person writes to a claimed business, or asks it for a quote and
// optionally sends the same request to up to 4 more businesses THEY pick from the candidates (same section, nearest
// first, never ordered by payment).
//  GET  → {candidates:[{slug,name,area,distanceKm}]} (quote candidates; signed in)
//  POST {actionId, kind:'message'|'quote', subject?, body, alsoSlugs?} → {threads:[{threadId,slug,name}], replayed}
// A closed account that still holds an open session gets 403 in both.
// In-app notices only (push suppressed in SQL). Each new conversation also counts once in the owner's statistics.
async function signedIn(){const user=await knownPerson(await createClient());return user;}
export async function GET(req:Request,{params}:{params:Promise<{slug:string}>}){
 const off=dirEnabledOnly();if(off)return off;
 const limited=await enforceRateLimit(req,'dir-message-candidates',30,60_000);if(limited)return limited;
 const {slug}=await params;if(!placeSlugSchema.safeParse(slug).success)return dirFail(404,'not_found');
 const user=await signedIn();if(!user)return dirFail(401,'login','Inicie sesión.');
 const db=createAdminClient(),closed=await closedAccount(db,user);if(closed)return closed;
 const r=await readContacts(db).rpc('dir_place_quote_candidates',{p_slug:slug,p_actor:user.id});
 return r.error?dirDbError(r.error):dirOk({candidates:r.data??[]});
}
export async function POST(req:Request,{params}:{params:Promise<{slug:string}>}){
 const off=dirEnabledOnly();if(off)return off;
 if(!proSameOrigin(req))return dirFail(403,'origin','Origen no autorizado.');
 const {slug}=await params;if(!placeSlugSchema.safeParse(slug).success)return dirFail(404,'not_found');
 const user=await signedIn();if(!user)return dirFail(401,'login','Inicie sesión.');
 const limited=await enforceRateLimit(req,'dir-message-send-'+user.id,10,60_000);if(limited)return limited;
 let raw:unknown;try{raw=await proBoundedJson(req,8192);}catch{return dirFail(400,'invalid');}
 const body=placeMessageSendSchema.safeParse(raw);if(!body.success)return dirFail(400,'invalid','Revise el mensaje.');
 if(!messageTextOk(body.data.body,body.data.subject))return Response.json({error:MESSAGE_REFUSED.es,errorEn:MESSAGE_REFUSED.en,reason:'offensive'},{status:422,headers:{'Cache-Control':'no-store, private'}});
 const db=createAdminClient(),closed=await closedAccount(db,user);if(closed)return closed;
 const r=await writeArea('contactos',()=>db.rpc('dir_place_message_send',{p_actor:user.id,p_input:{...body.data,slug}}));
 if(r.error)return dirDbError(r.error);
 const data=r.data as {replayed:boolean;threads:{threadId:string;slug:string;name:string}[]};
 // With the conversations in D1 the notice is written when the message gets to Supabase: its push and the open pages wait for that.
 await alLlegar('buzon',async()=>{despuesDeResponder(drainPushOutbox({limit:10}),'dir-message:drain');avisarHilosDeNegocio(db,data.threads.map(t=>t.threadId),user.id);});
 const pepper=dirPepper('DIR_VISITOR_PEPPER');
 if(!data.replayed&&pepper){
  const visitor=await hmacHex(pepper,'activity:'+(await dirDeviceId(true))!);
  await Promise.all(data.threads.map(t=>countVisit(db,{kind:'lugar',item:t.slug,metric:body.data.kind,visitor,actor:user.id}))).catch(()=>{});
 }
 return dirOk(data);
}
