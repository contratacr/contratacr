import 'server-only';
import {areaRead,queryArea} from '@/lib/data-d1';
import {value} from '@/lib/data-d1/read';

// The reviews of the directory from their private copy in Cloudflare D1 (docs/infra/resenas-d1.md): the same answers as the SQL
// functions of migrations 274, 277, 604 and 720. Off unless REVIEWS_D1_SYNC and REVIEWS_D1_READ are 1. The copy has no RLS and no
// function that checks: every query below carries its own permission (public place, published review, active manager, own
// rows). Whatever the copy does not have, a place that is not public included, is asked to the database, which decides.

type Row=Record<string,unknown>;
type Args=Record<string,unknown>;
const PAGE=20,SLUG=/^[a-z0-9](?:[a-z0-9-]{1,78}[a-z0-9])$/;
class Ask extends Error{}
const uuid=(v:unknown):string=>{try{return value('id',v,'id') as string;}catch{throw new Ask();}};
/** Null is a visitor without an account: it matches no row. */
const person=(v:unknown):string|null=>v==null?null:uuid(v);
const slugOf=(v:unknown):string=>typeof v==='string'&&SLUG.test(v)?v:(()=>{throw new Ask();})();

/** dir_place_public(slug) is not null. */
const PUBLIC="p.status in('published','closed_permanently') and exists(select 1 from dir_verticals v where v.id=p.vertical_id and v.active=1 and(v.requires_license=0 or p.verification_level='license_verified'))";
const ACTIVE_MANAGER=(place:string,who:string)=>`exists(select 1 from dir_place_managers m where m.place_id=${place} and m.user_id=${who} and m.status='active')`;
const EDITED_AT="case when coalesce(r.owner_reply_revision,1)>1 then (select h.at from dir_review_reply_history h where h.review_id=r.id and h.revision=r.owner_reply_revision) end edited_at";

const review=(r:Row)=>({id:r.id,name:r.author_name_snapshot,rating:r.rating,comment:r.comment,guest:r.author_id===null,createdAt:r.created_at,edited:Number(r.revision)>1,
 ownerReply:r.owner_reply_status==='published'?{text:r.owner_reply,at:r.owner_reply_at,edited:Number(r.owner_reply_revision??1)>1,editedAt:r.edited_at??null}:null});
const summary=(p:Row)=>({average:p.rating_avg,count:p.rating_count});

const ORDER:Record<string,string>={recientes:'',mejor:'r.rating desc,',peor:'r.rating asc,',utiles:'helpful desc,'};
async function sorted(a:Args){
 const slug=slugOf(a.p_slug),actor=person(a.p_actor),sort=a.p_sort as string,after=a.p_after as {offset?:unknown}|null|undefined,offset=after==null?0:after.offset;
 if(!Object.hasOwn(ORDER,sort)||!Number.isSafeInteger(offset)||(offset as number)<0||(offset as number)>10000)throw new Ask();
 const got=await queryArea('resenas','reviews',[
  {sql:`select p.rating_avg,p.rating_count,${ACTIVE_MANAGER('p.id','?2')} manager from dir_places p where p.slug=?1 and ${PUBLIC}`,args:[slug,actor]},
  {sql:`select r.*,(select count(*) from dir_review_helpful_votes h where h.review_id=r.id and h.active=1) helpful,exists(select 1 from dir_review_helpful_votes m where m.review_id=r.id and m.voter_id=?2 and m.active=1) voted,${EDITED_AT}`
   +` from dir_reviews r where r.place_id=(select p.id from dir_places p where p.slug=?1 and ${PUBLIC}) and r.moderation_status='published' order by ${ORDER[sort]}r.created_at desc,r.id desc limit ${PAGE+1} offset ?3`,args:[slug,actor,offset]}]);
 const place=got?.[0]![0];if(!place)return undefined;
 const rows=got![1]!;
 return {summary:summary(place),sort,canVote:actor!==null&&place.manager!==1,
  items:rows.slice(0,PAGE).map(r=>({...review(r),helpful:r.helpful,votedByMe:actor!==null&&r.voted===1,mine:actor!==null&&r.author_id===actor})),
  nextCursor:rows.length>PAGE?{offset:(offset as number)+PAGE}:null};
}

async function publicList(a:Args){
 const slug=slugOf(a.p_slug),after=a.p_after as {at?:unknown;id?:unknown}|null|undefined,at=after==null?null:uuid(after.at),id=after==null?null:uuid(after.id);
 const got=await queryArea('resenas','reviews',[
  {sql:`select p.rating_avg,p.rating_count from dir_places p where p.slug=?1 and ${PUBLIC}`,args:[slug]},
  {sql:`select r.*,${EDITED_AT} from dir_reviews r where r.place_id=(select p.id from dir_places p where p.slug=?1 and ${PUBLIC}) and r.moderation_status='published'${at===null?'':' and (r.created_at,r.id)<(?2,?3)'}`
   +` order by r.created_at desc,r.id desc limit ${PAGE+1}`,args:at===null?[slug]:[slug,at,id]}]);
 const place=got?.[0]![0];if(!place)return undefined;
 const rows=got![1]!,items=rows.slice(0,PAGE).map(review),last=items[PAGE-1];
 return {summary:summary(place),items,nextCursor:rows.length>PAGE&&last?{at:last.createdAt,id:last.id}:null};
}

/** Only the review of `p_actor`. */
async function mine(a:Args){
 const got=await queryArea('resenas','own review',[{sql:'select p.id place,r.* from dir_places p left join dir_reviews r on r.place_id=p.id and r.author_id=?2 where p.slug=?1',args:[slugOf(a.p_slug),uuid(a.p_actor)]}]);
 const r=got?.[0]![0];if(!r)return undefined;
 return r.id===null?null:{reviewId:r.id,revision:r.revision,rating:r.rating,comment:r.comment,name:r.author_name_snapshot,status:r.moderation_status,moderationReason:r.moderation_reason,
  ownerReply:r.owner_reply_status==='published'?r.owner_reply:null,updatedAt:r.updated_at};
}

/** What the business may answer: null unless `p_actor` is an active owner or manager of that place. */
async function replyTargets(a:Args){
 const slug=slugOf(a.p_slug),actor=uuid(a.p_actor),mayRead=`p.slug=?1 and ${ACTIVE_MANAGER('p.id','?2')}`;
 const got=await queryArea('resenas','reply targets',[
  {sql:`select ${ACTIVE_MANAGER('p.id','?2')} manager from dir_places p where p.slug=?1`,args:[slug,actor]},
  {sql:`select r.id,r.owner_reply,r.owner_reply_status,r.owner_reply_revision,r.author_id from dir_reviews r where r.place_id=(select p.id from dir_places p where ${mayRead}) and r.moderation_status='published' order by r.created_at desc,r.id desc`,args:[slug,actor]}]);
 const place=got?.[0]![0];if(!place)return undefined;
 return place.manager!==1?null:got![1]!.map(r=>({reviewId:r.id,replyRevision:r.owner_reply_revision??(r.owner_reply===null?0:1),reply:r.owner_reply,replyStatus:r.owner_reply_status,own:r.author_id===null?null:r.author_id===actor}));
}

/** Counts, and which are of `p_actor`; never who reacted. The reviews of professionals are asked to the database. */
async function reactions(a:Args){
 if(a.p_kind!=='place'||!Array.isArray(a.p_ids)||!a.p_ids.length||a.p_ids.length>200)throw new Ask();
 const got=await queryArea('resenas','reactions',[{sql:"select r.id,x.reaction,count(x.reaction) n,max(x.user_id=?2) mine from dir_reviews r left join review_reactions x on x.review_kind='place' and x.review_id=r.id"
  +" where r.id in(select value from json_each(?1)) and r.moderation_status='published' group by r.id,x.reaction order by r.id,x.reaction",args:[JSON.stringify(a.p_ids.map(uuid)),person(a.p_actor)]}]);
 if(!got)return undefined;
 const out:Record<string,Record<string,unknown>&{mine:unknown[]}>={};
 for(const r of got[0]!){const one=out[r.id as string]??={gracias:0,me_encanta:0,uy:0,mine:[]};if(r.reaction!==null){one[r.reaction as string]=r.n;if(r.mine===1)one.mine.push(r.reaction);}}
 return out;
}

const READERS:Record<string,(a:Args)=>Promise<unknown>>={dir_place_reviews_sorted:sorted,dir_place_reviews_public:publicList,dir_review_mine:mine,dir_review_reply_targets:replyTargets,review_reaction_counts:reactions};
/** The answer, or undefined: ask the database. */
const answer=async(work:()=>Promise<unknown>)=>{try{return await work();}catch(e){if(e instanceof Ask)return undefined;throw e;}};

/** `db` for the reads of reviews: the same `db` while the copy is off. The person of `p_actor` must come from the session, never
 * from the browser. A read that decides a write keeps using `db`. */
export function readReviews<T extends {rpc(name:string,args?:Args):unknown}>(db:T):Pick<T,'rpc'>{
 if(!areaRead('resenas'))return db;
 const rpc=async(name:string,args:Args={})=>{
  const data=Object.hasOwn(READERS,name)?await answer(()=>READERS[name]!(args)):undefined;
  return data===undefined?await (db.rpc(name,args) as PromiseLike<unknown>):{data,error:null};
 };
 return {rpc} as unknown as Pick<T,'rpc'>;
}

/** How many published reviews of 1 to 5 stars a place has (half stars up from .5), or null: count them in the database. */
export async function reviewStarsFromCopy(placeId:string):Promise<number[]|null>{
 const got=await queryArea('resenas','stars',[{sql:"select case when rating<1.5 then 0 when rating<2.5 then 1 when rating<3.5 then 2 when rating<4.5 then 3 else 4 end star,count(*) n from dir_reviews where place_id=?1 and moderation_status='published' group by 1",args:[placeId]}]);
 if(!got)return null;
 const out=[0,0,0,0,0];for(const r of got[0]!)out[Number(r.star)]=Number(r.n);
 return out;
}

/** The published reviews of a person with the name of each place, newest first, or null. `actor` comes from the session. */
export async function reviewsByFromCopy(actor:string,limit:number):Promise<Row[]|null>{
 const got=await queryArea('resenas','my reviews',[{sql:"select r.id,r.rating,r.comment,r.created_at,r.revision,r.owner_reply,r.owner_reply_status,p.name,p.slug from dir_reviews r join dir_places p on p.id=r.place_id where r.author_id=?1 and r.moderation_status='published' order by r.created_at desc limit ?2",args:[actor,limit]}]);
 return got&&got[0]!.map(({name,slug,...r})=>({...r,dir_places:{name,slug}}));
}
