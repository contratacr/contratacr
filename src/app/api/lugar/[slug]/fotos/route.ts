import {createAdminClient} from '@/lib/supabase/admin';
import {createClient} from '@/lib/supabase/server';
import {knownPerson} from '@/lib/supabase/get-user';
import {ProBodyError,proBoundedForm,proBoundedJson,proSameOrigin} from '@/lib/pro/route-common';
import {placeSlugSchema} from '@/lib/directory/schemas';
import {dirEnabledOnly,dirFail,dirOk} from '@/lib/directory/public-route';
import {photoDbError} from '@/lib/directory/place-photos-server';
import {PHOTO_MAX_BYTES,photoRejectText} from '@/lib/directory/photo-pipeline';
import {clientVariantsOf} from '@/lib/directory/client-variants';
import {placePhotoStoreOf} from '@/lib/directory/place-photo-store';
import {PLACE_COVER_SORT,PLACE_PHOTO_BUCKET,placePhotoCoverSchema,placePhotoFieldsSchema,placePhotoRemoveSchema} from '@/lib/directory/place-photos';
import {derivedUuid} from '@/lib/directory/photo-pipeline';
import {enforceRateLimitKey} from '@/lib/rate-limit';
import {addPlacePhoto,placePhotoActor} from '@/lib/directory/place-photo-add';
import {writeArea} from '@/lib/data-d1';
import {refuseClosed} from '@/lib/session/closed';
import {suspendedBusiness} from '@/lib/directory/suspended-business';

// LOCAL (launch round 2026-11-18): photos of a directory place.
//  POST multipart {file, uploadId, caption?, review?=1, category? (547: menu|food|interior|exterior|other)} → photo-pipeline (magic bytes JPEG/PNG/WebP — HEIC arrives as JPEG
//       from the browser —, 20 MiB, 24 MP, re-encode 1600/800/320 WebP without EXIF/GPS, sha256) → photo store (Worker:
//       R2 binding PLACE_PHOTOS; elsewhere the private bucket dir-place-photos — place-photo-store.ts) at
//       dir-places/<photo id>/<size>.webp → dir_place_photo_add (records the store). Manager of the claimed place (or a
//       Pro team member whose role allows listing.publish): published at once; anyone else signed in: pending moderation.
//       Idempotent by uploadId (photo id and actionId derived from account + place + uploadId). 20 photos per person a day.
//  POST JSON {action:'remove', actionId, mediaId} → dir_place_photo_remove (uploader, or manager for owner photos), then the
//       three objects are deleted from the store the photo lives in (removal is final; a staff «hide» keeps them).
//  2026-12-10, managers of the claimed place only:
//  POST multipart {file, v800, v320, uploadId, purpose:'logo'} → the same pipeline, then the row becomes kind='logo'
//       (sort 0, wins over an imported logo, sort 100) and the previous owner logo is removed. Remove = action 'remove'.
//  POST JSON {action:'cover', mediaId} → that owner photo gets sort -1 (cover of the page and first on the cards).
// Local runs use the loopback Supabase Storage only (sandbox); nothing is sent to production.
// v800/v320: the browser-made smaller variants (storage plan 2026-11-26); `file` is then the 1600 variant.
// The pipeline itself (2026-11-27) lives in src/lib/directory/place-photo-add.ts, shared with the Instagram import.
const FIELDS=['file','v800','v320','uploadId','caption','review','category','purpose'] as const;
type Db=ReturnType<typeof createAdminClient>;
/** Best effort: the row is already final (removed, never served again); a failed delete only leaves an orphan. */
async function deleteRemovedObjects(db:Db,mediaId:string){
 const gone=await db.from('dir_place_media').select('status,photo_store,path_1600,path_800,path_320').eq('id',mediaId).maybeSingle();
 if(gone.error||gone.data?.status!=='removed')return;
 const paths=[gone.data.path_1600,gone.data.path_800,gone.data.path_320].filter((p):p is string=>typeof p==='string');
 try{const store=await placePhotoStoreOf(db.storage.from(PLACE_PHOTO_BUCKET),gone.data.photo_store);if(!store)throw Error('no R2 binding');await store.remove(paths);}
 catch{console.error('[place-photos] objects left after removal',mediaId);}
}
export async function POST(req:Request,{params}:{params:Promise<{slug:string}>}){
 const off=dirEnabledOnly();if(off)return off;
 if(!proSameOrigin(req))return dirFail(403,'origin','Origen no autorizado.');
 const {slug}=await params;if(!placeSlugSchema.safeParse(slug).success)return dirFail(404,'not_found');
 const locale=req.headers.get('accept-language')?.toLowerCase().startsWith('en')?'en':'es';
 const user=await knownPerson(await createClient());if(!user)return dirFail(401,'login');
 const closed=await refuseClosed(user,req);if(closed)return closed;
 const db=createAdminClient();
 const place=await db.from('dir_places').select('id,claim_status').eq('slug',slug).maybeSingle();
 if(place.error)return dirFail(503,'unavailable');if(!place.data)return dirFail(404,'not_found');
 const placeId=place.data.id as string;
 const {actor,member,manager,unknown}=await placePhotoActor(db,user.id,placeId);
 // It is not kept as the photo of a visitor: it may be of the business.
 if(unknown)return dirFail(503,'unavailable');
 const manages=manager&&place.data.claim_status==='claimed';
 // As the business, a suspended professional publishes nothing; they may still remove a photo.
 const suspendedAsBusiness=async()=>manages?suspendedBusiness(req,user.id,actor):null;

 if(req.headers.get('content-type')?.toLowerCase().startsWith('application/json')){
  let raw:unknown;try{raw=await proBoundedJson(req,1024);}catch{return dirFail(400,'invalid');}
  const cover=placePhotoCoverSchema.safeParse(raw);
  if(cover.success){
   if(!manages)return dirFail(403,'forbidden');
   const suspended=await suspendedAsBusiness();if(suspended)return suspended;
   const limited=await enforceRateLimitKey(`dir-place-cover:${user.id}`,30,60_000);if(limited)return limited;
   const row=await db.from('dir_place_media').select('id,category').eq('id',cover.data.mediaId).eq('place_id',placeId).eq('kind','photo').eq('origin','owner').eq('status','active').maybeSingle();
   if(row.error)return dirFail(503,'unavailable');
   // Menu photos always go last on the page and the cards, so they cannot be the cover.
   if(!row.data||row.data.category==='menu')return dirFail(404,'not_found');
   const set=await writeArea('ficha',async()=>{
    const reset=await db.from('dir_place_media').update({sort:0}).eq('place_id',placeId).eq('kind','photo').eq('origin','owner').lt('sort',0);
    return reset.error?reset:db.from('dir_place_media').update({sort:PLACE_COVER_SORT,updated_at:new Date().toISOString()}).eq('id',cover.data.mediaId).eq('place_id',placeId);
   });
   return set.error?dirFail(503,'unavailable'):dirOk({ok:true});
  }
  const body=placePhotoRemoveSchema.safeParse(raw);if(!body.success)return dirFail(400,'invalid');
  const r=await writeArea('ficha',()=>db.rpc('dir_place_photo_remove',{p_actor:actor,p_member:member,p_input:{actionId:body.data.actionId,mediaId:body.data.mediaId}}));
  if(r.error)return photoDbError(r.error);
  await deleteRemovedObjects(db,body.data.mediaId);
  return dirOk(r.data);
 }

 const suspended=await suspendedAsBusiness();if(suspended)return suspended;
 let form:FormData;
 try{form=await proBoundedForm(req,{maxBytes:PHOTO_MAX_BYTES+4*1024*1024+65_536,maxFiles:3,fields:FIELDS,maxFileBytes:PHOTO_MAX_BYTES});}
 catch(e){const status=e instanceof ProBodyError?e.status:400;return dirFail(status,status===413?'too_large':'invalid',status===413?photoRejectText('too_large',locale):'Revise la foto.');}
 const file=form.get('file'),fields=placePhotoFieldsSchema.safeParse(Object.fromEntries([...form.entries()].filter(([k])=>k!=='file'&&k!=='v800'&&k!=='v320')));
 if(!(file instanceof Blob)||!fields.success)return dirFail(400,'invalid','Revise la foto.');
 const logo=fields.data.purpose==='logo';
 // A logo is only the business's own: never queued as a customer's pending photo.
 if(logo&&!manages)return dirFail(403,'forbidden');
 const upload=new Uint8Array(await file.arrayBuffer()),clientVariants=await clientVariantsOf(form,upload);
 const added=await addPlacePhoto({db,userId:user.id,actor,member,place:{id:placeId,slug},uploadId:fields.data.uploadId,upload,clientVariants,
  caption:logo?undefined:fields.data.caption,review:!logo&&fields.data.review==='1',category:logo?undefined:fields.data.category,locale});
 if(!logo||!added.response.ok)return added.response;
 // dir_place_photo_add stores a photo; the row becomes the logo here (also on a retry of the same upload).
 return writeArea('ficha',async()=>{
  const flip=await db.from('dir_place_media').update({kind:'logo',sort:0,updated_at:new Date().toISOString()})
   .eq('id',added.mediaId).eq('place_id',placeId).eq('origin','owner').eq('status','active').select('id');
  if(flip.error)return dirFail(503,'unavailable');
  if(!flip.data?.length)return added.response;
  // One owner logo at a time: the page and the cards order ties differently.
  const old=await db.from('dir_place_media').select('id').eq('place_id',placeId).eq('kind','logo').eq('origin','owner').eq('status','active').neq('id',added.mediaId).limit(10);
  if(old.error)return dirFail(503,'unavailable');
  for(const o of old.data??[]){
   const id=o.id as string;
   const r=await db.rpc('dir_place_photo_remove',{p_actor:actor,p_member:member,p_input:{actionId:await derivedUuid('dir-place-logo-replace',id,added.mediaId),mediaId:id}});
   if(r.error)return photoDbError(r.error);
   await deleteRemovedObjects(db,id);
  }
  return added.response;
 });
}
