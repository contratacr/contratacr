import 'server-only';
import {cookies} from 'next/headers';
import type {SupabaseClient} from '@supabase/supabase-js';
import {queryArea} from '@/lib/data-d1';
import {firstHere,saidNo,visitorActor,waitingAt,type Waiting,type Wrong} from '@/lib/contact/first';
import {PARTS} from '@/lib/contact/parts';
import {renewDirectoryPage} from './d1';
import {PUBLIC} from './d1/private-copy';
import {guestReviewMark} from './guest-review-mark';
import {notifyReviewReceived} from './owner-notices';
import {reviewsOn} from './place-verticals';
import {hmacHex} from './public-route';

// The review of a place that somebody writes without an account, and the contact that lets them, saved first in the encrypted base (docs/infra/resenas-sin-cuenta-primero-d1.md). Only loaded where
// GUEST_REVIEWS_D1_WRITE was ever set.
//  · Whether this device contacted the place is only known by Supabase, and it is not copied. When Supabase says so, the site signs it and the device keeps it: a review waits here only with that proof.
//  · There is one review for each device and place: its number comes from both, so that the copy of the reviews says whether it is already there, without knowing whose it is.
//  · Whoever writes leaves no address. What waits, or was refused later, is told on the page of the place, to that same device.
type Rpc=Pick<SupabaseClient,'rpc'>;
type Result={data?:unknown;error:Wrong|null};
export type Device={slug:string;hash:string;/** DIR_VISITOR_PEPPER. */pepper:string};
type Review={actionId:string;reviewId:string;slug:string;revision:number;rating:number;comment:string;authorName:string;contactId:string;visitorHash:string};
export type Shown={estado:'espera'|'detenida'|'rechazada';rating:number;comment:string};
const DAY=86_400_000,/** Supabase takes it for 90 days after the contact (274); two are left for it to arrive. */VALID_MS=88*DAY,/** How long the page says that it was refused. */TOLD_MS=30*DAY,/** Of the contacts, which anybody can make without an account, at most these wait. */CONTACTS=500;
const ok=(a:Result)=>!a.error?true:saidNo(a.error.code)?false:null;
const proofName=(slug:string)=>`ccr_dir_prueba_${slug.replace(/-/g,'_').slice(0,60)}`;
const uuidFrom=(hex:string)=>`${hex.slice(0,8)}-${hex.slice(8,12)}-8${hex.slice(13,16)}-a${hex.slice(17,20)}-${hex.slice(20,32)}`;
/** The number of the only review of this device in this place. */
export const reviewIdOf=async(d:Device)=>uuidFrom(await hmacHex(d.pepper,`guest-review:${d.slug}:${d.hash}`));
const linkOf=(d:Device)=>hmacHex(d.pepper,`guest-review-wait:${d.slug}:${d.hash}`);
const sign=(d:Device,contactId:string,at:number)=>hmacHex(d.pepper,`contact-proof:${d.slug}:${contactId}:${d.hash}:${at}`);
const secure=()=>process.env.NODE_ENV==='production';
const mark=async(slug:string)=>{(await cookies()).set(guestReviewMark(slug),'1',{sameSite:'lax',secure:secure(),path:'/',maxAge:TOLD_MS/1000});};

/** The proof that this device keeps of that contact, still good. */
async function proven(d:Device,contactId:string):Promise<boolean>{
 const [at,signed]=((await cookies()).get(proofName(d.slug))?.value??'').split('.');
 return !!at&&!!signed&&/^\d{13}$/.test(at)&&Date.now()-Number(at)<VALID_MS&&signed===await sign(d,contactId,Number(at));
}
/** Supabase said when the contact was made, and that this device has no review there. */
async function keepProof(d:Device,contactId:string,facts:unknown){
 const f=facts as {at?:string;reviewed?:boolean}|null,at=Date.parse(f?.at??'');if(!at||f?.reviewed!==false)return;
 (await cookies()).set(proofName(d.slug),`${at}.${await sign(d,contactId,at)}`,{httpOnly:true,sameSite:'lax',secure:secure(),path:'/',maxAge:VALID_MS/1000});
}
/** dir_place_contact_record. One that this device does not have yet may wait here: nobody is told anything of it, and a review waits for it. */
export async function contactFirst(db:Rpc,d:Device,c:{contactId:string;channel:string;isNew:boolean}):Promise<Result>{
 const input={contactId:c.contactId,channel:c.channel,visitorHash:d.hash},item=await reviewIdOf(d);
 const r=await firstHere<Result>({part:'guests',actor:visitorActor(d.hash),act:c.contactId,item,call:'dir_place_contact_record',input:{...input,slug:d.slug},most:CONTACTS,ok,
  usual:()=>db.rpc('dir_place_contact_record',{p_actor:null,p_slug:d.slug,p_input:input}),
  judge:async()=>c.isNew&&await placeOf(d.slug)?{answer:null,name:null}:null});
 if('error' in r)return{error:r.error};
 if('usual' in r){
  if(!r.usual.error&&process.env[PARTS.guests]==='1'&&!await proven(d,c.contactId))await keepProof(d,c.contactId,(await db.rpc('dir_guest_review_facts',{p_contact:c.contactId,p_visitor:d.hash})).data);
  return r.usual;
 }
 if(!r.waits)await keepProof(d,c.contactId,r.data);
 return{error:null};
}

/** A public place that takes reviews, and whether `review` is not there. */
const placeOf=async(slug:string,review:string|null=null)=>{
 const p=(await queryArea('negocio','place to review',[{sql:`select p.name,p.vertical_id,json_extract(d.attributes,'$.kind') kind from dir_places p join dir_place_details d on d.id=p.id where p.slug=?1 and ${PUBLIC} and not exists(select 1 from dir_reviews r where r.id=?2)`,args:[slug,review]}]))?.[0]?.[0];
 return p&&reviewsOn(String(p.vertical_id),p.kind)?String(p.name):null;
};
/** dir_review_submit without an account. `waits`: it is saved, and it is published when it arrives. */
export async function guestReviewFirst(d:Device,input:Review,usual:()=>PromiseLike<Result>):Promise<Result&{waits?:true}>{
 const link=await linkOf(d),answer={reviewId:input.reviewId,revision:1,status:'waiting'};
 const r=await firstHere<Result>({part:'guests',actor:visitorActor(d.hash),act:input.actionId,item:input.reviewId,link,call:'dir_review_submit',input,usual,ok,judge:async()=>{
  const place=await proven(d,input.contactId)?await placeOf(d.slug,input.reviewId):null;
  return place?{answer,name:place}:null;
 }});
 // Published: nothing is left to say of one that was refused before.
 if('usual' in r){if(!r.usual.error)(await cookies()).delete(guestReviewMark(d.slug));return r.usual;}
 if('error' in r){
  // Written again, the same, while the first one waits: it is that one.
  const w=r.error.code?null:await waitingAt(link);
  return w&&!w.refused&&w.input.comment===input.comment&&w.input.rating===input.rating?(await mark(d.slug),{data:w.answer,error:null,waits:true}):{error:r.error};
 }
 if(r.waits)await mark(d.slug);
 return{data:r.data,error:null,...(r.waits?{waits:true as const}:{})};
}
/** What this device wrote of this place and is not published: it waits, or it was refused later. */
export async function guestReviewShown(d:Device):Promise<Shown|null>{
 const w=await waitingAt(await linkOf(d));
 if(!w){(await cookies()).delete(guestReviewMark(d.slug));return null;}
 return{estado:w.refused?'rechazada':w.parked?'detenida':'espera',rating:Number(w.input.rating),comment:String(w.input.comment)};
}

/** What its route does after answering, for one that arrived later. */
export async function guestArrived(admin:Pick<SupabaseClient,'rpc'|'from'>,w:Waiting,data:unknown):Promise<boolean>{
 if(w.call!=='dir_review_submit')return true;
 await renewDirectoryPage(String(w.input.slug));
 return notifyReviewReceived(admin as Parameters<typeof notifyReviewReceived>[0],(data as {reviewId:string}).reviewId);
}
export const guestStays=(w:Waiting)=>w.call==='dir_review_submit'?Date.now()+TOLD_MS:0;
