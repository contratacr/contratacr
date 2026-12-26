import 'server-only';
import type {Person} from '@/lib/supabase/get-user';
import type {SupabaseClient} from '@supabase/supabase-js';
import {areaWrite,queryArea,writeLed} from '@/lib/data-d1';
import type {LedChange} from '@/lib/data-d1/first';
import type {ReviewReaction,ReviewReactionResult} from '@/lib/directory/review-reactions';
import type {ReviewVoteResult} from '@/lib/directory/review-votes';

// A vote or a reaction on the review of a professional (docs/infra/votos-d1.md, section 5). With REVIEW_VOTES_D1_WRITE off (the default) the
// function of the database writes it, as always. On, D1 saves it first, only when its recent copy says that it is allowed. Whatever is not
// clearly allowed goes to that function, which decides and gives its own refusal; and it decides again when the write is repeated there.
type Failure={code?:string;hint?:string;message:string};
type Result<T>={data?:T|null;error:Failure|null};
/** New ones per person in a day, as in 604 (those of places too) and 720. */
const LIMIT={votes:60,reactions:120} as const;

/** While D1 saves first nobody else looks at the account after this: closed, deleted or without its second factor. */
export const noPuedeVotar=async(client:SupabaseClient,user:Person,req:Request):Promise<Response|null>=>
 areaWrite('votos')?(await import('@/lib/notifications/copia')).cuentaNoPuedeEscribir(client,user,req):null;

/** How many others voted, when this person may; null: the database decides. `from`: the rows `m` of the others. */
async function others(db:SupabaseClient,actor:string,reviewId:string,adding:boolean,kind:keyof typeof LIMIT,table:string,from:string,...more:string[]):Promise<number|null>{
 if(!areaWrite('votos'))return null;
 const rows=await queryArea('votos','may vote',[
  {sql:`select (select count(*) from ${from}) n from pro_review_states r where r.id=?1 and r.published=1 and r.held=0 and r.client_id is not ?2 and r.owner_id is not ?2`,args:[reviewId.toLowerCase(),actor,...more]},
  {sql:"select count(*) n from pending_writes where owner=?1 and area='votos' and json_extract(k,'$[0]')=?2",args:[actor,table]}]);
 const n=rows?.[0]![0]?.n;if(n===undefined)return null;
 if(adding){
  const {data,error}=await db.rpc('review_marks_today',{p_actor:actor});
  if(error||!(Number((data as Record<string,unknown>|null)?.[kind])+Number(rows![1]![0]!.n)<LIMIT[kind]))return null;
 }
 return Number(n);
}

export async function votar(db:SupabaseClient,actor:string,{reviewId,helpful}:{reviewId:string;helpful:boolean}):Promise<Result<ReviewVoteResult>>{
 const n=await others(db,actor,reviewId,helpful,'votes','pro_review_votes','pro_review_votes m where m.review_id=r.id and m.voter_id<>?2');
 const change:LedChange|null=n===null?null:helpful?{table:'pro_review_votes',put:[{review_id:reviewId}]}:{table:'pro_review_votes',del:[reviewId]};
 const r:Result<ReviewVoteResult>=await writeLed<Result<ReviewVoteResult>>('votos',actor,change,()=>db.rpc('review_helpful_vote',{p_actor:actor,p_review_id:reviewId,p_helpful:helpful}));
 return r.error||r.data!==undefined?r:{data:{reviewId:reviewId.toLowerCase(),helpful:n!+Number(helpful),votedByMe:helpful},error:null};
}

export async function reaccionar(db:SupabaseClient,actor:string,{reviewId,reaction,on}:{reviewId:string;reaction:ReviewReaction;on:boolean}):Promise<Result<ReviewReactionResult>>{
 const n=await others(db,actor,reviewId,on,'reactions','review_reactions',"review_reactions m where m.review_kind='pro' and m.review_id=r.id and m.reaction=?3 and m.user_id<>?2",reaction);
 const change:LedChange|null=n===null?null:on?{table:'review_reactions',put:[{review_kind:'pro',review_id:reviewId,reaction}]}:{table:'review_reactions',del:['pro',reviewId,reaction]};
 const r:Result<ReviewReactionResult>=await writeLed<Result<ReviewReactionResult>>('votos',actor,change,()=>db.rpc('review_react',{p_actor:actor,p_kind:'pro',p_review_id:reviewId,p_reaction:reaction,p_on:on}),['resenas','votos']);
 return r.error||r.data!==undefined?r:{data:{reviewId:reviewId.toLowerCase(),reaction,count:n!+Number(on),mine:on},error:null};
}
