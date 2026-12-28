import 'server-only';
import type {createAdminClient} from '@/lib/supabase/admin';
import {dirFail} from '@/lib/directory/public-route';
import {PHOTO_VARIANTS,createClientVariantsCodec,photoRejectText,processListingPhoto,sha256Hex,type PhotoVariant,type PhotoVariantSize} from '@/lib/directory/photo-pipeline';
import {NoServerCodecError,pickPhotoCodec} from '@/lib/directory/photo-codec-cf-images';
import {uploadPlacePhotoStore} from '@/lib/directory/place-photo-store';
import {PLACE_PHOTO_BUCKET} from '@/lib/directory/place-photos';

// What the photos of a business and those of a review share: the image that is accepted, and where its three sizes are kept.
type Db=ReturnType<typeof createAdminClient>;
export type ReadyPhoto=Extract<Awaited<ReturnType<typeof processListingPhoto>>,{ok:true}>['photo'];

/** The photo through photo-pipeline.ts, or the answer that refuses it. */
export async function readyPhoto(photoId:string,upload:Uint8Array,clientVariants:Record<PhotoVariantSize,Uint8Array>|null,locale:'es'|'en'):Promise<{photo:ReadyPhoto}|{refused:Response}>{
 // Client variants → validated as-is (no server transformation); otherwise a server codec (sharp locally; in the
 // Worker none is bound since 2026-11-26 → clear 'browser_prep' refusal).
 let codec;
 if(clientVariants)codec=createClientVariantsCodec(clientVariants);
 else{try{codec=await pickPhotoCodec();}catch(e){return{refused:e instanceof NoServerCodecError?dirFail(422,'photo_browser_prep',photoRejectText('browser_prep',locale)):dirFail(503,'unavailable','El procesamiento de fotos no está disponible.')};}}
 const processed=await processListingPhoto(clientVariants?.[1600]??upload,{photoId,codec});
 if(!processed.ok)return{refused:dirFail(processed.reason==='too_large'?413:processed.reason==='codec'||processed.reason==='metadata'?422:400,'photo_'+processed.reason,photoRejectText(processed.reason,locale))};
 return{photo:processed.photo};
}

/** Keeps the three sizes at `path`. `undo` deletes what this call created. null: it could not, and nothing is left. */
export async function keepPhoto(db:Db,photo:ReadyPhoto,path:(v:PhotoVariant)=>string):Promise<{store:'supabase'|'r2';undo:()=>Promise<void>}|null>{
 const store=await uploadPlacePhotoStore(db.storage.from(PLACE_PHOTO_BUCKET)),created:string[]=[];
 const undo=async()=>{if(created.length){try{await store.remove(created);}catch{console.error('[place-photos] orphan objects',store.name,created);}}};
 for(const size of PHOTO_VARIANTS){
  const v=photo.variants[size],key=path(v);
  let put:'created'|'exists'|'failed';try{put=await store.put(key,v.bytes,v.contentType);}catch{put='failed';}
  if(put==='exists'){
   // A retry after a crash between storing and recording: keep the object only if it is the same image.
   let stored=null;try{stored=await store.get(key);}catch{}
   if(!stored||await sha256Hex(stored.bytes)!==await sha256Hex(v.bytes))put='failed';
  }else if(put==='created')created.push(key);
  if(put==='failed'){await undo();return null;}
 }
 return{store:store.name,undo};
}
