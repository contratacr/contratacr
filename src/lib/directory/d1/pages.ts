import type {SourcePlace,StoredCard} from './encode';
import type {PlacePageCopy} from './pages-store';
import {run,type D1Database,type ReadOptions} from './read';
import type {CardExtra} from '../card-extras';
import {nearest,oneOfEach,publicRow,toItem,type Row,type Spot} from '../near-core';

// The rest of what the copy answers besides the searches (migration 783, docs/infra/directorio-d1.md): the nearest places,
// the places of a zone, the site map, the extras of the result cards and the public page of a place for a visitor without an
// account. `null` = not answered here: the caller asks the database as before.

export type SitemapRow={slug:string;updated_at:string|null};

type CardRow={j:string};
const rowOf=(j:string):Row=>{
 const s=JSON.parse(j) as StoredCard,c=s.card as unknown as Pick<SourcePlace,'slug'|'name'|'phone'|'vertical'|'address'|'attributes'>&{location:{lat:number;lng:number;precision:string}|null;verificationLevel:string};
 return {slug:c.slug,name:c.name,phone:c.phone,vertical_id:c.vertical.id,admin_area_1:c.address.adminArea1,admin_area_2:c.address.adminArea2,admin_area_3:c.address.adminArea3,locality:c.address.locality,address_line:c.address.line,
  lat:c.location?.lat??null,lng:c.location?.lng??null,location_precision:c.location?.precision??'unknown',rating_avg:s.ra,rating_count:s.rc,verification_level:c.verificationLevel,attributes:c.attributes,created_at:s.createdAt,updated_at:s.updatedAt,
  // Only places of an active section, with its licence when it needs one, are in the copy.
  dir_verticals:{name_es:c.vertical.nameEs,name_en:c.vertical.nameEn,path_es:c.vertical.pathEs,path_en:c.vertical.pathEn,active:true,requires_license:false}};
};
class Unusable extends Error{}
const orNull=async<T>(work:()=>Promise<T|null>):Promise<T|null>=>{try{return await work();}catch(e){if(e instanceof Unusable)return null;throw e;}};
async function rows<T>(db:D1Database,o:ReadOptions,sql:string,params:unknown[]):Promise<T[]>{
 const r=await run(db,o,o.now??Date.now(),[{sql,params}]);if(!r)throw new Unusable();
 return r[0] as T[];
}

export const nearFromCopy=(db:D1Database,a:{vertical:string;lat:number;lng:number;except:string;limit:number},o:ReadOptions)=>orNull(()=>nearest(a,a.except,a.limit,
 d=>rows<Spot>(db,o,'select slug,lat,lng from place indexed by near_v where v=?1 and lat between ?2 and ?3 and lng between ?4 and ?5',[a.vertical,a.lat-d,a.lat+d,a.lng-d,a.lng+d]),
 async slugs=>(await rows<CardRow>(db,o,'select j from card where slug in(select value from json_each(?1))',[JSON.stringify(slugs)])).map(r=>rowOf(r.j))));

export const zoneFromCopy=(db:D1Database,a:{verticals:readonly string[];province:string;canton:string|null;each:number},o:ReadOptions)=>orNull(async()=>{
 // With a phone, seven points of `ds` (encode.ts) are only reached with a photo. Equal ratings go by address, which the
 // database orders by its language rules: the hyphens count last.
 const sql=(canton:boolean)=>`select c.j from place p indexed by zone_v cross join card c on c.slug=p.slug where p.v=?1 and p.a1=?2${canton?' and p.a2=?4':''} and json_extract(c.j,'$.card.phone') is not null and json_extract(c.j,'$.ds')>=7`
  +" order by p.rc desc,p.ra desc,replace(p.slug,'-',''),p.slug limit ?3";
 const r=await run(db,o,o.now??Date.now(),a.verticals.map(v=>({sql:sql(a.canton!=null),params:[v,a.province,a.each,...(a.canton!=null?[a.canton]:[])]})));
 return r&&oneOfEach(r.map(list=>(list as CardRow[]).map(x=>rowOf(x.j)).filter(publicRow).map(x=>toItem(x,null))),a.each);
});

/** [with contact data or claimed, with opening hours], as the site map asks for them. */
export const sitemapFromCopy=(db:D1Database,a:{vertical:string;imported:boolean},o:ReadOptions)=>orNull(async()=>{
 const all=await rows<{slug:string;ms:number;hh:number;listed:number|null;owned:number|null}>(db,o,'select p.slug,p.src_ms ms,p.hh,x.listed,x.owned from place p indexed by near_v left join page x on x.slug=p.slug where p.v=?1',[a.vertical]);
 if(all.some(r=>r.listed==null))return null;// still filling up
 const list=(ok:(r:typeof all[number])=>boolean):SitemapRow[]=>all.filter(ok).map(r=>({slug:r.slug,updated_at:new Date(r.ms).toISOString()}));
 return [list(r=>(a.imported?r.listed:r.owned)===1),a.imported?list(r=>r.hh===1):[]];
});

/** What each card of the copy shows (null: nothing); a slug that is missing here must be asked to the database. */
export const cardsFromCopy=(db:D1Database,a:{slugs:readonly string[]},o:ReadOptions)=>orNull(async()=>
 Object.fromEntries((await rows<{slug:string;c:string}>(db,o,'select slug,c from page where slug in(select value from json_each(?1))',[JSON.stringify(a.slugs)])).map(r=>[r.slug,JSON.parse(r.c) as CardExtra|null])));

export const pageFromCopy=(db:D1Database,a:{slug:string},o:ReadOptions)=>orNull(async()=>{
 const now=o.now??Date.now(),[r]=await rows<{p:string}>(db,o,'select p from page where slug=?1',[a.slug]);if(!r)return null;
 const p=JSON.parse(r.p) as PlacePageCopy,today=new Date(now-6*3_600_000).toISOString().slice(0,10);
 p.offers=p.offers.filter(x=>x.startsOn<=today&&x.endsOn>=today);
 p.events=p.events.filter(x=>Date.parse(x.endsAt??x.startsAt)>=now);
 return p;
});
