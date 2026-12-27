import {z} from 'zod';
import {createAdminClient} from '@/lib/supabase/admin';
import {createClient} from '@/lib/supabase/server';
import {knownPerson} from '@/lib/supabase/get-user';
import { readingPerson } from '@/lib/session/gateway';
import {areaWasFirst,writeArea} from '@/lib/data-d1';
import {readQuestions} from '@/lib/directory/d1/questions';
import {enforceRateLimit} from '@/lib/rate-limit';
import {proBoundedJson,proSameOrigin} from '@/lib/pro/route-common';
import {placeSlugSchema} from '@/lib/directory/schemas';
import {dirDbError,dirEnabledOnly,dirFail,dirOk} from '@/lib/directory/public-route';

// Yelp parity Y18 (migration 603): «Estoy aquí» check-in of a signed-in person at a published place, once per place and
// Costa Rica day. Optional browser location: the coordinates go only to dir_place_checkin, which keeps the result
// (within 200 m of the place) and never stores them. The page then adds the place to "He estado".
//  GET  → {today:{at,verified}|null, count}
//  POST {lat?, lng?} → {checkedIn, verified, at, day, offers:[check-in offers active today]}
const bodySchema=z.object({lat:z.number().min(-90).max(90).optional(),lng:z.number().min(-180).max(180).optional()}).strict()
 .refine(v=>(v.lat===undefined)===(v.lng===undefined),{message:'invalid'});
export async function GET(req:Request,{params}:{params:Promise<{slug:string}>}){
 const off=dirEnabledOnly();if(off)return off;
 const {slug}=await params;if(!placeSlugSchema.safeParse(slug).success)return dirFail(404,'not_found');
 const user=await readingPerson(await createClient());if(!user)return dirFail(401,'login','Inicie sesión.');
 const limited=await enforceRateLimit(req,'dir-checkin-read-'+user.id,60,60_000);if(limited)return limited;
 const r=await readQuestions(createAdminClient()).rpc('dir_place_checkin_state',{p_slug:slug,p_actor:user.id});
 return r.error?dirDbError(r.error):dirOk(r.data??{today:null,count:0});
}
export async function POST(req:Request,{params}:{params:Promise<{slug:string}>}){
 const off=dirEnabledOnly();if(off)return off;
 if(!proSameOrigin(req))return dirFail(403,'origin','Origen no autorizado.');
 const {slug}=await params;if(!placeSlugSchema.safeParse(slug).success)return dirFail(404,'not_found');
 const user=await knownPerson(await createClient());if(!user)return dirFail(401,'login','Inicie sesión.');
 const limited=await enforceRateLimit(req,'dir-checkin-'+user.id,10,60_000);if(limited)return limited;
 let raw:unknown;try{raw=await proBoundedJson(req,256);}catch{return dirFail(400,'invalid');}
 const body=bodySchema.safeParse(raw);if(!body.success)return dirFail(400,'invalid');
 const usual=async()=>{
  const r=await writeArea('preguntas',()=>createAdminClient().rpc('dir_place_checkin',{p_actor:user.id,p_input:{slug,...body.data}}));
  return r.error?dirDbError(r.error):dirOk(r.data);
 };
 // Saved first in D1 when that is on (docs/infra/comunidad-primero-d1.md).
 const led=areaWasFirst('preguntas')?await (await import('@/lib/directory/community-write')).writeVisit(user.id,slug,body.data,usual):null;
 return led?led.response??(led.error?dirDbError(led.error):dirOk(led.value)):usual();
}
