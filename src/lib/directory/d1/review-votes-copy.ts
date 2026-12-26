import 'server-only';
import {queryArea} from '@/lib/data-d1';
import {Ask,answer,person,uuid} from './private-copy';

// The votes and reactions on the reviews of professionals from their private copy in Cloudflare D1 (docs/infra/votos-d1.md): the same
// answers as review_helpful_state (604) and review_reaction_counts (720, kind 'pro'). Loaded only when the area `votos` is on.
// Counts, and what is of `p_actor`, who comes from the session; never who voted.
type Args=Record<string,unknown>;
const SHOWN='r.published=1 and r.held=0';

async function votes(a:Args){
 const actor=person(a.p_actor);
 const got=await queryArea('votos','votes',[{sql:`select r.id,r.owner_id,r.published,r.held,r.client_id=?2 own,count(v.voter_id) n,max(v.voter_id=?2) voted from pro_review_states r left join pro_review_votes v on v.review_id=r.id where r.professional_id=?1 group by r.id order by r.id`,args:[uuid(a.p_professional_id),actor]}]);
 // Without a review the copy does not know the profile: the database says whether it exists.
 if(!got?.[0]!.length)throw new Ask();
 const rows=got[0]!,ids=(of:(r:Record<string,unknown>)=>boolean)=>rows.filter(of).map(r=>r.id),self=actor!==null&&rows[0]!.owner_id===actor;
 return {counts:Object.fromEntries(rows.filter(r=>r.published===1&&r.held===0&&Number(r.n)>0).map(r=>[r.id,r.n])),voted:ids(r=>r.voted===1&&r.published===1),own:ids(r=>r.own===1),self,canVote:actor!==null&&!self};
}

async function reactions(a:Args){
 if(!Array.isArray(a.p_ids)||!a.p_ids.length||a.p_ids.length>200)throw new Ask();
 const got=await queryArea('votos','reactions',[{sql:`select r.id,x.reaction,count(x.reaction) n,max(x.user_id=?2) mine from pro_review_states r left join review_reactions x on x.review_kind='pro' and x.review_id=r.id where r.id in(select value from json_each(?1)) and ${SHOWN} group by r.id,x.reaction order by r.id,x.reaction`,args:[JSON.stringify(a.p_ids.map(uuid)),person(a.p_actor)]}]);
 if(!got)throw new Ask();
 const out:Record<string,Record<string,unknown>&{mine:unknown[]}>={};
 for(const r of got[0]!){const one=out[r.id as string]??={gracias:0,me_encanta:0,uy:0,mine:[]};if(r.reaction!==null){one[r.reaction as string]=r.n;if(r.mine===1)one.mine.push(r.reaction);}}
 return out;
}

/** The answer to one of those functions, or undefined: ask the database. */
export const votesFromCopy=(name:string,args:Args):Promise<unknown>=>answer<unknown>(()=>name==='review_helpful_state'?votes(args):reactions(args));
