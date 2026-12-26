import {DIRECTORY_LISTINGS_ENABLED,DIR_ENABLED} from '@/lib/directory/feature-flags';
import {createAdminClient} from '@/lib/supabase/admin';
import {createClient} from '@/lib/supabase/server';
import {knownPerson} from '@/lib/supabase/get-user';
import {enforceRateLimit} from '@/lib/rate-limit';
import {proSameOrigin} from '@/lib/pro/route-common';
import {listingCodeSchema} from '@/lib/directory/listing-schemas';
import {isBotView} from '@/lib/directory/listing-bot';
import {dirDbError,dirDeviceId,dirFail,dirOk,dirPepper,hmacHex} from '@/lib/directory/public-route';
import { headerHasSessionCookie } from '@/lib/session/cookie';
import {recordVisit} from '@/lib/counters/server';

// Multivertical V7 (migration 599): one page view of a public listing, sent by the detail page from the browser
// (ListingClient). Counted once per device, listing and Costa Rica day (dir_listing_activity_record); the seller is
// never counted. Bot traffic is never counted: crawlers, link previews, headless/automation agents and requests carrying
// the "no analytics" cookies answer {counted:false} before any database call, and only a same-origin POST from the page
// counts (a crawler following a link never sends it). Only aggregate counters are stored; the device key is an HMAC of
// the httpOnly device cookie with DIR_VISITOR_PEPPER.
export async function POST(req:Request,{params}:{params:Promise<{code:string}>}){
 if(!DIR_ENABLED||!DIRECTORY_LISTINGS_ENABLED)return new Response(null,{status:404});
 if(!proSameOrigin(req))return dirFail(403,'origin','Origen no autorizado.');
 const {code}=await params;if(!listingCodeSchema.safeParse(code).success)return dirFail(404,'not_found');
 if(isBotView(req))return dirOk({counted:false});
 const pepper=dirPepper('DIR_VISITOR_PEPPER');if(!pepper)return dirFail(503,'unavailable');
 const limited=await enforceRateLimit(req,'dir-listing-view',120,60_000);if(limited)return limited;
 const device=(await dirDeviceId(true))!,visitor=await hmacHex(pepper,'listing-view:'+device);
 const authed=headerHasSessionCookie(req.headers.get('cookie'));
 const user=authed?await knownPerson(await createClient()):null;
 const r=await createAdminClient().rpc('dir_listing_activity_record',{p_code:code,p_metric:'view',p_visitor:visitor,p_actor:user?.id??null});
 if(r.error)return dirDbError(r.error);
 await recordVisit('anuncio',r.data,'view',visitor);
 return dirOk({counted:(r.data as {counted?:boolean}|null)?.counted===true});
}
