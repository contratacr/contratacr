import 'server-only';
import {database} from '@/lib/data-d1/copy';
import {arg,type Act} from '@/lib/data-d1/first';
import {value} from '@/lib/data-d1/read';
import {withPromiseTimeout} from '@/lib/promise-timeout';
import {ACTIVE_MANAGER,PUBLIC} from './private-copy';

// The answer of a business to a question of its page, saved first in D1 (docs/infra/lo-del-dueno-primero-d1.md, section 9). What is not in `when` is asked to the database, which decides and
// gives its own error. The queue is by place: `?1` is the business, the person is `actor`. Who asked and who answered is not copied for this: the database looks at it when it receives the answer,
// and whoever answers waits for that (answer-write.ts).
export type AnswerWrite={actionId:string;answerId:string;questionId:string;body:string;authorName:string};
const WALK="(select cast(v as integer) from copy_state where area='preguntas' and k='walk_run')",ANSWER=arg('id'),QUESTION=arg('question');
const DAY=86_400_000,time=(ms:number)=>value('id',new Date(ms).toISOString(),'time');
/** As the database keeps a text (285). null: it has its own idea of what a space is, or it would refuse it. */
export function kept(t:string,min:number,max:number):string|null{
 if(/[^\S \n\r\t\f\v]|[\u0000-\u0008\u000e-\u001f\u007f-\u009f\u180e]/.test(t)||/(https?:\/\/|www\.|@[a-z0-9_.-]+)/i.test(t))return null;
 const s=t.replace(/\s+/g,' ').trim(),n=[...s].length;
 return n>=min&&n<=max?s:null;
}
/** The question that is answered is already in the database: one that waits is sent before (writeLed, settleFirst). */
export const ANSWER_WAITS=(question:string)=>`not exists(select 1 from pending_writes w where w.area='preguntas' and w.k=json_array('dir_questions',${question}))`;
/** dir_answer_post (285) for whoever manages the business and acts as themselves. `c`: as it goes to the database, whose receipt it will be. null: only the database does it. */
export function answerAct(actor:string,c:AnswerWrite,now=Date.now()):Act|null{
 const who=actor.toLowerCase(),body=kept(c.body,1,500),name=kept(c.authorName,2,80);if(body===null||name===null)return null;
 return {act:c.actionId,input:JSON.stringify({actor:who,action:'answer',change:c}),wait:true,keys:[`json_array('dir_answers',${ANSWER})`],
  args:{actor:who,id:c.answerId.toLowerCase(),question:c.questionId.toLowerCase(),body,name,at:time(now),day:time(now-DAY)},
  when:`exists(select 1 from copy_state s where s.area='preguntas' and s.k='answers' and s.v='1') and ${ACTIVE_MANAGER('?1',arg('actor'))} and exists(select 1 from dir_places p where p.id=?1 and ${PUBLIC})
   and exists(select 1 from dir_questions q where q._k=json_array(${QUESTION}) and q.place_id=?1 and q.status='published')
   and ${ANSWER_WAITS(QUESTION)} and not exists(select 1 from dir_answers a where a._k=json_array(${ANSWER})) and (select count(*) from dir_answers a where a.question_id=${QUESTION} and a.is_owner=1)<3
   and (select count(*) from dir_answers a join dir_questions q on q._k=json_array(a.question_id) where a.created_at>${arg('day')} and a.is_owner=1 and q.place_id=?1)<20`,
  steps:[done=>`insert into dir_answers(_k,_h,_at,_seen,id,question_id,author_name_snapshot,is_owner,body,status,created_at) select json_array(${ANSWER}),'',0,${WALK},${ANSWER},${QUESTION},${arg('name')},1,${arg('body')},'published',${arg('at')} where ${done}`],
  answer:`select json_object('answerId',${ANSWER},'isOwner',json('true'),'status','published')`};
}
const ask=async<T>(sql:string,...values:string[]):Promise<T|undefined>=>{
 const db=await database();
 return db?await withPromiseTimeout(db.prepare(sql).bind(...values).all<T>(),1_500,'read timeout').then(r=>r.results[0]).catch(()=>undefined):undefined;
};
/** The business of this page if this person manages it and the question is of it, here. undefined: no, or not known. */
export const managedPlace=(actor:string,slug:string,questionId:string)=>ask<{id:string;name:string}>(`select p.id,p.name from dir_places p where p.slug=?1 and ${ACTIVE_MANAGER('p.id','?2')} and exists(select 1 from dir_questions q where q.id=?3 and q.place_id=p.id)`,slug,actor.toLowerCase(),questionId.toLowerCase());
/** Of which business an answer is, here. */
export const placeOfAnswer=(answerId:string)=>ask<{p:string}>('select q.place_id p from dir_answers a join dir_questions q on q._k=json_array(a.question_id) where a._k=json_array(?1)',answerId.toLowerCase()).then(r=>r?.p);
/** Whether the database did not take that action. */
export const wasRefused=(place:string,act:string)=>ask<{x:number}>("select 1 x from first_actions where area='preguntas' and owner=?1 and id=?2 and refused=1",place.toLowerCase(),act.toLowerCase()).then(r=>!!r);
