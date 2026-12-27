import 'server-only';
import type {createAdminClient} from '@/lib/supabase/admin';
import {areaRead,areaWasFirst,settleArea,writeArea,writeLed} from '@/lib/data-d1';
import {withPromiseTimeout} from '@/lib/promise-timeout';
import {notifyReviewReplied} from './owner-notices';
import type {ReplyWrite} from './d1/replies-first';
import {closeUnsaved} from './unsaved-changes';

// The public answer of a business to a review of its place (docs/infra/lo-del-dueno-primero-d1.md, section 7). With PLACE_D1_WRITE off (the default) dir_review_reply_write saves it, as always.
// On, and with `replies` in D1, D1 does it first when its recent copies say that it is allowed; the rest goes to that function, after what D1 saved first.
type Db=ReturnType<typeof createAdminClient>;
/** `noted`: D1 saved it, and noted whether there is somebody to tell. */
type Result={data?:unknown;noted?:boolean;error:{code?:string;hint?:string;message:string}|null};
const first=()=>import('./d1/replies-first'),d1=async()=>(await import('@/lib/data-d1/copy')).database();

/** `actor` comes from the session. `member`: from Pro, where the permissions are by role: only the database. */
export async function writeReply(db:Db,actor:string,member:string|null,body:ReplyWrite):Promise<Result>{
 const write=()=>db.rpc('dir_review_reply_write',{p_actor:actor,p_member:member,p_input:body});
 if(!areaWasFirst('respuestas'))return writeArea('resenas',write);
 const {placeOfReview,replyAct}=await first(),place=await placeOfReview(body.reviewId);
 // The pages show it from the copy of the reviews.
 const change=place&&!member&&areaRead('resenas')?replyAct(actor,JSON.parse(JSON.stringify(body)) as ReplyWrite):null;
 const r:Result&{value?:unknown}=await writeLed<Result>('respuestas',place??body.reviewId,change,write,['resenas','respuestas']);
 if(r.error||r.data!==undefined)return r;
 // It was sent while they waited: when the database did not take it, it says why now, and there is nothing to tell them later.
 if(change&&await wasRefused(place!,body.actionId)){await closeUnsaved(actor,{part:'replies',placeId:place!,at:Date.now()}).catch(()=>{});return writeArea('resenas',write);}
 return {data:r.value,noted:true,error:null};
}
const wasRefused=async(place:string,act:string)=>(await d1())!.prepare("select 1 x from first_actions where area='respuestas' and owner=?1 and id=?2 and refused=1").bind(place.toLowerCase(),act.toLowerCase()).all().then(r=>r.results.length>0,()=>false);

/** How many reviews of a business have no answer, `n` for the database, without those whose answer is still on its way there. Nothing more is asked while D1 was never first. */
export async function unansweredNow(db:Db,placeId:string,n:number):Promise<number>{
 if(!n||!areaWasFirst('respuestas'))return n;
 try{
  const copy=await d1();if(!copy)return n;
  const {results}=await withPromiseTimeout(copy.prepare("select json_extract(k,'$[1]') id from pending_writes where area='respuestas' and owner=?1").bind(placeId.toLowerCase()).all<{id:string}>(),1_500,'read timeout');
  if(!results.length)return n;
  // The database may have received one whose answer was lost.
  const {data,error}=await db.from('dir_reviews').select('id').in('id',results.map(r=>r.id)).is('owner_reply',null).eq('moderation_status','published');
  return error?n:Math.max(0,n-data.length);
 }catch{return n;}
}
export type InQueue={reviewId:string;ownerReply:string|null;replyStatus:string|null;replyRevision:number|null};
/** The queue of the team with the answers that are still on their way to the database. */
export async function withWaitingReplies<T extends InQueue>(items:T[]):Promise<T[]>{
 if(!items?.length||!areaWasFirst('respuestas'))return items;
 const rows=await (await first()).withReplies(items.map(i=>({id:i.reviewId,owner_reply:i.ownerReply,owner_reply_status:i.replyStatus,owner_reply_revision:i.replyRevision})));
 return items.map((i,n)=>({...i,ownerReply:rows[n]!.owner_reply,replyStatus:rows[n]!.owner_reply_status,replyRevision:rows[n]!.owner_reply_revision}));
}
/** Before the team decides about an answer: the database has it. */
export async function replyArrives(reviewId:string):Promise<void>{
 if(areaWasFirst('respuestas'))await settleArea('respuestas',[await (await first()).placeOfReview(reviewId)],true);
}

/** Whoever wrote the review hears that it was answered, once the database has the answer. What cannot be told now, the job of every minute does. */
export async function tellReplied(db:Db,reviewId:string,noted=false):Promise<void>{
 if(noted)await tell(db,reviewId.toLowerCase()).catch(()=>{});else await notifyReviewReplied(db,reviewId);
}
/** If it was noted. */
async function tell(db:Db,reviewId:string):Promise<void>{
 const copy=await d1();if(!copy)return;
 const {results:[t]}=await copy.prepare("select t.review_id,exists(select 1 from pending_writes w where w.area='respuestas' and w.k=json_array('dir_place_replies',?1)) waits from reply_tells t where t.review_id=?1").bind(reviewId).all<{waits:number}>();
 if(t&&!t.waits&&await notifyReviewReplied(db,reviewId,true))await copy.prepare('delete from reply_tells where review_id=?1').bind(reviewId).run();
}
/** Every minute (projects/propuestas-minuto.ts), only when there is one. */
export async function tellRepliesLeft(db:Db,now=Date.now()):Promise<number>{
 const copy=await d1();if(!copy)return 0;
 const {results}=await copy.prepare('select t.review_id id,(select r.place_id from dir_place_replies r where r.review_id=t.review_id) place from reply_tells t where t.next<=?1 order by t.at limit 20').bind(now).all<{id:string;place:string|null}>();
 for(const t of results){
  // Taken by one at a time, and tried again later each time, up to half an hour.
  const mine=await copy.prepare('update reply_tells set tries=tries+1,next=?2+min(1800000,60000*(1<<min(tries,5))) where review_id=?1 and next<=?2').bind(t.id,now).run() as {meta?:{changes?:number}};
  if(mine.meta?.changes&&await settleArea('respuestas',[t.place]))await tell(db,t.id);
 }
 return results.length;
}
