import {healthKindPublic} from './feature-flags';
import type {PlaceSearchItem} from './search-schemas';

// What near-places.ts does with the rows it reads, whoever answers them: the database or its copy in Cloudflare D1
// (src/lib/directory/d1/pages.ts). One set of rules, so both give the same cards.
export type Row={slug:string;name:string;phone:string|null;vertical_id:string;admin_area_1:string|null;admin_area_2:string|null;admin_area_3:string|null;locality:string|null;address_line:string|null;
 lat:number|string|null;lng:number|string|null;location_precision:string;rating_avg:number|null;rating_count:number;verification_level:string;attributes:Record<string,unknown>|null;created_at:string;updated_at:string;
 dir_verticals:{name_es:string;name_en:string;path_es:string;path_en:string;active:boolean;requires_license:boolean}};

export const publicRow=(r:Row)=>r.dir_verticals.active&&(!r.dir_verticals.requires_license||r.verification_level==='license_verified')
 &&(r.vertical_id!=='health'||healthKindPublic(r.attributes?.kind));

export function toItem(r:Row,distanceKm:number|null):PlaceSearchItem{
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
/** Half sides of the square around the place, in degrees (0.01 is about 1.1 km): the first one with enough places wins. */
const BOXES=[0.004,0.015,0.05,0.25];
export type Spot={slug:string;lat:number|string;lng:number|string};

/** The nearest `limit` places. `spots`: the published places of the kind inside a square around the point; `read`: their rows. */
export async function nearest(at:{lat:number;lng:number},except:string,limit:number,spots:(half:number)=>Promise<Spot[]>,read:(slugs:string[])=>Promise<Row[]>):Promise<PlaceSearchItem[]>{
 let rows:Row[]=[];
 for(const d of BOXES){
  const near=(await spots(d)).filter(x=>x.slug!==except).map(x=>({slug:x.slug,km:kmBetween(at.lat,at.lng,Number(x.lat),Number(x.lng))}))
   .sort((a,b)=>a.km-b.km||a.slug.localeCompare(b.slug)).slice(0,limit*2).map(x=>x.slug);
  if(near.length<limit&&d!==BOXES[BOXES.length-1])continue;
  if(!near.length)break;
  rows=(await read(near)).filter(publicRow);
  if(rows.length>=limit)break;
 }
 return rows.map(r=>toItem(r,Math.round(kmBetween(at.lat,at.lng,Number(r.lat),Number(r.lng))*1000)/1000))
  .sort((a,b)=>a.distanceKm!-b.distanceKm!||a.slug.localeCompare(b.slug)).slice(0,limit);
}
/** One kind after the other, so no kind fills the block. */
export const oneOfEach=(lists:PlaceSearchItem[][],each:number)=>Array.from({length:each},(_,n)=>lists.flatMap(l=>l[n]?[l[n]!]:[])).flat();
