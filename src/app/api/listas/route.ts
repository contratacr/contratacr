import {createAdminClient} from '@/lib/supabase/admin';
import {createClient} from '@/lib/supabase/server';
import {safeGetUser} from '@/lib/supabase/get-user';
import { readingPerson } from '@/lib/session/gateway';
import {enforceRateLimit} from '@/lib/rate-limit';
import {proBoundedJson,proSameOrigin} from '@/lib/pro/route-common';
import {placeSlugSchema} from '@/lib/directory/schemas';
import {savedListMutationSchema} from '@/lib/directory/place-features';
import {listSuggestions} from '@/lib/directory/list-suggestions';
import {readSaved} from '@/lib/directory/d1/saved';
import {cambiarLista,noPuedeCambiarListas} from '@/lib/directory/saved-lists-write';
import {dirDbError,dirEnabledOnly,dirFail,dirOk} from '@/lib/directory/public-route';

// LOCAL PRO ONLY (place features round, development only): saved lists of the signed-in person.
//  GET  [?slug=<place>][&sugerencias=es|en] → dir_saved_lists_mine (lists + places; hasPlace for that place).
//  POST savedListMutationSchema → dir_saved_list_mutate, or first in D1 (saved-lists-write.ts) (CAS revision → 409 reload; idempotent actionId).
// Lists are private; the share link (/lista/<token>) exposes only the list name and its public places.
export async function GET(req:Request){
 const off=dirEnabledOnly();if(off)return off;
 const limited=await enforceRateLimit(req,'dir-lists-read',60,60_000);if(limited)return limited;
 const user=await readingPerson(await createClient());if(!user)return dirFail(401,'login','Inicie sesión.');
 const slug=new URL(req.url).searchParams.get('slug');if(slug&&!placeSlugSchema.safeParse(slug).success)return dirFail(400,'invalid');
 // ?sugerencias=es|en: «Mi panel» (Mis listas) also needs the «¿Ya ha estado aquí?» suggestions of the old page.
 const sugerencias=new URL(req.url).searchParams.get('sugerencias');
 const [r,suggestions]=await Promise.all([readSaved(createAdminClient()).rpc('dir_saved_lists_mine',{p_actor:user.id,p_slug:slug}),sugerencias?listSuggestions(sugerencias==='en'):Promise.resolve(undefined)]);
 return r.error?dirDbError(r.error):dirOk(suggestions?{items:r.data,suggestions}:{items:r.data});
}
export async function POST(req:Request){
 const off=dirEnabledOnly();if(off)return off;
 if(!proSameOrigin(req))return dirFail(403,'origin','Origen no autorizado.');
 const limited=await enforceRateLimit(req,'dir-lists',30,60_000);if(limited)return limited;
 const client=await createClient(),user=await safeGetUser(client);if(!user)return dirFail(401,'login','Inicie sesión.');
 let raw:unknown;try{raw=await proBoundedJson(req,2048);}catch{return dirFail(400,'invalid');}
 const body=savedListMutationSchema.safeParse(raw);if(!body.success)return dirFail(400,'invalid');
 const refused=await noPuedeCambiarListas(client,user,req);if(refused)return refused;
 const r=await cambiarLista(createAdminClient(),user.id,body.data);
 return r.error?dirDbError(r.error):dirOk(r.data);
}
