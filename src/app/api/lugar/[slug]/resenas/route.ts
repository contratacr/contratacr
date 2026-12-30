import {openAccount} from '@/lib/session/closed';
import {z} from 'zod';
import {getTranslations} from 'next-intl/server';
import {createAdminClient} from '@/lib/supabase/admin';
import {createClient} from '@/lib/supabase/server';
import {knownPerson} from '@/lib/supabase/get-user';
import { readingPerson } from '@/lib/session/gateway';
import {enforceRateLimit} from '@/lib/rate-limit';
import {proBoundedJson,proSameOrigin} from '@/lib/pro/route-common';
import {guestReviewDbInputSchema,reviewCursorSchema,reviewSubmitSchema} from '@/lib/directory/review-schemas';
import {renewDirectoryPage} from '@/lib/directory/d1';
import {sealedFirst} from '@/lib/contact/parts';
import {readReviews} from '@/lib/directory/d1/reviews';
import {areaWasFirst,areaWrite,settleArea,writeArea} from '@/lib/data-d1';
import {noPuedeVotar} from '@/lib/directory/review-votes-write';
import {restriccion} from '@/lib/moderation/restriccion';
import {notifyReviewReceived} from '@/lib/directory/owner-notices';
import {placeSlugSchema} from '@/lib/directory/schemas';
import {reviewsOn} from '@/lib/directory/place-verticals';
import {dirContactId,dirDbError,dirDeviceId,dirEnabledOnly,dirFail,dirOk,dirPepper,hmacHex} from '@/lib/directory/public-route';
import {reviewSortSchema} from '@/lib/directory/review-votes';

// LOCAL PRO ONLY (multivertical F5, development only): reviews of a place.
//  GET  ?cursor=<base64url {at,id}> → dir_place_reviews_public (published reviews only).
//  GET  ?orden=recientes|mejor|peor|utiles[&cursor=<base64url {offset}>] (Yelp parity Y12/Y13, migration 604) →
//       dir_place_reviews_sorted: same items + «Útil» count, votedByMe and mine for the signed-in person. Without
//       ?orden the answer is exactly the one above.
//  POST {actionId, rating, comment, authorName?} → dir_review_submit. Signed in: name = profile name (snapshot);
//       one review per person and place (a second POST edits it, CAS by revision). Without an account: only after
//       contacting the place from this device (contact cookie + visitorHash), otherwise reason review_contact_required.
const postSchema=z.object({actionId:z.string().uuid(),rating:z.number(),comment:z.string().max(2000),authorName:z.string().max(200).optional()}).strict();
export async function GET(req:Request,{params}:{params:Promise<{slug:string}>}){
 const off=dirEnabledOnly();if(off)return off;
 const {slug}=await params;if(!placeSlugSchema.safeParse(slug).success)return dirFail(404,'not_found');
 const query=new URL(req.url).searchParams,orden=query.get('orden');
 // What this device wrote without an account and is not published yet (docs/infra/resenas-sin-cuenta-primero-d1.md): only for whoever has its cookie.
 if(query.has('propia')){
  const device=sealedFirst('guests')?await dirDeviceId(false):null,pepper=device&&dirPepper('DIR_VISITOR_PEPPER');
  return dirOk({propia:pepper?await (await import('@/lib/directory/resena-sin-cuenta')).guestReviewShown({slug,pepper,hash:await hmacHex(pepper,'device:'+device)}):null});
 }
 if(orden!==null){
  const sort=reviewSortSchema.safeParse(orden);if(!sort.success)return dirFail(400,'invalid');
  const rawOffset=query.get('cursor');let offset:unknown=null;
  if(rawOffset){try{offset=z.object({offset:z.number().int().min(0).max(10000)}).strict().parse(JSON.parse(atob(rawOffset.replace(/-/g,'+').replace(/_/g,'/'))));}catch{return dirFail(400,'invalid');}}
  const user=await readingPerson(await createClient());
  const sorted=await readReviews(createAdminClient()).rpc('dir_place_reviews_sorted',{p_slug:slug,p_sort:sort.data,p_after:offset,p_actor:user?.id??null});
  if(sorted.error)return dirDbError(sorted.error);
  if(!sorted.data)return dirFail(404,'not_found');
  return dirOk(sorted.data);
 }
 const raw=query.get('cursor');let after:unknown=null;
 if(raw){try{after=reviewCursorSchema.parse(JSON.parse(atob(raw.replace(/-/g,'+').replace(/_/g,'/'))));}catch{return dirFail(400,'invalid');}}
 const result=await readReviews(createAdminClient()).rpc('dir_place_reviews_public',{p_slug:slug,p_after:after});
 if(result.error)return dirDbError(result.error);
 if(!result.data)return dirFail(404,'not_found');
 return dirOk(result.data);
}
export async function POST(req:Request,{params}:{params:Promise<{slug:string}>}){
 const off=dirEnabledOnly();if(off)return off;
 if(!proSameOrigin(req))return dirFail(403,'origin','Origen no autorizado.');
 const limited=await enforceRateLimit(req,'dir-review',10,60_000);if(limited)return limited;
 const {slug}=await params;if(!placeSlugSchema.safeParse(slug).success)return dirFail(404,'not_found');
 const locale=req.headers.get('accept-language')?.toLowerCase().startsWith('en')?'en':'es';
 let raw:unknown;try{raw=await proBoundedJson(req,4096);}catch{return dirFail(400,'invalid');}
 const body=postSchema.safeParse(raw);if(!body.success)return dirFail(400,'invalid');
 const db=createAdminClient();
 // Owner 2026-11-26: public offices, malls, schools and terminals take no reviews (the page shows no form either).
 const target=await db.from('dir_places').select('id,name,vertical_id,attributes').eq('slug',slug).maybeSingle();
 if(target.error&&!sealedFirst('guests'))return dirDbError(target.error);
 if(target.data&&!reviewsOn(target.data.vertical_id as string,(target.data.attributes as Record<string,unknown>|null)?.kind))return dirFail(403,'reviews_off','Este lugar no recibe reseñas.');
 const client=await createClient(),user=await knownPerson(client);
 // Without an account, the copy may say what the place is.
 if(target.error&&user)return dirDbError(target.error);
 if(user){
  const inD1=areaWrite('votos'),account=inD1?null:await openAccount<{full_name:string|null}>(user,req,'full_name');
  const refused=account?account.refused:await noPuedeVotar(client,user,req);if(refused)return refused;
  // The database refuses it by itself (906): it is asked before only where D1 saves first.
  const [stopped,profile]=await Promise.all([inD1?restriccion(db,user.id):null,account?account.profile():db.from('profiles').select('full_name').eq('id',user.id).maybeSingle()]);
  if(stopped)return dirFail(stopped.status,stopped.status===403?'review_restricted':'unavailable',stopped[locale]);
  const parsed=reviewSubmitSchema(locale).safeParse({actionId:body.data.actionId,reviewId:crypto.randomUUID(),slug,revision:0,
   rating:body.data.rating,comment:body.data.comment,authorName:(profile.data?.full_name as string|null)?.trim()||(await getTranslations({locale,namespace:'directoryRoutes'}))('reviewAuthorFallback')});
  if(!parsed.success)return Response.json({error:parsed.error.issues[0]?.message??'Revise la reseña.',reason:'invalid'},{status:400,headers:{'Cache-Control':'no-store, private'}});
  // D1 first when it is on and clearly allowed (docs/infra/votos-d1.md, section 6).
  const {actionId,rating,comment,authorName}=parsed.data,first=areaWrite('votos')&&target.data&&!profile.error?await (await import('@/lib/reviews/resena-primero')).resenarLugarPrimero(db,{actionId,placeId:target.data.id as string,placeName:target.data.name as string|null,slug,userId:user.id,rating,comment,authorName:authorName!}):null;
  if(first)return first.error?dirDbError(first.error):dirOk(first.data);
  // What this person had left in D1 is in the database before its review is read.
  if(areaWasFirst('votos')&&(!await settleArea('votos',[user.id])||(target.data&&!await (await import('@/lib/reviews/resena-primero')).terminarNota(db,'place',user.id,target.data.id as string))))return dirDbError({});
  const mine=await db.rpc('dir_review_mine',{p_actor:user.id,p_slug:slug});
  if(mine.error)return dirDbError(mine.error);
  const own=mine.data as {reviewId:string;revision:number}|null;
  const result=await writeArea('resenas',()=>db.rpc('dir_review_submit',{p_actor:user.id,p_input:{...parsed.data,reviewId:own?.reviewId??parsed.data.reviewId,revision:own?.revision??0}}));
  if(result.error)return dirDbError(result.error);
  await renewDirectoryPage(slug);
  await notifyReviewReceived(db,(result.data as {reviewId:string}).reviewId);
  return dirOk(result.data);
 }
 const contactId=await dirContactId(slug),device=await dirDeviceId(false),pepper=dirPepper('DIR_VISITOR_PEPPER');
 if(!contactId||!device)return dirFail(403,'review_contact_required','Para reseñar sin cuenta, contacte primero al negocio desde ContrataCR.');
 if(!pepper)return dirFail(503,'unavailable');
 const text=reviewSubmitSchema(locale).pick({comment:true,rating:true}).safeParse({comment:body.data.comment,rating:body.data.rating});
 if(!text.success)return Response.json({error:text.error.issues[0]?.message??'Revise la reseña.',reason:'invalid'},{status:400,headers:{'Cache-Control':'no-store, private'}});
 const hash=await hmacHex(pepper,'device:'+device),first=sealedFirst('guests')?await import('@/lib/directory/resena-sin-cuenta'):null;
 const guest=guestReviewDbInputSchema.safeParse({actionId:body.data.actionId,reviewId:first?await first.reviewIdOf({slug,hash,pepper}):crypto.randomUUID(),slug,revision:0,rating:text.data.rating,comment:text.data.comment,
  authorName:body.data.authorName??'',contactId,visitorHash:hash});
 if(!guest.success)return dirFail(400,guest.error.issues[0]?.path[0]==='authorName'?'name_required':'invalid');
 const usual=()=>writeArea('resenas',()=>db.rpc('dir_review_submit',{p_actor:null,p_input:guest.data}));
 const result:{data?:unknown;error:{code?:string;hint?:string}|null;waits?:true}=first?await first.guestReviewFirst({slug,hash,pepper},guest.data,usual):await usual();
 if(result.error)return dirDbError(result.error);
 // Its page is renewed and the business is told when it arrives.
 if(result.waits)return dirOk(result.data);
 await renewDirectoryPage(slug);
 await notifyReviewReceived(db,(result.data as {reviewId:string}).reviewId);
 return dirOk(result.data);
}
