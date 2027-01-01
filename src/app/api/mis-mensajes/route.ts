import {alLlegar} from '@/lib/datos/puerta';
import {logoUrl} from '@/lib/files/logos';
import {z} from 'zod';
import {despuesDeResponder} from '@/lib/after-response';
import {drainPushOutbox} from '@/lib/push/worker';
import {createAdminClient} from '@/lib/supabase/admin';
import {avisarHilosDeNegocio} from '@/lib/realtime/emitir';
import {createClient} from '@/lib/supabase/server';
import {knownPerson} from '@/lib/supabase/get-user';
import {enforceRateLimit} from '@/lib/rate-limit';
import {proBoundedJson,proSameOrigin} from '@/lib/pro/route-common';
import {MESSAGE_REFUSED,messageTextOk,placeMessageReplySchema,type PlaceInboxThread,type PlaceThreadSummary} from '@/lib/directory/place-messages';
import {writeArea} from '@/lib/data-d1';
import {inboxFromCopy,readContacts} from '@/lib/directory/d1/contacts';
import {businessPlaces} from '@/lib/directory/business-access';
import {closedAccount} from '@/lib/directory/closed-account';
import {suspendedBusiness} from '@/lib/directory/suspended-business';
import {contarConversacionesDeNegocioSinLeer} from '@/lib/directory/place-unread-count';
import {dirDbError,dirEnabledOnly,dirFail,dirOk} from '@/lib/directory/public-route';

// Yelp parity Y20 (migration 581): conversations with businesses, for both sides. The SQL decides the side: the
// customer of the conversation or an active manager of its place; anybody else gets 403 not_party. A closed account gets 403 too.
//  GET                  → {threads} of the signed-in person as a customer
//  GET ?bandeja=1       → {threads} for the single inbox /mensajes (owner 2026-12-11): as a customer AND as manager of each
//                         claimed place, with side, category and logo, newest first
//  GET ?conteo=1        → {unread} count of the same rows (badges of the bottom bar, header and panel)
//  GET ?conversacion=id → the conversation with its messages (marks it read for the reader's side)
//  POST {actionId, threadId, body} → reply (idempotent by actionId); an in-app notice for the other side only.
const uuid=z.string().uuid();
type Db=ReturnType<typeof createAdminClient>;
/** Every conversation with a business the person is part of: as the customer, and as manager of each claimed place. */
async function inboxThreads(db:Db,actor:string):Promise<PlaceInboxThread[]|null>{
 const copied=await inboxFromCopy(actor);if(copied)return copied.map(t=>({...t,placeLogo:t.placeLogo===null?null:logoUrl(t.placeLogo)}));
 const places=await businessPlaces(db,actor);
 const lists=await Promise.all([
  db.rpc('dir_place_threads_list',{p_actor:actor,p_side:'customer',p_place:null}).then(r=>r.error?null:((r.data??[]) as PlaceThreadSummary[]).map(t=>({...t,side:'customer' as const}))),
  ...places.map(p=>db.rpc('dir_place_threads_list',{p_actor:actor,p_side:'business',p_place:p.id}).then(r=>r.error?null:((r.data??[]) as PlaceThreadSummary[]).map(t=>({...t,side:'business' as const})))),
 ]);
 if(lists.some(l=>l===null))return null;
 const rows=lists.flat() as (PlaceThreadSummary&{side:'customer'|'business'})[];
 const slugs=[...new Set(rows.map(r=>r.placeSlug))];
 const meta=new Map<string,{id:string;vertical:string}>(),logos=new Map<string,string>();
 if(slugs.length){
  const ps=(await db.from('dir_places').select('id,slug,vertical_id').in('slug',slugs)).data??[];
  for(const p of ps)meta.set(p.slug as string,{id:p.id as string,vertical:p.vertical_id as string});
  const ids=[...meta.values()].map(m=>m.id);
  // Same rule as the result cards: the owner's upload (lowest sort) wins over an imported logo.
  const ls=ids.length?(await db.from('dir_place_media').select('place_id,url').in('place_id',ids).eq('kind','logo').eq('status','active').order('sort',{ascending:true}).order('created_at',{ascending:false})).data??[]:[];
  for(const l of ls)if(!logos.has(l.place_id as string))logos.set(l.place_id as string,logoUrl(String(l.url)));
 }
 return rows.map(r=>{const m=meta.get(r.placeSlug);return {...r,placeVertical:m?.vertical??'',placeLogo:m?logos.get(m.id)??null:null};})
  .sort((a,b)=>b.lastMessageAt.localeCompare(a.lastMessageAt));
}
export async function GET(req:Request){
 const off=dirEnabledOnly();if(off)return off;
 const user=await knownPerson(await createClient());if(!user)return dirFail(401,'login','Inicie sesión.');
 const q=new URL(req.url).searchParams;
 // The badge count runs on every screen change: its own, wider limit so it never eats the inbox's.
 const limited=q.get('conteo')?await enforceRateLimit(req,'dir-messages-count-'+user.id,240,60_000):await enforceRateLimit(req,'dir-messages-read-'+user.id,120,60_000);if(limited)return limited;
 const id=q.get('conversacion'),db=createAdminClient();
 if(q.get('conteo')){
  // Only the count: no place metadata or logos (the root layout seeds the badge with this same function).
  const unread=await contarConversacionesDeNegocioSinLeer(db,user.id);if(unread===null)return dirFail(500,'db','No se pudieron cargar los mensajes.');
  // This runs on every screen: the account is only checked when there is something to tell.
  return (unread?await closedAccount(db,user):null)??dirOk({unread});
 }
 const closed=await closedAccount(db,user);if(closed)return closed;
 if(q.get('bandeja')){
  const threads=await inboxThreads(db,user.id);if(!threads)return dirFail(500,'db','No se pudieron cargar los mensajes.');
  return dirOk({threads});
 }
 if(id){
  if(!uuid.safeParse(id).success)return dirFail(400,'invalid');
  // It marks the conversation read: a write.
  const r=await writeArea('contactos',()=>db.rpc('dir_place_thread_read',{p_actor:user.id,p_thread:id}));
  // Its notices are marked read when that gets to Supabase.
  if(!r.error)await alLlegar('buzon',async()=>{});
  return r.error?dirDbError(r.error):dirOk(r.data);
 }
 const r=await readContacts(db).rpc('dir_place_threads_list',{p_actor:user.id,p_side:'customer',p_place:null});
 return r.error?dirDbError(r.error):dirOk({threads:r.data??[]});
}
export async function POST(req:Request){
 const off=dirEnabledOnly();if(off)return off;
 if(!proSameOrigin(req))return dirFail(403,'origin','Origen no autorizado.');
 const user=await knownPerson(await createClient());if(!user)return dirFail(401,'login','Inicie sesión.');
 const limited=await enforceRateLimit(req,'dir-messages-reply-'+user.id,30,60_000);if(limited)return limited;
 let raw:unknown;try{raw=await proBoundedJson(req,8192);}catch{return dirFail(400,'invalid');}
 const body=placeMessageReplySchema.safeParse(raw);if(!body.success)return dirFail(400,'invalid','Revise el mensaje.');
 if(!messageTextOk(body.data.body))return Response.json({error:MESSAGE_REFUSED.es,errorEn:MESSAGE_REFUSED.en,reason:'offensive'},{status:422,headers:{'Cache-Control':'no-store, private'}});
 const db=createAdminClient(),closed=await closedAccount(db,user);if(closed)return closed;
 // Suspended: still answers as a customer, not as the business.
 const suspended=await suspendedBusiness(req,user.id);
 if(suspended){const thread=await db.from('dir_place_threads').select('customer_id').eq('id',body.data.threadId).maybeSingle();if(thread.data?.customer_id!==user.id)return suspended;}
 const r=await writeArea('contactos',()=>db.rpc('dir_place_message_reply',{p_actor:user.id,p_input:body.data}));
 // To the phone now, not on the next round of the schedule.
 if(!r.error)await alLlegar('buzon',async()=>{despuesDeResponder(drainPushOutbox({limit:10}),'dir-message:drain');avisarHilosDeNegocio(db,[(body.data as {threadId?:unknown}).threadId],user.id);});
 return r.error?dirDbError(r.error):dirOk(r.data);
}
