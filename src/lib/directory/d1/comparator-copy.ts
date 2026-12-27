import 'server-only';
import {despuesDeResponder} from '@/lib/after-response';
import {queryArea} from '@/lib/data-d1';
import {database} from '@/lib/data-d1/copy';
import {textOrder} from '@/lib/data-d1/read';
import type {CompareSort,CompareVertical,OnlineRow,PriceComparison,PriceHistory,PriceOffer,PriceOverview,PricePoint,PriceSearchResult} from '../price-compare';
import type {ListedItem} from './comparator';
import {dirNormalize} from './encode';
import {Ask,answer} from './private-copy';
import {nowText,shownPrice} from './prices-copy';

// The price comparator from its private copy in Cloudflare D1 (docs/infra/comparador-d1.md): the same answers as public_price_search and
// public_price_compare (migration 279), public_price_overview and public_price_history (290), the prices of the stores (761) and price_offers_comparable
// (797). Off unless COMPARE_D1_SYNC and COMPARE_D1_READ and the copies of the places, the sources and the prices are 1, and `scope` in D1 is not `off`.
// Only comparator.ts calls them. Every query filters what may be seen: published prices of public places, active products, never one with a prescription.
type Row=Record<string,unknown>;
type Args=Record<string,unknown>;
type Query={sql:string;args:unknown[]};
type Read<T>={queries:Query[];build:(rows:Row[][])=>T};
type Answer={data:unknown;error:{code?:string}|null};

const KINDS=['grocery','medicine','generic'],MANY=3000,DAY_MS=86_400_000;
const VISIBLE="p.status='published' and v.active=1 and(v.requires_license=0 or p.verification_level='license_verified')";
const PLACED='cross join dir_places p on p.id=o.place_id cross join dir_verticals v on v.id=p.vertical_id';
/** ?1 is now. */
const VALID='(o.valid_to is null or o.valid_to>?1) and o.stale_after>?1',TODAY=`o.valid_from<=?1 and ${VALID}`;
const SHOWN='i.active=1 and i.rx_required=0';
const kindsOf=(v:CompareVertical|null)=>v==='pharmacy'?"i.kind in('medicine','generic')":v==='grocery'?"i.kind in('grocery','generic')":"i.kind in('grocery','medicine','generic')";
const normUnit=(u:unknown)=>u==='g'?'kg':u==='ml'?'l':u as string;
const byName=(a:Row,b:Row)=>textOrder(a.name,b.name)||textOrder(a.slug,b.slug);

// ── What the database checks of what it is asked ──
const SLUG=/^[a-z0-9](?:[a-z0-9-]{1,78}[a-z0-9])$/;
const words=(v:unknown):string|null=>v==null?null:typeof v==='string'?v:(()=>{throw new Ask();})();
const whole=(v:unknown,otherwise:number)=>v==null?otherwise:Number.isSafeInteger(v)?v as number:(()=>{throw new Ask();})();
const between=(n:number,low:number,high:number)=>Math.max(low,Math.min(n,high));
const isVertical=(v:string|null):v is CompareVertical|null=>v===null||v==='grocery'||v==='pharmacy';
/** price_gtin_ok(): a code of 8, 12, 13 or 14 digits with its check digit. */
export function gtinOk(code:string):boolean{
 if(!/^(?:[0-9]{8}|[0-9]{12,14})$/.test(code))return false;
 const d=[...code.padStart(14,'0')].map(Number),sum=d.slice(0,13).reduce((n,x,i)=>n+x*(i%2?1:3),0);
 return (10-sum%10)%10===d[13];
}
/** round(price/price_norm_qty(unit,quantity),2) as the database does it: exact, a half goes up. `price` has 2 decimals and `quantity` 4. */
export function normalizedPrice(price:number,unit:unknown,quantity:number):number{
 const two=BigInt(2),top=BigInt(Math.round(price*100))*BigInt(unit==='g'||unit==='ml'?10_000_000:10_000),under=BigInt(Math.round(quantity*10_000));
 return Number((two*top+under)/(two*under))/100;
}
const normQty=(unit:unknown,quantity:number)=>unit==='g'||unit==='ml'?quantity/1000:quantity;
const itemOf=(r:Row)=>({slug:r.slug,kind:r.kind,name:r.name,presentation:r.presentation,brand:r.brand,category:r.category,gtin:r.gtin,unitBase:r.unit_base,unitQty:r.unit_qty,normalizedUnit:normUnit(r.unit_base)});

/** public_price_search: every word is in the product, or its bar code. Exact ones first, then those in more places, then by name. */
function search(a:Args):Read<PriceSearchResult|null>{
 const q=words(a.p_q),v=words(a.p_vertical),limit=between(whole(a.p_limit,20),1,50);
 if(!isVertical(v))return {queries:[],build:()=>null};
 const text=dirNormalize([...q??''].slice(0,100).join('')),digits=(q??'').replace(/\s/g,''),code=gtinOk(digits)?digits:null;
 if(text.length<2&&!code)return {queries:[],build:()=>({q,items:[]} as unknown as PriceSearchResult)};
 return {queries:[{sql:`select i.slug,i.kind,i.name,i.presentation,c.brand,c.category,i.gtin,i.unit_base,i.unit_qty,(select count(distinct o.place_id) from price_published o ${PLACED} where o.item_id=i.id and ${TODAY} and ${VISIBLE} and(?2 is null or p.vertical_id=?2)) offers`
  +` from price_catalog c cross join price_items i on i.id=c.item_id where ${SHOWN} and ${kindsOf(v)} and(i.gtin=?3 or(json_array_length(?4)>0 and not exists(select 1 from json_each(?4) w where instr(c.search_norm,w.value)=0))) limit ${MANY+1}`,
  args:[nowText(),v,code,JSON.stringify(text.split(' ').filter(Boolean))]}],
 build:([found])=>{
  if(found!.length>MANY)throw new Ask();
  const exact=(r:Row)=>+((code!==null&&r.gtin===code)||dirNormalize(r.name as string)===text);
  const rows=found!.map(r=>({r,exact:exact(r)})).sort((x,y)=>y.exact-x.exact||byName(x.r,y.r)).slice(0,limit)
   .sort((x,y)=>y.exact-x.exact||(y.r.offers as number)-(x.r.offers as number)||byName(x.r,y.r));
  return {q,vertical:v,items:rows.map(({r})=>({...itemOf(r),offers:r.offers}))} as PriceSearchResult;
 }};
}

/** public_price_overview: the categories with how many products have a price today, and the products of one of them (or those that have a price). */
function overview(a:Args):Read<PriceOverview|null>{
 const v=words(a.p_vertical),category=words(a.p_category),limit=between(whole(a.p_limit,12),1,60),now=nowText();
 if(!isVertical(v)||(category!==null&&!/^[a-z][a-z0-9_]{1,39}$/.test(category)))return {queries:[],build:()=>null};
 return {queries:[{sql:`select i.id,i.slug,i.kind,i.name,i.presentation,c.brand,c.category,i.gtin,i.unit_base,i.unit_qty from price_catalog c cross join price_items i on i.id=c.item_id where ${SHOWN} and ${kindsOf(v)} limit ${MANY+1}`,args:[]},
  {sql:`select o.item_id,count(distinct o.place_id) offers,min(o.price) price from price_published o ${PLACED} where o.currency='CRC' and ${TODAY} and ${VISIBLE} and(?2 is null or p.vertical_id=?2) group by o.item_id`,args:[now,v]}],
 build:([items,prices])=>{
  if(items!.length>MANY)throw new Ask();
  const priced=new Map(prices!.map(r=>[r.item_id,r])),all=items!.map(r=>({r,offers:Number(priced.get(r.id)?.offers??0),price:priced.get(r.id)?.price as number|undefined}));
  const groups=new Map<string,typeof all>();for(const x of all){const c=x.r.category as string;groups.set(c,[...groups.get(c)??[],x]);}
  const categories=[...groups].map(([c,l])=>({category:c,vertical:(l.every(x=>x.r.kind==='medicine')?'pharmacy':l.every(x=>x.r.kind==='grocery')?'grocery':'mixed') as 'pharmacy'|'grocery'|'mixed',items:l.length,priced:l.filter(x=>x.offers>0).length}))
   .sort((x,y)=>y.priced-x.priced||y.items-x.items||textOrder(x.category,y.category));
  const shown=all.filter(x=>category===null?x.offers>0:x.r.category===category).sort((x,y)=>y.offers-x.offers||byName(x.r,y.r)).slice(0,limit);
  return {asOf:now,vertical:v,category,categories,items:shown.map(x=>({...itemOf(x.r),offers:x.offers,minPrice:x.price??null,minUnitPrice:x.price===undefined?null:normalizedPrice(x.price,x.r.unit_base,x.r.unit_qty as number)})),
   totals:{items:all.length,priced:all.filter(x=>x.offers>0).length,offers:all.reduce((n,x)=>n+x.offers,0)}} as PriceOverview;
 }};
}

/** The product, or null when it is not one that the comparator shows. One that is not here at all may be new: the database says. */
const ITEM='select i.id,i.slug,i.kind,i.name,i.presentation,i.gtin,i.unit_base,i.unit_qty,i.active,i.rx_required,c.item_id listed,c.brand,c.category from price_items i left join price_catalog c on c.item_id=i.id where i.slug=?1';
function listed(rows:Row[]):Row|null{
 const i=rows[0];if(!i)throw new Ask();
 return i.active===1&&i.rx_required===0&&KINDS.includes(i.kind as string)&&i.listed!==null?i:null;
}
const inProvince=(name:string|null)=>{const p=dirNormalize(name)||null;return (r:Row)=>p===null||dirNormalize(r.admin_area_1 as string|null)===p;};

/** public_price_compare: of each place, its best price that is valid now or, without one, the last that was published. */
function compare(a:Args):Read<PriceComparison|null>{
 const slug=words(a.p_item_slug),province=words(a.p_province),v=words(a.p_vertical),sort=(words(a.p_sort)??'unit_price') as CompareSort,limit=between(whole(a.p_limit,60),1,200),now=nowText();
 const [low,high]=[a.p_price_min,a.p_price_max].map(x=>x==null?null:typeof x==='number'&&x>=0&&x<100_000_000?x:(()=>{throw new Ask();})()) as [number|null,number|null];
 if(low!==null&&high!==null&&low>high)throw new Ask();// the database answers its own error
 if(slug===null||!SLUG.test(slug)||!['unit_price','price','place'].includes(sort)||!isVertical(v))return {queries:[],build:()=>null};
 return {queries:[{sql:ITEM,args:[slug]},
  {sql:`select * from(select x.*,row_number() over(partition by x.place_id order by x.valid desc,case when x.valid then case x.confidence when 'official' then 1 when 'business' then 2 when 'community_verified' then 3 else 4 end end,x.valid_from desc,x.observed_at desc) turn`
   +` from(select o.*,${VALID} valid,i.unit_base,i.unit_qty,p.slug place_slug,p.name place_name,p.vertical_id,p.admin_area_1,p.admin_area_2,p.locality,s.name source_name,s.attribution,case when s.public_attribution=1 then s.url end url`
   +` from price_items i cross join price_published o on o.item_id=i.id ${PLACED} left join dir_data_sources s on s.id=o.source_id where i.slug=?2 and o.valid_from<=?1 and ${VISIBLE} and(?3 is null or p.vertical_id=?3)) x) where turn=1`,args:[now,slug,v]}],
 build:([item,found])=>{
  const i=listed(item!);if(!i)return null;
  const best=found!.filter(inProvince(province)).filter(r=>(low===null||(r.price as number)>=low)&&(high===null||(r.price as number)<=high))
   .map(r=>({r,unit:normalizedPrice(r.price as number,i.unit_base,i.unit_qty as number),name:dirNormalize(r.place_name as string)}));
  // Where an official file comes from is not copied.
  if(best.some(x=>x.r.source_kind==='official_meic'))throw new Ask();
  const key=(x:typeof best[number])=>sort==='price'?x.r.price as number:sort==='unit_price'?x.unit:0;
  const ranked=[...best].sort((x,y)=>(y.r.valid as number)-(x.r.valid as number)||textOrder(x.r.currency,y.r.currency)||key(x)-key(y)||textOrder(x.name,y.name)||textOrder(x.r.place_slug,y.r.place_slug)).slice(0,limit);
  const offers=ranked.map(({r,unit})=>({place:{slug:r.place_slug,name:r.place_name,vertical:r.vertical_id,province:r.admin_area_1,canton:r.admin_area_2,locality:r.locality},unitPrice:unit,observation:shownPrice(r,now),provenance:null}) as PriceOffer);
  const areas=new Map<unknown,number[]>();for(const x of best)if(x.r.valid===1&&x.r.currency==='CRC')areas.set(x.r.admin_area_1,[...areas.get(x.r.admin_area_1)??[],Math.round(x.unit*100)]);
  const regions=[...areas].map(([area,cents])=>{
   const l=[...cents].sort((x,y)=>x-y),half=(l.length-1)/2;
   return {province:(area as string|null)??'',offers:l.length,minUnitPrice:l[0]!/100,medianUnitPrice:Math.floor((l[Math.floor(half)]!+l[Math.ceil(half)]!+1)/2)/100,maxUnitPrice:l.at(-1)!/100};
  }).sort((x,y)=>textOrder(x.province,y.province));
  return {item:{...itemOf(i),normalizedQty:normQty(i.unit_base,i.unit_qty as number)},asOf:now,province,vertical:v,sort,priceMin:low,priceMax:high,total:best.length,offers,regions} as PriceComparison;
 }};
}

/** public_price_history: the lowest price of each day in Costa Rica, always six hours behind. A replaced price counts until the one that replaced it. */
function history(a:Args):Read<PriceHistory|null>{
 const slug=words(a.p_item_slug),province=words(a.p_province),v=words(a.p_vertical),n=between(whole(a.p_days,90),7,180),now=nowText();
 if(slug===null||!SLUG.test(slug)||!isVertical(v))return {queries:[],build:()=>null};
 const today=Date.parse(`${new Date(Date.parse(now)-6*3_600_000).toISOString().slice(0,10)}T00:00:00Z`),day=(back:number)=>new Date(today-back*DAY_MS).toISOString().slice(0,10),begins=(d:string)=>`${d}T06:00:00+00:00`;
 const prices=(table:string,replaced:string,more:string)=>`select o.price,o.valid_from,o.valid_to,o.stale_after,${replaced} replaced_at,p.admin_area_1 from price_items i cross join ${table} o on o.item_id=i.id ${PLACED} where i.slug=?2 and o.valid_from<=?1 and o.stale_after>?4 and ${VISIBLE} and(?3 is null or p.vertical_id=?3)${more}`;
 return {queries:[{sql:ITEM,args:[slug]},{sql:`${prices('price_published','null'," and o.currency='CRC'")} union all ${prices('price_replaced','o.replaced_at',' and o.replaced_at>?4')}`,args:[now,slug,v,begins(day(n-1))]}],
 build:([item,found])=>{
  const i=listed(item!);if(!i)return null;
  const rows=found!.filter(inProvince(province)) as {price:number;valid_from:string;valid_to:string|null;stale_after:string;replaced_at:string|null}[],points:PricePoint[]=[];
  for(let back=n-1;back>=0;back--){
   const d=day(back),from=begins(d),to=begins(day(back-1));let price=Infinity;
   for(const o of rows)if(o.price<price&&o.valid_from<to&&(o.valid_to===null||o.valid_to>from)&&o.stale_after>from&&(o.replaced_at===null||o.replaced_at>from))price=o.price;
   if(price<Infinity)points.push({day:d,price,unitPrice:normalizedPrice(price,i.unit_base,i.unit_qty as number)});
  }
  let low30:PricePoint|null=null;for(const p of points)if(p.day>day(30)&&(!low30||p.price<=low30.price))low30=p;
  return {item:slug,asOf:now,days:n,province,vertical:v,points,low30} as PriceHistory;
 }};
}
const READERS:Record<string,[what:string,read:(a:Args)=>Read<unknown>]>={public_price_search:['buscar',search],public_price_overview:['portada',overview],public_price_compare:['producto',compare],public_price_history:['historial',history]};

/** price_offers_current with its store and its product, those that are recent. The `+` keeps D1 on the index of the recent ones: the old ones are not looked at. */
function offers(slugs:string[]|null,catalogued:boolean):Read<OnlineRow[]>{
 const now=Date.now(),from=slugs?'(select distinct value slug from json_each(?3)) w cross join price_items i on i.slug=w.slug cross join price_offers_current o on o.item_id=i.id':'price_offers_current o cross join price_items i on i.id=o.item_id';
 return {queries:[{sql:`select o.price,o.regular_price,o.source_url,o.observed_at,o.store_id,s.name store,s.vertical_id,i.slug,i.kind,i.name,i.presentation,i.gtin,i.unit_base,i.unit_qty${catalogued?',c.brand,c.category':''}`
  +` from ${from} cross join price_stores s on s.id=o.store_id${catalogued?' cross join price_catalog c on c.item_id=i.id':''} where o.stale_after>?1 and o.observed_at>?2 and s.active=1 and ${SHOWN} order by +o.item_id,o.store_id limit 6000`,
  args:[iso(now),iso(now-3*DAY_MS),...slugs?[JSON.stringify(slugs)]:[]]}],
 build:([rows])=>rows!.map(r=>({price:r.price,regular_price:r.regular_price,source_url:r.source_url,observed_at:r.observed_at,store_id:r.store_id,price_stores:{name:r.store,vertical_id:r.vertical_id},
  price_items:{slug:r.slug,kind:r.kind,name:r.name,presentation:r.presentation,gtin:r.gtin,unit_base:r.unit_base,unit_qty:r.unit_qty,...catalogued?{price_catalog:{brand:r.brand,category:r.category}}:{}}}) as OnlineRow)};
}
const iso=(ms:number)=>new Date(ms).toISOString().replace('Z','+00:00');

// ── Who answers ──
/** `scope` goes in the same trip as the rows, so that a change of it is seen in the next answer. Undefined: the copy does not know, or is `off`. */
const take=<T>(what:string,read:()=>Read<T>,shared=false):Promise<{on:boolean;value:T}|undefined>=>answer(async()=>{
 const {queries,build}=read(),got=await queryArea('comparador',what,[{sql:"select v from copy_state where area='comparador' and k='scope' and v in('all','compare')",args:[]},...queries],shared);
 if(!got||!got[0]!.length)throw new Ask();
 return {on:got[0]![0]!.v==='all',value:build(got.slice(1))};
});
/** The same content, without the moment of the answer and without the order of the keys. */
const text=(x:unknown):string=>Array.isArray(x)?`[${x.map(text)}]`:x&&typeof x==='object'?`{${Object.entries(x).filter(([k,v])=>k!=='asOf'&&v!==undefined).sort(([a],[b])=>a<b?-1:1).map(([k,v])=>`${JSON.stringify(k)}:${text(v)}`)}}`:JSON.stringify(x??null);
/** One count a day in message_shadow (0029): neither what was asked nor by whom. */
function count(what:string,same:boolean):void{
 despuesDeResponder((async()=>{
  await (await database())?.prepare('insert into message_shadow(day,what,n) values(?1,?2,1) on conflict(day,what) do update set n=n+1').bind(new Date().toISOString().slice(0,10),same?`comparador_${what}_igual`:`dif_comparador_${what}`).run();
 })(),'comparador');
}

export async function readerFromCopy(name:string,args:Args,ask:()=>PromiseLike<Answer>):Promise<Answer>{
 const reader=Object.hasOwn(READERS,name)?READERS[name]:undefined,mine=reader&&await take(reader[0],()=>reader[1](args)).catch(()=>undefined);
 if(mine?.on)return {data:mine.value,error:null};
 const theirs=await ask();if(mine&&!theirs.error)count(reader![0],text(mine.value)===text(theirs.data));
 return theirs;
}
export async function offersFromCopy(slugs:string[]|null,catalogued:boolean,ask:()=>Promise<{rows:OnlineRow[];whole:boolean}>):Promise<OnlineRow[]>{
 const mine=await take('tiendas',()=>offers(slugs,catalogued)).catch(()=>undefined);
 if(mine?.on)return mine.value;
 const theirs=await ask();
 if(mine&&theirs.whole)count('tiendas',text(mine.value.map(plain).sort())===text(theirs.rows.map(plain).sort()));
 return theirs.rows;
}
/** What the pages use of a row of either side. */
const plain=({price,regular_price,source_url,observed_at,store_id,price_stores:s,price_items:i}:OnlineRow)=>text([Number(price),regular_price==null?null:Number(regular_price),source_url,Date.parse(observed_at),store_id,s.name,s.vertical_id,i.slug,i.kind,i.name,i.presentation,i.gtin,i.unit_base,Number(i.unit_qty),i.price_catalog?.brand,i.price_catalog?.category]);
type Items={data:ListedItem[]|null;error:{code?:string}|null};
export async function itemsFromCopy(slugs:string[],ask:()=>PromiseLike<Items>):Promise<Items>{
 const mine=await take<ListedItem[]>('lista',()=>({queries:[{sql:`select i.slug,i.name,i.presentation,i.kind from(select distinct value slug from json_each(?1)) w cross join price_items i on i.slug=w.slug where ${SHOWN}`,args:[JSON.stringify(slugs)]}],build:([rows])=>rows! as ListedItem[]})).catch(()=>undefined);
 if(mine?.on)return {data:mine.value,error:null};
 const theirs=await ask(),sorted=(l:ListedItem[])=>text(l.map(x=>text(x)).sort());if(mine&&!theirs.error)count('lista',sorted(mine.value)===sorted(theirs.data??[]));
 return theirs;
}
export async function comparableFromCopy(ask:()=>Promise<boolean>):Promise<boolean>{
 const now=nowText(),mine=await take('menu',()=>({queries:[
  {sql:`select 1 from price_published o cross join price_items i on i.id=o.item_id cross join price_catalog c on c.item_id=i.id ${PLACED} where o.currency='CRC' and ${TODAY} and ${SHOWN} and ${kindsOf(null)} and ${VISIBLE} group by o.item_id having count(distinct o.place_id)>1 limit 1`,args:[now]},
  {sql:'select 1 from price_offers_current o cross join price_catalog c on c.item_id=o.item_id where o.stale_after>?1 group by +o.item_id having count(*)>1 limit 1',args:[now]}],build:r=>r.some(x=>x.length>0)}),true).catch(()=>undefined);
 if(mine?.on)return mine.value;
 const theirs=await ask();if(mine)count('menu',mine.value===theirs);
 return theirs;
}
