import {DIRECTORY_LISTINGS_ENABLED,DIR_ENABLED} from '@/lib/directory/feature-flags';
import {createAdminClient} from '@/lib/supabase/admin';
import {createClient} from '@/lib/supabase/server';
import {safeGetUser} from '@/lib/supabase/get-user';
import {enforceRateLimitKey} from '@/lib/rate-limit';
import {proBoundedJson,proSameOrigin} from '@/lib/pro/route-common';
import {dirFail,dirOk} from '@/lib/directory/public-route';
import {listingCodeSchema} from '@/lib/directory/listing-schemas';
import {notifyListingRequestReceived} from '@/lib/directory/listing-request-notice';
import {LISTING_REQUEST_HINTS,listingRequestBodySchema,listingRequestSchema} from '@/lib/directory/listing-requests';
import {refuseClosed} from '@/lib/session/closed';

// Multivertical V5 (2026-11-28): POST a request on a public listing — "Me interesa", test drive (vehicles) or visit
// (properties) → dir_listing_request_create. Signed-in only (the account and its e-mail come from the session, never
// from the body). Idempotent by requestId; a second open request of the same kind returns the open one (duplicate).
// Behind DIR_ENABLED and DIRECTORY_LISTINGS_ENABLED like the listing pages. Errors answer {error, reason}.
export async function POST(req:Request,{params}:{params:Promise<{code:string}>}){
 if(!DIR_ENABLED||!DIRECTORY_LISTINGS_ENABLED)return new Response(null,{status:404});
 if(!proSameOrigin(req))return dirFail(403,'origin','Origen no autorizado.');
 const {code}=await params;if(!listingCodeSchema.safeParse(code).success)return dirFail(404,'not_found');
 const user=await safeGetUser(await createClient());
 if(!user)return dirFail(401,'signin','Inicie sesión.');
 const closed=await refuseClosed(user,req);if(closed)return closed;
 if(!user.email)return dirFail(409,'email_missing','Su cuenta no tiene correo.');
 const limited=await enforceRateLimitKey(`dir-listing-request:${user.id}`,20,60_000);if(limited)return limited;
 let raw:unknown;try{raw=await proBoundedJson(req,4096);}catch{return dirFail(400,'invalid');}
 const body=listingRequestBodySchema.safeParse(raw);
 if(!body.success)return dirFail(400,body.error.issues.some(i=>i.message==='links')?'links':'invalid');
 const r=await createAdminClient().rpc('dir_listing_request_create',{p_actor:user.id,p_code:code,p_input:{...body.data,email:user.email}});
 if(r.error){
  const hint=r.error.hint&&LISTING_REQUEST_HINTS[r.error.hint];if(hint)return dirFail(hint.status,hint.code);
  switch(r.error.code){
   case 'P0002':return dirFail(404,'not_found');
   case '22023':case '23514':case '22P02':case '22007':case '22008':return dirFail(400,'invalid');
   default:return dirFail(503,'unavailable');
  }
 }
 const parsed=listingRequestSchema.safeParse(r.data);if(!parsed.success)return dirFail(503,'unavailable');
 // In-app notice to the seller (idempotent per request; a replay or an already-open request does not notify again).
 if(parsed.data.duplicate!==true)await notifyListingRequestReceived(createAdminClient(),parsed.data.requestId);
 return dirOk({requestId:parsed.data.requestId,kind:parsed.data.kind,status:parsed.data.status,duplicate:parsed.data.duplicate===true});
}
