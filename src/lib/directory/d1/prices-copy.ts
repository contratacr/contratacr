import 'server-only';
import {queryArea} from '@/lib/data-d1';
import {textOrder} from '@/lib/data-d1/read';
import type {PublicPriceCurrent,PublicPriceItem,PublicPriceObservation} from '../price-schemas';
import {Ask,answer,slugOf} from './private-copy';

// The prices of a place, the national ones and the queue of price reports, from their private copy in Cloudflare D1 (docs/infra/precios-d1.md): the
// same answers as public_price_current (migration 276) and dir_admin_price_queue (277). Off unless PRICES_D1_SYNC and PRICES_D1_READ and the copies
// of the places and of the sources are 1. Only prices.ts calls them.
type Row=Record<string,unknown>;
type Args=Record<string,unknown>;
export const nowText=()=>new Date().toISOString().replace('Z','+00:00');

/** round(price/quantity,4) as the database does it: exact, a half goes up. `price` has 2 decimals and `quantity` 4. */
export function unitPrice(price:number,quantity:number):number{
 const top=BigInt(Math.round(price*100))*BigInt(1_000_000),two=BigInt(2),under=BigInt(Math.round(quantity*10_000));
 return Number((two*top+under)/(two*under))/10_000;
}

/** public_price_current: of each product, its best price that is valid now or, without one, the last that was published. Only from the list of
 * published prices, of products that are active and need no prescription. A place that is not public here is asked to the database. */
export const currentPrices=(a:Args):Promise<PublicPriceCurrent|undefined>=>answer(async()=>{
 if(a.p_item_slug!=null)throw new Ask();
 const slug=a.p_place_slug==null?null:slugOf(a.p_place_slug),now=nowText();
 const place="(select p.id,p.vertical_id from dir_places p join dir_verticals v on v.id=p.vertical_id where p.slug=?2 and p.status='published' and v.active=1 and(v.requires_license=0 or p.verification_level='license_verified'))";
 const from=(where:string)=>`select * from(select c.*,row_number() over(partition by c.item_id order by c.valid desc,case when c.valid then case c.confidence when 'official' then 1 when 'business' then 2 when 'community_verified' then 3 else 4 end end,c.valid_from desc,c.observed_at desc) turn`
  +` from(select o.*,(o.valid_to is null or o.valid_to>?1) and o.stale_after>?1 valid,i.slug,i.kind,i.name,i.presentation,i.unit_base,i.unit_qty,i.gtin,i.official_code,s.name source_name,s.attribution,case when s.public_attribution=1 then s.url end url`
  +` from price_published o join price_items i on i.id=o.item_id left join dir_data_sources s on s.id=o.source_id where o.valid_from<=?1 and i.active=1 and i.rx_required=0 and ${where}) c) where turn=1`;
 const got=await queryArea('precios',slug?'place':'national',slug===null?[{sql:from('o.place_id is null'),args:[now]}]
  :[{sql:`select 1 from ${place.replaceAll('?2','?1')}`,args:[slug]},{sql:from(`o.place_id in(select id from ${place})`),args:[now,slug]},
   // A fuel station also shows the national prices of fuel and gas.
   {sql:from(`o.place_id is null and i.kind in('fuel','lpg') and exists(select 1 from ${place} where vertical_id='fuel')`),args:[now,slug]}]);
 if(!got||(slug!==null&&!got[0]!.length))throw new Ask();
 const best=new Map<unknown,Row>();
 for(const r of got.slice(slug===null?0:1).flat()){const had=best.get(r.item_id);if(!had||before(r,had))best.set(r.item_id,r);}
 const rows=[...best.values()].sort((x,y)=>textOrder(x.kind,y.kind)||textOrder(x.name,y.name));
 return {placeSlug:slug,national:slug===null,asOf:now,items:rows.map(r=>item(r,now))};
});
const TIER:Record<string,number>={official:1,business:2,community_verified:3,community:4};
/** The same order as `turn`, for a product with a price of the place and a national one. */
function before(a:Row,b:Row):boolean{
 if(a.valid!==b.valid)return a.valid===1;
 const tier=a.valid===1?TIER[a.confidence as string]!-TIER[b.confidence as string]!:0;if(tier)return tier<0;
 const x=[a.valid_from,a.observed_at] as string[],y=[b.valid_from,b.observed_at] as string[];
 return x[0]!==y[0]?x[0]!>y[0]!:x[1]!>y[1]!;
}
/** One price as anyone sees it (price_observation_public). `r`: a row of price_published with `valid` and the columns of its product and of its source. */
export function shownPrice(r:Row,now:string):PublicPriceObservation{
 if(r.source_name==null)throw new Ask();// its source is not here yet
 return {price:r.price,currency:r.currency,unitPrice:unitPrice(r.price as number,r.unit_qty as number),unitBase:r.unit_base,sourceKind:r.source_kind,confidence:r.confidence,regulated:r.place_id===null,
  source:{name:r.source_name,attribution:r.attribution,url:r.url},sourceRef:r.source_ref,observedAt:r.observed_at,validFrom:r.valid_from,validTo:r.valid_to,staleAfter:r.stale_after,hasEvidence:r.has_evidence===1,
  stale:r.valid!==1,staleReason:r.valid_to!==null&&(r.valid_to as string)<=now?'expired':(r.stale_after as string)<=now?'stale':null} as PublicPriceObservation;
}
function item(r:Row,now:string):PublicPriceItem{
 const valid=r.valid===1,seen=shownPrice(r,now);
 return {item:{slug:r.slug,kind:r.kind,name:r.name,presentation:r.presentation,unitBase:r.unit_base,unitQty:r.unit_qty,gtin:r.gtin,officialCode:r.official_code} as PublicPriceItem['item'],current:valid?seen:null,lastKnown:valid?null:seen};
}

/** The current prices in colones of the published ones: ?1 is now. */
const TODAY="o.currency='CRC' and o.valid_from<=?1 and o.stale_after>?1 and(o.valid_to is null or o.valid_to>?1)";
/** Whether some product has a current price in two public places. The comparator (public_price_overview) asks that and also that the product is in
 * its catalogue, which is not copied: false is its answer, true is for the database to decide. */
export const pricedInTwoPlaces=():Promise<boolean|undefined>=>answer(async()=>{
 const got=await queryArea('precios','two places',[{sql:`select 1 from price_published o join price_items i on i.id=o.item_id join dir_places p on p.id=o.place_id join dir_verticals v on v.id=p.vertical_id`
  +` where ${TODAY} and i.active=1 and i.rx_required=0 and i.kind in('grocery','medicine','generic') and p.status='published' and v.active=1 and(v.requires_license=0 or p.verification_level='license_verified')`
  +` group by o.item_id having count(distinct o.place_id)>1 limit 1`,args:[nowText()]}],true);
 if(!got)throw new Ask();
 return got[0]!.length>0;
});
/** price_places_count: how many published places of a vertical have a current price in colones, counting no further than `enough`. */
export const pricedPlaces=(vertical:string,enough:number):Promise<number|undefined>=>answer(async()=>{
 const got=await queryArea('precios','priced places',[{sql:`select count(*) n from(select distinct o.place_id from price_published o join dir_places p on p.id=o.place_id where p.vertical_id=?2 and p.status='published' and ${TODAY} limit ?3)`,args:[nowText(),vertical,enough]}],true);
 if(!got)throw new Ask();
 return Number(got[0]![0]!.n);
});

/** dir_admin_price_queue: what waits, the oldest first, or what is published, the newest first. For the team (readPriceQueue). */
export const priceReports=(a:Args):Promise<Row[]|undefined>=>answer(async()=>{
 const status=a.p_status??'pending',limit=a.p_limit??50;
 if((status!=='pending'&&status!=='published')||!Number.isSafeInteger(limit))throw new Ask();
 const rows=(await queryArea('precios','queue',[{sql:`select o.*,i.slug item_slug,i.name item_name,i.presentation,i.kind,p.slug place_slug,p.name place_name,(select count(distinct x.reporter_mark) from price_report_queue x where x.item_id=o.item_id and x.place_id=o.place_id and x.stale_after>?1) similar`
  +` from price_report_queue o join price_items i on i.id=o.item_id left join dir_places p on p.id=o.place_id where o.status=?2 and o.stale_after>?1 order by o.created_at ${status==='published'?'desc':'asc'} limit ?3`,args:[nowText(),status,Math.min(Math.max(limit as number,1),200)]}]))?.[0];
 if(!rows)throw new Ask();
 return rows.map(o=>({observationId:o.id,itemSlug:o.item_slug,itemName:o.item_name,presentation:o.presentation,itemKind:o.kind,placeSlug:o.place_slug,placeName:o.place_name,price:o.price,currency:o.currency,observedAt:o.observed_at,
  staleAfter:o.stale_after,status:o.status,confidence:o.confidence,createdAt:o.created_at,hasEvidence:o.has_evidence===1,similarReports:o.similar}));
});
