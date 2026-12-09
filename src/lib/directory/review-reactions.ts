import {z} from 'zod';

// Review reactions (migration 720, 2026-12-09): «Gracias», «Me encanta» and «Uy» next to «Útil» (604) on the reviews of
// places (kind 'place') and professionals (kind 'pro'). Counts plus the visitor's own reactions; reactor ids never
// leave the database. While 720 is not applied the counts call fails and the UI shows no reactions (null).
export const REVIEW_REACTIONS=['gracias','me_encanta','uy'] as const;
export type ReviewReaction=typeof REVIEW_REACTIONS[number];
export type ReviewReactionKind='place'|'pro';
export type ReviewReactionCounts={gracias:number;me_encanta:number;uy:number;mine:ReviewReaction[]};
/** review_reaction_counts: one entry per published review id. */
export type ReviewReactionMap=Record<string,ReviewReactionCounts>;
export const reviewReactionSchema=z.object({kind:z.enum(['place','pro']),reviewId:z.string().uuid(),reaction:z.enum(REVIEW_REACTIONS),on:z.boolean()}).strict();
export type ReviewReactionResult={reviewId:string;reaction:ReviewReaction;count:number;mine:boolean};
export const EMPTY_REACTIONS:ReviewReactionCounts={gracias:0,me_encanta:0,uy:0,mine:[]};

/** Server read used by the place page (inside its Promise.all) and the GET route. Any failure → null (reactions hidden). */
export async function reviewReactionCounts(db:{rpc:(fn:string,args:Record<string,unknown>)=>PromiseLike<{data:unknown;error:unknown}>},kind:ReviewReactionKind,ids:string[],actor:string|null):Promise<ReviewReactionMap|null>{
 if(!ids.length)return {};
 try{
  const r=await db.rpc('review_reaction_counts',{p_kind:kind,p_ids:ids.slice(0,200),p_actor:actor});
  return r.error||!r.data||typeof r.data!=='object'?null:r.data as ReviewReactionMap;
 }catch{return null;}
}
