import 'server-only';
import {queryArea} from '@/lib/data-d1';
import {database} from '@/lib/data-d1/copy';
import {arg,type Act} from '@/lib/data-d1/first';
import {value} from '@/lib/data-d1/read';
import {withPromiseTimeout} from '@/lib/promise-timeout';
import {ACTIVE_MANAGER,answer,uuid} from './private-copy';

// What whoever manages a business writes about it in Mi negocio, saved first in D1 as its menu (menu-first.ts), and what they read of it (docs/infra/lo-del-dueno-primero-d1.md).
// Each part has its own switch in D1 (`copy_state` of `ficha`), besides PLACE_D1_WRITE. Whatever is not in `when`, or not known here, is asked to the database, which decides and
// gives its own error. The queue is by place: `?1` is the business, the person is `actor`.

/** dir_tool_authorize (282) for whoever acts as themselves: an active manager of a claimed business. */
const MANAGES=(place:string,actor:string)=>`exists(select 1 from dir_places p where p.id=${place} and p.status<>'removed' and p.claim_status='claimed' and ${ACTIVE_MANAGER('p.id',actor)})`;
type Part='offers'|'events'|'about';
const ON=(part:Part)=>`exists(select 1 from copy_state s where s.area='ficha' and s.k='${part}' and s.v='1')`;
const WALK="(select cast(v as integer) from copy_state where area='ficha' and k='walk_run')";
const time=(ms:number)=>value('id',new Date(ms).toISOString(),'time');
/** The day in Costa Rica (UTC-6 all year). */
const today=(now:number)=>new Date(now-6*3_600_000).toISOString().slice(0,10);
/** dir_place_text_ok (581), but for its length. */
const noLink=(t:string)=>!/(https?:\/\/|www\.|[a-z0-9-]+\.(com|net|org|cr|io|co|info|biz|site|online|shop)(\/|\s|$))/i.test(t);

const DAY=86_400_000;
export type OfferWrite={op:'create';offerId:string;placeId:string;title:string;terms:string;startsOn:string;endsOn:string;onCheckin:boolean}|{op:'end';offerId:string;placeId:string};
const dayOf=(d:string)=>{const t=Date.parse(`${d}T00:00:00Z`);return new Date(t).toISOString().slice(0,10)===d?t:NaN;};

/** dir_owner_offer_write (603). An offer that is already there, or that already ended, is answered by the database. null: only the database does it. */
export function offerAct(actor:string,c:OfferWrite,now=Date.now()):Act|null{
 const mine=`${ON('offers')} and ${MANAGES('?1',arg('actor'))}`,id=c.offerId.toLowerCase();
 // Each call is another action: that there is one offer with this identifier is in the condition.
 const act={act:crypto.randomUUID(),input:JSON.stringify({actor:actor.toLowerCase(),action:`offer_${c.op}`}),keys:[`json_array('dir_place_offers',${arg('id')})`]},args={actor:actor.toLowerCase(),id};
 if(c.op==='end')return {...act,args,when:`${mine} and exists(select 1 from dir_place_offers o where o.id=${arg('id')} and o.place_id=?1 and o.status='active')`,
  steps:[done=>`update dir_place_offers set _h='',status='ended' where id=${arg('id')} and ${done}`],answer:`select json_object('offerId',${arg('id')},'status','ended','replayed',json('false'))`};
 const day=today(now),from=dayOf(c.startsOn),to=dayOf(c.endsOn),title=c.title.trim(),terms=c.terms.trim();
 // The hour of a change of day may be another one in the database: what is on the edge is left to it.
 if(!(to>=from&&to<=from+366*DAY&&c.endsOn>=day&&from<=Date.parse(day)+179*DAY)||[...title].length<3||!noLink(title)||!noLink(terms))return null;
 return {...act,args:{...args,title,terms,starts:c.startsOn,ends:c.endsOn,checkin:c.onCheckin,at:time(now),day},
  when:`${mine} and not exists(select 1 from dir_place_offers o where o.id=${arg('id')}) and (select count(*) from dir_place_offers o where o.place_id=?1 and o.status='active' and o.ends_on>=${arg('day')})<5`,
  steps:[done=>`insert into dir_place_offers(_k,_h,_at,_seen,id,place_id,title,terms,starts_on,ends_on,on_checkin,status,created_at) select json_array(${arg('id')}),'',0,${WALK},${arg('id')},?1,${arg('title')},${arg('terms')},${arg('starts')},${arg('ends')},${arg('checkin')},'active',${arg('at')} where ${done}`],
  answer:`select json_object('offerId',${arg('id')},'status','active','replayed',json('false'))`};
}

type EventFields={title:string;startsAt:string;endsAt?:string;priceText?:string;description?:string};
export type EventWrite={action:'create';actionId:string;eventId:string;placeId:string;event:EventFields}|{action:'update';actionId:string;eventId:string;revision:number;event:EventFields}|{action:'cancel';actionId:string;eventId:string;revision:number};
const EVENT=arg('id'),EVENT_FIELDS=['title','starts_at','ends_at','price_text','description'] as const;
/** What the database would keep of them. null: it decides. */
function eventFields(e:EventFields,now:number):Record<(typeof EVENT_FIELDS)[number],string|null>|null{
 const from=Date.parse(e.startsAt),to=e.endsAt===undefined?null:Date.parse(e.endsAt),texts=[e.title,e.priceText??'',e.description??''],title=e.title.trim().replace(/\s+/g,' ');
 // It has its own idea of what a space is, and keeps more of an hour than this.
 if(texts.some(t=>/[^\S \n\r\t\f\v]/.test(t)||/(https?:\/\/|www\.)/i.test(t))||[...title].length<3||[e.startsAt,e.endsAt??''].some(t=>/\.\d{4}/.test(t)))return null;
 if(!(from>=now-DAY&&from<=now+366*DAY)||(to!==null&&!(to>=from&&to<=from+14*DAY)))return null;
 return {title,starts_at:time(from),ends_at:to===null?null:time(to),price_text:e.priceText?.trim()||null,description:e.description?.trim()||null} as Record<(typeof EVENT_FIELDS)[number],string|null>;
}
/** dir_event_mutate (287). `change`: as it goes to the database, whose receipt it will be. null: only the database does it. */
export function eventAct(actor:string,c:EventWrite,now=Date.now()):Act|null{
 const fields=c.action==='cancel'?{}:eventFields(c.event,now);if(!fields)return null;
 const create=c.action==='create',mine=`${ON('events')} and ${MANAGES('?1',arg('actor'))} and exists(select 1 from dir_places p where p.id=?1 and p.vertical_id<>'banking')`;
 return {act:c.actionId,input:JSON.stringify({actor:actor.toLowerCase(),action:`event_${c.action}`,change:c}),keys:[`json_array('dir_events',${EVENT})`],
  args:{...fields,actor:actor.toLowerCase(),id:c.eventId.toLowerCase(),at:time(now),...(create?{day:time(now-DAY)}:{revision:c.revision})},
  // Of a business with an event whose revision was not copied yet, nothing.
  when:`${mine} and not exists(select 1 from dir_events e where e.place_id=?1 and(e.revision is null or e.created_at is null)) and `+(create?`not exists(select 1 from dir_events e where e.id=${EVENT}) and (select count(*) from dir_events e where e.place_id=?1 and e.created_at>${arg('day')})<10
   and (select count(*) from dir_events e where e.place_id=?1 and e.status='published' and coalesce(e.ends_at,e.starts_at)>=${arg('at')})<60`
   :`exists(select 1 from dir_events e where e.id=${EVENT} and e.place_id=?1 and e.status='published' and e.revision=${arg('revision')})`),
  steps:[done=>create?`insert into dir_events(_k,_h,_at,_seen,id,place_id,${EVENT_FIELDS.join(',')},status,moderation_status,revision,created_at,updated_at) select json_array(${EVENT}),'',0,${WALK},${EVENT},?1,${EVENT_FIELDS.map(arg).join(',')},'published','published',1,${arg('at')},${arg('at')} where ${done}`
   :`update dir_events set _h='',revision=revision+1,updated_at=${arg('at')},${c.action==='cancel'?"status='cancelled'":EVENT_FIELDS.map(f=>`${f}=${arg(f)}`).join(',')} where id=${EVENT} and ${done}`],
  answer:`select json_object('id',e.id,'title',e.title,'startsAt',e.starts_at,'endsAt',e.ends_at,'priceText',e.price_text,'description',e.description,'status',e.status,'moderationStatus',e.moderation_status,'revision',e.revision,'updatedAt',e.updated_at) from dir_events e where e.id=${EVENT}`};
}

export type AboutWrite={placeId:string;revision:number;about:string};
/** dir_owner_place_about_write (581). Without a text the row stays, empty, until the database has taken it away: it says who did it. The same text again is answered by the database. */
export function aboutAct(actor:string,c:AboutWrite):Act|null{
 const about=c.about.replace(/^ +| +$/g,'');if(about&&!noLink(about))return null;
 const next=about?c.revision+1:0,SEEN="(select a.revision from dir_place_about a where a.place_id=?1 and a.about<>'')";
 return {act:crypto.randomUUID(),input:JSON.stringify({actor:actor.toLowerCase(),action:'about'}),keys:["json_array('dir_place_about',?1)"],args:{actor:actor.toLowerCase(),about,revision:c.revision,next},
  when:`${ON('about')} and ${MANAGES('?1',arg('actor'))} and not exists(select 1 from dir_place_about a where a.place_id=?1 and a.revision is null) and coalesce(${SEEN},0)=${arg('revision')}${about?'':` and ${arg('revision')}>0`}`,
  steps:[done=>`insert into dir_place_about(_k,_h,_at,_seen,place_id,about,revision) select json_array(?1),'',0,${WALK},?1,${arg('about')},${arg('next')} where ${done} on conflict(_k) do update set _h='',about=excluded.about,revision=excluded.revision`],
  answer:`select json_object('revision',${arg('next')},'replayed',json('false'))`};
}

type Row=Record<string,unknown>;
/** The rows of `sql` (`?1` the business, `?2` the person) for whoever manages it. null: ask the database. */
async function ofMine(actor:string,placeId:string,part:Part,sql:string):Promise<Row[]|null>{
 return await answer(async()=>{
  const args=[uuid(placeId),uuid(actor)],got=await queryArea('ficha',part,[{sql:`select 1 x where ${ON(part)} and ${MANAGES('?1','?2')}`,args},{sql:`${sql} and ${MANAGES('?1','?2')}`,args}]);
  return got?.[0]!.length?got[1] as Row[]:null;
 })??null;
}
/** dir_owner_offers_read (603). */
export async function offersOf(actor:string,placeId:string,now=Date.now()):Promise<unknown[]|null>{
 const rows=await ofMine(actor,placeId,'offers','select o.* from dir_place_offers o where o.place_id=?1'),day=today(now);
 // Of the same moment, as the database: the order does not say.
 return rows&&rows.sort((a,b)=>String(b.created_at)<String(a.created_at)?-1:1).map(o=>({id:o.id,title:o.title,terms:o.terms,startsOn:o.starts_on,endsOn:o.ends_on,onCheckin:o.on_checkin===1,
  status:o.status==='ended'?'ended':String(o.ends_on)<day?'expired':String(o.starts_on)>day?'scheduled':'active'}));
}
/** dir_events_owner_list (287). */
export async function eventsOf(actor:string,placeId:string):Promise<unknown|null>{
 const [rows,place]=await Promise.all([ofMine(actor,placeId,'events','select e.* from dir_events e where e.place_id=?1'),ofMine(actor,placeId,'events','select p.id,p.slug,p.name,p.vertical_id from dir_places p where p.id=?1')]),p=place?.[0];
 if(!rows||!p||rows.some(e=>e.revision==null))return null;
 const order=(a:unknown,b:unknown)=>String(a)<String(b)?-1:String(a)>String(b)?1:0;
 return {placeId:p.id,slug:p.slug,name:p.name,allowed:p.vertical_id!=='banking',items:rows.sort((a,b)=>order(b.starts_at,a.starts_at)||order(a.id,b.id)).map(e=>({id:e.id,title:e.title,startsAt:e.starts_at,endsAt:e.ends_at,priceText:e.price_text,
  description:e.description,status:e.status,moderationStatus:e.moderation_status,moderationReason:e.moderation_reason,revision:e.revision,updatedAt:e.updated_at}))};
}
/** dir_owner_place_about_read (581). */
export async function aboutOf(actor:string,placeId:string):Promise<unknown|null>{
 // Every column: before 0050 one that is not there would fail, and with it the rest of the copy for a while.
 const rows=await ofMine(actor,placeId,'about','select a.* from dir_place_about a where a.place_id=?1'),a=rows?.[0];
 return !rows||(a&&a.revision==null)?null:a?.about?{about:a.about,revision:a.revision}:{about:null,revision:0};
}
/** Of which business an event is, here. undefined: not known. */
export async function placeOfEvent(eventId:string):Promise<string|undefined>{
 const db=await database();
 return db?await withPromiseTimeout(db.prepare('select place_id p from dir_events where id=?1').bind(eventId.toLowerCase()).all<{p:string}>(),1_500,'read timeout').then(r=>r.results[0]?.p).catch(()=>undefined):undefined;
}
