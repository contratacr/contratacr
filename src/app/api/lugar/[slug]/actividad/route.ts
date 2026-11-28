import {z} from 'zod';
import {createAdminClient} from '@/lib/supabase/admin';
import {createClient} from '@/lib/supabase/server';
import {safeGetUser} from '@/lib/supabase/get-user';
import {enforceRateLimit} from '@/lib/rate-limit';
import {proBoundedJson,proSameOrigin} from '@/lib/pro/route-common';
import {placeSlugSchema} from '@/lib/directory/schemas';
import {PLACE_ACTIVITY_METRICS} from '@/lib/directory/place-activity';
import {dirDbError,dirDeviceId,dirEnabledOnly,dirFail,dirOk,dirPepper,hmacHex} from '@/lib/directory/public-route';

// Yelp parity Y30 (migration 580): counts one page view or one contact action of this device on a place, once per
// device, place, metric and Costa Rica day (dir_place_activity_record). Only aggregate counters are stored; the device
// key is an HMAC of the httpOnly device cookie with DIR_VISITOR_PEPPER. The place's own managers are never counted.
// The counts are shown only to the owner («Mi negocio › Estadísticas») and never change the order of any list.
const bodySchema=z.object({metric:z.enum(PLACE_ACTIVITY_METRICS)}).strict();
export async function POST(req:Request,{params}:{params:Promise<{slug:string}>}){
 const off=dirEnabledOnly();if(off)return off;
 if(!proSameOrigin(req))return dirFail(403,'origin','Origen no autorizado.');
 const limited=await enforceRateLimit(req,'dir-activity',120,60_000);if(limited)return limited;
 const pepper=dirPepper('DIR_VISITOR_PEPPER');if(!pepper)return dirFail(503,'unavailable');
 const {slug}=await params;if(!placeSlugSchema.safeParse(slug).success)return dirFail(404,'not_found');
 let raw:unknown;try{raw=await proBoundedJson(req,256);}catch{return dirFail(400,'invalid');}
 const body=bodySchema.safeParse(raw);if(!body.success)return dirFail(400,'invalid');
 const device=(await dirDeviceId(true))!,visitor=await hmacHex(pepper,'activity:'+device);
 const user=await safeGetUser(await createClient());
 const r=await createAdminClient().rpc('dir_place_activity_record',{p_slug:slug,p_metric:body.data.metric,p_visitor:visitor,p_actor:user?.id??null});
 return r.error?dirDbError(r.error):dirOk(r.data);
}
