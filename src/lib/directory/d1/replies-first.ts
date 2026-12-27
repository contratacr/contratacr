import 'server-only';
import {areaWasFirst} from '@/lib/data-d1';
import {database} from '@/lib/data-d1/copy';
import {arg,type Act} from '@/lib/data-d1/first';
import {value} from '@/lib/data-d1/read';
import {withPromiseTimeout} from '@/lib/promise-timeout';
import {ACTIVE_MANAGER} from './private-copy';

// The public answer of a business to a review, saved first in D1 in a row of its own (docs/infra/lo-del-dueno-primero-d1.md, section 7): the review is of whoever wrote it, and has another
// queue. What is not in `when` is asked to the database, which decides and gives its own error. The queue is by place: `?1` is the business, the person is `actor`.
type Row=Record<string,unknown>;
export type ReplyWrite={actionId:string;reviewId:string;reply:string;replyRevision:number};
const WALK="(select cast(v as integer) from copy_state where area='respuestas' and k='walk_run')",REVIEW=arg('id');

/** dir_review_reply_write (277) for whoever acts as themselves. `c`: as it goes to the database, whose receipt it will be. */
export function replyAct(actor:string,c:ReplyWrite,now=Date.now()):Act{
 const who=actor.toLowerCase(),first=c.replyRevision===0;
 return {act:c.actionId,input:JSON.stringify({actor:who,action:'reply',change:c}),wait:true,keys:[`json_array('dir_place_replies',${REVIEW})`],
  args:{actor:who,id:c.reviewId.toLowerCase(),reply:c.reply.replace(/^ +| +$/g,''),revision:c.replyRevision,at:value('id',new Date(now).toISOString(),'time'),ms:now,next:now+60_000},
  // Not over a review that is still on its way to the database, nor over an answer that the copy of the reviews has newer.
  when:`exists(select 1 from copy_state s where s.area='respuestas' and s.k='replies' and s.v='1') and ${ACTIVE_MANAGER('?1',arg('actor'))} and ${arg('reply')}<>''
   and exists(select 1 from dir_reviews r where r.id=${REVIEW} and r.place_id=?1 and r.moderation_status='published' and(r.author_id is null or r.author_id<>${arg('actor')})
    and coalesce(r.owner_reply_revision,case when r.owner_reply is null then 0 else 1 end)<=${arg('revision')} and not exists(select 1 from pending_writes w where w.area='votos' and w.k=json_array('dir_reviews',r.author_id,r.place_id)))
   and coalesce((select o.revision from dir_place_replies o where o.review_id=${REVIEW}),0)=${arg('revision')} and not exists(select 1 from dir_place_replies o where o.review_id=${REVIEW} and o.reply=${arg('reply')})`,
  steps:first?[done=>`insert into dir_place_replies(_k,_h,_at,_seen,review_id,place_id,reply,reply_at,reply_status,revision,edited_at) select json_array(${REVIEW}),'',0,${WALK},${REVIEW},?1,${arg('reply')},${arg('at')},'published',1,null where ${done}`,
   done=>`insert into reply_tells(review_id,at,next) select r.id,${arg('ms')},${arg('next')} from dir_reviews r where r.id=${REVIEW} and r.author_id is not null and ${done} on conflict(review_id) do nothing`]
   :[done=>`update dir_place_replies set _h='',reply=${arg('reply')},revision=revision+1,edited_at=${arg('at')} where review_id=${REVIEW} and ${done}`],
  answer:`select json_object('reviewId',o.review_id,'replyRevision',o.revision,'ownerReplyStatus',o.reply_status) from dir_place_replies o where o.review_id=${REVIEW}`};
}
/** Of which business a review is, here. undefined: not known. */
export async function placeOfReview(reviewId:string):Promise<string|undefined>{
 const db=await database();
 return db?await withPromiseTimeout(db.prepare('select r.place_id p from dir_reviews r where r.id=?1').bind(reviewId.toLowerCase()).all<{p:string}>(),1_500,'read timeout').then(r=>r.results[0]?.p).catch(()=>undefined):undefined;
}
/** The reviews `rows`, just read from their own copy, with the answers that it does not have yet: a revision never goes back, so the higher one is the later one. Whoever asks has already
 * looked at who may see them. Nothing, not even a question, while D1 was never first. */
export async function withReplies<T extends Row>(rows:T[]):Promise<T[]>{
 if(!rows.length||!areaWasFirst('respuestas'))return rows;
 try{
  const db=await database();if(!db)return rows;
  const {results}=await withPromiseTimeout(db.prepare('select * from dir_place_replies where review_id in(select value from json_each(?1))').bind(JSON.stringify(rows.map(r=>r.id))).all<Row>(),1_500,'read timeout'),own=new Map(results.map(o=>[o.review_id,o]));
  return rows.map(r=>{
   const o=own.get(r.id);
   return !o||Number(o.revision)<=Number(r.owner_reply_revision??(r.owner_reply==null?0:1))?r:{...r,owner_reply:o.reply,owner_reply_at:r.owner_reply_at??o.reply_at,owner_reply_status:r.owner_reply_status??'published',owner_reply_revision:o.revision,edited_at:o.edited_at};
  });
 }catch{return rows;}
}
