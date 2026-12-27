import 'server-only';
import {createAdminClient} from '@/lib/supabase/admin';
import {listedItems,readComparator,storeOffers} from './d1/comparator';
import {readPrices} from './d1/prices';
import {basketTotals,normQty,type Basket,type BasketItem,type CompareSort,type ListEntry,type CompareVertical,type OnlineOffer,type OnlineRow,type PriceComparison,type PriceHistory,type PriceOverview,type PriceOverviewItem,type PriceSearchResult} from './price-compare';
import type {PublicPriceCurrent} from './price-schemas';

// LOCAL PRO ONLY (multivertical P3): server readers of the price comparison (service role, like every directory
// reader). Used by /precios and by the assistant tools (never through the HTTP API). Prescription medicines are
// filtered in SQL (Decreto 36868-S); the order is computed in SQL from price only (never payment).
export type PriceReadError={ok:false;reason:'unavailable'};

export async function searchPriceItems(q:string,vertical:CompareVertical|null,limit=20):Promise<{ok:true;result:PriceSearchResult}|PriceReadError>{
 const r=await readComparator(createAdminClient()).rpc('public_price_search',{p_q:q,p_vertical:vertical,p_limit:limit});
 if(r.error){console.error('[precios] search failed',(r.error as {code?:string}).code);return {ok:false,reason:'unavailable'};}
 const result=(r.data as PriceSearchResult|null)??{q,vertical,items:[]};
 if(result.items.length){
  const agg=aggregate(forVertical(await readOnline(result.items.map(i=>i.slug)),vertical));
  for(const i of result.items){const a=agg.get(i.slug);if(a){i.offers+=a.stores.size;i.minPrice=a.minPrice;i.maxPrice=a.maxPrice;i.bestStore=a.bestStore;i.minUnitPrice=a.minUnit;}}
 }
 return {ok:true,result};
}

export async function comparePrices(item:string,{province=null,vertical=null,sort='unit_price',limit=60,priceMin=null,priceMax=null}
 :{province?:string|null;vertical?:CompareVertical|null;sort?:CompareSort;limit?:number;priceMin?:number|null;priceMax?:number|null}={})
 :Promise<{ok:true;result:PriceComparison|null}|PriceReadError|{ok:false;reason:'invalid'}>{
 const [r,web]=await Promise.all([
  readComparator(createAdminClient()).rpc('public_price_compare',{p_item_slug:item,p_province:province,p_vertical:vertical,p_sort:sort,p_limit:limit,p_price_min:priceMin,p_price_max:priceMax}),
  readOnline([item]),
 ]);
 if(r.error){
  const code=(r.error as {code?:string}).code;if(code==='22023')return {ok:false,reason:'invalid'};
  console.error('[precios] compare failed',code);return {ok:false,reason:'unavailable'};
 }
 // Online prices are chain-wide (no place), so the province filter does not hide them; type and price range do.
 const rows=forVertical(web,vertical).filter(o=>(priceMin==null||Number(o.price)>=priceMin)&&(priceMax==null||Number(o.price)<=priceMax));
 let result=r.data as PriceComparison|null;
 const it=rows[0]?.price_items;
 // An item with online prices but no catalogue row yet: the same header, built from the item itself.
 if(!result&&it&&(it.kind==='grocery'||it.kind==='medicine'||it.kind==='generic'))result={item:{slug:it.slug,kind:it.kind,name:it.name,presentation:it.presentation,brand:null,
  category:'',gtin:it.gtin,unitBase:it.unit_base,unitQty:Number(it.unit_qty),normalizedUnit:normUnit(it.unit_base),normalizedQty:normQty(it.unit_base,Number(it.unit_qty))},
  asOf:new Date().toISOString(),province,vertical,sort,total:0,offers:[],regions:[]};
 if(result)result.online=rows.map(toOffer);
 return {ok:true,result};
}

/** Landing of /precios: categories with product counts and the products of one category (or those with prices). */
export async function priceOverview(vertical:CompareVertical|null,category:string|null,limit=12):Promise<{ok:true;result:PriceOverview|null}|PriceReadError>{
 const [r,web]=await Promise.all([readComparator(createAdminClient()).rpc('public_price_overview',{p_vertical:vertical,p_category:category,p_limit:limit}),readOnline(null,true)]);
 if(r.error){console.error('[precios] overview failed',(r.error as {code?:string}).code);return {ok:false,reason:'unavailable'};}
 const o=r.data as PriceOverview|null;
 if(!o)return {ok:true,result:o};
 // Merge the online prices (catalogued items only, so every card opens a comparison). The products already priced by
 // a place are those listed by the reader (the landing lists every one of them while there are fewer than `limit`).
 const rows=forVertical(web,vertical).filter(w=>!vertical||(vertical==='pharmacy')===(w.price_items.kind==='medicine')||w.price_items.kind==='generic'),agg=aggregate(rows);
 const listed=new Map(o.items.map(i=>[i.slug,i]));
 const onlineOnly=[...agg.values()].filter(a=>!(listed.get(a.item.slug)?.offers));
 o.totals.priced+=onlineOnly.length;o.totals.offers+=rows.length;o.totals.stores=new Set(rows.map(r=>r.store_id)).size;
 for(const a of onlineOnly){const c=o.categories.find(x=>x.category===a.category);if(c)c.priced++;}
 for(const a of agg.values()){
  if(category&&a.category!==category)continue;
  const i=listed.get(a.item.slug);
  if(i){i.offers+=a.stores.size;i.minPrice=i.minPrice==null?a.minPrice:Math.min(i.minPrice,a.minPrice);i.minUnitPrice=i.minUnitPrice==null?a.minUnit:Math.min(i.minUnitPrice,a.minUnit);
   i.maxPrice=a.maxPrice;i.bestStore=a.minPrice<=i.minPrice?a.bestStore:null;}
  else o.items.push({...a.item,offers:a.stores.size,minPrice:a.minPrice,minUnitPrice:a.minUnit,maxPrice:a.maxPrice,bestStore:a.bestStore});
 }
 // 2026-12-12: the biggest difference between stores first (what a visitor saves), then the most offers, then the name.
 const gap=(i:PriceOverviewItem)=>i.maxPrice!=null&&i.minPrice!=null?i.maxPrice-i.minPrice:0;
 o.items=o.items.sort((a,b)=>gap(b)-gap(a)||b.offers-a.offers||a.name.localeCompare(b.name,'es')).slice(0,limit);
 return {ok:true,result:o};
}

// ---------------------------------------------------------------- online store prices (price_offers_current, 761)
const normUnit=(u:string)=>u==='g'?'kg':u==='ml'?'l':u;
const ITEM_COLS='slug,kind,name,presentation,gtin,unit_base,unit_qty,active,rx_required';
/** Fresh online offers (stale_after and observed in the last 3 days; older ones are hidden), of some items or of every
 *  catalogued item (`catalogued`). A failure only hides the online prices. */
const readOnline=(slugs:string[]|null,catalogued=false)=>storeOffers(slugs,catalogued,()=>onlineFromDatabase(slugs,catalogued));
async function onlineFromDatabase(slugs:string[]|null,catalogued:boolean):Promise<{rows:OnlineRow[];whole:boolean}>{
 const now=Date.now(),out:OnlineRow[]=[];
 const cols=`price,regular_price,source_url,observed_at,store_id,price_stores!inner(name,vertical_id,active),price_items!inner(${ITEM_COLS}${catalogued?',price_catalog!inner(brand,category)':''})`;
 for(let from=0;from<6000;from+=1000){
  let q=createAdminClient().from('price_offers_current').select(cols).gt('stale_after',new Date(now).toISOString()).gt('observed_at',new Date(now-3*864e5).toISOString())
   .eq('price_stores.active',true).eq('price_items.active',true).eq('price_items.rx_required',false);
  if(slugs)q=q.in('price_items.slug',slugs);
  const {data,error}=await q.order('item_id').order('store_id').range(from,from+999);
  if(error){console.error('[precios] online offers failed',(error as {code?:string}).code);return {rows:out,whole:false};}
  out.push(...(data as unknown as OnlineRow[]));
  if(!data||data.length<1000)break;
 }
 return {rows:out,whole:true};
}
const forVertical=(rows:OnlineRow[],vertical:CompareVertical|null)=>vertical?rows.filter(o=>o.price_stores.vertical_id===vertical):rows;
function toOffer(o:OnlineRow):OnlineOffer{
 const price=Number(o.price),i=o.price_items;
 return {storeId:o.store_id,store:o.price_stores.name,vertical:o.price_stores.vertical_id,price,regularPrice:o.regular_price==null?null:Number(o.regular_price),
  unitPrice:Math.round(price/normQty(i.unit_base,Number(i.unit_qty))*100)/100,sourceUrl:o.source_url,observedAt:o.observed_at};
}
type Agg={item:Omit<PriceOverviewItem,'offers'|'minPrice'|'minUnitPrice'>;category:string;stores:Set<string>;minPrice:number;minUnit:number;maxPrice:number;bestStore:string};
function aggregate(rows:OnlineRow[]):Map<string,Agg>{
 const m=new Map<string,Agg>();
 for(const o of rows){
  const i=o.price_items,w=toOffer(o);let a=m.get(i.slug);
  if(!a){const c=i.price_catalog;a={item:{slug:i.slug,kind:i.kind as PriceOverviewItem['kind'],name:i.name,presentation:i.presentation,brand:c?.brand??null,category:c?.category??'',gtin:i.gtin,
   unitBase:i.unit_base,unitQty:Number(i.unit_qty),normalizedUnit:normUnit(i.unit_base)},category:c?.category??'',stores:new Set(),minPrice:w.price,minUnit:w.unitPrice,maxPrice:w.price,bestStore:w.store};m.set(i.slug,a);}
  a.stores.add(o.store_id);if(w.price<a.minPrice){a.minPrice=w.price;a.bestStore=w.store;}a.minUnit=Math.min(a.minUnit,w.unitPrice);a.maxPrice=Math.max(a.maxPrice,w.price);
 }
 // Only the kinds the comparator lists (hardware has no /precios page yet).
 for(const [k,a] of m)if(!['grocery','medicine','generic'].includes(a.item.kind))m.delete(k);
 return m;
}

/** Lowest published price per day of one product (last `days` days) and the lowest of the last 30 days. */
export async function priceHistory(item:string,{province=null,vertical=null,days=90}:{province?:string|null;vertical?:CompareVertical|null;days?:number}={})
 :Promise<{ok:true;result:PriceHistory|null}|PriceReadError>{
 const r=await readComparator(createAdminClient()).rpc('public_price_history',{p_item_slug:item,p_province:province,p_vertical:vertical,p_days:days});
 if(r.error){console.error('[precios] history failed',(r.error as {code?:string}).code);return {ok:false,reason:'unavailable'};}
 return {ok:true,result:r.data as PriceHistory|null};
}

/** National regulated fuel prices (ARESEP), the same reader as /gasolineras. */
export async function nationalFuelPrices():Promise<PublicPriceCurrent|null>{
 const r=await readPrices(createAdminClient()).rpc('public_price_current',{p_place_slug:null,p_item_slug:null});
 if(r.error){console.error('[precios] fuel failed',(r.error as {code?:string}).code);return null;}
 return r.data as PublicPriceCurrent|null;
}

/** «Mi lista» (2026-12-12): the stores' current online prices of the listed products, totalled per store. Products
 *  without online prices stay in the list (named) but count for no store. */
export async function basketPrices(list:ListEntry[]):Promise<{ok:true;result:Basket}|PriceReadError>{
 if(!list.length)return {ok:true,result:basketTotals([],{},new Date().toISOString())};
 const slugs=list.map(e=>e.slug);
 const [web,meta]=await Promise.all([readOnline(slugs),
  listedItems(slugs,()=>createAdminClient().from('price_items').select('slug,name,presentation,kind').in('slug',slugs).eq('active',true).eq('rx_required',false))]);
 if(meta.error){console.error('[precios] list failed',(meta.error as {code?:string}).code);return {ok:false,reason:'unavailable'};}
 const names:Record<string,string>={},bySlug=new Map((meta.data??[]).map(r=>[r.slug,r]));
 const items:BasketItem[]=[];
 for(const e of list){
  const m=bySlug.get(e.slug);if(!m)continue;
  const it:BasketItem={slug:e.slug,name:m.name,presentation:m.presentation,kind:m.kind,qty:e.qty,prices:{},minPrice:null,minStore:null};
  for(const o of web)if(o.price_items.slug===e.slug){
   const p=Number(o.price);names[o.store_id]=o.price_stores.name;it.prices[o.store_id]=p;
   if(it.minPrice==null||p<it.minPrice){it.minPrice=p;it.minStore=o.store_id;}
  }
  items.push(it);
 }
 return {ok:true,result:basketTotals(items,names,new Date().toISOString())};
}
