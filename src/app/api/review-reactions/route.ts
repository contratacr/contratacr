import {z} from 'zod';
import {createAdminClient} from '@/lib/supabase/admin';
import {createClient} from '@/lib/supabase/server';
import {safeGetUser} from '@/lib/supabase/get-user';
import { readingPerson } from '@/lib/session/gateway';
import {enforceRateLimit,enforceRateLimitKey} from '@/lib/rate-limit';
import {proBoundedJson,proSameOrigin} from '@/lib/pro/route-common';
import {dirDbError,dirEnabledOnly,dirFail,dirOk} from '@/lib/directory/public-route';
import {writeArea} from '@/lib/data-d1';
import {readReviews} from '@/lib/directory/d1/reviews';
import {reviewReactionCounts,reviewReactionSchema} from '@/lib/directory/review-reactions';
import {noPuedeVotar,reaccionar} from '@/lib/directory/review-votes-write';

// Review reactions (migration 720): «Gracias», «Me encanta», «Uy» on place and professional reviews. Directory on only.
//  GET  ?kind=place|pro&ids=<uuid>,<uuid>… (up to 50) → {reactions: {<id>: {gracias, me_encanta, uy, mine}}}; 503 while
//       720 is not applied (the UI then hides the reactions).
//  POST {kind, reviewId, reaction, on} → review_react. Signed in; never one's own review, place or profile.
const HINTS:Record<string,[number,string]>={review_reaction_login:[401,'reaction_login'],review_reaction_own:[403,'reaction_own'],
 review_reaction_self:[403,'reaction_self'],review_reaction_cap:[429,'reaction_cap']};
const idsSchema=z.array(z.string().uuid()).min(1).max(50);
export async function GET(req:Request){
 const off=dirEnabledOnly();if(off)return off;
 const limited=await enforceRateLimit(req,'review-reaction-state',120,60_000);if(limited)return limited;
 const url=new URL(req.url),kind=url.searchParams.get('kind');
 if(kind!=='place'&&kind!=='pro')return dirFail(400,'invalid');
 const ids=idsSchema.safeParse((url.searchParams.get('ids')??'').split(',').filter(Boolean));
 if(!ids.success)return dirFail(400,'invalid');
 const user=await readingPerson(await createClient());
 const reactions=await reviewReactionCounts(readReviews(createAdminClient()),kind,ids.data,user?.id??null);
 if(!reactions)return dirFail(503,'unavailable');
 return dirOk({reactions});
}
export async function POST(req:Request){
 const off=dirEnabledOnly();if(off)return off;
 if(!proSameOrigin(req))return dirFail(403,'origin','Origen no autorizado.');
 const limited=await enforceRateLimit(req,'review-reaction',40,60_000);if(limited)return limited;
 let raw:unknown;try{raw=await proBoundedJson(req,1024);}catch{return dirFail(400,'invalid');}
 const body=reviewReactionSchema.safeParse(raw);if(!body.success)return dirFail(400,'invalid');
 const client=await createClient(),user=await safeGetUser(client);
 if(!user)return dirFail(401,'reaction_login','Inicie sesión para reaccionar.');
 const perUser=await enforceRateLimitKey(`review-reaction:${user.id}`,200,3_600_000);if(perUser)return perUser;
 const {kind,...own}=body.data,pro=kind==='pro',refused=pro?await noPuedeVotar(client,user,req):null;if(refused)return refused;
 // Those of places keep being written in the database (docs/infra/votos-d1.md, section 5).
 const result=pro?await reaccionar(createAdminClient(),user.id,own):await writeArea('resenas',()=>createAdminClient().rpc('review_react',{p_actor:user.id,p_kind:kind,p_review_id:own.reviewId,p_reaction:own.reaction,p_on:own.on}));
 if(result.error){const h=HINTS[result.error.hint??''];return h?dirFail(h[0],h[1]):dirDbError(result.error);}
 return dirOk(result.data);
}
