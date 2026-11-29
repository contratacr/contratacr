import {z} from 'zod';
import {dirDbError,dirFail} from '@/lib/directory/public-route';

// Yelp parity Y12 + Y13 (migration 604): «Útil» votes and review sorting, shared by the place page and the
// professional profile (same components in review-section.tsx). Votes never feed search ranking or list order.
export const REVIEW_SORTS=['recientes','mejor','peor','utiles'] as const;
export type ReviewSort=typeof REVIEW_SORTS[number];
export const reviewSortSchema=z.enum(REVIEW_SORTS);
/** POST body of both vote routes: helpful=true votes, false removes the vote (idempotent). */
export const reviewVoteSchema=z.object({reviewId:z.string().uuid(),helpful:z.boolean()}).strict();
export type ReviewVoteResult={reviewId:string;helpful:number;votedByMe:boolean};
/** review_helpful_state (professional profile). */
export type ProReviewVoteState={counts:Record<string,number>;voted:string[];own:string[];self:boolean;canVote:boolean};

const VOTE_HINTS:Record<string,number>={review_vote_login:401,review_vote_own:403,review_vote_self:403,review_vote_cap:429};
/** Database error of the vote functions → {status, reason}; other errors go through dirDbError. */
export function reviewVoteDbError(error:{code?:string;hint?:string}|null|undefined){
 const hint=error?.hint;
 if(hint&&hint in VOTE_HINTS)return dirFail(VOTE_HINTS[hint]!,hint.replace(/^review_/,''));
 return dirDbError(error);
}
