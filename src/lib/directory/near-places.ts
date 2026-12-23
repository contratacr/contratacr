import 'server-only';
import {publicValue} from '@/lib/edge-cache/public-rpc';
import {createAdminClient} from '@/lib/supabase/admin';
import {readDirectoryCopy} from './d1';
import {nearest,oneOfEach,publicRow,toItem,type Row,type Spot} from './near-core';
import {SECTION_LAST_GOOD} from './read-deadline';
import type {PlaceSearchItem} from './search-schemas';

// Light readers for the blocks that only need a few cards (2026-12-22): «Negocios similares» of a place page and the
// businesses of a zone. dir_search scores every place of the section to return ten (up to 8.7 s, and three place pages at
// once left the production database without memory); these read a few rows by position or zone (about 0.3 s). Same public
// rows as dir_search: published, active vertical, licence where the vertical requires it. They never say «Abierto ahora».
const COLUMNS='slug,name,phone,vertical_id,admin_area_1,admin_area_2,admin_area_3,locality,address_line,lat,lng,location_precision,rating_avg,rating_count,verification_level,attributes,created_at,updated_at,dir_verticals!inner(name_es,name_en,path_es,path_en,active,requires_license)';
const BOX_ROWS=150;
const HALF_DAY={freshSeconds:43_200,maxStaleSeconds:86_400} as const;

/** Up to `limit` published places of the same kind of business, nearest first (at most about 25 km away). Throws when the read fails.
 * From the D1 copy when it is on (docs/infra/directorio-d1.md): a few rows, never kept, so a hidden place is out of the next answer. */
export async function nearPlaces(verticalId:string,at:{lat:number;lng:number},except:string,limit=10):Promise<PlaceSearchItem[]>{
 const copy=await readDirectoryCopy('near_places',{vertical:verticalId,lat:at.lat,lng:at.lng,except,limit});
 if(copy)return copy.data as PlaceSearchItem[];
 return publicValue(`near-places-v1:${verticalId}:${at.lat.toFixed(4)}:${at.lng.toFixed(4)}:${except}:${limit}`,async()=>{
  const db=createAdminClient({directory:true});
  return nearest(at,except,limit,async d=>{
   // Only where they are first: the whole row of 150 places to show ten was a good part of the data the database sends (2026-12-22).
   const spots=await db.from('dir_places').select('slug,lat,lng').eq('vertical_id',verticalId).eq('status','published')
    .gte('lat',at.lat-d).lte('lat',at.lat+d).gte('lng',at.lng-d).lte('lng',at.lng+d).limit(BOX_ROWS);
   if(spots.error)throw new Error('near-places: '+spots.error.message);
   return (spots.data??[]) as Spot[];
  },async slugs=>{
   const r=await db.from('dir_places').select(COLUMNS).eq('status','published').in('slug',slugs);
   if(r.error)throw new Error('near-places: '+r.error.message);
   return r.data as unknown as Row[];
  });
 },HALF_DAY);
}

/** A few places of each kind of business in a province or canton: with a photo and phone, the most reviewed first; one kind
 * after the other, so no kind fills the block. Throws when a read fails. */
export async function zonePlaces(verticalIds:readonly string[],zone:{province:string;canton?:string},each=3):Promise<PlaceSearchItem[]>{
 const copy=await readDirectoryCopy('zone_places',{verticals:verticalIds,province:zone.province,canton:zone.canton??null,each});
 if(copy)return copy.data as PlaceSearchItem[];
 return publicValue(`zone-places-v1:${verticalIds.join(',')}:${zone.province}:${zone.canton??''}:${each}`,async()=>{
  const db=createAdminClient({directory:true});
  const lists:PlaceSearchItem[][]=[];
  // One after the other: six reads at once is what a small database does not need.
  for(const id of verticalIds){
   let q=db.from('dir_places').select(COLUMNS+',dir_place_media!inner(id)').eq('dir_place_media.status','active').limit(1,{referencedTable:'dir_place_media'})
    .eq('vertical_id',id).eq('status','published').not('phone','is',null).eq('admin_area_1',zone.province);
   if(zone.canton)q=q.eq('admin_area_2',zone.canton);
   const r=await q.order('rating_count',{ascending:false}).order('rating_avg',{ascending:false,nullsFirst:false}).order('slug').limit(each);
   if(r.error)throw new Error('zone-places: '+r.error.message);
   lists.push((r.data as unknown as Row[]).filter(publicRow).map(x=>toItem(x,null)));
  }
  return oneOfEach(lists,each);
 },zone.canton?HALF_DAY:{...HALF_DAY,lastGoodSeconds:SECTION_LAST_GOOD.lastGoodSeconds});
}
