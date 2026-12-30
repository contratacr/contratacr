import {z} from 'zod';
import {createAdminClient} from '@/lib/supabase/admin';
import {createClient} from '@/lib/supabase/server';
import {safeGetUser} from '@/lib/supabase/get-user';
import {enforceRateLimit} from '@/lib/rate-limit';
import {proBoundedJson,proSameOrigin} from '@/lib/pro/route-common';
import {writeArea} from '@/lib/data-d1';
import {hashClaimCode} from '@/lib/directory/claim-otp';
import {dirDbError,dirEnabledOnly,dirFail,dirOk,dirPepper} from '@/lib/directory/public-route';
import {isMissingFunction,ownerPhoneCodeKey} from '@/lib/directory/owner-create';
import {refuseClosed} from '@/lib/session/closed';
import {suspendedBusiness} from '@/lib/directory/suspended-business';
import {sealedFirst} from '@/lib/contact/parts';

// «Crear mi negocio», Paso 2 (owner 2026-12-09): POST {placeId, code} → dir_owner_phone_verify (migration 680). A correct
// code publishes the place at once; a wrong one is a normal answer (200, verified:false, attemptsLeft).
const body=z.object({placeId:z.string().uuid(),code:z.string().regex(/^\d{6}$/)}).strict();
export async function POST(req:Request){
 const off=dirEnabledOnly();if(off)return off;
 if(!proSameOrigin(req))return dirFail(403,'origin','Origen no autorizado.');
 const limited=await enforceRateLimit(req,'dir-owner-phone-verify',20,60_000);if(limited)return limited;
 const pepper=dirPepper('DIR_CLAIM_OTP_PEPPER');if(!pepper)return dirFail(503,'unavailable','Los códigos no están disponibles en este momento.');
 const user=await safeGetUser(await createClient());if(!user)return dirFail(401,'login','Inicie sesión.');
 const closed=await refuseClosed(user,req);if(closed)return closed;
 const suspended=await suspendedBusiness(req,user.id);if(suspended)return suspended;
 let raw:unknown;try{raw=await proBoundedJson(req,512);}catch{return dirFail(400,'invalid');}
 const parsed=body.safeParse(raw);if(!parsed.success)return dirFail(400,'code_format','Escriba los 6 dígitos.');
 const {placeId,code}=parsed.data;
 const codeHash=await hashClaimCode(pepper,ownerPhoneCodeKey(placeId),code);
 // The business may still be on its way (docs/infra/negocio-primero-d1.md).
 if(sealedFirst('places')&&!await (await import('@/lib/contact/first')).settleItem(placeId))return dirFail(503,'unavailable');
 const r=await writeArea(['resenas','negocio','reclamos'],()=>createAdminClient().rpc('dir_owner_phone_verify',{p_actor:user.id,p_input:{placeId,codeHash}}));
 if(r.error)return isMissingFunction(r.error)?dirFail(503,'migration_missing'):dirDbError(r.error);
 return dirOk(r.data);
}
