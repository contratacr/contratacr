import {z} from 'zod';
import {createAdminClient} from '@/lib/supabase/admin';
import {createClient} from '@/lib/supabase/server';
import {safeGetUser} from '@/lib/supabase/get-user';
import { readingPerson } from '@/lib/session/gateway';
import {enforceRateLimit,enforceRateLimitKey} from '@/lib/rate-limit';
import {proBoundedJson,proSameOrigin} from '@/lib/pro/route-common';
import {dirDbError,dirEnabledOnly,dirFail,dirOk} from '@/lib/directory/public-route';
import {readReviews} from '@/lib/directory/d1/reviews';
import {reviewVoteDbError,reviewVoteSchema} from '@/lib/directory/review-votes';
import {noPuedeVotar,votar} from '@/lib/directory/review-votes-write';

// Yelp parity Y12/Y13 (migration 604): «Útil» votes on the reviews of a professional profile. Only while the
// directory flag is on (the profile shows the votes and the sort control only then).
//  GET  ?professionalId=<uuid> → review_helpful_state: {counts, voted, own, self, canVote} for the visitor. The profile's
//       review list itself stays the cached public one; the page sorts it with these counts.
//  POST {reviewId, helpful} → review_helpful_vote. Same rules as the place votes: signed in, never one's own review,
//       never the professional on their own profile, 60 new votes per person per day, idempotent.
export async function GET(req:Request){
 const off=dirEnabledOnly();if(off)return off;
 const limited=await enforceRateLimit(req,'review-vote-state',120,60_000);if(limited)return limited;
 const id=z.string().uuid().safeParse(new URL(req.url).searchParams.get('professionalId'));
 if(!id.success)return dirFail(400,'invalid');
 const user=await readingPerson(await createClient());
 const result=await readReviews(createAdminClient()).rpc('review_helpful_state',{p_professional_id:id.data,p_actor:user?.id??null});
 if(result.error)return dirDbError(result.error);
 if(!result.data)return dirFail(404,'not_found');
 return dirOk(result.data);
}
export async function POST(req:Request){
 const off=dirEnabledOnly();if(off)return off;
 if(!proSameOrigin(req))return dirFail(403,'origin','Origen no autorizado.');
 const limited=await enforceRateLimit(req,'review-vote',30,60_000);if(limited)return limited;
 let raw:unknown;try{raw=await proBoundedJson(req,1024);}catch{return dirFail(400,'invalid');}
 const body=reviewVoteSchema.safeParse(raw);if(!body.success)return dirFail(400,'invalid');
 const client=await createClient(),user=await safeGetUser(client);
 if(!user)return dirFail(401,'vote_login','Inicie sesión para votar.');
 const perUser=await enforceRateLimitKey(`review-vote:${user.id}`,120,3_600_000);if(perUser)return perUser;
 const refused=await noPuedeVotar(client,user,req);if(refused)return refused;
 const result=await votar(createAdminClient(),user.id,body.data);
 if(result.error)return reviewVoteDbError(result.error);
 return dirOk(result.data);
}
