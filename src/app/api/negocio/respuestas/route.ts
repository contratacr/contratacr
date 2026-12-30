import {cookies} from 'next/headers';
import {enforceRateLimit} from '@/lib/rate-limit';
import {proBoundedJson,proSameOrigin} from '@/lib/pro/route-common';
import {PRO_PUBLIC_ENABLED} from '@/lib/pro/enabled';
import {PRO_WS_COOKIE} from '@/lib/pro/workspace-gate';
import {inItsObject,mayInBusiness,memberOfDatabase} from '@/lib/pro/core/role-today';
import {reviewReplyWriteSchema} from '@/lib/directory/moderation-schemas';
import {tellReplied,writeReply} from '@/lib/directory/reply-write';
import {businessContext} from '@/lib/directory/business-access';
import {suspendedBusiness} from '@/lib/directory/suspended-business';
import {dirDbError,dirEnabledOnly,dirFail,dirOk} from '@/lib/directory/public-route';

// Launch without Pro (2026-11-18): public reply of the business to a review of its place (moved out of
// /api/pro/review-replies, which stays for compatibility). POST {actionId, reviewId, reply, replyRevision} →
// dir_review_reply_write. The owner/managers of the claimed place reply as themselves (no Pro). Only while Pro is on,
// a member of the owner's Pro company (workspace cookie, like /api/lugar/[slug]/preguntas) replies for the owner with
// p_member = the member; the SQL then requires the member's role to allow listing.publish (admin/manager).
export async function POST(req:Request){
 const off=dirEnabledOnly();if(off)return off;
 if(!proSameOrigin(req))return dirFail(403,'origin','Origen no autorizado.');
 const limited=await enforceRateLimit(req,'dir-review-reply',20,60_000);if(limited)return limited;
 const c=await businessContext(req);if(c.error)return c.error;const {db,actor:user}=c.ctx;
 let raw:unknown;try{raw=await proBoundedJson(req,4096);}catch{return dirFail(400,'invalid');}
 const body=reviewReplyWriteSchema.safeParse(raw);
 if(!body.success)return Response.json({error:body.error.issues[0]?.message??'Revise la respuesta.',reason:'invalid'},{status:400,headers:{'Cache-Control':'no-store, private'}});
 let actor=user,member:string|null=null;
 // Pro team members act for the owner only while Pro is open to everyone (PRO_ACCESS=all).
 if(PRO_PUBLIC_ENABLED){
  const owner=(await cookies()).get(PRO_WS_COOKIE)?.value;
  if(owner&&owner!==user&&/^[0-9a-f-]{36}$/i.test(owner)){
   const own=await db.from('dir_reviews').select('place_id').eq('id',body.data.reviewId).maybeSingle();
   const manages=own.data?await db.from('dir_place_managers').select('id').eq('place_id',own.data.place_id).eq('user_id',user).eq('status','active').maybeSingle():null;
   if(!manages?.data){
    const there=await inItsObject(owner);if(there===null)return dirFail(503,'unavailable');
    actor=owner;member=await memberOfDatabase(user,owner);
    // The role is looked at by the function of the database, or by the object when the team is there.
    if(there){const may=await mayInBusiness(db,user,owner,'listing.publish','/api/negocio/respuestas');if(may!=='yes')return may==='no'?dirDbError({code:'42501',hint:'dir_reply_role'}):dirFail(503,'unavailable');
     // Without them the function does not know who it is: nobody answers their own review.
     const review=await db.from('dir_reviews').select('author_id').eq('id',body.data.reviewId).maybeSingle();if(review.error)return dirFail(503,'unavailable');
     if(review.data?.author_id===user)return dirDbError({code:'42501',hint:'dir_reply_not_manager'});}
   }
  }
 }
 // Whoever writes and, from a team, the account they write for.
 const suspended=await suspendedBusiness(req,user,actor);if(suspended)return suspended;
 const result=await writeReply(db,actor,member,body.data);
 if(result.error)return dirDbError(result.error);
 await tellReplied(db,body.data.reviewId,result.noted);
 return dirOk(result.data);
}
