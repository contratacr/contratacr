import 'server-only';
import {queryArea} from '@/lib/data-d1';
import {PUBLIC,answer,slugOf,uuid} from './private-copy';

// Questions, answers and visits of a place from their private copy in Cloudflare D1 (docs/infra/preguntas-d1.md): the same answers as the SQL
// functions of migrations 285 and 603. Off unless QUESTIONS_D1_SYNC, QUESTIONS_D1_READ and REVIEWS_D1_SYNC (the places) are 1. The copy has no RLS:
// every query below carries its own permission. A place that is not public here is asked to the database, which decides.

type Args=Record<string,unknown>;
const PLACE=`(select p.id from dir_places p where p.slug=?1 and ${PUBLIC})`;

/** dir_place_questions_public (the text of these times has their order): what is published, the last 30, the answers of the business first. Never who wrote them. */
async function questions(a:Args){
 const slug=slugOf(a.p_slug),last=`select q.id,q.author_name_snapshot,q.body,q.created_at from dir_questions q where q.place_id=${PLACE} and q.status='published' order by q.created_at desc,q.id desc limit 30`;
 const got=await queryArea('preguntas','questions',[{sql:`select ${PLACE} id,(select count(*) from dir_questions q where q.place_id=${PLACE} and q.status='published') n`,args:[slug]},{sql:last,args:[slug]},
  {sql:`select a.question_id,a.id,a.author_name_snapshot,a.body,a.is_owner,a.created_at from dir_answers a where a.question_id in(select id from(${last})) and a.status='published' order by a.is_owner desc,a.created_at,a.id`,args:[slug]}]);
 if(!got?.[0]![0]?.id)return undefined;
 return {total:got[0]![0]!.n,items:got[1]!.map(q=>({id:q.id,name:q.author_name_snapshot,body:q.body,createdAt:q.created_at,
  answers:got[2]!.filter(x=>x.question_id===q.id).map(x=>({id:x.id,name:x.author_name_snapshot,body:x.body,isOwner:x.is_owner===1,createdAt:x.created_at}))}))};
}

/** dir_place_checkin_state: only the visits of `p_actor`. */
async function visits(a:Args){
 const slug=slugOf(a.p_slug),actor=uuid(a.p_actor),today=new Date(Date.now()-6*3_600_000).toISOString().slice(0,10);// Costa Rica: UTC-6 all year
 const got=await queryArea('preguntas','visits',[{sql:`select ${PLACE} id`,args:[slug]},{sql:`select c.day,c.verified,c.created_at from dir_place_checkins c where c.user_id=?2 and c.place_id=${PLACE}`,args:[slug,actor]}]);
 if(!got?.[0]![0]?.id)return undefined;
 const now=got[1]!.find(c=>c.day===today);
 return {today:now?{at:now.created_at,verified:now.verified===1}:null,count:got[1]!.length};
}

const READERS:Record<string,(a:Args)=>Promise<unknown>>={dir_place_questions_public:questions,dir_place_checkin_state:visits};
/** The answer to one of those functions, or undefined: ask the database. */
export const questionsAnswerFromCopy=async(name:string,args:Args):Promise<unknown>=>Object.hasOwn(READERS,name)?answer(()=>READERS[name]!(args)):undefined;
