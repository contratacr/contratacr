import {z} from 'zod';
import {createAdminClient} from '@/lib/supabase/admin';
import {createClient} from '@/lib/supabase/server';
import {safeGetUser} from '@/lib/supabase/get-user';
import {enforceRateLimit} from '@/lib/rate-limit';
import {proBoundedJson,proSameOrigin} from '@/lib/pro/route-common';
import {placeSlugSchema} from '@/lib/directory/schemas';
import {PLACE_ACTIVITY_METRICS} from '@/lib/directory/place-activity';
import {edgeMarkExists,edgeMarkSet,edgeWindowHit} from '@/lib/edge-cache/edge-marks';
import {dirDbError,dirDeviceId,dirEnabledOnly,dirFail,dirOk,dirPepper,hmacHex} from '@/lib/directory/public-route';
import { headerHasSessionCookie } from '@/lib/session/cookie';
import {recordVisit} from '@/lib/counters/server';

// Yelp parity Y30 (migration 580): counts one page view or one contact action of this device on a place, once per
// device, place, metric and Costa Rica day (dir_place_activity_record). Only aggregate counters are stored; the device
// key is an HMAC of the httpOnly device cookie with DIR_VISITOR_PEPPER. The place's own managers are never counted.
// The counts are shown to the owner («Mi negocio › Estadísticas») and, as totals, to the admin team (Analítica › Negocios,
// 2026-12-21); they never change the order of any list.
const bodySchema=z.object({metric:z.enum(PLACE_ACTIVITY_METRICS)}).strict();
export async function POST(req:Request,{params}:{params:Promise<{slug:string}>}){
 const off=dirEnabledOnly();if(off)return off;
 if(!proSameOrigin(req))return dirFail(403,'origin','Origen no autorizado.');
 const pepper=dirPepper('DIR_VISITOR_PEPPER');if(!pepper)return dirFail(503,'unavailable');
 const {slug}=await params;if(!placeSlugSchema.safeParse(slug).success)return dirFail(404,'not_found');
 let raw:unknown;try{raw=await proBoundedJson(req,256);}catch{return dirFail(400,'invalid');}
 const body=bodySchema.safeParse(raw);if(!body.success)return dirFail(400,'invalid');
 const device=(await dirDeviceId(true))!,visitor=await hmacHex(pepper,'activity:'+device);
 // IO budget (2026-11-29, docs/infra/supabase-io-budget.md). Every database call here is a write (the shared limiter
 // row, the de-duplication key, the counter), so in the Worker:
 // 1. a device already counted today for this place and metric answers from an edge marker, with no database call;
 // 2. the limits are per device (30/min) and per address (120/min, as before) in the Cloudflare Cache API, not in
 //    Postgres (approximate per data center; the database still counts once per device, place, metric and day);
 // 3. the session is read only when the request carries a Supabase auth cookie (anonymous visitors cost nothing).
 // Outside the Worker (next dev / next start, CI) there is no edge cache and the Postgres limiter applies as before.
 const day=costaRicaDay(),seenKey=`activity-seen/${visitor}/${slug}/${body.data.metric}/${day}`;
 if(await edgeMarkExists(seenKey))return dirOk({counted:false});
 const perDevice=await edgeWindowHit(`activity-device/${visitor}`,60);
 if(perDevice===null){const limited=await enforceRateLimit(req,'dir-activity',120,60_000);if(limited)return limited;}
 else{
  const perAddress=await edgeWindowHit(`activity-ip/${await hmacHex(pepper,'activity-ip:'+(req.headers.get('cf-connecting-ip')??'unknown'))}`,60);
  if(perDevice>30||(perAddress??0)>120)return tooMany();
 }
 const user=headerHasSessionCookie(req.headers.get('cookie'))?await safeGetUser(await createClient()):null;
 const r=await createAdminClient().rpc('dir_place_activity_record',{p_slug:slug,p_metric:body.data.metric,p_visitor:visitor,p_actor:user?.id??null});
 if(r.error)return dirDbError(r.error);
 await edgeMarkSet(seenKey,secondsToCostaRicaMidnight()+120);
 await recordVisit('lugar',r.data,body.data.metric,visitor);
 return dirOk({counted:(r.data as {counted?:boolean}|null)?.counted===true});
}

/** Costa Rica has no daylight saving time: UTC−6 all year (same day as the SQL clock_timestamp() at 'America/Costa_Rica'). */
const CR_OFFSET_MS=6*3600_000;
function costaRicaDay(){return new Date(Date.now()-CR_OFFSET_MS).toISOString().slice(0,10);}
function secondsToCostaRicaMidnight(){const ms=Date.now()-CR_OFFSET_MS;return Math.ceil((86_400_000-ms%86_400_000)/1000);}
function tooMany(){
 return Response.json({error:'Demasiadas solicitudes. Espere un momento e intente de nuevo.'},{status:429,headers:{'Cache-Control':'no-store, private','Retry-After':'60'}});
}
