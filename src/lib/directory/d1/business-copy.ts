import 'server-only';
import {queryArea} from '@/lib/data-d1';
import {textOrder} from '@/lib/data-d1/read';
import {ATTR_QUESTION_KEYS,attrKnown,type AttrState} from '../place-questions';
import type {PublicPlace} from '../types';
import {withFacts} from './facts-first';
import {ACTIVE_MANAGER,Ask,PUBLIC,answer,person,slugOf,uuid} from './private-copy';

// The data of a business from its private copy in Cloudflare D1 (docs/infra/negocio-d1.md): the same answers as the SQL functions of
// migrations 270, 278, 283, 548 and 582. Off unless BUSINESS_D1_SYNC, BUSINESS_D1_READ, REVIEWS_D1_SYNC (the places) and PLACE_D1_SYNC (their
// photos) are 1. The copy has no RLS and no function that checks: every query below carries its own permission (public place, or an
// active manager of a claimed one). The e-mail of a place is only in the answer to its manager. A place that is not public here, or
// whoever does not manage it, is asked to the database, which decides.

type Row=Record<string,unknown>;
type Args=Record<string,unknown>;
const parse=(v:unknown)=>JSON.parse(v as string);
/** The details of the place `p`: both tables have the same key. */
const DETAILS='join dir_place_details d on d._k=p._k';

/** dir_place_public */
async function publicPlace(a:Args){
 const slug=slugOf(a.p_slug),here=`(select p.id from dir_places p where p.slug=?1 and ${PUBLIC})`;
 const got=await queryArea('negocio','public place',[
  {sql:`select p.id,p.slug,p.name,p.vertical_id,p.currency,p.admin_area_1,p.admin_area_2,p.locality,p.lat,p.lng,p.status,p.verification_level,p.rating_avg,p.rating_count,s.name_es,s.name_en,s.path_es,s.path_en,`
   +`d.country_code,d.admin_area_3,d.address_line,d.location_precision,d.phone,d.website,d.attributes,d.hours,d.updated_at,d.revision,d.sources from dir_places p ${DETAILS} join dir_verticals s on s.id=p.vertical_id where p.slug=?1 and ${PUBLIC}`,args:[slug]},
  {sql:`select m.kind,m.url,m.alt_es,m.alt_en from dir_place_media m where m.place_id=${here} and m.status='active' order by m.sort,m.created_at`,args:[slug]},
  {sql:`select s.id,s.name,s.license,s.attribution,s.url from dir_data_sources s where s.public_attribution=1 and s._k in(select json_array(x.value) from dir_places p ${DETAILS} join json_each(d.sources) x where p.slug=?1 and ${PUBLIC})`,args:[slug]}]);
 const copied=got?.[0]![0];if(!copied)return undefined;
 const p=await withFacts(copied);
 // What the business changed itself has no other source.
 if(p.later)got![2]=(await queryArea('negocio','sources',[{sql:'select s.id,s.name,s.license,s.attribution,s.url from dir_data_sources s where s.public_attribution=1 and s.id in(select x.value from json_each(?1) x)',args:[p.sources]}]))?.[0]??(()=>{throw new Ask();})();
 return {slug:p.slug,name:p.name,vertical:{id:p.vertical_id,nameEs:p.name_es,nameEn:p.name_en,pathEs:p.path_es,pathEn:p.path_en},countryCode:p.country_code,currency:p.currency,
  address:{adminArea1:p.admin_area_1,adminArea2:p.admin_area_2,adminArea3:p.admin_area_3,locality:p.locality,line:p.address_line},
  location:p.lat===null?null:{lat:p.lat,lng:p.lng,precision:p.location_precision},phone:p.phone,website:p.website,attributes:parse(p.attributes),status:p.status,verificationLevel:p.verification_level,
  rating:{average:p.rating_avg,count:p.rating_count},hours:parse(p.hours),media:got![1]!.map(m=>({kind:m.kind,url:m.url,altEs:m.alt_es,altEn:m.alt_en})),
  sources:got![2]!.sort((x,y)=>textOrder(x.id,y.id)).map(s=>({name:s.name,license:s.license,attribution:s.attribution,url:s.url})),updatedAt:p.updated_at} as unknown as PublicPlace;
}

/** dir_place_hours_source: the kind of source of the hours of a public place that has them. */
async function hoursSource(a:Args){
 const got=await queryArea('negocio','hours source',[{sql:`select p.id,p.vertical_id,d.revision,d.hours,d.attributes,d.updated_at,(select s.kind from dir_data_sources s where s._k=json_array(json_extract(d.sources,'$.hours'))) kind,(select s.kind from dir_data_sources s where s.id='owner') own from dir_places p ${DETAILS} where p.slug=?1 and ${PUBLIC}`,args:[slugOf(a.p_slug)]}]);
 if(!got?.[0]![0])return undefined;
 const p=await withFacts(got[0]![0]!);
 return p.hours==='[]'?null:p.later?.includes('hours')?p.own:p.kind;
}

/** dir_place_attribute_state: what visitors confirmed about a public place, and which questions `p_actor` already answered; never who said what. */
async function attributeState(a:Args){
 const slug=slugOf(a.p_slug),actor=person(a.p_actor),here=`(select p.id from dir_places p where p.slug=?1 and ${PUBLIC})`;
 const got=await queryArea('negocio','attribute state',[{sql:`select p.id,p.vertical_id,d.attributes,d.hours,d.revision,d.updated_at from dir_places p ${DETAILS} where p.slug=?1 and ${PUBLIC}`,args:[slug]},
  {sql:`select a.key,sum(a.answer='yes') y,sum(a.answer='no') n,max(a.user_id=?2) mine from dir_place_attribute_answers a where a.place_id=${here} group by a.key`,args:[slug,actor]}]);
 const copied=got?.[0]![0];if(!copied)return undefined;
 const p=await withFacts(copied),asked=ATTR_QUESTION_KEYS[p.vertical_id as string]??[],attributes=parse(p.attributes) as Row,state:AttrState={confirmed:{},answered:[]};
 for(const r of got![1]!){
  const key=r.key as string,y=Number(r.y),n=Number(r.n);
  if(asked.includes(key)&&!attrKnown(attributes,key)&&y+n>=3&&Math.max(y,n)/(y+n)>=0.75)state.confirmed[key]=y>n;
  if(r.mine===1)state.answered.push(key);
 }
 state.answered.sort(textOrder);
 return state;
}

/** dir_tool_authorize, acting as oneself: only an active owner or manager of a place that is claimed, whatever its state. */
async function managed(a:Args,what:string,columns:string):Promise<Row|undefined>{
 const actor=uuid(a.p_actor);if(a.p_member!=null&&a.p_member!==a.p_actor)throw new Ask();
 const p=(await queryArea('negocio',what,[{sql:`select p.id,p.vertical_id,d.revision,d.attributes,d.hours,d.updated_at,${columns} from dir_places p ${DETAILS} where p.id=?1 and p.claim_status='claimed' and ${ACTIVE_MANAGER('p.id','?2')}`,args:[uuid(a.p_place),actor]}]))?.[0]![0];
 return p&&await withFacts(p);
}
/** dir_owner_place_read */
async function ownerPlace(a:Args){
 const p=await managed(a,'own place','p.slug,p.name,p.status,d.phone,d.website,d.email,d.address_line');
 return p&&{placeId:p.id,slug:p.slug,name:p.name,vertical:p.vertical_id,status:p.status,revision:p.revision,phone:p.phone,website:p.website,email:p.email,addressLine:p.address_line,hours:parse(p.hours)};
}
/** dir_owner_place_attributes_read */
async function ownerAttributes(a:Args){
 const p=await managed(a,'own attributes','1');if(!p)return undefined;
 const keys=ATTR_QUESTION_KEYS[p.vertical_id as string]??[],attributes=parse(p.attributes) as Row,methods=attributes.paymentMethods;
 return {placeId:p.id,revision:p.revision,vertical:p.vertical_id,keys,values:Object.fromEntries(keys.map(k=>[k,!attrKnown(attributes,k)?null:k==='sinpe'?(methods as unknown[]).includes('sinpe'):attributes[k]]))};
}

const READERS:Record<string,(a:Args)=>Promise<unknown>>={dir_place_public:publicPlace,dir_place_hours_source:hoursSource,dir_place_attribute_state:attributeState,dir_owner_place_read:ownerPlace,dir_owner_place_attributes_read:ownerAttributes};
/** The answer to one of those functions, or undefined: ask the database. */
export const businessAnswerFromCopy=async(name:string,args:Args):Promise<unknown>=>Object.hasOwn(READERS,name)?answer(()=>READERS[name]!(args)):undefined;

// Names are ordered here, by the rules of the database: a search that finds more than this is left to it.
const FOUND_MAX=2000;
/** The keys of the places whose normalised name has each word of ?1; it reads only the index of the names.
 * `cross join` keeps that order: only the places found are looked up. */
const NAMED='(select d._k from dir_place_details d where not exists(select 1 from json_each(?1) w where instr(d.name_normalized,w.value)=0))';
export type LookupRow={id:string;slug:string;name:string;vertical_id:string;locality:string|null;admin_area_1:string|null;admin_area_2:string|null;address_line:string|null;claim_status:string|null};
/** See business.ts. Only published places, and only what their public page shows. */
export async function lookupFromCopy(o:{words:string[];province?:string;canton?:string;healthKinds:readonly string[]|null;limit:number}):Promise<LookupRow[]|null>{
 const got=await queryArea('negocio','lookup',[{sql:`select p.id,p.slug,p.name,p.vertical_id,p.locality,p.admin_area_1,p.admin_area_2,d.address_line,p.claim_status from ${NAMED} f cross join dir_places p on p._k=f._k cross ${DETAILS}`
  +` where p.status='published' and(?2 is null or p.admin_area_1=?2) and(?3 is null or p.admin_area_2=?3) and(?4 is null or p.vertical_id<>'health' or json_extract(d.attributes,'$.kind') in(select value from json_each(?4))) limit ${FOUND_MAX+1}`,
  args:[JSON.stringify(o.words),o.province??null,o.canton??null,o.healthKinds&&JSON.stringify(o.healthKinds)]}]);
 const rows=got?.[0];if(!rows||rows.length>FOUND_MAX)return null;
 return rows.sort((a,b)=>textOrder(a.name,b.name)).slice(0,o.limit) as LookupRow[];
}

export type NamedPlace={vertical_id:string;name_normalized:string;brands:{id:string;slug:string;name:string;status:string}[]};
/** See business.ts. `words`: the ways to write each word. */
export async function namedFromCopy(words:string[][],limit:number):Promise<{total:number;rows:NamedPlace[]}|null>{
 if(!words.length||words.some(w=>!w.length))return null;
 const got=await queryArea('negocio','names',[{sql:`select f.*,(select json_group_array(json_object('id',b.id,'slug',b.slug,'name',b.name,'status',b.status)) from dir_place_brands x join dir_brands b on b.id=x.brand_id where x.place_id=f.id) brands`
  +` from(select p.id,p.vertical_id,d.name_normalized,count(*) over() n from dir_place_details d cross join dir_places p on p._k=d._k where p.status='published'`
  +` and not exists(select 1 from json_each(?1) w where not exists(select 1 from json_each(w.value) s where instr(d.name_normalized,s.value)>0)) order by p.id limit ?2) f`,args:[JSON.stringify(words),limit]}]);
 return got&&{total:Number(got[0]![0]?.n??0),rows:got[0]!.map(r=>({vertical_id:r.vertical_id,name_normalized:r.name_normalized,brands:parse(r.brands)}) as NamedPlace)};
}

export type FoundPlace={id:string;slug:string;name:string;vertical_id:string;status:string;claim_status:string|null;verification_level:string;locality:string|null;admin_area_1:string|null;admin_area_2:string|null;rating_avg:number|null;rating_count:number;updated_at:string};
/** See business.ts. */
export async function staffSearchFromCopy(q:string,limit:number):Promise<FoundPlace[]|null>{
 const words=q.split(' ').filter(Boolean);if(!words.length)return null;
 const got=await queryArea('negocio','staff search',[{sql:`select p.id,p.slug,p.name,p.vertical_id,p.status,p.claim_status,p.verification_level,p.locality,p.admin_area_1,p.admin_area_2,p.rating_avg,p.rating_count,d.updated_at,d.name_normalized`
  +` from ${NAMED} f cross join dir_places p on p._k=f._k cross ${DETAILS} limit ${FOUND_MAX+1}`,args:[JSON.stringify(words)]}]);
 const rows=got?.[0];if(!rows||rows.length>FOUND_MAX)return null;
 const inOrder=(name:string)=>{let at=0;return words.every(w=>{const i=name.indexOf(w,at);at=i+w.length;return i>=0;});};
 return rows.filter(r=>inOrder(r.name_normalized as string)).sort((a,b)=>textOrder(a.name,b.name)||textOrder(a.id,b.id)).slice(0,limit).map(({name_normalized:_n,...r})=>{void _n;return r;}) as FoundPlace[];
}

export type PhoneRow={slug:string;name:string;vertical_id:string;phone:string;verification_level:string;claim_status:string};
/** See business.ts. */
export async function phonesFromCopy(wrong:(phone:string)=>boolean):Promise<{total:number;rows:PhoneRow[]}|null>{
 const got=await queryArea('negocio','phones',[{sql:`select p.slug,p.name,p.vertical_id,d.phone,p.verification_level,p.claim_status from dir_places p ${DETAILS} where p.status='published' and d.phone is not null`,args:[]}]);
 return got&&{total:got[0]!.length,rows:(got[0]! as PhoneRow[]).filter(r=>wrong(r.phone)).sort((a,b)=>textOrder(a.slug,b.slug))};
}
