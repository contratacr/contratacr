// Copy of the public directory in Cloudflare D1 (docs/infra/directorio-d1.md): how one public place becomes its D1 rows.
// The rules are those of dir_search / dir_search_candidates (migrations 777-779); scripts/directory/d1/compare.mjs checks
// that both answer the same. No dependencies: the Worker cron, the pages and the test load this file.

export const D1_SCHEMA='1';
/** Section page → its verticals (dir_search_place_verticals). «lugares» = all of them. */
export const SECTION_VERTICALS:Record<string,readonly string[]>={restaurantes:['restaurant'],gasolineras:['fuel'],farmacias:['pharmacy'],supermercados:['grocery'],
 agencias:['vehicle_dealer','real_estate'],cafes:['cafe_bar'],pulperias:['convenience'],ferreterias:['hardware'],hospedaje:['lodging'],salud:['health'],
 veterinarias:['vet_pets'],talleres:['auto_services'],belleza:['beauty'],gimnasios:['fitness'],tours:['tours'],bancos:['banking'],parqueos:['parking'],
 lavacar:['car_wash'],atracciones:['attraction'],tiendas:['retail'],'centros-comerciales':['mall'],'mercados-y-carnicerias':['food_shop'],tramites:['government'],
 educacion:['education'],transporte:['transport']};
export const SECTION_OF:Record<string,string>=Object.fromEntries(Object.entries(SECTION_VERTICALS).flatMap(([s,vs])=>vs.map(v=>[v,s])));
/** Sections with a menu price (dir_search_price_mode = 'menu'). */
export const MENU_SECTIONS:ReadonlySet<string>=new Set(['restaurantes','cafes']);

const FROM='áàäãéèëêíìïîóòöôõúùüûñçâ',TO='aaaaeeeeiiiiooooouuuunca';
const FOLD=new Map([...FROM].map((c,i)=>[c,TO[i]!]));
/** dir_normalize(): lower case, Spanish accents removed, only [a-z0-9] with single spaces. */
export function dirNormalize(value:string|null|undefined):string{
 // «İ» in lower case is two characters in JavaScript and one «i» in the database.
 return (value??'').replace(/İ/g,'i').toLowerCase().replace(/[^a-z0-9]/g,c=>FOLD.get(c)??' ').replace(/ +/g,' ').trim();
}
export const filterSlug=(value:string|null):string|null=>dirNormalize(value).replace(/ /g,'-')||null;
/** The words the database indexes (to_tsvector 'simple' of a normalized text): «5e9f9» is read there as «5e9» and «f9». */
const words=(text:string)=>text.split(' ').flatMap(w=>{const m=/^(\d+e\d+)([a-z].*)$/.exec(w);return m?[m[1]!,m[2]!]:w?[w]:[];});

/** One place as dir_sync_places returns it (migration 782). */
export type SourcePlace={slug:string;name:string;vertical:{id:string;nameEs:string;nameEn:string;pathEs:string;pathEn:string};
 address:{adminArea1:string|null;adminArea2:string|null;adminArea3:string|null;locality:string|null;line:string|null};phone:string|null;
 lat:number|null;lng:number|null;precision:string;ratingAvg:number|null;ratingCount:number;level:string;attributes:Record<string,unknown>;createdAt:string;updatedAt:string;
 hasWebsite:boolean;hasPhoto:boolean;hasContactLink:boolean;ownerManaged:boolean;teamAdded:boolean;reservations:boolean;offers:[string,string][];
 hours:[number,number,number][];menuPrice:number|null;menuInfo:unknown};

/** What the page needs of a place besides its position in the list: the card and the numbers of its order. */
export type StoredCard={card:Record<string,unknown>;ra:number|null;rc:number;ver:0|1;compl:number;ds:number;band:0|1|2;unt:0|1;nl:0|1;cred:number;ms:number;
 owner:boolean;team:boolean;createdAt:string;updatedAt:string;price:number|null;info:unknown};

const DAY=86_400,WEEK=7*DAY;
/** Opening times of the week in seconds, merged and split at the end of Saturday. Same moments as dir_search_open_at. */
export function weekIntervals(hours:readonly (readonly [number,number,number])[]):[number,number][]{
 const raw:[number,number][]=[];
 for(const [d,o,c] of hours){
  const from=d*DAY+o,to=o<c?d*DAY+c:(d+1)*DAY+c;
  if(to<=WEEK)raw.push([from,to]);else{raw.push([from,WEEK]);if(to>WEEK)raw.push([0,to-WEEK]);}
 }
 raw.sort((a,b)=>a[0]-b[0]||a[1]-b[1]);
 const out:[number,number][]=[];
 for(const [f,t] of raw){const last=out[out.length-1];if(last&&f<=last[1])last[1]=Math.max(last[1],t);else if(t>f)out.push([f,t]);}
 return out;
}
/** Second of the week in Costa Rica (UTC-6 all year) and its date. */
export function costaRicaNow(now:number):{second:number;date:string}{
 const d=new Date(now-6*3_600_000);
 return {second:d.getUTCDay()*DAY+d.getUTCHours()*3600+d.getUTCMinutes()*60+d.getUTCSeconds(),date:d.toISOString().slice(0,10)};
}

// ---- the order of each sort as one text. Every number has a fixed width and grows in the direction of the list; then the
// neutral tie break of migration 778 (last six characters of the key, then the key).
const CRED=10_000_000_000,RC=9_999_999_999,MS=9_000_000_000_000_000,PRICE=999_999_999_999_999;
const pad=(n:number,width:number)=>{
 if(!Number.isSafeInteger(n)||n<0||String(n).length>width)throw new RangeError('directory order value');
 return String(n).padStart(width,'0');
};
export const orderTail=(key:string)=>' '+key.slice(-6)+' '+key.slice(2);
export type OrderSort='relevance'|'best_rated'|'distance'|'price_asc'|'price_desc'|'newest';
export const ORDER_COLUMN:Record<OrderSort,string>={relevance:'o_rel',best_rated:'o_best',distance:'o_dist',price_asc:'o_pa',price_desc:'o_pd',newest:'o_new'};
/** The fixed part of the sort values of dir_search (array `sk`), in its own order. relevance leaves out its first three
 * (text, zone, distance) and the freshness (0 for places); distance leaves out its first two. */
export function orderHead(sort:OrderSort,sk:readonly number[]):string{
 const cred=(x:number)=>pad(5*CRED+Math.round(x*CRED),11),rc=(x:number)=>pad(RC+x,10),ver=(x:number)=>pad(1+x,1),ds=(x:number)=>pad(99+x,2),compl=(x:number)=>pad(10_000+Math.round(x*10_000),5),one=(x:number)=>pad(x,1);
 const need=(n:number)=>{if(sk.length!==n)throw new RangeError('directory order length');};
 switch(sort){
  case 'relevance':need(8);return one(sk[0]!)+ds(sk[1]!)+one(sk[2]!)+cred(sk[3]!)+rc(sk[4]!)+ver(sk[5]!)+compl(sk[6]!)+one(sk[7]!);
  case 'best_rated':need(8);return one(sk[0]!)+cred(sk[1]!)+rc(sk[2]!)+ver(sk[3]!)+one(sk[4]!)+ds(sk[5]!)+compl(sk[6]!)+one(sk[7]!);
  case 'distance':need(6);return one(sk[0]!)+cred(sk[1]!)+rc(sk[2]!)+ver(sk[3]!)+ds(sk[4]!)+one(sk[5]!);
  case 'price_asc':need(7);return one(sk[0]!)+pad(sk[1]!,15)+cred(sk[2]!)+rc(sk[3]!)+ver(sk[4]!)+ds(sk[5]!)+one(sk[6]!);
  case 'price_desc':need(7);return one(sk[0]!)+pad(PRICE+sk[1]!,15)+cred(sk[2]!)+rc(sk[3]!)+ver(sk[4]!)+ds(sk[5]!)+one(sk[6]!);
  case 'newest':need(2);return pad(MS+sk[0]!,16)+one(sk[1]!);
 }
}
/** Sort values without the parts that depend on the search (text, zone, distance). Never «-0». */
export function fixedSortValues(sort:OrderSort,s:StoredCard):number[]{
 const neg=(n:number)=>n?-n:0,b1=Math.min(s.band,1),cred=neg(s.cred),rc=neg(s.rc),ver=neg(s.ver),ds=neg(s.ds),compl=neg(s.compl);
 switch(sort){
  case 'relevance':return [s.unt,ds,b1,cred,rc,ver,compl,s.nl];
  case 'best_rated':return [b1,cred,rc,ver,s.band,ds,compl,s.nl];
  case 'distance':return [s.band,cred,rc,ver,ds,s.nl];
  case 'price_asc':return [s.price==null?1:0,s.price??0,cred,rc,ver,ds,s.nl];
  case 'price_desc':return [s.price==null?1:0,neg(s.price??0),cred,rc,ver,ds,s.nl];
  case 'newest':return [neg(s.ms),s.nl];
 }
}

/** round((least(5,greatest(0,avg))*count+12)/(count+3),10), exact. */
export function credibleRating(avg:number|null,count:number):number{
 const hundredths=BigInt(Math.min(500,Math.max(0,Math.round((avg??0)*100)))),n=(hundredths*BigInt(count)+BigInt(1200))*BigInt(CRED),d=BigInt(100)*BigInt(count+3);
 return Number((BigInt(2)*n+d)/(BigInt(2)*d))/CRED;
}

const text=(v:unknown):string|null=>v==null?null:typeof v==='string'?v:typeof v==='object'?JSON.stringify(v):String(v);
export type PlaceRow=Record<string,string|number|null>;
export type EncodedPlace={slug:string;row:PlaceRow;card:string;open:[number,number][];offers:[string,string][]};

export function encodePlace(p:SourcePlace):EncodedPlace{
 const a=p.attributes??{},ad=p.address,brand=text(a.brand),chain=text(a.chain),kind=text(a.kind);
 const sec=SECTION_OF[p.vertical.id];if(!sec)throw new Error('directory copy: unknown vertical');
 const cuisines=Array.isArray(a.cuisines)?a.cuisines:null;
 const kw=[p.vertical.nameEs,p.vertical.nameEn,ad.locality,ad.adminArea2,brand,chain,...(cuisines??[]).map(text)].filter((x):x is string=>x!=null);
 const days=new Set(p.hours.filter(([,o,c])=>o===0&&c>=86_340).map(([d])=>d));
 const is24=text(a.open24h)==='true'||days.size===7,hh=p.hours.length>0;
 const verified=p.level==='verified'||p.level==='license_verified',name=dirNormalize(p.name),brandLabel=brand??chain;
 const attributes={...a};delete attributes.licenseNumber;
 const s:StoredCard={
  card:{kind:'place',key:'p:'+p.slug,slug:p.slug,name:p.name,status:'published',vertical:p.vertical,address:ad,phone:p.phone,
   location:p.lat==null?null:{lat:p.lat,lng:p.lng,precision:p.precision},rating:{average:p.ratingAvg,count:p.ratingCount},verificationLevel:p.level,open24h:is24,attributes,keywords:kw},
  ra:p.ratingAvg,rc:p.ratingCount,ver:verified?1:0,
  compl:Math.round((+(ad.line!=null)+ +(p.phone!=null)+ +p.hasWebsite+ +hh+ +p.hasPhoto+ +(p.precision==='exact'||p.precision==='street'))*10_000/6)/10_000,
  ds:4*+p.hasPhoto+3*+(p.phone!=null||p.hasContactLink)+ +p.hasWebsite+2*+(hh||is24),
  band:p.ratingCount>0?0:p.ownerManaged||p.teamAdded?1:2,unt:verified||p.ownerManaged||p.teamAdded?0:1,nl:/^[a-z]/.test(name)?0:1,
  cred:credibleRating(p.ratingAvg,p.ratingCount),ms:Math.floor(Date.parse(p.createdAt)),owner:p.ownerManaged,team:p.teamAdded,createdAt:p.createdAt,updatedAt:p.updatedAt,
  price:p.menuPrice,info:p.menuInfo??null};
 const tail=orderTail('p:'+p.slug),order=(sort:OrderSort)=>orderHead(sort,fixedSortValues(sort,s))+tail,menu=MENU_SECTIONS.has(sec);
 return {slug:p.slug,card:JSON.stringify(s),open:is24?[]:weekIntervals(p.hours),offers:p.offers,row:{
  slug:p.slug,sec,v:p.vertical.id,kind,a1:ad.adminArea1,a2:ad.adminArea2,
  p1:dirNormalize(ad.adminArea1)||null,p2:dirNormalize(ad.adminArea2)||null,p3:dirNormalize(ad.adminArea3)||null,
  lat:p.lat,lng:p.lng,ra:p.ratingAvg,rc:p.ratingCount,is24:+is24,hh:+hh,cuis:cuisines?.length?JSON.stringify(cuisines):null,
  brand:brandLabel==null?null:filterSlug(brandLabel),brand_label:brandLabel,plv:text(a.priceLevel),
  soda:+(a.soda===true||!!cuisines?.includes('comida-tipica')),atm:+(a.atm===true||kind==='atm'),pub:+(a.publicService===true),res:+p.reservations,price:p.menuPrice,
  nm:name,kw:'|'+kw.map(dirNormalize).join('|')+'|',txt:name+' '+dirNormalize(kw.join(' ')),
  lex:' '+words([p.name,ad.locality,ad.adminArea2,ad.line].map(dirNormalize).join(' ')).join(' '),
  hay:dirNormalize([p.name,ad.locality,ad.adminArea2,ad.line,brand,chain,text(a.cuisines)].map(x=>x??'').join(' ')),
  o_rel:order('relevance'),o_best:order('best_rated'),o_new:order('newest'),o_dist:order('distance'),
  o_pa:menu?order('price_asc'):null,o_pd:menu?order('price_desc'):null,src_ms:Math.floor(Date.parse(p.updatedAt)),
 }};
}
