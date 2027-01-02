import {refuseClosed} from '@/lib/session/closed';
import 'server-only';
import {fueraDeSupabase} from '@/lib/datos/puerta';
import type {Person} from '@/lib/supabase/get-user';
import type {SupabaseClient} from '@supabase/supabase-js';
import {areaWasFirst,areaWrite,queryArea,settleArea,writeArea,writeLed} from '@/lib/data-d1';
import type {LedChange} from '@/lib/data-d1/first';
import type {ReviewReaction,ReviewReactionResult} from '@/lib/directory/review-reactions';
import type {ReviewVoteResult} from '@/lib/directory/review-votes';
import {ACTIVE_MANAGER,PUBLIC} from '@/lib/directory/d1/private-copy';

// A vote or a reaction on the review of a professional or of a place (docs/infra/votos-d1.md, sections 5 and 6). With REVIEW_VOTES_D1_WRITE off (the default) the
// function of the database writes it, as always. On, D1 saves it first, only when its recent copy says that it is allowed. Whatever is not
// clearly allowed goes to that function, which decides and gives its own refusal; and it decides again when the write is repeated there.
type Failure={code?:string;hint?:string;message:string};
type Result<T>={data?:T|null;error:Failure|null};
/** New ones per person in a day, as in 604 and 720: those of places and of professionals together. */
const LIMIT={votes:60,reactions:120} as const;
/** For what is of places, and for the reviews themselves: the switch in D1 (migration 0044). */
export const SCOPE="exists(select 1 from copy_state s where s.area='votos' and s.k='scope' and s.v='all')";

/** While D1 saves first nobody else looks at the account after this: closed, deleted or without its second factor. */
export const noPuedeVotar=async(client:SupabaseClient,user:Person,req:Request):Promise<Response|null>=>
 areaWrite('votos')?(await import('@/lib/notifications/copia')).cuentaNoPuedeEscribir(client,user,req):refuseClosed(user,req);

/** The review `r` that this person, `?2`, may mark. */
const PRO='pro_review_states r where r.id=?1 and r.published=1 and r.held=0 and r.client_id is not ?2 and r.owner_id is not ?2';
const PLACE=`dir_reviews r where r.id=?1 and r.moderation_status='published' and r.author_id is not ?2 and not ${ACTIVE_MANAGER('r.place_id','?2')} and ${SCOPE}`;

/** One of a place that waits in the queue of whoever wrote it: Supabase may not have it, and would refuse what is marked on it. */
const ESPERA=",case when exists(select 1 from pending_writes w where w.area='votos' and w.k=json_array('dir_reviews',r.author_id,r.place_id)) then r.author_id end espera";

/** How many others marked it, when this person may; null: the database decides. `from`: the rows `m` of the others. */
async function others(db:SupabaseClient,actor:string,reviewId:string,adding:boolean,kind:keyof typeof LIMIT,review:string,from:string,...more:string[]):Promise<number|null>{
 if(!areaWrite('votos'))return null;
 const rows=await queryArea('votos','may vote',[
  {sql:`select (select count(*) from ${from}) n${review===PRO?'':ESPERA} from ${review}`,args:[reviewId.toLowerCase(),actor,...more]},
  {sql:"select count(*) n from pending_writes where owner=?1 and area='votos' and json_extract(k,'$[0]') in(select value from json_each(?2))",args:[actor,JSON.stringify(kind==='votes'?['pro_review_votes','dir_review_helpful_votes']:['review_reactions'])]}]);
 const n=rows?.[0]![0]?.n,espera=rows?.[0]![0]?.espera;if(n===undefined)return null;
 // It is sent now, and the database decides about the mark.
 if(espera){await settleArea('votos',[String(espera)]);return null;}
 if(adding){
  const {data,error}=await db.rpc('review_marks_today',{p_actor:actor});
  if(error||!(Number((data as Record<string,unknown>|null)?.[kind])+Number(rows![1]![0]!.n)<LIMIT[kind]))return null;
 }
 return Number(n);
}

const votado=(r:Result<ReviewVoteResult>,reviewId:string,n:number|null,helpful:boolean):Result<ReviewVoteResult>=>r.error||r.data!==undefined?r:{data:{reviewId:reviewId.toLowerCase(),helpful:n!+Number(helpful),votedByMe:helpful},error:null};

export async function votar(db:SupabaseClient,actor:string,{reviewId,helpful}:{reviewId:string;helpful:boolean}):Promise<Result<ReviewVoteResult>>{
 // With the reviews of professionals out of Supabase, its queue would write a closed table: the function, that the door of the data answers (docs/infra/puerta-de-datos.md).
 if(await fueraDeSupabase('resenas_pro'))return db.rpc('review_helpful_vote',{p_actor:actor,p_review_id:reviewId,p_helpful:helpful});
 const n=await others(db,actor,reviewId,helpful,'votes',PRO,'pro_review_votes m where m.review_id=r.id and m.voter_id<>?2');
 const change:LedChange|null=n===null?null:helpful?{table:'pro_review_votes',put:[{review_id:reviewId}]}:{table:'pro_review_votes',del:[reviewId]};
 return votado(await writeLed<Result<ReviewVoteResult>>('votos',actor,change,()=>db.rpc('review_helpful_vote',{p_actor:actor,p_review_id:reviewId,p_helpful:helpful})),reviewId,n,helpful);
}

/** The same on the review of a place, which has to be public. */
export async function votarEnLugar(db:SupabaseClient,actor:string,{slug,reviewId,helpful}:{slug:string;reviewId:string;helpful:boolean}):Promise<Result<ReviewVoteResult>>{
 const write=()=>db.rpc('dir_review_helpful_vote',{p_actor:actor,p_slug:slug,p_review_id:reviewId,p_helpful:helpful});
 // Where D1 was never first nothing waits, and nothing is asked.
 if(!areaWasFirst('votos'))return writeArea('resenas',write);
 const n=await others(db,actor,reviewId,helpful,'votes',`${PLACE} and exists(select 1 from dir_places p where p.id=r.place_id and p.slug=?3 and ${PUBLIC})`,'dir_review_helpful_votes m where m.review_id=r.id and m.active=1 and m.voter_id<>?2',slug);
 // A vote that was taken back is still a row.
 const change:LedChange|null=n===null?null:helpful?{table:'dir_review_helpful_votes',put:[{review_id:reviewId,active:true}],set:['active']}:{table:'dir_review_helpful_votes',del:[reviewId]};
 return votado(await writeLed<Result<ReviewVoteResult>>('votos',actor,change,write,['resenas']),reviewId,n,helpful);
}

export async function reaccionar(db:SupabaseClient,actor:string,{kind,reviewId,reaction,on}:{kind:'pro'|'place';reviewId:string;reaction:ReviewReaction;on:boolean}):Promise<Result<ReviewReactionResult>>{
 const write=()=>db.rpc('review_react',{p_actor:actor,p_kind:kind,p_review_id:reviewId,p_reaction:reaction,p_on:on});
 // With the reactions out of Supabase its queue would write a closed table.
 if(await fueraDeSupabase('reacciones'))return write();
 if(kind==='place'&&!areaWasFirst('votos'))return writeArea('resenas',write);
 const n=await others(db,actor,reviewId,on,'reactions',kind==='pro'?PRO:PLACE,`review_reactions m where m.review_kind='${kind}' and m.review_id=r.id and m.reaction=?3 and m.user_id<>?2`,reaction);
 const change:LedChange|null=n===null?null:on?{table:'review_reactions',put:[{review_kind:kind,review_id:reviewId,reaction}]}:{table:'review_reactions',del:[kind,reviewId,reaction]};
 const r:Result<ReviewReactionResult>=await writeLed<Result<ReviewReactionResult>>('votos',actor,change,write,kind==='pro'?['resenas','votos']:['resenas']);
 return r.error||r.data!==undefined?r:{data:{reviewId:reviewId.toLowerCase(),reaction,count:n!+Number(on),mine:on},error:null};
}
