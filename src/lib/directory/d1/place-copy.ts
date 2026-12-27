import 'server-only';
import {queryArea} from '@/lib/data-d1';
import {textOrder,value} from '@/lib/data-d1/read';
import {decodeRow} from '@/lib/data-d1/tables';
import {menuPriceBreakdown,menuServiceBps} from '../menu-price';
import type {PublicMenu} from '../menu-schemas';
import type {OrderLink,PlaceBrand,PlaceEvent,PublicBrand,PublicEventsPage,ReservationConfig} from '../place-features';
import {Ask,PUBLIC,answer,slugOf,uuid} from './private-copy';

// The rest of the page of a place from its private copy in Cloudflare D1 (docs/infra/ficha-d1.md): the same answers as the SQL functions of
// migrations 280, 282, 284, 287, 288, 540, 581 and 603. Off unless PLACE_D1_SYNC, PLACE_D1_READ and REVIEWS_D1_SYNC (the places) are 1.
// The copy has no RLS and no function that checks: every query below carries its own permission (public place, approved photo,
// event and offer in force, claimed business, published dish). A place, photo or brand that is not public here is asked to the
// database, which decides.

type Row=Record<string,unknown>;
type Args=Record<string,unknown>;
type Query={sql:string;args:readonly unknown[]};
/** The id of the place ?1 if it is public, and `more`. */
const here=(more='')=>`(select p.id from dir_places p where p.slug=?1 and ${PUBLIC}${more&&` and ${more}`})`;
const PUBLISHED="p.status='published'",CLAIMED=`${PUBLISHED} and p.claim_status='claimed'`;
const ORDER_SECTIONS="p.vertical_id in('restaurant','cafe_bar','grocery','convenience','pharmacy','hardware','vet_pets')",DINING="p.vertical_id in('restaurant','cafe_bar')";
const MENU=`${PUBLISHED} and ${DINING} and p.claim_status in('claimed','disputed')`;
const VISIBLE_EVENT="e.status='published' and e.moderation_status='published'";
const area=(...parts:unknown[])=>parts.filter(x=>x!==null).join(', ');

const DAY=86_400_000;
/** The clock of Costa Rica (UTC-6 all year) as a UTC date. */
const costaRica=(now:number)=>new Date(now-6*3_600_000);
const day=(d:Date)=>d.toISOString().slice(0,10);
const time=(ms:number)=>value('id',new Date(ms).toISOString(),'time');

const event=(e:Row):PlaceEvent=>({id:e.id,title:e.title,startsAt:e.starts_at,endsAt:e.ends_at,priceText:e.price_text,description:e.description} as PlaceEvent);
const brandInfo=(b:Row)=>({slug:b.slug,name:b.name,website:b.website,descriptionEs:b.description_es,descriptionEn:b.description_en}) as Pick<PlaceBrand,'slug'|'name'|'website'|'descriptionEs'|'descriptionEn'>;
const hhmm=(v:unknown)=>typeof v==='string'?v.slice(0,5):null;

export type PhotoRow={url:string;category:string|null;origin:string;uploader_id:string|null};
export type PlaceParts={claim:{id:string;claim_status:string};messages:boolean;/** With who uploaded each one: only for the server. */photos:PhotoRow[];brand:PlaceBrand|null;events:PlaceEvent[];
 order:OrderLink|null;about:string|null;offers:Row[];reservation:ReservationConfig|null;menu:PublicMenu|null};
export type PartName=keyof PlaceParts;
type Part<T>={queries(slug:string,now:number):Query[];make(rows:Row[][],place:Row,now:number):T};

const PARTS:{[K in PartName]:Part<PlaceParts[K]>}={
 claim:{queries:()=>[],make:(_,p)=>({id:p.id as string,claim_status:p.claim_status as string})},
 // dir_place_messaging_ok
 messages:{queries:()=>[],make:(_,p)=>p.status==='published'&&p.claim_status==='claimed'&&p.managed===1},
 photos:{queries:slug=>[{sql:`select m.url,m.category,m.origin,m.uploader_id from dir_place_media m where m.place_id=${here()} and m.kind='photo' and m.status='active' and m.origin<>'seed' limit 200`,args:[slug]}],make:([rows])=>rows as unknown as PhotoRow[]},
 brand:{queries:slug=>[{sql:`select b.slug,b.name,b.website,b.description_es,b.description_en,(select count(*) from dir_place_brands x join dir_places q on q.id=x.place_id where x.brand_id=b.id and q.status='published') branches`
  +` from dir_place_brands pb join dir_brands b on b.id=pb.brand_id where pb.place_id=${here()} and b.status='active'`,args:[slug]}],
  make:([rows])=>{const b=rows![0];return b&&Number(b.branches)>=2?{...brandInfo(b),branches:b.branches} as PlaceBrand:null;}},
 events:{queries:(slug,now)=>[{sql:`select e.id,e.title,e.starts_at,e.ends_at,e.price_text,e.description from dir_events e where e.place_id=${here()} and ${VISIBLE_EVENT} and coalesce(e.ends_at,e.starts_at)>=?2 order by e.starts_at,e.id`,args:[slug,time(now)]}],
  make:([rows])=>rows!.map(event)},
 order:{queries:slug=>[{sql:`select o.channel,o.value from dir_place_order_links o where o.place_id=${here(`${CLAIMED} and ${ORDER_SECTIONS}`)} and o.channel is not null`,args:[slug]}],
  make:([rows])=>rows![0]?{channel:rows![0].channel,value:rows![0].value} as OrderLink:null},
 about:{queries:slug=>[{sql:`select a.about from dir_place_about a where a.place_id=${here()}`,args:[slug]}],/* One that is being taken away is still a row (place-first.ts). */make:([rows])=>(rows![0]?.about||null) as string|null},
 offers:{queries:(slug,now)=>[{sql:`select o.id,o.title,o.terms,o.starts_on,o.ends_on,o.on_checkin from dir_place_offers o where o.place_id=${here(PUBLISHED)} and o.status='active' and ?2 between o.starts_on and o.ends_on order by o.ends_on,o.created_at`,args:[slug,day(costaRica(now))]}],
  make:([rows])=>rows!.map(o=>({id:o.id,title:o.title,terms:o.terms,startsOn:o.starts_on,endsOn:o.ends_on,onCheckin:o.on_checkin===1}))},
 reservation:{queries:slug=>[{sql:`select s.waitlist_enabled,s.party_max,s.horizon_days,s.min_notice_minutes,s.slots from dir_reservation_settings s where s.place_id=${here(`${CLAIMED} and ${DINING}`)} and s.enabled=1`,args:[slug]}],
  make:([rows],_,now)=>{
   const s=rows![0];if(!s)return null;
   const today=costaRica(now),weekdays=[...new Set((JSON.parse(s.slots as string) as {weekday:number}[]).map(x=>Number(x.weekday)))].sort((a,b)=>a-b);
   return {partyMax:s.party_max,horizonDays:s.horizon_days,minNoticeMinutes:s.min_notice_minutes,today:day(today),lastDay:day(new Date(today.getTime()+Number(s.horizon_days)*DAY)),weekdays,
    waitlistOpen:s.waitlist_enabled===1&&weekdays.includes(today.getUTCDay())} as ReservationConfig;}},
 menu:{queries:slug=>[{sql:`select s.* from pro_menu_settings s where s.place_id=${here(MENU)}`,args:[slug]},
   {sql:`select c.id,c.name_es,c.name_en,c.description_es,c.description_en from pro_menu_sections c where c.place_id=${here(MENU)} and c.status='active' order by c.sort,c.created_at`,args:[slug]},
   {sql:`select i.* from pro_menu_sections c join pro_menu_items i on i.section_id=c.id where c.place_id=${here(MENU)} and c.status='active' and i.status='published' and i.availability<>'unavailable' order by i.sort,i.created_at`,args:[slug]}],
  make:([settings,sections,items],p)=>{
   if(!settings![0])return null;
   const s=decodeRow('pro_menu_settings',settings![0]) as {prices_include_iva:boolean;prices_include_service:boolean;service_charge:boolean;iva_bps:number;service_bps:number;updated_at:string};
   const pricing={pricesIncludeIva:s.prices_include_iva,pricesIncludeService:s.prices_include_service,serviceCharge:s.service_charge,ivaRateBps:s.iva_bps,serviceRateBps:menuServiceBps({serviceCharge:s.service_charge,serviceRateBps:s.service_bps})};
   const dishes=new Map<unknown,Row[]>();
   for(const i of items!){
    const one={nameEs:i.name_es,nameEn:i.name_en,descriptionEs:i.description_es,descriptionEn:i.description_en,priceMinor:i.price_minor,price:menuPriceBreakdown(Number(i.price_minor),pricing),dietary:JSON.parse(i.dietary as string),
     availability:i.availability,availableFrom:hhmm(i.available_from),availableUntil:hhmm(i.available_until),photoUrl:i.photo_url,photoAltEs:i.photo_alt_es,photoAltEn:i.photo_alt_en},l=dishes.get(i.section_id);
    if(l)l.push(one);else dishes.set(i.section_id,[one]);
   }
   return {slug:p.slug,name:p.name,currency:p.currency,pricing,updatedAt:s.updated_at,
    sections:sections!.filter(c=>dishes.has(c.id)).map(c=>({nameEs:c.name_es,nameEn:c.name_en,descriptionEs:c.description_es,descriptionEn:c.description_en,items:dishes.get(c.id)}))} as unknown as PublicMenu;}},
};

/** The asked blocks of a public place, all of one moment and in one question, or null: ask the database. */
export async function placePartsFromCopy<K extends PartName>(slug:string,parts:readonly K[]):Promise<Pick<PlaceParts,K>|null>{
 return await answer(async()=>{
  const now=Date.now(),asked=parts.map(k=>PARTS[k].queries(slugOf(slug),now));
  const got=await queryArea('ficha','place',[{sql:`select p.id,p.slug,p.name,p.status,p.vertical_id,p.claim_status,p.currency,exists(select 1 from dir_place_managers m where m.place_id=p.id and m.status='active') managed from dir_places p where p.slug=?1 and ${PUBLIC}`,args:[slug]},...asked.flat()]);
  const place=got?.[0]![0];if(!place)return null;
  let at=1;
  return Object.fromEntries(parts.map((k,i)=>{const rows=got!.slice(at,at+=asked[i]!.length);return [k,(PARTS[k] as Part<unknown>).make(rows,place,now)];})) as Pick<PlaceParts,K>;
 })??null;
}

/** dir_place_photo_object for anyone: an approved photo of a public place. What the team may see besides is asked to the database. */
async function photo(a:Args){
 if(a.p_staff)throw new Ask();
 const got=await queryArea('ficha','photo',[{sql:`select m.path_1600,m.path_800,m.path_320,m.status,m.photo_store,m.attribution from dir_place_media m join dir_places p on p.id=m.place_id where m.id=?1 and m.origin<>'seed' and m.status='active' and ${PUBLIC}`,args:[uuid(a.p_id)]}]);
 const m=got?.[0]![0];if(!m)return undefined;
 return {path1600:m.path_1600,path800:m.path_800,path320:m.path_320,status:m.status,store:m.photo_store,attribution:m.attribution===null?null:JSON.parse(m.attribution as string)};
}

/** dir_brand_public: a brand in use with its public branches, or the one it was merged into. */
async function brand(a:Args){
 const slug=slugOf(a.p_slug),got=await queryArea('ficha','brand',[
  {sql:'with recursive m(id,merged_into,n) as(select id,merged_into,0 from dir_brands where slug=?1 union all select b.id,b.merged_into,m.n+1 from m join dir_brands b on b.id=m.merged_into where m.n<20) select b.* from m join dir_brands b on b.id=m.id order by m.n',args:[slug]},
  {sql:`select p.slug,p.name,p.vertical_id,p.admin_area_1,p.admin_area_2,p.locality,p.lat,p.lng,p.rating_avg,p.rating_count from dir_brands b join dir_place_brands pb on pb.brand_id=b.id join dir_places p on p.id=pb.place_id where b.slug=?1 and b.status='active' and ${PUBLISHED} and ${PUBLIC}`,args:[slug]}]);
 const b=got?.[0]![0],last=got?.[0]!.at(-1);if(!b||last!.status!=='active')return undefined;
 if(last!==b)return {mergedInto:last!.slug};
 const br=got![1]!;if(!br.length)return undefined;
 br.sort((x,y)=>(x.admin_area_1===null?1:0)-(y.admin_area_1===null?1:0)||textOrder(x.admin_area_1??'',y.admin_area_1??'')||textOrder(x.name,y.name)||textOrder(x.slug,y.slug));
 const distinct=(k:string)=>[...new Set(br.map(p=>p[k]).filter(x=>x!==null))].sort(textOrder);
 // In hundredths, as the exact decimals of the database: halves go up.
 const rated=br.filter(p=>Number(p.rating_count)>0),count=rated.reduce((n,p)=>n+Number(p.rating_count),0),sum=rated.reduce((n,p)=>n+Math.round(Number(p.rating_avg)*100)*Number(p.rating_count),0);
 return {...brandInfo(b),claimed:b.claim_status==='claimed',claimPending:b.claim_status==='claim_pending',branchCount:br.length,rating:{average:count?Math.floor((2*sum+count)/(2*count))/100:null,count},verticals:distinct('vertical_id'),provinces:distinct('admin_area_1'),
  branches:br.map(p=>({slug:p.slug,name:p.name,vertical:p.vertical_id,province:p.admin_area_1,area:area(p.locality,p.admin_area_2,p.admin_area_1),lat:p.lat,lng:p.lng,rating:p.rating_avg,ratingCount:p.rating_count}))} as PublicBrand;
}

/** dir_events_public: the events in force of every public place, by date. */
async function eventsPage(a:Args){
 const from=(a.p_from??day(costaRica(Date.now()))) as string,province=a.p_province??null,vertical=a.p_vertical??null,limit=Math.min(Math.max(Number(a.p_limit??30),1),60),offset=Math.min(Math.max(Number(a.p_offset??0),0),5000);
 const start=typeof from==='string'&&/^\d{4}-\d\d-\d\d$/.test(from)?Date.parse(`${from}T06:00:00Z`):NaN;
 if(Number.isNaN(start)||day(new Date(start))!==from||!Number.isSafeInteger(limit)||!Number.isSafeInteger(offset))throw new Ask();
 // An event lasts 14 days at most: older ones need not be read.
 const IN_FORCE=`dir_events e join dir_places p on p.id=e.place_id where ${VISIBLE_EVENT} and e.starts_at>=?2 and coalesce(e.ends_at,e.starts_at)>=?1 and ${PUBLISHED}`,since=[time(start),time(start-15*DAY)];
 const ASKED=`${IN_FORCE} and(?3 is null or p.admin_area_1=?3) and(?4 is null or p.vertical_id=?4) and ${PUBLIC}`;
 const got=await queryArea('ficha','events',[{sql:`select count(*) n from ${ASKED}`,args:[...since,province,vertical]},{sql:`select distinct p.admin_area_1 a from ${IN_FORCE} and p.admin_area_1 is not null`,args:since},
  {sql:`select e.id,e.title,e.starts_at,e.ends_at,e.price_text,e.description,p.slug,p.name,p.vertical_id,p.locality,p.admin_area_1 from ${ASKED} order by e.starts_at,e.id limit ?5 offset ?6`,args:[...since,province,vertical,limit,offset]}]);
 if(!got)return undefined;
 return {from,total:got[0]![0]!.n,provinces:got[1]!.map(r=>r.a).sort(textOrder),items:got[2]!.map(e=>({...event(e),place:{slug:e.slug,name:e.name,vertical:e.vertical_id,province:e.admin_area_1,area:area(e.locality,e.admin_area_1)}}))} as PublicEventsPage;
}

const part=(k:PartName)=>async(a:Args)=>{const p=await placePartsFromCopy(a.p_slug as string,[k]);return p?p[k]:undefined;};
const READERS:Record<string,(a:Args)=>Promise<unknown>>={dir_place_brand_public:part('brand'),dir_place_events_public:part('events'),dir_order_link_public:part('order'),dir_place_about_public:part('about'),dir_place_offers_public:part('offers'),
 dir_reservation_public_config:part('reservation'),dir_place_menu_public:part('menu'),dir_place_photo_object:photo,dir_brand_public:brand,dir_events_public:eventsPage};
/** The answer to one of those functions, or undefined: ask the database. */
export const placeAnswerFromCopy=async(name:string,args:Args):Promise<unknown>=>Object.hasOwn(READERS,name)?answer(()=>READERS[name]!(args)):undefined;

/** See place.ts. Only the photos of `actor`. */
export async function photosByFromCopy(actor:string):Promise<{id:string;status:string;dir_places:{name:string;slug:string}}[]|null>{
 const got=await queryArea('ficha','own photos',[{sql:"select m.id,m.status,p.name,p.slug from dir_place_media m join dir_places p on p.id=m.place_id where m.uploader_id=?1 and m.kind='photo' and m.status<>'removed' order by m.created_at desc limit 12",args:[actor]}]);
 return got&&got[0]!.map(m=>({id:m.id as string,status:m.status as string,dir_places:{name:m.name as string,slug:m.slug as string}}));
}
