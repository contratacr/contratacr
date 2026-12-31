import 'server-only';
import {cookies} from 'next/headers';
import type {createAdminClient} from '@/lib/supabase/admin';
import {enforceRateLimitKey} from '@/lib/rate-limit';
import {writeArea} from '@/lib/data-d1';
import {getApiAdmin} from '@/lib/auth/admin';
import {PRO_WS_COOKIE} from '@/lib/pro/workspace-gate';
import {mayInBusiness,memberOfDatabase} from '@/lib/pro/core/role-today';
import {dirFail,dirOk} from '@/lib/directory/public-route';
import {photoDbError} from '@/lib/directory/place-photos-server';
import {derivedUuid,type PhotoVariant,type PhotoVariantSize} from '@/lib/directory/photo-pipeline';
import {keepPhoto,readyPhoto} from '@/lib/directory/photo-keep';
import {PLACE_PHOTO_DAILY_LIMIT,PLACE_PHOTO_PREFIX,cleanCaption,placePhotoUrl,type PhotoCategory} from '@/lib/directory/place-photos';

/**
 * The server half of a place photo upload, shared by /api/lugar/[slug]/fotos (the «Agregar fotos» panel) and the Instagram
 * import (/api/integrations/instagram/import), so both run exactly the same pipeline: idempotent ids derived from
 * (account, place, uploadId) → daily cap → photo-pipeline (magic bytes, 20 MiB, 24 MP, variants validated or made by the
 * server codec, metadata scan, sha256) → same-place sha256 dedupe → photo store → dir_place_photo_add.
 */
type Db=ReturnType<typeof createAdminClient>;

/** `unknown`: the business of somebody else did not say if they may (role-today.ts). p_actor/p_member: the person, or (owner, member) when a Pro team member with listing.publish works in the owner's company. */
export async function placePhotoActor(db:Db,userId:string,placeId:string):Promise<{actor:string;member:string|null;manager:boolean;unknown?:true}>{
 const own=await db.from('dir_place_managers').select('place_id').eq('place_id',placeId).eq('user_id',userId).eq('status','active').maybeSingle();
 if(own.data)return{actor:userId,member:null,manager:true};
 const owner=(await cookies()).get(PRO_WS_COOKIE)?.value;
 if(!owner||!/^[0-9a-f-]{36}$/i.test(owner)||owner===userId)return{actor:userId,member:null,manager:false};
 const managed=await db.from('dir_place_managers').select('place_id').eq('place_id',placeId).eq('user_id',owner).eq('status','active').maybeSingle();
 if(!managed.data)return{actor:userId,member:null,manager:false};
 const may=await mayInBusiness(db,userId,owner,'listing.publish','/api/lugar/[slug]/fotos');
 return may==='yes'?{actor:owner,member:await memberOfDatabase(userId,owner),manager:true}:{actor:userId,member:null,manager:false,...(may==='unknown'&&{unknown:true as const})};
}

export type PlacePhotoAddInput={
 db:Db;userId:string;actor:string;member:string|null;place:{id:string;slug:string};uploadId:string;
 /** The uploaded file (the 1600 variant when `clientVariants` is set). */
 upload:Uint8Array;clientVariants:Record<PhotoVariantSize,Uint8Array>|null;
 caption?:string;review:boolean;locale:'es'|'en';
 /** 547: what the photo shows (optional: review photos and the Instagram import may carry none). */
 category?:PhotoCategory;
};
/** Returns the route Response (same bodies and statuses as before the extraction) plus the photo id it worked on. */
export async function addPlacePhoto(i:PlacePhotoAddInput):Promise<{response:Response;mediaId:string;created:boolean}>{
 const {db,place,locale}=i;
 const mediaId=await derivedUuid('dir-place-photo',i.userId,place.id,i.uploadId);
 const actionId=await derivedUuid('dir-place-photo-add',i.userId,place.id,i.uploadId);
 const out=(response:Response,created=false)=>({response,mediaId,created});
 // Retry of a finished upload: answer from the row without re-encoding.
 const done=await db.from('dir_place_media').select('id,place_id,status').eq('id',mediaId).maybeSingle();
 if(done.error)return out(dirFail(503,'unavailable'));
 if(done.data)return out(done.data.place_id===place.id?dirOk({ok:true,replayed:true,photo:{id:mediaId,status:done.data.status==='active'?'approved':done.data.status}}):dirFail(409,'duplicate'));
 // Per person and day (Postgres-backed buckets of src/lib/rate-limit.ts); the SQL enforces the same cap under its lock.
 const limited=await enforceRateLimitKey(`dir-place-photo:${i.userId}`,PLACE_PHOTO_DAILY_LIMIT,86_400_000);if(limited)return out(limited);

 const ready=await readyPhoto(mediaId,i.upload,i.clientVariants,locale);if('refused' in ready)return out(ready.refused);
 const photo=ready.photo;
 // Dedupe before storing anything (the SQL unique index is the real guard).
 const same=await db.from('dir_place_media').select('id').eq('place_id',place.id).eq('sha256',photo.sha256).in('status',['pending','active']).limit(1);
 if(same.error)return out(dirFail(503,'unavailable'));if(same.data?.length)return out(dirFail(409,'duplicate'));

 const path=(v:PhotoVariant)=>v.path.replace(/^dir-listings\//,PLACE_PHOTO_PREFIX+'/');
 const kept=await keepPhoto(db,photo,path);if(!kept)return out(dirFail(503,'unavailable','No se pudo guardar la foto. Reintente.'));
 const caption=cleanCaption(i.caption);
 const input={actionId,mediaId,slug:place.slug,review:i.review,...(caption?{caption}:{}),sha256:photo.sha256,width:photo.width,height:photo.height,
  path1600:path(photo.variants[1600]),path800:path(photo.variants[800]),path320:path(photo.variants[320]),url:placePhotoUrl(mediaId),
  ...(kept.store==='r2'?{store:'r2'}:{}),...(i.category?{category:i.category}:{})};
 const r=await writeArea(['ficha','negocio'],()=>db.rpc('dir_place_photo_add',{p_actor:i.actor,p_member:i.member,p_input:input}));
 if(r.error){
  const row=await db.from('dir_place_media').select('id').eq('id',mediaId).maybeSingle();
  if(!row.error&&!row.data)await kept.undo();
  return out(photoDbError(r.error));
 }
 const data=r.data as {photo?:{status?:string}};
 // Owner 2026-12-31: what an administrator of the site uploads is published at once. Anybody else's stays pending.
 if(data.photo?.status==='pending'&&await publishStaffPhoto(db,i.userId,place.id,mediaId))data.photo.status='approved';
 return out(dirOk(data),true);
}

/** Only the server decides who is staff: getApiAdmin reads the role and the verified second step of this very session, so no
 *  field of the request and nothing an account can write about itself gets a photo past review. Same writes as an approval
 *  (dir_admin_photo_moderate, which refuses one's own photo). On any failure the photo simply stays pending. */
async function publishStaffPhoto(db:Db,userId:string,placeId:string,mediaId:string):Promise<boolean>{
 const admin=await getApiAdmin();if(!admin||admin.id!==userId)return false;
 const actionId=crypto.randomUUID(),now=new Date().toISOString();
 const r=await writeArea(['ficha','negocio','colas'],()=>db.from('dir_place_media').update({status:'active',moderated_by:userId,moderated_at:now,updated_at:now})
  .eq('id',mediaId).eq('uploader_id',userId).eq('status','pending').select('created_at'));
 if(r.error||!r.data?.length){if(r.error)console.error('[place-photos] staff publish',r.error.code);return false;}
 const trace=await db.from('dir_field_provenance').insert({place_id:placeId,field:'media',source_id:'community',source_ref:'photo:'+mediaId,observed_at:r.data[0]!.created_at,action_id:actionId});
 const log=await db.rpc('dir_mod_log',{p_actor:userId,p_action:actionId,p_kind:'photo',p_target:mediaId,p_place:placeId,p_decision:'approve',p_reason:null,p_before:{status:'pending'},p_after:{status:'approved',staffUpload:true}});
 if(trace.error||log.error)console.error('[place-photos] staff publish trace',trace.error?.code??log.error?.code);
 return true;
}
