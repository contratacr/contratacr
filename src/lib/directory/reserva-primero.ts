import 'server-only';
import type {SupabaseClient} from '@supabase/supabase-js';
import {queryArea} from '@/lib/data-d1';
import {firstHere,saidNo,visitorActor,waitingAt,waitingOf,type Waiting,type Wrong} from '@/lib/contact/first';
import {bookingFacts,reservationToDecide} from './d1/contacts-copy';
import type {MyReservationRow} from './my-reservations';
import {notifyReservationReceived} from './owner-notices';
import type {CustomerReservation,OwnerReservationDay} from './place-features';
import {reservationAccessToken,reservationLink} from './reservation-access';
import {sendReservationNoticeMock,type ReservationNotice} from './reservation-notify';

// A table that somebody books, with or without an account, and what the business answers, saved first in the encrypted base (docs/infra/reservas-primero-d1.md). Only loaded where
// RESERVATIONS_D1_WRITE was ever set. Here is what the copies say that is clearly allowed; the rest goes to Supabase as always, and Supabase decides again when it receives it.
type Input=Record<string,unknown>;
type Result={data?:unknown;error:Wrong|null};
export type Booking={actionId:string;reservationId:string;slug:string;day:string;time:string;partySize:number;name:string;phone?:string;email?:string;note?:string;visitorHash?:string;accessHash:string};
export type Decision={actionId:string;reservationId:string;revision:number;action:string};
/** `waits`: saved, and its notices are given when it arrives. */
export type Saved=Result&{waits?:true};
const ok=(a:Result)=>!a.error?true:saidNo(a.error.code)?false:null;
/** dir_reservation_reference (284). */
const reference=(id:string)=>Array.from({length:6},(_,i)=>'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'[parseInt(id.replace(/-/g,'').slice(i*2,i*2+2),16)%32]).join('');
const channel=(b:Booking)=>b.email?'email' as const:'sms' as const;

/** dir_reservation_request. `actor`: the person of the session, or null, and then the device goes in `input`. */
export async function bookingFirst(actor:string|null,input:Booking,en:boolean,usual:()=>PromiseLike<Result>):Promise<Saved>{
 // The seats are of a place, a day and an hour: what waits for another one says nothing of these, and neither does it hold the business when it saves its own.
 const item=`${input.slug}:${input.day}:${input.time}`;
 const r=await firstHere<Result>({part:'reservations',actor:actor??visitorActor(input.visitorHash??''),act:input.actionId,item,beside:true,link:input.accessHash,call:'dir_reservation_request',input:input as unknown as Input,usual,ok,judge:async({ahead,own})=>{
  // Looked at after what waits: one that arrives in between is counted twice, never left out.
  const f=await bookingFacts(actor,input.slug,input.day,input.time,input.reservationId).catch(()=>null),asked=(l:Waiting[])=>l.filter(w=>w.call==='dir_reservation_request').map(w=>w.input as unknown as Booking);
  if(!f||f.taken||f.crowded||input.partySize>f.partyMax||input.partySize>f.left-asked(ahead).reduce((n,b)=>n+b.partySize,0))return null;
  if(f.mine+asked(own).filter(b=>b.slug===input.slug).length>=3||f.lately+asked(own).length>=10)return null;
  if(actor&&(await queryArea('avisos','account',[{sql:'select 1 x from account_states where id=?1 and is_disabled=0',args:[actor]}]))?.[0]?.length!==1)return null;
  return{answer:{reservationId:input.reservationId,reference:reference(input.reservationId),status:'pending',day:input.day,time:input.time,partySize:input.partySize,notice:{kind:'received',channel:channel(input)}},name:f.name,more:{en}};
 }});
 return 'usual' in r?r.usual:'error' in r?{data:null,error:r.error}:{...r,error:null};
}

const NEXT:Record<string,Record<string,string>>={booking:{'pending confirm':'confirmed','pending decline':'declined','pending cancel':'cancelled','confirmed cancel':'cancelled','confirmed seated':'seated','confirmed no_show':'no_show'},
 waitlist:Object.fromEntries(['waiting','notified'].flatMap(s=>[[`${s} notify_ready`,'notified'],[`${s} seated`,'seated'],[`${s} left`,'left']]))};
/** dir_reservation_decide, for who manages the business and acts as themselves. */
export async function decisionFirst(actor:string,input:Decision,en:boolean,usual:()=>PromiseLike<Result>):Promise<Saved>{
 const r=await firstHere<Result>({part:'reservations',actor,act:input.actionId,item:input.reservationId,call:'dir_reservation_decide',input:input as unknown as Input,usual,ok,judge:async()=>{
  const now=await reservationToDecide(actor,input.reservationId),next=now&&NEXT[String(now.kind)]?.[`${now.status} ${input.action}`];
  return next&&now.revision===input.revision?{answer:{reservationId:input.reservationId,revision:input.revision+1,status:next,notice:null},name:String(now.name),more:{en,slug:now.slug}}:null;
 }});
 return 'usual' in r?r.usual:'error' in r?{data:null,error:r.error}:{...r,error:null};
}
/** What the business sees while the answer that this same person gave waits. For anybody else, nothing changes. */
export async function dayNow(actor:string,read:()=>PromiseLike<Result>):Promise<Result>{
 const left=(await waitingOf(actor,'reservations')).filter(w=>w.call==='dir_reservation_decide'),r=await read(),day=r.data as OwnerReservationDay|null;
 if(r.error||!day?.items||!left.length)return r;
 return{...r,data:{...day,items:day.items.map(i=>{const w=left.find(x=>x.item===i.id&&x.input.revision===i.revision);return w?{...i,status:(w.answer as {status:typeof i.status}).status,revision:w.parked?i.revision:i.revision+1}:i;})}};
}

const view=(w:Waiting&{at:number},refused:boolean):CustomerReservation=>{
 const b=w.input as unknown as Booking,at=new Date(w.at).toISOString();
 return{reference:reference(b.reservationId),kind:'booking',status:refused?'declined':'pending',revision:1,day:b.day,time:b.time,partySize:b.partySize,name:b.name.trim().replace(/\s+/g,' '),placeName:w.name??'',placeSlug:b.slug,position:null,
  canCancel:!refused&&!w.parked,createdAt:at,timeline:[{action:'request',status:'pending',at}],...(w.parked&&!refused?{held:true as const}:{})};
};
/** The private link of a booking that Supabase does not have: waiting, or refused. Null: Supabase knows. */
export async function reservationAt(hash:string):Promise<CustomerReservation|null>{
 const w=await waitingAt(hash);return w&&view(w,w.refused);
}
/** The bookings of this person that Supabase does not have yet, for "Mis reservas". */
export const reservationsWaiting=async(actor:string,locale:string):Promise<MyReservationRow[]>=>Promise.all((await waitingOf(actor,'reservations')).filter(w=>w.call==='dir_reservation_request').map(async w=>{
 const {reference,kind,status,day,time,partySize,placeName,placeSlug,position,canCancel}=view({...w,at:0},false),token=await reservationAccessToken(String(w.input.reservationId));
 return{reference,kind,status,day,time,partySize,placeName,placeSlug,position,canCancel,href:token?reservationLink(token,locale):null};
}));

type Admin=Pick<SupabaseClient,'rpc'|'from'>;
/** The notices of one that arrived later: those that its route gives when Supabase answers at once. Each one is given once. */
export async function reservationArrived(admin:Admin,w:Waiting,data:unknown):Promise<boolean>{
 const en=w.more?.en===true;
 if(w.call==='dir_reservation_decide'){const n=(data as {notice?:ReservationNotice|null}|null)?.notice;if(n)sendReservationNoticeMock(n,en);return true;}
 const b=w.input as unknown as Booking,token=await reservationAccessToken(b.reservationId);
 if(!await notifyReservationReceived(admin as Parameters<typeof notifyReservationReceived>[0],{slug:b.slug,reservationId:b.reservationId,waitlist:false,day:b.day,time:b.time,partySize:b.partySize}))return false;
 sendReservationNoticeMock({kind:'received',channel:channel(b),to:b.email??b.phone??'',reference:reference(b.reservationId),day:b.day,time:b.time,partySize:b.partySize,placeName:w.name??undefined,
  link:token?new URL(reservationLink(token,en?'en':'es'),process.env.NEXT_PUBLIC_APP_URL||'https://contratacr.com').toString():undefined},en);
 return true;
}
/** A booking without an account that was refused later, or is detained. */
export async function tellVisitor(w:Waiting,held?:true):Promise<void>{
 const b=w.input as unknown as Booking;
 const en=w.more?.en===true,token=held?await reservationAccessToken(b.reservationId):null;
 sendReservationNoticeMock({kind:held?'held':'declined',link:token?new URL(reservationLink(token,en?'en':'es'),process.env.NEXT_PUBLIC_APP_URL||'https://contratacr.com').toString():undefined,channel:channel(b),to:b.email??b.phone??'',reference:reference(b.reservationId),day:b.day,time:b.time,partySize:b.partySize,placeName:w.name??undefined},en);
}
/** Until when the private link of one that was refused goes on saying so: the end of its day in Costa Rica. */
export const staysUntil=(w:Waiting)=>w.call==='dir_reservation_request'?Date.parse(`${(w.input as unknown as Booking).day}T00:00:00Z`)+30*3_600_000:0;
