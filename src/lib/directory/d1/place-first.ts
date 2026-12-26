import 'server-only';
import {queryArea} from '@/lib/data-d1';
import {arg,type Act} from '@/lib/data-d1/first';
import {value} from '@/lib/data-d1/read';
import {ACTIVE_MANAGER,answer,uuid} from './private-copy';

// What whoever manages a business writes about it in Mi negocio, saved first in D1 as its menu (menu-first.ts), and what they read of it (docs/infra/lo-del-dueno-primero-d1.md).
// Each part has its own switch in D1 (`copy_state` of `ficha`), besides PLACE_D1_WRITE. Whatever is not in `when`, or not known here, is asked to the database, which decides and
// gives its own error. The queue is by place: `?1` is the business, the person is `actor`.

/** dir_tool_authorize (282) for whoever acts as themselves: an active manager of a claimed business. */
const MANAGES=(place:string,actor:string)=>`exists(select 1 from dir_places p where p.id=${place} and p.status<>'removed' and p.claim_status='claimed' and ${ACTIVE_MANAGER('p.id',actor)})`;
const ON=(part:'offers')=>`exists(select 1 from copy_state s where s.area='ficha' and s.k='${part}' and s.v='1')`;
const WALK="(select cast(v as integer) from copy_state where area='ficha' and k='walk_run')";
const time=(ms:number)=>value('id',new Date(ms).toISOString(),'time');
/** The day in Costa Rica (UTC-6 all year). */
const today=(now:number)=>new Date(now-6*3_600_000).toISOString().slice(0,10);
/** dir_place_text_ok (581), but for its length. */
const noLink=(t:string)=>!/(https?:\/\/|www\.|[a-z0-9-]+\.(com|net|org|cr|io|co|info|biz|site|online|shop)(\/|\s|$))/i.test(t);

export type OfferWrite={op:'create';offerId:string;placeId:string;title:string;terms:string;startsOn:string;endsOn:string;onCheckin:boolean}|{op:'end';offerId:string;placeId:string};
const DAY=86_400_000,dayOf=(d:string)=>{const t=Date.parse(`${d}T00:00:00Z`);return new Date(t).toISOString().slice(0,10)===d?t:NaN;};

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

type Row=Record<string,unknown>;
/** The rows of `sql` (`?1` the business, `?2` the person) for whoever manages it. null: ask the database. */
async function ofMine(actor:string,placeId:string,part:'offers',sql:string):Promise<Row[]|null>{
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
