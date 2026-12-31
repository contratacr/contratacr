import { fileBucket } from '@/lib/files';
import {z} from 'zod';
import {DIRECTORY_LISTINGS_ENABLED,DIR_ENABLED} from '@/lib/directory/feature-flags';
import {createAdminClient} from '@/lib/supabase/admin';
import {createClient} from '@/lib/supabase/server';
import {knownPerson} from '@/lib/supabase/get-user';
import {listingPhotoFromCopy,type ListingPhotoFiles} from '@/lib/directory/d1/listings';
import {sealedFirst} from '@/lib/contact/parts';
import {PHOTO_BUCKET} from '@/lib/directory/photo-pipeline';

// Multivertical V3/V4 (2026-11-28): one photo of a vehicle/property listing from the private bucket dir-listing-photos.
//  GET ?s=320|800|1600 (default 800) → the stored variant, only while the photo is active and its listing is public
//      (published or reserved, not expired, moderation clear/approved, the same rule as dir_listing_public). The seller
//      also sees the photos of their own drafts (never cached). Short public cache: a listing that is sold, suspended or
//      archived must stop serving its photos soon. Behind DIR_ENABLED and DIRECTORY_LISTINGS_ENABLED like the pages.
const idSchema=z.string().uuid();
const none=(status:number)=>new Response(null,{status,headers:{'Cache-Control':'no-store'}});
export async function GET(req:Request,{params}:{params:Promise<{id:string}>}){
 if(!DIR_ENABLED||!DIRECTORY_LISTINGS_ENABLED)return none(404);
 const {id}=await params;if(!idSchema.safeParse(id).success)return none(404);
 const s=new URL(req.url).searchParams.get('s'),size=s==='320'||s==='1600'?s:'800';
 const db=createAdminClient(),copied=await listingPhotoFromCopy(id);if(copied)return send(db,copied,size,false);
 const media=await db.from('dir_listing_media').select('listing_id,status,path_1600,path_800,path_320').eq('id',id).maybeSingle();
 if(!media.data&&sealedFirst('listings')){
  // One that waits in the encrypted base: only whoever added it sees it (docs/infra/anuncios-primero-d1.md).
  const user=await knownPerson(await createClient()),own=user&&await (await import('@/lib/directory/anuncio-primero')).waitingPhoto(user.id,id);if(own)return send(db,own,size,true);
 }
 if(media.error)return none(503);if(!media.data||media.data.status!=='active')return none(404);
 const listing=await db.from('dir_listings').select('status,moderation_status,expires_at,seller_profile_id').eq('id',media.data.listing_id).maybeSingle();
 if(listing.error)return none(503);if(!listing.data)return none(404);
 const l=listing.data,isPublic=['published','reserved'].includes(l.status)&&['clear','approved'].includes(l.moderation_status)
  &&(!l.expires_at||new Date(l.expires_at).getTime()>Date.now());
 let owner=false;
 if(!isPublic){const user=await knownPerson(await createClient());owner=!!user&&user.id===l.seller_profile_id;if(!owner)return none(404);}
 return send(db,media.data as ListingPhotoFiles,size,owner);
}
async function send(db:ReturnType<typeof createAdminClient>,files:ListingPhotoFiles,size:'320'|'800'|'1600',owner:boolean){
 const path=files[`path_${size}`];
 const file=await fileBucket(db, PHOTO_BUCKET).download(path);
 if(file.error||!file.data)return none(404);
 return new Response(await file.data.arrayBuffer(),{headers:{'Content-Type':path.endsWith('.jpg')?'image/jpeg':path.endsWith('.avif')?'image/avif':'image/webp',
  'X-Content-Type-Options':'nosniff','Content-Security-Policy':"default-src 'none'",
  'Cache-Control':owner?'no-store, private':'public, max-age=300, stale-while-revalidate=3600'}});
}
