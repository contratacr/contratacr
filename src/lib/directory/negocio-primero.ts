import 'server-only';
import {queryArea} from '@/lib/data-d1';
import {firstHere,waitingOf,type Outcome} from '@/lib/contact/first';
import type {BusinessPlace} from './business-access';
import {ACTIVE_MANAGER} from './d1/private-copy';
import type {ContactWrite} from './facts-write';
import {nameWords,normName} from './owner-create';

// A business that a person creates, asks for or corrects, saved first in the encrypted base (docs/infra/negocio-primero-d1.md). Only loaded where BUSINESS_D1_WRITE was ever set.
// Here is what the copies in D1 say that is clearly allowed; whatever they do not know, or is in doubt, goes to Supabase as always. Supabase decides again when it receives it.
type Input=Record<string,unknown>;
/** One that was put aside holds nothing: Supabase decides what comes after it. */
const onItsWay=async(actor:string)=>(await waitingOf(actor,'places')).some(w=>!w.parked);
const saved=(r:Response)=>r.status>=500||r.status===429?null:r.ok;
const isOpen=async(actor:string)=>(await queryArea('avisos','account',[{sql:'select 1 x from account_states where id=?1 and is_disabled=0',args:[actor]}]))?.[0]?.length===1;

/** «Crear mi negocio» (dir_place_owner_create). `usual`: the route, with its search of the ones that look alike. */
export const createFirst=(actor:string,input:{actionId:string;placeId:string;claimId:string;place:Input;hours?:unknown},usual:()=>Promise<Response>):Promise<Outcome<Response>>=>firstHere({
 part:'places',actor,act:input.actionId,item:input.placeId,call:'dir_place_owner_create',input,usual,ok:saved,judge:async()=>{
  const name=String(input.place.name),canton=normName(String(input.place.adminArea2)),words=nameWords(name),own=normName(name);
  if(await onItsWay(actor)||!own||!await isOpen(actor))return null;
  const got=await queryArea('negocio','new business',[{sql:'select 1 x from dir_verticals v where v.id=?1 and v.active=1',args:[String(input.place.vertical)]},
   {sql:`select p.name from dir_places p where p.claim_status='claimed' and p.status='draft' and ${ACTIVE_MANAGER('p.id','?1')}`,args:[actor]},
   // Any that shares a word, wherever it is: the canton is compared below, without accents.
   {sql:`select p.admin_area_2 canton from dir_place_details d join dir_places p on p._k=d._k where p.status='published' and exists(select 1 from json_each(?1) w where instr(d.name_normalized,w.value)>0) limit 5000`,args:[JSON.stringify(words.length?words:[own])]}]);
  // One that looks alike is shown to whoever creates it, and that is of the route. The limits of a day are 3 and 5: with fewer drafts than that there is no doubt.
  if(!got||!got[0]!.length||got[1]!.length>=3||got[1]!.some(p=>normName(String(p.name))===own)||got[2]!.length>=5000||got[2]!.some(p=>normName(String(p.canton??''))===canton))return null;
  return{answer:{placeId:input.placeId,slug:input.place.slug,claimId:input.claimId,placeStatus:'draft'},name};
 }});

/** «Agregar mi empresa» (dir_place_mutate): a request that the team reviews. */
export const requestFirst=(actor:string,input:{actionId:string;placeId:string;place:Input}&Input,usual:()=>Promise<Response>):Promise<Outcome<Response>>=>firstHere({
 part:'places',actor,act:input.actionId,item:input.placeId,call:'dir_place_mutate',input,usual,ok:saved,judge:async()=>{
  if(await onItsWay(actor))return null;
  // How many they already have in review is in the copy of the queues, which is only for the team: 955 keeps that limit.
  const got=await queryArea('negocio','place request',[{sql:'select 1 x from dir_verticals v where v.id=?1 and v.active=1',args:[String(input.place.vertical)]}]);
  return got?.[0]!.length?{answer:{action:'create',placeId:input.placeId,slug:input.place.slug,revision:1,status:'draft'},name:String(input.place.name)}:null;
 }});

type Result={data?:unknown;error:{code?:string;hint?:string;message:string}|null};
/** The rules of the table for each one, which only says no (270). Empty clears it. */
const FITS:Record<string,(v:string)=>boolean>={phone:v=>/^\+?[0-9][0-9 ()-]{6,22}$/.test(v),website:v=>v.length<=500&&/^https?:\/\/[^\s"<>]{3,}$/.test(v),
 email:v=>v.length<=254&&/^[a-z0-9._%+-]{1,64}@[a-z0-9-]+(\.[a-z0-9-]+)+$/.test(v.toLowerCase()),addressLine:v=>v.length<=300};
const clean=(place:ContactWrite['place'])=>Object.fromEntries(Object.entries(place).filter(([,v])=>v!==undefined).map(([k,v])=>[k,v?.trim()||null] as const));
/** The phone, the web, the e-mail and the address of a business (dir_owner_place_update). */
export async function contactFirst(actor:string,input:ContactWrite,usual:()=>PromiseLike<Result>):Promise<Result>{
 const r=await firstHere<Result>({part:'places',actor,act:input.actionId,item:input.placeId,call:'dir_owner_place_update',input:input as unknown as Input,usual,
  // Without a code of the database, it did not answer.
  ok:a=>!a.error?true:/^(P0002|22023|23514|40001|42501)$/.test(a.error.code??'')?false:null,judge:async()=>{
   const place=clean(input.place),fields=Object.entries(place);if(!fields.length||fields.some(([k,v])=>!FITS[k]||(v!==null&&!FITS[k]!(v))))return null;
   const p=(await queryArea('negocio','own contact',[{sql:`select p.name,d.revision from dir_places p join dir_place_details d on d._k=p._k where p.id=?1 and p.claim_status='claimed' and p.status in('published','draft','hidden') and ${ACTIVE_MANAGER('p.id','?2')}`,args:[input.placeId.toLowerCase(),actor]}]))?.[0]?.[0];
   return p&&Number(p.revision)===input.revision?{answer:{placeId:input.placeId,revision:input.revision+1,action:'contact'},name:String(p.name)}:null;
  }});
 return 'usual' in r?r.usual:'error' in r?{data:null,error:r.error}:{data:r.data,error:null};
}
/** What its form shows while the contact that this same person saved waits. For anybody else, nothing changes. */
export async function contactNow(actor:string,placeId:string,read:()=>Promise<Result>):Promise<Result>{
 const left=(await waitingOf(actor,'places',placeId)).filter(w=>w.call==='dir_owner_place_update'),r=await read();
 if(r.error||!r.data)return r;
 let data=r.data as Input;
 for(const w of left){
  const c=w.input as unknown as ContactWrite;if(Number(data.revision)!==c.revision)continue;
  data={...data,...('phone' in data?clean(c.place):{}),/* One that was put aside is not on its way: what is saved now goes over what Supabase has. */revision:w.parked?c.revision:c.revision+1};
 }
 return{...r,data};
}
/** The businesses that this person created and Supabase does not have yet, as the drafts that they are. Before reading the others: one that arrives now is among them. */
export const createdWaiting=async(actor:string):Promise<BusinessPlace[]>=>(await waitingOf(actor,'places')).filter(w=>w.call==='dir_place_owner_create').map(w=>{
 const {placeId,place}=w.input as {placeId:string;place:Input};
 return{id:placeId,slug:String(place.slug),name:String(place.name),vertical:String(place.vertical),role:'owner',status:'draft'};});
