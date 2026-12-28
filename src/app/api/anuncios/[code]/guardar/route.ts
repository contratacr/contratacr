import {z} from 'zod';
import {DIRECTORY_LISTINGS_ENABLED,DIR_ENABLED} from '@/lib/directory/feature-flags';
import {createAdminClient} from '@/lib/supabase/admin';
import {createClient} from '@/lib/supabase/server';
import {knownPerson} from '@/lib/supabase/get-user';
import { readingPerson } from '@/lib/session/gateway';
import {enforceRateLimitKey} from '@/lib/rate-limit';
import {proBoundedJson,proSameOrigin} from '@/lib/pro/route-common';
import {listingCodeSchema} from '@/lib/directory/listing-schemas';
import {writeArea} from '@/lib/data-d1';
import {readSaved} from '@/lib/directory/d1/saved';
import {dirFail,dirOk} from '@/lib/directory/public-route';
import {refuseClosed} from '@/lib/session/closed';

// Multivertical V7 (migration 599): "Guardar" on a listing for a signed-in person (dir_listing_saves). GET → {saved}
// (false without a session); POST {saved:boolean} → dir_listing_save_set. The seller only ever sees how many people
// saved it (dir_listing_owner_metrics), never who. The person finds them in Mi panel › Guardados.
const bodySchema=z.object({saved:z.boolean()}).strict();
export async function GET(_req:Request,{params}:{params:Promise<{code:string}>}){
 if(!DIR_ENABLED||!DIRECTORY_LISTINGS_ENABLED)return new Response(null,{status:404});
 const {code}=await params;if(!listingCodeSchema.safeParse(code).success)return dirFail(404,'not_found');
 const user=await readingPerson(await createClient());if(!user)return dirOk({saved:false,signedIn:false});
 const r=await readSaved(createAdminClient()).rpc('dir_listing_saved_mine',{p_actor:user.id,p_code:code});
 if(r.error)return dirFail(503,'unavailable');
 return dirOk({saved:(r.data as {saved?:boolean}|null)?.saved===true,signedIn:true});
}
export async function POST(req:Request,{params}:{params:Promise<{code:string}>}){
 if(!DIR_ENABLED||!DIRECTORY_LISTINGS_ENABLED)return new Response(null,{status:404});
 if(!proSameOrigin(req))return dirFail(403,'origin','Origen no autorizado.');
 const {code}=await params;if(!listingCodeSchema.safeParse(code).success)return dirFail(404,'not_found');
 const user=await knownPerson(await createClient());if(!user)return dirFail(401,'signin','Inicie sesión.');
 const closed=await refuseClosed(user,req);if(closed)return closed;
 const limited=await enforceRateLimitKey(`dir-listing-save:${user.id}`,60,60_000);if(limited)return limited;
 let raw:unknown;try{raw=await proBoundedJson(req,256);}catch{return dirFail(400,'invalid');}
 const body=bodySchema.safeParse(raw);if(!body.success)return dirFail(400,'invalid');
 const r=await writeArea('guardados',()=>createAdminClient().rpc('dir_listing_save_set',{p_actor:user.id,p_code:code,p_saved:body.data.saved}));
 if(r.error){
  if(r.error.hint==='dir_listing_save_own')return dirFail(409,'own_listing');
  if(r.error.code==='P0002')return dirFail(404,'not_found');
  if(r.error.code==='54000')return dirFail(429,'cap');
  return dirFail(r.error.code==='22023'?400:503,r.error.code==='22023'?'invalid':'unavailable');
 }
 return dirOk({saved:(r.data as {saved?:boolean}|null)?.saved===true});
}
