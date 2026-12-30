import 'server-only';
import {createAdminClient} from '@/lib/supabase/admin';
import {avisar,idDeAviso} from '@/lib/notifications/avisar';

// Yelp parity Y26/Y40 (migration 580 types): notices of the directory owner tools, in the app and on
// the phone (the push outbox picks up every insert); no e-mail or SMS. Idempotent: the id derives from the event, so a replayed write never notifies twice. Never throws.
// Stored in Spanish; the list re-renders it in the reader's language (localized-notification.ts).
type Db=ReturnType<typeof createAdminClient>;

/** A new review of a claimed place: every active manager (not the author) hears it once per review, only the first time it is written. `nueva`:
 * it is known that they were not told, although it was corrected since. False: they could not be told. */
export async function notifyReviewReceived(db:Db,reviewId:string,nueva=false):Promise<boolean>{
 try{
  const rv=await db.from('dir_reviews').select('id,place_id,author_id,rating,revision,moderation_status').eq('id',reviewId).maybeSingle();
  if(rv.error)return false;if(!rv.data||(rv.data.revision!==1&&!nueva)||rv.data.moderation_status!=='published')return true;
  const place=await db.from('dir_places').select('slug,name,claim_status').eq('id',rv.data.place_id).maybeSingle();
  if(place.error)return false;if(!place.data||place.data.claim_status!=='claimed')return true;
  const managers=await db.from('dir_place_managers').select('user_id').eq('place_id',rv.data.place_id).eq('status','active');
  if(managers.error)return false;
  const {slug,name}=place.data as {slug:string;name:string};
  const rows=(managers.data??[]).filter(m=>m.user_id!==rv.data!.author_id).map(m=>({
   llave:`dir-review-received:${reviewId}`,user_id:m.user_id as string,type:'dir_review_received',
   title:'Nueva reseña de su negocio',message:`"${name}" recibió una reseña nueva.`,
   data:{link:`/dashboard/negocio/resenas?lugar=${encodeURIComponent(slug)}`,place_name:name,place_slug:slug,review_id:reviewId,rating:rv.data!.rating}}));
  return !(await avisar(db,rows)).error;
 }catch(e){console.error('[owner-notices] review received',e instanceof Error?e.message:'error');return false;}
}

/** The business replied (first time) to a review written with an account: the author hears it once. `nueva`: it is known that they were not told, although it was edited since. False: they could
 * not be told. */
export async function notifyReviewReplied(db:Db,reviewId:string,nueva=false):Promise<boolean>{
 try{
  const rv=await db.from('dir_reviews').select('id,place_id,author_id,owner_reply_revision').eq('id',reviewId).maybeSingle();
  if(rv.error)return false;if(!rv.data?.author_id||(nueva?!rv.data.owner_reply_revision:rv.data.owner_reply_revision!==1))return true;
  const place=await db.from('dir_places').select('slug,name').eq('id',rv.data.place_id).maybeSingle();
  if(place.error)return false;if(!place.data)return true;
  const {slug,name}=place.data as {slug:string;name:string};
  const llave=`dir-review-replied:${reviewId}`;
  return !(await avisar(db,{llave,id:await idDeAviso(llave),user_id:rv.data.author_id as string,type:'dir_review_replied',
   title:'El negocio respondió su reseña',message:`"${name}" respondió su reseña.`,
   data:{link:`/negocios/${encodeURIComponent(slug)}#resenas`,place_name:name,place_slug:slug,review_id:reviewId}})).error;
 }catch(e){console.error('[owner-notices] review replied',e instanceof Error?e.message:'error');return false;}
}

/** A new table reservation or waitlist entry (migration 582 type): every active manager hears it once. False: they could not be told. */
export async function notifyReservationReceived(db:Db,input:{slug:string;reservationId:string;waitlist:boolean;day?:string|null;time?:string|null;partySize?:number|null}):Promise<boolean>{
 try{
  const place=await db.from('dir_places').select('id,name').eq('slug',input.slug).maybeSingle();
  if(place.error)return false;if(!place.data)return true;
  const managers=await db.from('dir_place_managers').select('user_id').eq('place_id',place.data.id).eq('status','active');
  if(managers.error)return false;
  const name=place.data.name as string,when=[input.day,input.time].filter(Boolean).join(' ');
  const rows=(managers.data??[]).map(m=>({
   llave:`dir-reservation-received:${input.reservationId}`,user_id:m.user_id as string,type:'dir_reservation_received',
   title:input.waitlist?'Nueva persona en la lista de espera':'Nueva reserva de mesa',
   message:input.waitlist?`"${name}": ${input.partySize??''} personas en la lista de espera.`:`"${name}": reserva para ${input.partySize??''} personas${when?` el ${when}`:''}.`,
   data:{link:`/dashboard/negocio/reservas?lugar=${encodeURIComponent(input.slug)}`,place_name:name,place_slug:input.slug,reservation_id:input.reservationId,waitlist:input.waitlist,day:input.day??null,time:input.time??null,party_size:input.partySize??null}}));
  return !(await avisar(db,rows)).error;
 }catch(e){console.error('[owner-notices] reservation received',e instanceof Error?e.message:'error');return false;}
}
