import {createAdminClient} from '@/lib/supabase/admin';
import {createClient} from '@/lib/supabase/server';
import {knownPerson} from '@/lib/supabase/get-user';
import {enforceRateLimit,enforceRateLimitKey} from '@/lib/rate-limit';
import {proBoundedJson,proSameOrigin} from '@/lib/pro/route-common';
import {placeSlugSchema} from '@/lib/directory/schemas';
import {dirEnabledOnly,dirFail,dirOk} from '@/lib/directory/public-route';
import {reviewVoteDbError,reviewVoteSchema} from '@/lib/directory/review-votes';
import {noPuedeVotar,votarEnLugar} from '@/lib/directory/review-votes-write';

// Yelp parity Y12 (migration 604): «Útil» vote on a review of a place.
//  POST {reviewId, helpful} → dir_review_helpful_vote. Signed in only (401 vote_login); never on one's own review
//       (403 vote_own) nor by a manager of the place (403 vote_self); 60 new votes per person per day in SQL
//       (429 vote_cap) plus the request limits below. Idempotent: the same call twice changes nothing.
//       Answer {reviewId, helpful (count), votedByMe}. Votes never feed search ranking or place order.
export async function POST(req:Request,{params}:{params:Promise<{slug:string}>}){
 const off=dirEnabledOnly();if(off)return off;
 if(!proSameOrigin(req))return dirFail(403,'origin','Origen no autorizado.');
 const limited=await enforceRateLimit(req,'review-vote',30,60_000);if(limited)return limited;
 const {slug}=await params;if(!placeSlugSchema.safeParse(slug).success)return dirFail(404,'not_found');
 let raw:unknown;try{raw=await proBoundedJson(req,1024);}catch{return dirFail(400,'invalid');}
 const body=reviewVoteSchema.safeParse(raw);if(!body.success)return dirFail(400,'invalid');
 const client=await createClient(),user=await knownPerson(client);
 if(!user)return dirFail(401,'vote_login','Inicie sesión para votar.');
 const perUser=await enforceRateLimitKey(`review-vote:${user.id}`,120,3_600_000);if(perUser)return perUser;
 const refused=await noPuedeVotar(client,user,req);if(refused)return refused;
 const result=await votarEnLugar(createAdminClient(),user.id,{slug,...body.data});
 if(result.error)return reviewVoteDbError(result.error);
 return dirOk(result.data);
}
