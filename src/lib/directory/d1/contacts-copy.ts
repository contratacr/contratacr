import 'server-only';
import {queryArea} from '@/lib/data-d1';
import {textOrder} from '@/lib/data-d1/read';
import type {PlaceInboxThread,PlaceThreadSummary,QuoteCandidate} from '../place-messages';
import type {OwnerReservation,OwnerReservationDay,ReservationSettings} from '../place-features';
import {ACTIVE_MANAGER,Ask,PUBLIC,answer,slugOf,uuid} from './private-copy';

// Table reservations and conversations with a business from their private copy in Cloudflare D1 (docs/infra/contactos-d1.md): the same answers as
// the SQL functions of migrations 284 and 581. Off unless CONTACTS_D1_SYNC, CONTACTS_D1_READ, REVIEWS_D1_SYNC (the places) and PLACE_D1_SYNC (the
// hours for reservations) are 1. The copy has no RLS and no function that checks: every query below carries its own permission (the person of
// the session is the customer, or an active manager of the claimed place). Whoever is neither is asked to the database, which refuses.
// Whether there is room for a reservation, and every other thing that decides a write, is never asked here.

type Row=Record<string,unknown>;
type Args=Record<string,unknown>;
const DINING="p.vertical_id in('restaurant','cafe_bar')",MANAGED=`p.claim_status='claimed' and ${ACTIVE_MANAGER('p.id','?1')}`;

const MINUTE=60_000;
/** The clock of Costa Rica (UTC-6 all year): 2026-12-24T19:30:00.000 */
const costaRica=(ms=Date.now())=>new Date(ms-360*MINUTE).toISOString().slice(0,23);
const date=(v:unknown):string=>{
 if(typeof v!=='string'||!/^\d{4}-\d{2}-\d{2}$/.test(v))throw new Ask();
 const d=new Date(v+'T00:00:00Z');if(Number.isNaN(+d)||d.toISOString().slice(0,10)!==v)throw new Ask();
 return v;
};
const hhmm=(v:unknown)=>typeof v==='string'?v.slice(0,5):null;

type Query={sql:string;args:readonly unknown[]};
/** What a place still has free on a day, with its rules. `more`: other questions of the same moment. Null: it takes no reservations, or the copy does not know. */
async function freeDay(slug:string,day:string,more:readonly Query[]=[]){
 const here=`(select p.id from dir_places p where p.slug=?1 and ${PUBLIC} and p.status='published' and p.claim_status='claimed' and ${DINING})`;
 const got=await queryArea('contactos','availability',[{sql:`select s.place_id,s.party_max,s.horizon_days,s.min_notice_minutes,s.slots,(select p.name from dir_places p where p.id=s.place_id) name from dir_reservation_settings s where s.place_id=${here} and s.enabled=1`,args:[slug]},
  {sql:`select r.slot_time,sum(r.party_size) seats from dir_reservation_book r where r.place_id=${here} and r.day=?2 and r.kind='booking' and r.status in('pending','confirmed') group by r.slot_time`,args:[slug,day]},...more]);
 const s=got?.[0]![0];if(!s)return null;
 const now=Date.now(),today=costaRica(now).slice(0,10),last=new Date(Date.parse(today)+Number(s.horizon_days)*1440*MINUTE).toISOString().slice(0,10);
 const taken=new Map(got![1]!.map(r=>[hhmm(r.slot_time),Number(r.seats)])),weekday=new Date(day+'T00:00:00Z').getUTCDay();
 /** `spare`: minutes more than the notice that the business asks for. */
 const times=(spare=0)=>{const from=costaRica(now+(Number(s.min_notice_minutes)+spare)*MINUTE);
  return day<today||day>last?[]:(JSON.parse(s.slots as string) as {weekday:number;time:string;capacity:number}[]).filter(x=>Number(x.weekday)===weekday&&`${day}T${x.time}:00.000`>=from)
   .sort((x,y)=>x.time<y.time?-1:1).map(x=>({time:x.time,left:Math.max(Number(x.capacity)-(taken.get(x.time)??0),0)}));};
 return{name:String(s.name),partyMax:Number(s.party_max),times,more:got!.slice(2)};
}
/** dir_reservation_availability: only how many seats are left at each time, never who has the others. */
const availability=async(a:Args)=>(await freeDay(slugOf(a.p_slug),date(a.p_day)))?.times();

/** Before a booking is saved first in the encrypted base (docs/infra/reservas-primero-d1.md): the place, how many seats that time has, with an hour to spare, how many this person has, whether
 * the place is near its limit, and whether there is already one with that number, whoever made it. A visitor cannot be counted here: whose their other bookings are is not in the copy. */
export async function bookingFacts(actor:string|null,slug:string,day:string,time:string,id:string):Promise<{name:string;partyMax:number;left:number;mine:number;lately:number;crowded:boolean;taken:boolean}|null>{
 try{
  const now=Date.now(),since=new Date(now-1440*MINUTE).toISOString().slice(0,19),place='(select p.id from dir_places p where p.slug=?1)';
  const f=await freeDay(slugOf(slug),date(day),[{sql:`select(select count(*) from dir_reservation_book r where r.place_id=${place} and r.kind='booking' and r.status in('pending','confirmed') and r.day>=?3 and r.customer_id=?2) mine,
   (select count(*) from dir_reservation_book r where r.customer_id=?2 and r.created_at>=?4) lately,(select count(*) from dir_reservation_book r where r.place_id=${place} and r.created_at>=?4) here,exists(select 1 from dir_reservation_book r where r._k=?5) taken`,args:[slug,actor,costaRica(now).slice(0,10),since,JSON.stringify([uuid(id)])]}]);
  const n=f?.more[0]![0];if(!f||!n)return null;
  return{name:f.name,partyMax:f.partyMax,left:f.times(60).find(x=>x.time===time)?.left??0,mine:Number(n.mine),lately:Number(n.lately),crowded:Number(n.here)>=300,taken:!!n.taken};
 }catch(e){if(e instanceof Ask)return null;throw e;}
}
/** The state of a reservation of a business that `actor` manages, before it is decided. */
export const reservationToDecide=async(actor:string,id:string)=>(await queryArea('contactos','reservation to decide',[{sql:`select r.kind,r.status,r.revision,p.slug,p.name from dir_reservation_book r join dir_places p on p.id=r.place_id where r.id=?2 and ${MANAGED}`,args:[uuid(actor),uuid(id)]}]))?.[0]?.[0]??null;

/** dir_reservation_owner_read, for who manages the place and acts as themselves. The role of an employee is checked by the database. */
async function ownerDay(a:Args){
 const actor=uuid(a.p_actor),place=uuid(a.p_place);if(a.p_member!=null&&uuid(a.p_member)!==actor)throw new Ask();
 const today=costaRica().slice(0,10),day=a.p_day==null?today:date(a.p_day),mine=`(select p.id from dir_places p where p.id=?2 and ${MANAGED})`;
 const got=await queryArea('contactos','reservations of a place',[
  {sql:`select p.id,p.slug,p.name,${DINING} allowed,(select count(*) from dir_reservation_book r where r.place_id=p.id and r.kind='booking' and r.status='pending' and r.day>=?3) waiting from dir_places p where p.id=?2 and ${MANAGED}`,args:[actor,place,today]},
  {sql:`select s.enabled,s.waitlist_enabled,s.party_max,s.horizon_days,s.min_notice_minutes,s.slots,v.revision from dir_reservation_settings s left join dir_reservation_revisions v on v._k=s._k where s.place_id=${mine}`,args:[actor,place]},
  {sql:`select 1 x from dir_reservation_book r where r.place_id=${mine} and r.day=?3 limit 1`,args:[actor,place,day]}]);
 const p=got?.[0]![0],s=got?.[1]![0];if(!p||(s&&s.revision===null))return undefined;
 // Who reserved is not here: a day with somebody in it is read whole in the database.
 if(got![2]!.length)return undefined;
 const settings:ReservationSettings=s?{enabled:s.enabled===1,waitlistEnabled:s.waitlist_enabled===1,partyMax:s.party_max as number,horizonDays:s.horizon_days as number,minNoticeMinutes:s.min_notice_minutes as number,slots:JSON.parse(s.slots as string),revision:s.revision as number}
  :{enabled:false,waitlistEnabled:false,partyMax:8,horizonDays:30,minNoticeMinutes:60,slots:[],revision:0};
 return {placeId:p.id,slug:p.slug,name:p.name,allowed:p.allowed===1,day,today,settings,pendingUpcoming:p.waiting,
  items:[] as OwnerReservation[]} as OwnerReservationDay;
}

/** dir_reservation_mine, with what my-reservations.ts uses of it: the steps of each reservation are only in its private link. */
async function mine(a:Args){
 const actor=uuid(a.p_actor),now=costaRica(),today=now.slice(0,10);
 const got=await queryArea('contactos','own reservations',[{sql:`select r.id,r.reference,r.kind,r.status,r.day,r.slot_time,r.party_size,p.name,p.slug,case when r.kind='waitlist' and r.status='waiting' then
  (select count(*) from dir_reservation_book x where x.place_id=r.place_id and x.kind='waitlist' and x.day=r.day and x.status='waiting' and (x.created_at,x.id)<=(r.created_at,r.id)) end position
  from dir_reservation_book r join dir_places p on p.id=r.place_id where r.customer_id=?1 and r.has_link=1 order by r.day desc,r.created_at desc limit 50`,args:[actor]}]);
 return got?.[0]!.map(r=>({id:r.id,reference:r.reference,kind:r.kind,status:r.status,day:r.day,time:hhmm(r.slot_time),partySize:r.party_size,placeName:r.name,placeSlug:r.slug,position:r.position,
  canCancel:r.kind==='booking'?['pending','confirmed'].includes(r.status as string)&&`${r.day}T${r.slot_time}`>now:['waiting','notified'].includes(r.status as string)&&r.day===today}));
}

/** As the customer sees it. A business sees the name of who writes, which is not here: the database answers it. */
const thread=(t:Row)=>({threadId:t.id,kind:t.kind,subject:t.subject,placeSlug:t.slug,placeName:t.name,customerName:null,lastMessageAt:t.last_message_at,
 requestGroup:t.request_group,unread:t.customer_unread===1,last:t.last_sender===null?null:{sender:t.last_sender,body:t.last_body}}) as PlaceThreadSummary;
const THREADS='select t.*,p.slug,p.name,p.vertical_id from dir_place_inbox t join dir_places p on p.id=t.place_id';

/** dir_place_threads_list: the conversations of a person, or those of a place for who manages it. */
async function threads(a:Args){
 const actor=uuid(a.p_actor);
 if(a.p_side==='customer')return (await queryArea('contactos','own conversations',[{sql:`${THREADS} where t.customer_id=?1 order by t.last_message_at desc`,args:[actor]}]))?.[0]!.map(thread);
 if(a.p_side!=='business')throw new Ask();
 const got=await queryArea('contactos','conversations of a place',[{sql:`select p.id from dir_places p where p.id=?2 and ${MANAGED}`,args:[actor,uuid(a.p_place)]},
  {sql:`select 1 x from dir_place_inbox t join dir_places p on p.id=t.place_id where t.place_id=?2 and ${MANAGED} limit 1`,args:[actor,uuid(a.p_place)]}]);
 return got?.[0]![0]&&!got[1]!.length?[]:undefined;
}

/** dir_place_quote_candidates: up to 5 more businesses of the section and province that can be written to, nearest first. With the country and
 * the district, which are in the copy of `negocio`. */
async function candidates(a:Args){
 const slug=slugOf(a.p_slug),actor=a.p_actor==null?null:uuid(a.p_actor);
 const got=await queryArea('negocio','places to ask for a quote',[{sql:"select p.lat,p.lng from dir_places p where p.slug=?1 and p.status='published'",args:[slug]},
  {sql:`select p.slug,p.name,coalesce(p.locality,d.admin_area_3,p.admin_area_2,p.admin_area_1) area,p.lat,p.lng from dir_place_managers g join dir_places p on p.id=g.place_id join dir_place_details d on d._k=p._k
   join dir_places o on o.slug=?1 and o.status='published' join dir_place_details e on e._k=o._k where g.status='active' and p.status='published' and p.claim_status='claimed' and p.vertical_id=o.vertical_id and p.id<>o.id
   and d.country_code=e.country_code and(o.admin_area_1 is null or p.admin_area_1=o.admin_area_1) and(?2 is null or not ${ACTIVE_MANAGER('p.id','?2')}) group by p.id`,args:[slug,actor]}]);
 const o=got?.[0]![0];if(!o)return undefined;
 const rad=Math.PI/180,sin2=(x:number)=>Math.sin(x*rad/2)**2;
 const km=(p:Row)=>o.lat===null||p.lat===null?null:Math.round(Number((6371*2*Math.asin(Math.sqrt(sin2(Number(p.lat)-Number(o.lat))+Math.cos(Number(o.lat)*rad)*Math.cos(Number(p.lat)*rad)*sin2(Number(p.lng)-Number(o.lng))))).toPrecision(15))*10)/10;
 return got![1]!.map(p=>({slug:p.slug,name:p.name,area:p.area,distanceKm:km(p)}) as QuoteCandidate).sort((x,y)=>(x.distanceKm??Infinity)-(y.distanceKm??Infinity)||textOrder(x.name,y.name)).slice(0,5);
}

const READERS:Record<string,(a:Args)=>Promise<unknown>>={dir_reservation_availability:availability,dir_reservation_owner_read:ownerDay,dir_reservation_mine:mine,dir_place_threads_list:threads,dir_place_quote_candidates:candidates};
/** The answer to one of those functions, or undefined: ask the database. */
export const contactsAnswerFromCopy=async(name:string,args:Args):Promise<unknown>=>Object.hasOwn(READERS,name)?answer(()=>READERS[name]!(args)):undefined;

/** The places that `?1` manages, as businessPlaces (business-access.ts) lists them. */
const MY_PLACES="dir_place_managers g join dir_places p on p.id=g.place_id where g.user_id=?1 and g.status='active' and p.claim_status='claimed' and p.status<>'removed'";
/** See contacts.ts: the count of place-unread-count.ts. */
export async function unreadThreadsFromCopy(actor:string):Promise<number|null>{
 const got=await queryArea('contactos','unread conversations',[{sql:`select (select count(*) from dir_place_inbox t where t.customer_id=?1 and t.customer_unread=1)+(select count(*) from dir_place_inbox t where t.business_unread=1 and t.place_id in(select p.id from ${MY_PLACES})) n`,args:[uuid(actor)]}]);
 return got?Number(got[0]![0]!.n):null;
}
/** See contacts.ts: the single inbox of /api/mis-mensajes, newest first. The logo as in the result cards: the lowest `sort`, then the newest. */
export async function inboxFromCopy(actor:string):Promise<PlaceInboxThread[]|null>{
 const logo="(select m.url from dir_place_media m where m.place_id=t.place_id and m.kind='logo' and m.status='active' order by m.sort,m.created_at desc limit 1) logo",from=THREADS.replace(' from ',`,${logo} from `),id=uuid(actor);
 const got=await queryArea('contactos','inbox',[{sql:`${from} where t.customer_id=?1`,args:[id]},{sql:`select 1 x from dir_place_inbox t where t.place_id in(select p.id from ${MY_PLACES}) limit 1`,args:[id]}]);
 // Somebody wrote to a business of theirs: with names, so from the database.
 return got&&!got[1]!.length?got[0]!.map(t=>({...thread(t),side:'customer' as const,placeVertical:t.vertical_id as string,placeLogo:t.logo as string|null}))
  .sort((x,y)=>y.lastMessageAt.localeCompare(x.lastMessageAt)):null;
}
