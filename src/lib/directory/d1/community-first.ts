import 'server-only';
import {queryArea} from '@/lib/data-d1';
import {database} from '@/lib/data-d1/copy';
import {arg,type Act} from '@/lib/data-d1/first';
import {value} from '@/lib/data-d1/read';
import {withPromiseTimeout} from '@/lib/promise-timeout';
import {ANSWER_WAITS,kept} from './answers-first';
import {ACTIVE_MANAGER,PUBLIC} from './private-copy';

// What anybody with an account leaves on the page of a business, saved first in D1 (docs/infra/comunidad-primero-d1.md): a question, an answer that is not of the business, and "Estoy aquí".
// The queue is by place, as that of the answers of the business: `?1` is the place, the person is `actor`. The copy does not say who asked or answered, nor the name of an account: the database
// looks at that when it receives it, and whoever wrote waits for it (community-write.ts).
export type Mode='0'|'compare'|'1';
export type Part='asks'|'visits';
export type Ask={actionId:string;questionId:string;body:string};
export type Reply={actionId:string;answerId:string;questionId:string;body:string};
/** `rule`: the same `when` without the switch, to compare. */
export type Ruled={act:Act;rule:string};
const DAY=86_400_000,WALK="(select cast(v as integer) from copy_state where area='preguntas' and k='walk_run')";
const time=(ms:number)=>value('id',new Date(ms).toISOString(),'time');
export const NOBODY={es:'Persona usuaria de ContrataCR',en:'ContrataCR user'};
const ACTOR=arg('actor'),SWITCH=(part:Part)=>`exists(select 1 from copy_state s where s.area='preguntas' and s.k='${part}' and s.v='1')`;
/** What this person did here in the last day, of what D1 saved: the copy does not say who wrote the rest. */
const DID=(action:string,more='')=>`(select count(*) from first_actions x where x.area='preguntas' and x.at>${arg('since')} and x.input->>'$.action'='${action}' and x.input->>'$.actor'=${ACTOR}${more})`;
const ruled=(part:Part,rule:string,act:Omit<Act,'when'|'wait'>):Ruled=>({rule,act:{...act,wait:true,when:`${SWITCH(part)} and ${rule}`}});

/** dir_question_ask (285). `slug` goes with it as the database receives it, whose receipt it will be. null: only the database does it. */
export function questionAct(actor:string,slug:string,c:Ask,en:boolean,now=Date.now()):Ruled|null{
 const who=actor.toLowerCase(),body=kept(c.body,5,300),id=arg('id');if(body===null)return null;
 return ruled('asks',`not ${ACTIVE_MANAGER('?1',ACTOR)} and exists(select 1 from dir_places p where p.id=?1 and p.status='published' and ${PUBLIC}) and not exists(select 1 from dir_questions q where q._k=json_array(${id}))
   and (select count(*) from dir_questions q where q.place_id=?1 and q.created_at>${arg('day')})<30 and ${DID('question')}<5`,
  {act:c.actionId,input:JSON.stringify({actor:who,action:'question',part:'community',en,change:{...c,slug}}),keys:[`json_array('dir_questions',${id})`],
   args:{actor:who,id:c.questionId.toLowerCase(),body,name:en?NOBODY.en:NOBODY.es,at:time(now),day:time(now-DAY),since:now-DAY},
   // Its name arrives from the database, with the answer to this.
   steps:[done=>`insert into dir_questions(_k,_h,_at,_seen,id,place_id,author_name_snapshot,body,status,created_at) select json_array(${id}),'',0,${WALK},${id},?1,${arg('name')},${arg('body')},'published',${arg('at')} where ${done}`],
   answer:`select json_object('questionId',${id},'status','published')`});
}
/** dir_answer_post (285) for whoever does not manage the business. */
export function replyAct(actor:string,c:Reply,en:boolean,now=Date.now()):Ruled|null{
 const who=actor.toLowerCase(),body=kept(c.body,1,500),id=arg('id'),question=arg('question');if(body===null)return null;
 return ruled('asks',`not ${ACTIVE_MANAGER('?1',ACTOR)} and exists(select 1 from dir_places p where p.id=?1 and ${PUBLIC}) and exists(select 1 from dir_questions q where q._k=json_array(${question}) and q.place_id=?1 and q.status='published')
   and ${ANSWER_WAITS(question)} and not exists(select 1 from dir_answers a where a._k=json_array(${id})) and ${DID('reply')}<20 and ${DID('reply',` and lower(x.input->>'$.change.questionId')=${question}`)}<3`,
  {act:c.actionId,input:JSON.stringify({actor:who,action:'reply',part:'community',en,change:c}),keys:[`json_array('dir_answers',${id})`],
   args:{actor:who,id:c.answerId.toLowerCase(),question:c.questionId.toLowerCase(),body,name:en?NOBODY.en:NOBODY.es,at:time(now),since:now-DAY},
   steps:[done=>`insert into dir_answers(_k,_h,_at,_seen,id,question_id,author_name_snapshot,is_owner,body,status,created_at) select json_array(${id}),'',0,${WALK},${id},${question},${arg('name')},0,${arg('body')},'published',${arg('at')} where ${done}`],
   answer:`select json_object('answerId',${id},'isOwner',json('false'),'status','published')`});
}
/** Costa Rica: UTC-6 all year. */
export const today=(now=Date.now())=>new Date(now-6*3_600_000).toISOString().slice(0,10);
/** dir_place_checkin (603). `verified` was worked out here: where the person was is neither saved nor noted, not even in what they did. */
export function visitAct(actor:string,verified:boolean,now=Date.now()):Ruled{
 const who=actor.toLowerCase(),day=today(now),mine=`c.user_id=${ACTOR} and c.place_id=?1 and c.day=${arg('day')}`;
 return ruled('visits',`not ${ACTIVE_MANAGER('?1',ACTOR)} and exists(select 1 from dir_places p where p.id=?1 and p.status='published') and (select count(*) from dir_place_checkins c where c.user_id=${ACTOR} and c.day=${arg('day')})<30`,
  // The same visit again is the same action.
  {act:`visita:${who}:${day}:${verified?1:0}`,input:JSON.stringify({actor:who,action:'visit',part:'community'}),keys:[`json_array('dir_place_checkins',?1,${ACTOR},${arg('day')})`],
   args:{actor:who,id:crypto.randomUUID(),day,verified:verified?1:0,at:time(now)},
   steps:[done=>`update dir_place_checkins as c set _h='',verified=max(c.verified,${arg('verified')}) where ${mine} and ${done}`,
    done=>`insert into dir_place_checkins(_k,_h,_at,_seen,id,place_id,user_id,day,verified,created_at) select json_array(${arg('id')}),'',0,${WALK},${arg('id')},?1,${ACTOR},${arg('day')},${arg('verified')},${arg('at')} where ${done} and not exists(select 1 from dir_place_checkins c where ${mine})`],
   answer:`select json_object('at',c.created_at,'verified',json(iif(c.verified=1,'true','false')),'day',c.day) from dir_place_checkins c where ${mine}`});
}

const ask=async<T>(sql:string,...values:(string|number)[]):Promise<T[]|undefined>=>{
 const db=await database();
 return db?await withPromiseTimeout(db.prepare(sql).bind(...values).all<T>(),1_500,'read timeout').then(r=>r.results).catch(()=>undefined):undefined;
};
const MODE=(part:Part)=>`(select s.v from copy_state s where s.area='preguntas' and s.k='${part}')`;
export type Page={id:string;mode:Mode|null;lat:number|null;lng:number|null};
/** The page and its switch, here. undefined: not known. */
export const pageOf=(slug:string,part:Part)=>ask<Page>(`select p.id,p.lat,p.lng,${MODE(part)} mode from dir_places p where p.slug=?1`,slug).then(r=>r?.[0]);
/** The page of a question that has not reached the database yet. undefined: none, or not known. */
export const waitingQuestion=(id:string)=>ask<{owner:string}>("select owner from pending_writes where area='preguntas' and k=json_array('dir_questions',?1)",id.toLowerCase()).then(r=>r?.[0]?.owner);
/** Whether D1 would have taken it, without writing anything. undefined: it does not say. */
export const wouldTake=(place:string,r:Ruled)=>ask<{ok:number}>(`select (${r.rule.replaceAll('?4','?2')}) ok`,place,JSON.stringify(r.act.args)).then(x=>x?.[0]&&x[0].ok===1);
/** One more in the count of what was compared: `same`, `db_no` (D1 would have taken it, the database did not), `d1_no` (the other way: it would have gone to the database as always), `other` (another answer). */
export const counted=async(part:Part,how:'same'|'db_no'|'d1_no'|'other')=>{await (await database())?.prepare("insert into copy_state(area,k,v) values('preguntas',?1,'1') on conflict(area,k) do update set v=cast(cast(copy_state.v as integer)+1 as text)").bind(`${part}_${how}`).run();};
/** Within 200 m of the place, as the database works it out. */
export function near(p:Pick<Page,'lat'|'lng'>,at:{lat?:number;lng?:number}):boolean{
 if(at.lat===undefined||at.lng===undefined||p.lat===null||p.lng===null)return false;
 const r=(d:number)=>d*Math.PI/180;
 return 6371*2*Math.asin(Math.sqrt(Math.sin(r(p.lat-at.lat)/2)**2+Math.cos(r(at.lat))*Math.cos(r(p.lat))*Math.sin(r(p.lng-at.lng)/2)**2))<=0.2;
}
/** How that visit is now: the same one asked again, with or without the location, is one. */
export const visitNow=(actor:string,place:string,day:string)=>ask<{at:string;verified:number}>('select created_at at,verified from dir_place_checkins where user_id=?1 and place_id=?2 and day=?3',actor.toLowerCase(),place,day).then(r=>r?.[0]);
/** The promotions that a visit gives today. null: their copy does not answer. */
export async function visitOffers(place:string,day:string):Promise<{id:string;title:string;terms:string;endsOn:string}[]|null>{
 const got=await queryArea('ficha','visit offers',[{sql:"select o.id,o.title,o.terms,o.ends_on from dir_place_offers o where o.place_id=?1 and o.status='active' and o.on_checkin=1 and ?2 between o.starts_on and o.ends_on order by o.ends_on",args:[place,day]}]);
 return got?got[0]!.map(o=>({id:o.id as string,title:o.title as string,terms:o.terms as string,endsOn:o.ends_on as string})):null;
}
/** What the database refused of this person in this page while they waited: they hear it now, and not again later. */
export async function refusedNow(actor:string,place:string,act:string):Promise<boolean>{
 const db=await database(),rows=await ask<{x:number}>("select 1 x from first_actions where area='preguntas' and owner=?1 and id=?2 and refused=1",place,act.toLowerCase());
 if(!db||!rows?.length)return false;
 await db.prepare("delete from refused_changes where actor=?1 and part='community' and place_id=?2").bind(actor.toLowerCase(),place).run().catch(()=>{});
 return true;
}
