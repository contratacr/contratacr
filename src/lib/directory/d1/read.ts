import {D1_SCHEMA,MENU_SECTIONS,ORDER_COLUMN,SECTION_OF,SECTION_VERTICALS,costaRicaNow,dirNormalize,fixedSortValues,orderHead,orderTail,type OrderSort,type StoredCard} from './encode';
import {chainKeyOf,knownNames} from '../chains';
import type {OptionCounts} from '../search-schemas';

// dir_search, dir_facets and dir_section_filter_stats answered from the copy in Cloudflare D1: same JSON, same order, same
// cursor. `null` = not answered here (vehicles and properties, product prices, anything the database would refuse, or a copy
// that is missing, incomplete or old): the caller then asks the database exactly as before.

export type D1Meta={rows_read?:number;rows_written?:number;changes?:number;duration?:number};
export type D1Statement={bind(...values:unknown[]):D1Statement;all<T=Record<string,unknown>>():Promise<{results:T[];meta?:D1Meta}>;run():Promise<{meta?:D1Meta}>};
export type D1Database={prepare(sql:string):D1Statement;batch<T=Record<string,unknown>>(statements:D1Statement[]):Promise<{results:T[];meta?:D1Meta}[]>};
export type SearchArgs={p_vertical:string;p_q?:string|null;p_filters?:Record<string,unknown>|null;p_lat?:number|null;p_lng?:number|null;p_radius_km?:number|null;
 p_sort?:string|null;p_cursor?:unknown;p_limit?:number|null};
export type ReadOptions={now?:number;/** Host of the database this copy must come from. */source:string;maxAgeMs:number;/** Rows read, for the tests. */onRead?(rows:number,sql:string[]):void};

class NotHere extends Error{}
const no=():never=>{throw new NotHere();};

const PLACE_KEYS=['vertical','province','canton','district','openNow','open24h','ratingMin','priceLevel','offers'];
/** Extra filters of each section (dir_search_candidates). `product` and its prices stay in the database. */
const EXTRA_KEYS:Record<string,readonly string[]>={restaurantes:['priceMin','priceMax','cuisine','soda','reservations'],cafes:['kind','priceMin','priceMax'],supermercados:['brand'],gasolineras:['brand'],
 bancos:['kind','brand','atm'],salud:['kind','public'],educacion:['kind','public'],farmacias:[],agencias:[],lugares:[]};
const KM=(lat:string,cosLat:string,lng:string)=>`round(12742.0176*asin(min(1.0,sqrt(pow(sin(radians(p.lat-${lat})/2),2)+${cosLat}*cos(radians(p.lat))*pow(sin(radians(p.lng-${lng})/2),2)))),3)`;

function list(f:Record<string,unknown>,key:string):string[]|null{
 const v=f[key];if(v==null)return null;
 const out=(typeof v==='string'?[v]:Array.isArray(v)&&v.length>0&&v.length<=20&&v.every(x=>typeof x==='string')?v as string[]:no()).map(x=>x.trim());
 return out.every(x=>x.length>0&&x.length<=80)?out:no();
}
const bool=(f:Record<string,unknown>,key:string):boolean|null=>{const v=f[key];return v==null?null:typeof v==='boolean'?v:no();};
const num=(f:Record<string,unknown>,key:string,min:number,max:number):number|null=>{const v=f[key];return v==null?null:typeof v==='number'&&v>=min&&v<=max?v:no();};

type Zone={province:string|null;canton:string|null;district:string|null};
type Parsed={section:string;/** null = every section. */sec:string|null;verticals:string[]|null;zone:Zone;openNow:boolean|null;open24h:boolean|null;kinds:string[]|null;
 price:[number|null,number|null];q:string;lat:number|null;lng:number|null;radius:number|null;f:Record<string,unknown>};

function parse(a:SearchArgs):Parsed{
 const section=a.p_vertical,own=SECTION_VERTICALS[section];if(section!=='lugares'&&!own)no();
 const f=a.p_filters??{};if(typeof f!=='object'||Array.isArray(f))no();
 const allowed=new Set([...PLACE_KEYS,...(EXTRA_KEYS[section]??['kind'])]);
 if(Object.keys(f).some(k=>!allowed.has(k)))no();
 const lat=a.p_lat??null,lng=a.p_lng??null,radius=a.p_radius_km??null;
 if((lat==null)!==(lng==null)||(lat!=null&&!(Math.abs(lat)<=90&&Math.abs(lng!)<=180))||(radius!=null&&(lat==null||!(radius>=0.1&&radius<=100))))no();
 if((a.p_q??'').length>100)no();
 const zone=(k:string)=>dirNormalize(list(f,k)?.[0])||null;
 const verticals=list(f,'vertical');if(verticals?.some(v=>section==='lugares'?!SECTION_OF[v]:!own!.includes(v)))no();
 const kinds=list(f,'kind');if(kinds?.some(k=>!/^[a-z_]{2,30}$/.test(k)))no();
 const price:[number|null,number|null]=[num(f,'priceMin',0,1e9),num(f,'priceMax',0,1e9)];
 if(price[0]!=null&&price[1]!=null&&price[0]>price[1])no();
 // «lugares» with verticals of one section is that section.
 const secs=section==='lugares'?new Set((verticals??[]).map(v=>SECTION_OF[v]!)):new Set([section]);
 return {section,sec:secs.size===1?[...secs][0]!:null,verticals,zone:{province:zone('province'),canton:zone('canton'),district:zone('district')},
  openNow:bool(f,'openNow'),open24h:bool(f,'open24h'),kinds,price,q:dirNormalize(a.p_q),lat,lng,radius,f};
}

/** Numbered parameters of one statement. */
class Params{
 values:unknown[]=[];
 add(v:unknown):string{this.values.push(v);if(this.values.length>95)no();return '?'+this.values.length;}
 in(vs:readonly unknown[]):string{return vs.map(v=>this.add(v)).join(',');}
}
type Built={where:string[];score:string;km:string;open:string};

/** What narrows both the list and every count: section, text, distance and the filters without their own counts. */
function common(p:Parsed,b:Params,now:number,/** Without the filters that optionCounts counts itself. */noOptions=false):Built{
 const f=p.f,where:string[]=[],at=costaRicaNow(now),second=b.add(at.second);
 // The first opening period that ends after this moment has begun (periods are merged, encode.ts).
 const open=`case when p.is24=1 then 1 when p.hh=1 then coalesce((select o.f<=${second} from open_at o where o.slug=p.slug and o.t>${second} order by o.t limit 1),0) end`;
 if(p.sec)where.push(`p.sec=${b.add(p.sec)}`);
 let score='0',km='null';
 if(p.q){
  const words=p.q.split(' ');
  // «5e9…» is a number for the database's text search: rare, left to it.
  if(words.length>12||words.some(w=>/^\d+e\d/.test(w)))no();
  const q=b.add(p.q),w=words.map(x=>b.add(x));
  score=`case when p.nm=${q} then 3 when substr(p.nm,1,${p.q.length})=${q} then 2 when instr(' '||p.nm||' ',' '||${q}||' ')>0 then 1.5 when instr(p.nm,${q})>0 then 1`
   +(w.length>1?` when ${w.map(x=>`instr(p.nm,${x})>0`).join(' and ')} then 1`:'')+` when instr(p.kw,${q})>0 then 0.5 else 0 end`;
  for(const x of w)where.push(`(instr(p.hay,${x})>0 or exists(select 1 from section_name where instr(n,${x})>0))`);
  where.push(`(${score}>0 or instr(p.txt,${q})>0 or (${w.map(x=>`instr(p.lex,' '||${x})>0`).join(' and ')}))`);
 }
 if(p.lat!=null){
  const cos=Math.cos(p.lat*Math.PI/180);km=KM(b.add(p.lat),b.add(cos),b.add(p.lng));
  if(p.radius!=null){
   const dlat=(p.radius+0.5)/111.32,dlng=(p.radius+0.5)/(111.32*Math.max(cos,0.01));
   where.push(`p.lat between ${b.add(p.lat-dlat)} and ${b.add(p.lat+dlat)}`,`p.lng between ${b.add(p.lng!-dlng)} and ${b.add(p.lng!+dlng)}`,`${km}<=${b.add(p.radius)}`);
  }
 }
 const slugs=(key:string)=>{const v=list(f,key);if(v?.some(x=>x.length>40||!/^[a-z0-9]+(-[a-z0-9]+)*$/.test(x)))no();return v;};
 const cuisine=slugs('cuisine'),brand=slugs('brand');
 if(!noOptions){
  if(cuisine)where.push('('+cuisine.map(c=>`instr(p.cuis,${b.add(JSON.stringify(c))})>0`).join(' or ')+')');
  if(brand)where.push(`p.brand in(${b.in(brand)})`);
  if(bool(f,'soda'))where.push('p.soda=1');
  if(bool(f,'atm'))where.push('p.atm=1');
  if(bool(f,'public'))where.push('p.pub=1');
  if(bool(f,'reservations'))where.push('p.res=1');
 }
 const rating=num(f,'ratingMin',0,5);
 if(rating!=null){if(![3,3.5,4,4.5].includes(rating))no();where.push(`p.rc>=1 and p.ra>=${b.add(rating)}`);}
 if('priceLevel' in f){
  const v=f.priceLevel;if(!Array.isArray(v)||v.length<1||v.length>4||!v.every(x=>x===1||x===2||x===3||x===4))no();
  if(!noOptions)where.push(`p.plv in(${b.in((v as number[]).map(String))})`);
 }
 if(bool(f,'offers')){const d=b.add(at.date);where.push(`exists(select 1 from offer x where x.slug=p.slug and x.f<=${d} and x.t>=${d})`);}
 return {where,score,km,open};
}
const priceOk=(p:Parsed,b:Params)=>[p.price[0]!=null?`p.price>=${b.add(p.price[0]*100)}`:'',p.price[1]!=null?`p.price<=${b.add(p.price[1]*100)}`:''].filter(Boolean);

type State=Map<string,string>;
const stateOf=(rows:Record<string,unknown>[]):State=>new Map(rows.map(r=>[String(r.k),String(r.v)]));
/** Complete, of this same database and up to date. */
export function copyUsable(s:State,o:{now:number;source:string;maxAgeMs:number}):boolean{
 return s.get('schema')===D1_SCHEMA&&s.get('complete')==='1'&&!!o.source&&s.get('source')===o.source&&o.now-Number(s.get('fresh_at')??0)<=o.maxAgeMs;
}
const STATE_SQL="select k,v from state where k in('schema','complete','source','fresh_at')";

export async function run(db:D1Database,o:ReadOptions,now:number,queries:{sql:string;params:unknown[]}[]):Promise<Record<string,unknown>[][]|null>{
 // One round trip and one moment for the state and the data.
 const r=await db.batch([db.prepare(STATE_SQL),...queries.map(q=>db.prepare(q.sql).bind(...q.params))]);
 o.onRead?.(r.slice(1).reduce((n,x)=>n+(x.meta?.rows_read??0),0),queries.map(q=>q.sql));
 return copyUsable(stateOf(r[0]!.results),{now,source:o.source,maxAgeMs:o.maxAgeMs})?r.slice(1).map(x=>x.results):null;
}
async function guarded<T>(work:()=>Promise<T|null>):Promise<T|null>{
 try{return await work();}catch(e){if(e instanceof NotHere||e instanceof RangeError)return null;throw e;}
}

export const searchFromCopy=(db:D1Database,a:SearchArgs,o:ReadOptions)=>guarded(async()=>{
 const now=o.now??Date.now(),p=parse(a),sort=(a.p_sort??'relevance') as OrderSort,limit=a.p_limit??20,column=ORDER_COLUMN[sort]??no();
 if(!Number.isInteger(limit)||limit<1||limit>50||(sort==='distance'&&p.lat==null))no();
 const priced=MENU_SECTIONS.has(p.section);
 if((sort==='price_asc'||sort==='price_desc')&&!priced)no();
 const b=new Params(),c=common(p,b,now),where=[...c.where,...priceOk(p,b)],{province,canton,district}=p.zone;
 if(province)where.push(`p.p1=${b.add(province)}`);
 if(canton)where.push(`p.p2=${b.add(canton)}`);
 if(district)where.push(`p.p3=${b.add(district)}`);
 if(p.verticals)where.push(`p.v in(${b.in(p.verticals)})`);
 if(p.kinds)where.push(`p.kind in(${b.in(p.kinds)})`);
 if(p.openNow!=null)where.push(`coalesce(${c.open},0)=${+p.openNow}`);
 if(p.open24h!=null)where.push(`p.is24=${+p.open24h}`);
 if(sort==='price_asc'||sort==='price_desc')where.push(`p.${column} is not null`);
 const rank=district?3:canton?2:province?1:0;
 // The parts of the order that depend on this search; the rest is the text column.
 const near=p.lat==null?'9':`case when ${c.km} is null then 9 when ${c.km}<=2 then 0 when ${c.km}<=5 then 1 when ${c.km}<=10 then 2 when ${c.km}<=25 then 3 else 4 end`;
 const moving=sort==='distance'?[`(${c.km} is null)`,`coalesce(${c.km},0)`]:sort==='relevance'&&(p.q||p.lat!=null)?[`-(${c.score})`,near]:[];
 if(a.p_cursor!=null){
  const cur=a.p_cursor as {sort?:unknown;s?:unknown;k?:unknown};
  if(cur.sort!==sort||!Array.isArray(cur.s)||!cur.s.every(x=>typeof x==='number')||typeof cur.k!=='string'||cur.k.length>90||!/^p:[a-z0-9-]{3,80}$/.test(cur.k))no();
  const s=cur.s as number[],text=(sk:number[])=>b.add(orderHead(sort,sk)+orderTail(cur.k as string));
  if(sort==='relevance'){
   // Text, zone and distance without a value here must be the ones of this search, or the page is not of this list.
   if(s.length!==12||s[1]!==(rank?-rank:0)||s[10]!==0||(!p.q&&s[0]!==0)||(p.lat==null&&s[2]!==9))no();
   const tail=text([...s.slice(3,10),s[11]!]);
   where.push(moving.length?`(${moving[0]},${moving[1]},p.o_rel)>(${b.add(s[0])},${b.add(s[2])},${tail})`:`p.o_rel>${tail}`);
  }else if(sort==='distance'){if(s.length!==8)no();where.push(`(${moving[0]},${moving[1]},p.o_dist)>(${b.add(s[0])},${b.add(s[1])},${text(s.slice(2))})`);}
  else where.push(`p.${column}>${text(s)}`);
 }
 // Every path has its index: by order (reads only the page), by latitude (a radius) or the section (text, distance).
 const scope=(p.sec?'s':'a')+(canton?'c':province?'p':''),by={relevance:'rel',best_rated:'best',newest:'new',price_asc:'pa',price_desc:'pd',distance:'rel'}[sort];
 const from=p.radius!=null?`place p indexed by geo_${p.sec?'s':'a'}`:moving.length&&scope==='a'?'place p not indexed':`place p indexed by ${by}_${scope}`;
 const sql=`select x.*,c.j from(select p.slug,p.${column} o,${c.score} ts,${c.km} km,${c.open} op${moving.length?`,${moving[0]} m1,${moving[1]} m2`:''} from ${from}${where.length?' where '+where.join(' and '):''}`
  +` order by ${moving.length?'m1,m2,':''}p.${column} limit ${limit+1}) x cross join card c on c.slug=x.slug order by ${moving.length?'x.m1,x.m2,':''}x.o`;
 const out=await run(db,o,now,[{sql,params:b.values}]);if(!out)return null;
 const rows=out[0] as {ts:number;km:number|null;op:number|null;m1?:number;m2?:number;j:string}[];
 const items=rows.slice(0,limit).map(r=>{
  const s=JSON.parse(r.j) as StoredCard,ts=r.ts,price=priced?s.price:null;
  const reasons=[ts>=3?'text_exact':ts>=2?'text_prefix':ts>=1.5?'text_word':ts>=1?'text_partial':ts>0?'text_keyword':null,
   [null,'locality_province','locality_canton','locality_district'][rank],s.rc>=3?'rating_credible':null,s.ver?'verified':null,s.owner?'owner_managed':null,s.team?'team_added':null,
   s.compl>=0.8?'profile_complete':null,sort==='distance'&&r.km!=null?'distance':null,
   sort==='price_asc'||sort==='price_desc'?price==null?'price_missing':sort:null,sort==='newest'?'newest':null,sort==='best_rated'?'sort_rating':null].filter(x=>x!=null);
  return {item:{...s.card,openNow:r.op==null?null:r.op===1,price:priced?s.info:null,distanceKm:r.km,
   signals:{textScore:ts,localityRank:rank,ratingAvg:s.ra,reviewCount:s.rc,verificationStatus:s.ver?'verified':null,completeness:s.compl,freshness:0,createdAt:s.createdAt,updatedAt:s.updatedAt,
    priceCrcNorm:price,ownerManaged:s.owner,teamAdded:s.team,dataScore:s.ds},ranking_reason:reasons.length?reasons:['id_tiebreak']},r,s};
 });
 let nextCursor:{sort:string;s:number[];k:string}|null=null;
 if(rows.length>limit){
  const {r,s}=items[items.length-1]!,fixed=fixedSortValues(sort,s);
  const sk=sort==='relevance'?[r.ts?-r.ts:0,rank?-rank:0,r.m2??9,...fixed.slice(0,7),0,fixed[7]!]:sort==='distance'?[r.m1!,r.m2!,...fixed]:fixed;
  nextCursor={sort,s:sk,k:String(s.card.key)};
 }
 return {vertical:p.section,sort,items:items.map(x=>x.item),nextCursor,priceProduct:null};
});

// The database orders equal counts by its own language rules (en_US): spaces and signs count last.
const collator=new Intl.Collator('en-US',{ignorePunctuation:true});
const byText=(a:string,b:string)=>collator.compare(a,b)||(a<b?-1:a>b?1:0);
const top=(m:Map<string,number>,max=Infinity)=>[...m].map(([value,count])=>({value,count})).sort((a,b)=>b.count-a.count||byText(a.value,b.value)).slice(0,max);

/** A bound value that no placeholder names is refused by D1. */
const bound=(sql:string,b:Params)=>b.values.slice(0,Math.max(0,...[...sql.matchAll(/\?(\d+)/g)].map(m=>Number(m[1]))));

/** The options with no count in dir_facets (food, brand, price level, services), with every other filter of this search on.
 * Same places as the count beside it, read in the same round trip and kept with it. */
const optionQuery=(p:Parsed,now:number)=>countQuery(p,now,true,'p.cuis,p.brand,p.soda,p.atm,p.pub,p.res,p.plv','');
/** Branches of each chain of the whole list (every filter on): what «N sucursales» says before the later pages load. */
const chainQuery=(p:Parsed,now:number)=>{
 // Our own list of names (letters, digits and spaces), written in the statement: they do not fit among its 100 parameters.
 const names=knownNames(SECTION_VERTICALS[p.section]!).map(n=>`'${n}'`).join(',');
 return countQuery(p,now,false,"p.v,p.brand,p.nm,p.kind is 'atm' atm",names?`(p.brand is not null or p.nm in(${names}))`:'p.brand is not null');
};
function countQuery(p:Parsed,now:number,noOptions:boolean,columns:string,only:string):{sql:string;params:unknown[]}{
 const b=new Params(),c=common(p,b,now,noOptions),where=[...c.where,...priceOk(p,b)],{province,canton,district}=p.zone;
 if(province)where.push(`p.p1=${b.add(province)}`);
 if(canton)where.push(`p.p2=${b.add(canton)}`);
 if(district)where.push(`p.p3=${b.add(district)}`);
 if(p.kinds)where.push(`p.kind in(${b.in(p.kinds)})`);
 if(p.openNow!=null)where.push(`coalesce(${c.open},0)=${+p.openNow}`);
 if(p.open24h!=null)where.push(`p.is24=${+p.open24h}`);
 const index=p.radius!=null?'geo_s':canton?'rel_sc':province?'rel_sp':'geo_s';
 if(only)where.push(only);
 const sql=`select ${columns},count(*) n from place p indexed by ${index} where ${where.join(' and ')} group by ${columns.split(',').map((_,i)=>i+1).join(',')}`;
 return {sql,params:bound(sql,b)};
}
type OptionRow={cuis:string|null;brand:string|null;soda:number;atm:number;pub:number;res:number;plv:string|null;n:number};
function optionCounts(p:Parsed,rows:OptionRow[]):OptionCounts{
 const f=p.f,cuisine=list(f,'cuisine'),brand=list(f,'brand'),levels=f.priceLevel as number[]|undefined;
 const maps={cuisine:new Map<string,number>(),brand:new Map<string,number>(),priceLevel:new Map<string,number>()};
 const count={soda:0,atm:0,public:0,reservations:0},base={cuisine:0,brand:0,priceLevel:0,atm:0,public:0,reservations:0};
 const add=(m:Map<string,number>,k:string|null,n:number)=>{if(k!=null)m.set(k,(m.get(k)??0)+n);};
 for(const r of rows){
  const cuisines=r.cuis?JSON.parse(r.cuis) as unknown[]:[],n=r.n;
  // Food is one choice: a cuisine and the sodas replace each other, so neither narrows the other's count.
  const pass={cuisine:(!cuisine||cuisine.some(x=>cuisines.includes(x)))&&(!bool(f,'soda')||r.soda===1),brand:!brand||(r.brand!=null&&brand.includes(r.brand)),
   priceLevel:!levels||levels.includes(Number(r.plv??0)),atm:!bool(f,'atm')||r.atm===1,public:!bool(f,'public')||r.pub===1,reservations:!bool(f,'reservations')||r.res===1};
  const keys=Object.keys(pass) as (keyof typeof pass)[],failed=keys.filter(k=>!pass[k]);
  if(failed.length>1)continue;
  const counts=(k:keyof typeof pass)=>!failed.length||failed[0]===k;
  for(const k of keys)if(counts(k))base[k]+=n;
  if(counts('cuisine')){for(const x of new Set(cuisines))add(maps.cuisine,String(x),n);if(r.soda===1)count.soda+=n;}
  if(counts('brand'))add(maps.brand,r.brand,n);
  if(counts('priceLevel')&&/^[1-4]$/.test(r.plv??''))add(maps.priceLevel,r.plv,n);
  if(counts('atm')&&r.atm===1)count.atm+=n;
  if(counts('public')&&r.pub===1)count.public+=n;
  if(counts('reservations')&&r.res===1)count.reservations+=n;
 }
 return {base,cuisine:top(maps.cuisine),brand:top(maps.brand),priceLevel:top(maps.priceLevel),...count};
}

type ChainRow={v:string;brand:string|null;nm:string;atm:number;n:number};
function chainCounts(rows:ChainRow[]):Record<string,number>{
 const all=new Map<string,number>();
 for(const r of rows){const k=chainKeyOf(r.v,r.brand,r.nm,r.atm===1);if(k)all.set(k,(all.get(k)??0)+r.n);}
 return Object.fromEntries([...all].filter(([,n])=>n>1));
}

export const facetsFromCopy=(db:D1Database,a:SearchArgs,o:ReadOptions)=>guarded(async()=>{
 const now=o.now??Date.now(),p=parse(a),priced=MENU_SECTIONS.has(p.section),b=new Params(),c=common(p,b,now),ok=priceOk(p,b);
 // farmacias, supermercados…: a price mode without a product counts no prices.
 const productMode=['farmacias','supermercados','pulperias','ferreterias','veterinarias'].includes(p.section);
 const from=p.radius!=null?`place p indexed by geo_${p.sec?'s':'a'}`:p.sec?'place p indexed by geo_s':'place p not indexed';
 // `lugares` narrowed to one section by its vertical still counts the other verticals.
 const where=p.section==='lugares'&&p.sec?c.where.filter(w=>!w.startsWith('p.sec=')):c.where;
 const source=p.section==='lugares'&&p.sec?(p.radius!=null?'place p indexed by geo_a':'place p not indexed'):from;
 const sql=`select a1,a2,v,kind,op,is24,okp,okd,count(*) n,min(price) lo,max(price) hi,count(price) np from(select p.a1,p.a2,p.v,p.kind,coalesce(${c.open},0) op,p.is24,${ok.length?`coalesce(${ok.join(' and ')},0)`:'1'} okp,`
  +`${p.zone.district?`coalesce(p.p3=${b.add(p.zone.district)},0)`:'1'} okd,${priced?'p.price':'null'} price from ${source}${where.length?' where '+where.join(' and '):''}) group by 1,2,3,4,5,6,7,8`;
 // The options are only counted for a page of one section (no page lists «lugares» or «agencias» with filters).
 const options=p.sec===p.section&&p.section!=='agencias'?optionQuery(p,now):null;
 const out=await run(db,o,now,[{sql,params:bound(sql,b)},...(options?[options,chainQuery(p,now)]:[])]);if(!out)return null;
 const rows=out[0] as {a1:string|null;a2:string|null;v:string;kind:string|null;op:number;is24:number;okp:number;okd:number;n:number;lo:number|null;hi:number|null;np:number}[];
 const province=new Map<string,number>(),canton=new Map<string,number>(),vertical=new Map<string,number>(),kind=new Map<string,number>();
 const add=(m:Map<string,number>,k:string|null,n:number)=>{if(k!=null)m.set(k,(m.get(k)??0)+n);};
 let total=0,openNow=0,open24h=0,withPrice=0,lo:number|null=null,hi:number|null=null;
 for(const r of rows){
  const P=!p.zone.province||dirNormalize(r.a1)===p.zone.province,C=!p.zone.canton||dirNormalize(r.a2)===p.zone.canton,D=r.okd===1,V=!p.verticals||p.verticals.includes(r.v),
   O=(p.openNow==null||(r.op===1)===p.openNow)&&(p.open24h==null||(r.is24===1)===p.open24h),R=r.okp===1,K=!p.kinds||(r.kind!=null&&p.kinds.includes(r.kind));
  if(P&&C&&D&&V&&O&&R&&K)total+=r.n;
  if(V&&O&&R&&K)add(province,r.a1,r.n);
  if(P&&V&&O&&R&&K)add(canton,r.a2,r.n);
  if(P&&C&&D&&O&&R&&K)add(vertical,r.v,r.n);
  if(P&&C&&D&&V&&O&&R)add(kind,r.kind,r.n);
  if(P&&C&&D&&V&&R&&K){if(r.op===1)openNow+=r.n;if(r.is24===1)open24h+=r.n;}
  if(P&&C&&D&&V&&O&&K&&r.np){withPrice+=r.np;lo=lo==null?r.lo:Math.min(lo,r.lo!);hi=hi==null?r.hi:Math.max(hi,r.hi!);}
 }
 return {vertical:p.section,total,facets:{province:top(province),canton:top(canton,50),vertical:top(vertical),kind:top(kind),openNow,open24h,
  ...(priced||productMode?{price:{min:lo==null?null:Math.floor(lo/100),max:hi==null?null:Math.ceil(hi/100)},withPrice}:{}),
  ...(options?{options:{...optionCounts(p,out[1] as OptionRow[]),chains:chainCounts(out[2] as ChainRow[])}}:{})}};
});

export const statsFromCopy=(db:D1Database,section:string,o:ReadOptions)=>guarded(async()=>{
 if(section!=='lugares'&&!SECTION_VERTICALS[section])no();
 const all=section==='lugares',from=all?'place p not indexed where 1=1':'place p indexed by geo_s where p.sec=?1',params=all?[]:[section];
 const out=await run(db,o,o.now??Date.now(),[
  {sql:`select count(*) total,sum(hh) hh,sum(soda) soda,sum(atm) atm,sum(pub) pub,sum(coalesce(plv in('1','2','3','4'),0)) plv,sum(res) res from ${from}`,params},
  {sql:`select j.value v,count(*) n from ${from.replace(' where ',' cross join json_each(p.cuis) j where ')} and p.cuis is not null group by 1`,params},
  {sql:`select brand v,brand_label l,count(*) n from ${from} and p.brand is not null group by 1,2`,params}]);
 if(!out)return null;
 const t=out[0]![0] as Record<string,number|null>,brands=new Map<string,{count:number;label:string;best:number}>();
 for(const r of out[2] as {v:string;l:string;n:number}[]){
  const x=brands.get(r.v);if(!x){brands.set(r.v,{count:r.n,label:r.l,best:r.n});continue;}
  x.count+=r.n;if(r.n>x.best||(r.n===x.best&&byText(r.l,x.label)<0)){x.best=r.n;x.label=r.l;}
 }
 return {total:t.total??0,withHours:t.hh??0,cuisines:top(new Map((out[1] as {v:string;n:number}[]).map(r=>[String(r.v),r.n]))),
  brands:[...brands].map(([value,x])=>({value,label:x.label,count:x.count})).sort((x,y)=>y.count-x.count||byText(x.value,y.value)),
  soda:t.soda??0,atm:t.atm??0,public:t.pub??0,priceLevel:t.plv??0,reservations:t.res??0};
});
