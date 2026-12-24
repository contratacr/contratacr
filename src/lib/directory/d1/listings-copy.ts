import 'server-only';
import {queryArea} from '@/lib/data-d1';
import {value} from '@/lib/data-d1/read';
import type {ListingPhotoFiles,ListingVertical} from './listings';
import {slugOf,uuid} from './private-copy';

// Vehicles and properties from their copy in Cloudflare D1 (docs/infra/anuncios-d1.md). Off unless LISTINGS_D1_SYNC and LISTINGS_D1_READ are 1. The
// copy only holds listings that were public when they were copied; a listing also ends by the clock, so every query looks at `expires_at`.
const CODE=/^[2-9a-hjkmnp-z]{6}$/,now=()=>value('id',new Date().toISOString(),'expires_at');
const ask=async(what:string,sql:string,args:readonly unknown[])=>(await queryArea('anuncios',what,[{sql,args}]))?.[0]??null;

/** dir_listing_public. Null: not there. */
export async function listingPage(code:unknown):Promise<Record<string,unknown>|null>{
 if(typeof code!=='string'||!CODE.test(code))return null;
 const at=now(),r=(await ask('a listing','select page,financing_until from dir_listing_pages where code=?1 and expires_at>?2',[code,at]))?.[0];if(!r)return null;
 const page=JSON.parse(r.page as string) as Record<string,unknown>;
 // The declaration of the dealer is too old to be shown.
 return r.financing_until!==null&&(r.financing_until as string)<=at?{...page,financing:null}:page;
}
export async function listingsOfPlace(vertical:ListingVertical,slug:string,limit:number){
 const rows=await ask('listings of a place','select page,count(*) over() n from dir_listing_pages where place_slug=?1 and vertical=?2 and expires_at>?3 order by published_at desc,code limit ?4',[slugOf(slug),vertical,now(),limit]);
 // Without what only the page of one listing has.
 return rows&&{data:rows.map(r=>Object.fromEntries(Object.entries(JSON.parse(r.page as string) as Record<string,unknown>).filter(([k])=>!['vertical','photos','financing'].includes(k)))),count:Number(rows[0]?.n??0),error:null};
}
export const vehicleMakes=()=>ask('makes',"select distinct make_slug slug,make_name name from dir_listing_pages where vertical='vehiculos' and make_slug is not null and expires_at>?1",[now()]) as Promise<{slug:string;name:string}[]|null>;
export const photoFiles=async(id:string)=>((await ask('a photo','select f.path_1600,f.path_800,f.path_320 from dir_listing_photo_files f join dir_listing_pages p on p.id=f.listing_id where f.id=?1 and p.expires_at>?2',[uuid(id),now()]))?.[0]??null) as ListingPhotoFiles|null;
