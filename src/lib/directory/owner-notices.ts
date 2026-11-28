import 'server-only';
import {createAdminClient} from '@/lib/supabase/admin';

// Yelp parity Y26/Y40 (migration 580 types): in-app notices of the directory owner tools, IN-APP ONLY — every row
// carries data.push_suppressed=true, so the push outbox trigger marks it 'suppressed' and nothing is sent by push,
// e-mail or SMS. Idempotent: the id derives from the event, so a replayed write never notifies twice. Never throws.
// Stored in Spanish; the list re-renders it in the reader's language (localized-notification.ts).
type Db=ReturnType<typeof createAdminClient>;
async function derivedId(text:string){
 const h=new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(text))).slice(0,16);
 h[6]=(h[6]&0x0f)|0x50;h[8]=(h[8]&0x3f)|0x80;
 const x=Array.from(h,b=>b.toString(16).padStart(2,'0')).join('');
 return `${x.slice(0,8)}-${x.slice(8,12)}-${x.slice(12,16)}-${x.slice(16,20)}-${x.slice(20)}`;
}

/** A new review of a claimed place: every active manager (not the author) hears it once per review. */
export async function notifyReviewReceived(db:Db,reviewId:string){
 try{
  const rv=await db.from('dir_reviews').select('id,place_id,author_id,rating,revision,moderation_status').eq('id',reviewId).maybeSingle();
  if(rv.error||!rv.data||rv.data.revision!==1||rv.data.moderation_status!=='published')return;
  const place=await db.from('dir_places').select('slug,name,claim_status').eq('id',rv.data.place_id).maybeSingle();
  if(!place.data||place.data.claim_status!=='claimed')return;
  const managers=await db.from('dir_place_managers').select('user_id').eq('place_id',rv.data.place_id).eq('status','active');
  const {slug,name}=place.data as {slug:string;name:string};
  const rows=await Promise.all((managers.data??[]).filter(m=>m.user_id!==rv.data!.author_id).map(async m=>({
   id:await derivedId(`dir-review-received:${reviewId}:${m.user_id}`),user_id:m.user_id as string,type:'dir_review_received',
   title:'Nueva reseña de su negocio',message:`"${name}" recibió una reseña nueva.`,
   data:{link:`/dashboard/negocio/resenas?lugar=${encodeURIComponent(slug)}`,place_name:name,place_slug:slug,review_id:reviewId,rating:rv.data!.rating,push_suppressed:true}})));
  if(rows.length)await db.from('notifications').upsert(rows,{onConflict:'id',ignoreDuplicates:true});
 }catch(e){console.error('[owner-notices] review received',e instanceof Error?e.message:'error');}
}

/** The business replied (first time) to a review written with an account: the author hears it once. */
export async function notifyReviewReplied(db:Db,reviewId:string){
 try{
  const rv=await db.from('dir_reviews').select('id,place_id,author_id,owner_reply_revision').eq('id',reviewId).maybeSingle();
  if(rv.error||!rv.data?.author_id||rv.data.owner_reply_revision!==1)return;
  const place=await db.from('dir_places').select('slug,name').eq('id',rv.data.place_id).maybeSingle();
  if(!place.data)return;
  const {slug,name}=place.data as {slug:string;name:string};
  await db.from('notifications').upsert({id:await derivedId(`dir-review-replied:${reviewId}`),user_id:rv.data.author_id as string,type:'dir_review_replied',
   title:'El negocio respondió su reseña',message:`"${name}" respondió su reseña.`,
   data:{link:`/negocios/${encodeURIComponent(slug)}#resenas`,place_name:name,place_slug:slug,review_id:reviewId,push_suppressed:true}},{onConflict:'id',ignoreDuplicates:true});
 }catch(e){console.error('[owner-notices] review replied',e instanceof Error?e.message:'error');}
}

/** A new table reservation or waitlist entry (migration 582 type): every active manager hears it once, in the app only. */
export async function notifyReservationReceived(db:Db,input:{slug:string;reservationId:string;waitlist:boolean;day?:string|null;time?:string|null;partySize?:number|null}){
 try{
  const place=await db.from('dir_places').select('id,name').eq('slug',input.slug).maybeSingle();
  if(!place.data)return;
  const managers=await db.from('dir_place_managers').select('user_id').eq('place_id',place.data.id).eq('status','active');
  const name=place.data.name as string,when=[input.day,input.time].filter(Boolean).join(' ');
  const rows=await Promise.all((managers.data??[]).map(async m=>({
   id:await derivedId(`dir-reservation-received:${input.reservationId}:${m.user_id}`),user_id:m.user_id as string,type:'dir_reservation_received',
   title:input.waitlist?'Nueva persona en la lista de espera':'Nueva reserva de mesa',
   message:input.waitlist?`"${name}": ${input.partySize??''} personas en la lista de espera.`:`"${name}": reserva para ${input.partySize??''} personas${when?` el ${when}`:''}.`,
   data:{link:'/dashboard/negocio/reservas',place_name:name,place_slug:input.slug,reservation_id:input.reservationId,waitlist:input.waitlist,day:input.day??null,time:input.time??null,party_size:input.partySize??null,push_suppressed:true}})));
  if(rows.length)await db.from('notifications').upsert(rows,{onConflict:'id',ignoreDuplicates:true});
 }catch(e){console.error('[owner-notices] reservation received',e instanceof Error?e.message:'error');}
}
