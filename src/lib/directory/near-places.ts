import 'server-only';
import {publicValue} from '@/lib/edge-cache/public-rpc';
import {createAdminClient} from '@/lib/supabase/admin';
import {healthKindPublic} from './feature-flags';
import {SECTION_LAST_GOOD} from './read-deadline';
import type {PlaceSearchItem} from './search-schemas';

// Light readers for the blocks that only need a few cards (2026-12-22): «Negocios similares» of a place page and the
// businesses of a zone. dir_search scores every place of the section to return ten (up to 8.7 s, and three place pages at
// once left the production database without memory); these read a few rows by position or zone (about 0.3 s). Same public
// rows as dir_search: published, active vertical, licence where the vertical requires it. They never say «Abierto ahora».
const COLUMNS='slug,name,phone,vertical_id,admin_area_1,admin_area_2,admin_area_3,locality,address_line,lat,lng,location_precision,rating_avg,rating_count,verification_level,attributes,created_at,updated_at,dir_verticals!inner(name_es,name_en,path_es,path_en,active,requires_license)';
type Row={slug:string;name:string;phone:string|null;vertical_id:string;admin_area_1:string|null;admin_area_2:string|null;admin_area_3:string|null;locality:string|null;address_line:string|null;
 lat:number|string|null;lng:number|string|null;location_precision:string;rating_avg:number|null;rating_count:number;verification_level:string;attributes:Record<string,unknown>|null;created_at:string;updated_at:string;
 dir_verticals:{name_es:string;name_en:string;path_es:string;path_en:string;active:boolean;requires_license:boolean}};

const publicRow=(r:Row)=>r.dir_verticals.active&&(!r.dir_verticals.requires_license||r.verification_level==='license_verified')
 &&(r.vertical_id!=='health'||healthKindPublic(r.attributes?.kind));

function toItem(r:Row,distanceKm:number|null):PlaceSearchItem{
 const attributes={...(r.attributes??{})};delete attributes.licenseNumber;
 return {kind:'place',key:'p:'+r.slug,slug:r.slug,name:r.name,status:'published',phone:r.phone,
  vertical:{id:r.vertical_id as PlaceSearchItem['vertical']['id'],nameEs:r.dir_verticals.name_es,nameEn:r.dir_verticals.name_en,pathEs:r.dir_verticals.path_es,pathEn:r.dir_verticals.path_en},
  address:{adminArea1:r.admin_area_1,adminArea2:r.admin_area_2,adminArea3:r.admin_area_3,locality:r.locality,line:r.address_line},
  location:r.lat==null||r.lng==null?null:{lat:Number(r.lat),lng:Number(r.lng),precision:r.location_precision},
  rating:{average:r.rating_avg==null?null:Number(r.rating_avg),count:r.rating_count},verificationLevel:r.verification_level,
  openNow:null,open24h:attributes.open24h===true,attributes,keywords:[],distanceKm,
  signals:{textScore:0,localityRank:0,ratingAvg:r.rating_avg,reviewCount:r.rating_count,verificationStatus:null,completeness:0,freshness:0,createdAt:r.created_at,updatedAt:r.updated_at,priceCrcNorm:null},ranking_reason:[]};
}

const kmBetween=(aLat:number,aLng:number,bLat:number,bLng:number)=>{
 const rad=Math.PI/180,h=Math.sin((bLat-aLat)*rad/2)**2+Math.cos(aLat*rad)*Math.cos(bLat*rad)*Math.sin((bLng-aLng)*rad/2)**2;
 return 2*6371*Math.asin(Math.sqrt(h));
};
const HALF_DAY={freshSeconds:43_200,maxStaleSeconds:86_400} as const;
/** Half sides of the square around the place, in degrees (0.01 is about 1.1 km): the first one with enough places wins. */
const BOXES=[0.004,0.015,0.05,0.25];
const BOX_ROWS=150;

/** Up to `limit` published places of the same kind of business, nearest first (at most about 25 km away). Throws when the read fails. */
export function nearPlaces(verticalId:string,at:{lat:number;lng:number},except:string,limit=10):Promise<PlaceSearchItem[]>{
 return publicValue(`near-places-v1:${verticalId}:${at.lat.toFixed(4)}:${at.lng.toFixed(4)}:${except}:${limit}`,async()=>{
  const db=createAdminClient({directory:true});
  let rows:Row[]=[];
  for(const d of BOXES){
   // Only where they are first: the whole row of 150 places to show ten was a good part of the data the database sends (2026-12-22).
   const spots=await db.from('dir_places').select('slug,lat,lng').eq('vertical_id',verticalId).eq('status','published')
    .gte('lat',at.lat-d).lte('lat',at.lat+d).gte('lng',at.lng-d).lte('lng',at.lng+d).limit(BOX_ROWS);
   if(spots.error)throw new Error('near-places: '+spots.error.message);
   const near=(spots.data??[]).filter(x=>x.slug!==except).map(x=>({slug:x.slug as string,km:kmBetween(at.lat,at.lng,Number(x.lat),Number(x.lng))}))
    .sort((a,b)=>a.km-b.km||a.slug.localeCompare(b.slug)).slice(0,limit*2).map(x=>x.slug);
   if(near.length<limit&&d!==BOXES[BOXES.length-1])continue;
   if(!near.length)break;
   const r=await db.from('dir_places').select(COLUMNS).eq('status','published').in('slug',near);
   if(r.error)throw new Error('near-places: '+r.error.message);
   rows=(r.data as unknown as Row[]).filter(publicRow);
   if(rows.length>=limit)break;
  }
  return rows.map(r=>toItem(r,Math.round(kmBetween(at.lat,at.lng,Number(r.lat),Number(r.lng))*1000)/1000))
   .sort((a,b)=>a.distanceKm!-b.distanceKm!||a.slug.localeCompare(b.slug)).slice(0,limit);
 },HALF_DAY);
}

/** A few places of each kind of business in a province or canton: with a photo and phone, the most reviewed first; one kind
 * after the other, so no kind fills the block. Throws when a read fails. */
export function zonePlaces(verticalIds:readonly string[],zone:{province:string;canton?:string},each=3):Promise<PlaceSearchItem[]>{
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
  return Array.from({length:each},(_,n)=>lists.flatMap(l=>l[n]?[l[n]!]:[])).flat();
 },zone.canton?HALF_DAY:{...HALF_DAY,lastGoodSeconds:SECTION_LAST_GOOD.lastGoodSeconds});
}
