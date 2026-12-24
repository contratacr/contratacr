import {logoUrl} from '@/lib/files/logos';
import 'server-only';
import {createAdminClient} from '@/lib/supabase/admin';

/**
 * Result-card extras (2026-11-19, Yelp result-card model): up to 12 approved, non-seed photos (same order as the place gallery; `photo` = the first) and a one-line snippet of the newest published review, for the places of ONE results page
 * (≤ ~25 slugs). Three bounded reads with the service client; only public data (approved photos, published reviews)
 * leaves this function. Any error → no extras (the card falls back to the section tile and no snippet).
 */
import type {PlaceHour} from './open-status';
import type {StreetView} from './street-view';
import {placeStreetViews,STREET_VIEW_ENABLED} from './street-view-server';
import {readDirectoryCopy} from './d1';
/** `hours`: dir_place_hours rows for the Maps-like status line; `reservation`/`whatsapp`: what the owner turned on. */
export type CardExtra={photo:string|null;photos:string[];snippet:string|null;/** The business's logo (never counted as a photo). */logo?:string|null;hours?:PlaceHour[];reservation?:boolean;whatsapp?:string|null;
 /** Website, only for the sections whose card shows «Sitio web» (lodging and education, owner 2026-11-26). */website?:string|null;
 /** «Vista de la calle» (Mapillary, CC BY-SA 4.0), only when the place has NO photo of its own (2026-11-27). */streetView?:StreetView|null};
/** Result cards swipe through every photo past 3 (owner 2026-12-09); capped for the payload. */
const MAX_PHOTOS=12;
/** Stored files that are a drawing of «404» and not a photo (they load well, so the browser cannot tell). Until they are removed. */
const NOT_A_PHOTO=['5c16e231-6d75-88f8-8ad1-c4717c493676'];
const CARD_WEBSITE=new Set(['lodging','education']);
/** `gone`: filled with the slugs that are no longer published (only when that read worked). */
export async function placeCardExtras(slugs:string[],gone?:Set<string>):Promise<Record<string,CardExtra>>{
 const out:Record<string,CardExtra>={};
 const asked=[...new Set(slugs)].slice(0,40);if(!asked.length)return out;
 // The D1 copy first (docs/infra/directorio-d1.md; off by default); whatever it does not have is read below.
 const copy=STREET_VIEW_ENABLED?null:(await readDirectoryCopy('card_extras',{slugs:asked}))?.data as Record<string,CardExtra|null>|undefined;
 const list=copy?asked.filter(s=>!Object.hasOwn(copy,s)):asked;
 if(copy)for(const s of asked){const c=copy[s];if(c)out[s]=c.logo?{...c,logo:logoUrl(c.logo)}:c;}
 if(!list.length)return out;
 try{
  const db=createAdminClient();
  const places=await db.from('dir_places').select('id,slug,vertical_id,website').in('slug',list).in('status',['published','closed_permanently']);
  if(places.error)return out;
  if(gone){const found=new Set(places.data?.map(p=>p.slug as string));for(const s of list)if(!found.has(s))gone.add(s);}
  if(!places.data?.length)return out;
  const bySlug=new Map(places.data.map(p=>[p.id as string,p.slug as string]));const ids=[...bySlug.keys()];
  const [media,reviews,hours,reservations,orders,streets,logos]=await Promise.all([
   db.from('dir_place_media').select('place_id,url,sort,created_at,category').in('place_id',ids).eq('kind','photo').eq('status','active').neq('origin','seed')
    .order('sort',{ascending:true}).order('created_at',{ascending:false}).limit(ids.length*MAX_PHOTOS),
   db.from('dir_reviews').select('place_id,comment,created_at').in('place_id',ids).eq('moderation_status','published')
    .order('created_at',{ascending:false}).limit(ids.length*3),
   db.from('dir_place_hours').select('place_id,weekday,opens,closes').in('place_id',ids).limit(ids.length*21),
   db.from('dir_reservation_settings').select('place_id').in('place_id',ids).eq('enabled',true),
   db.from('dir_place_order_links').select('place_id,channel,value').in('place_id',ids).eq('channel','whatsapp'),
   placeStreetViews(ids,db),
   // Lowest sort first: a logo the owner uploads (0) wins over an imported one (100).
   db.from('dir_place_media').select('place_id,url').in('place_id',ids).eq('kind','logo').eq('status','active').order('sort',{ascending:true}).order('created_at',{ascending:false}).limit(ids.length*3),
  ]);
  const ensure=(s:string)=>(out[s]??={photo:null,photos:[],snippet:null});
  for(const p of places.data)if(CARD_WEBSITE.has(p.vertical_id as string)&&typeof p.website==='string'&&/^https?:\/\//i.test(p.website))ensure(p.slug as string).website=p.website;
  for(const h of hours.data??[]){const s=bySlug.get(h.place_id as string);if(!s)continue;const e=ensure(s);(e.hours??=[]).push({weekday:Number(h.weekday),opens:String(h.opens).slice(0,5),closes:String(h.closes).slice(0,5)});}
  for(const r of reservations.data??[]){const s=bySlug.get(r.place_id as string);if(s)ensure(s).reservation=true;}
  for(const o of orders.data??[]){const s=bySlug.get(o.place_id as string);if(s)ensure(s).whatsapp=String(o.value);}
  for(const l of logos.data??[]){const s=bySlug.get(l.place_id as string);if(!s)continue;const e=ensure(s);e.logo??=logoUrl(String(l.url));}
  // 547: a customer's menu photo goes after the place's other photos, so it is the cover only when nothing else exists.
  const ordered=(media.data??[]).filter(m=>!NOT_A_PHOTO.some(id=>String(m.url).includes(id))).map((m,i)=>({m,i})).sort((a,b)=>Number(a.m.category==='menu')-Number(b.m.category==='menu')||a.i-b.i).map(x=>x.m);
  for(const m of ordered){const s=bySlug.get(m.place_id as string);if(!s)continue;out[s]??={photo:null,photos:[],snippet:null};if(out[s].photos.length>=MAX_PHOTOS)continue;out[s].photos.push(String(m.url));out[s].photo??=String(m.url);}
  for(const r of reviews.data??[]){const s=bySlug.get(r.place_id as string);if(!s)continue;out[s]??={photo:null,photos:[],snippet:null};out[s].snippet??=String(r.comment);}
  for(const [id,v] of streets){const s=bySlug.get(id);if(!s)continue;const e=ensure(s);if(!e.photos.length)e.streetView=v;}
 }catch{/* extras are optional */}
 return out;
}
