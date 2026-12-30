import {z} from 'zod';
import {createAdminClient} from '@/lib/supabase/admin';
import {createClient} from '@/lib/supabase/server';
import {safeGetUser} from '@/lib/supabase/get-user';
import {enforceRateLimit} from '@/lib/rate-limit';
import {proBoundedJson,proSameOrigin} from '@/lib/pro/route-common';
import {generateClaimCode,hashClaimCode} from '@/lib/directory/claim-otp';
import {claimCodeSenderFor} from '@/lib/directory/claim-code-sender';
import {claimLocalEcho} from '@/lib/directory/claim-local-echo';
import {DIR_CLAIM_SMS_ENABLED} from '@/lib/directory/feature-flags';
import {dirDbError,dirEnabledOnly,dirFail,dirOk,dirPepper} from '@/lib/directory/public-route';
import {isMissingFunction,ownerPhoneCodeKey} from '@/lib/directory/owner-create';
import {refuseClosed} from '@/lib/session/closed';
import {suspendedBusiness} from '@/lib/directory/suspended-business';
import {sealedFirst} from '@/lib/contact/parts';

// «Crear mi negocio», Paso 2 (owner 2026-12-09): POST {placeId} → a one-time code to the phone (or WhatsApp) of a place
// the person created and still has in draft (dir_owner_phone_send_code, migration 680). Same machinery as the claim
// codes: generated and HMAC-hashed here, only the hash reaches the database, the same SMS sender (mock until a provider
// is connected) and the same local echo rules (never in a production build). Behind DIR_CLAIM_SMS_ENABLED like the
// claim by SMS: while it is off the answer is 400 claim_sms_disabled and the place waits for the team.
const body=z.object({placeId:z.string().uuid()}).strict();
export async function POST(req:Request){
 const off=dirEnabledOnly();if(off)return off;
 if(!proSameOrigin(req))return dirFail(403,'origin','Origen no autorizado.');
 if(!DIR_CLAIM_SMS_ENABLED)return dirFail(400,'claim_sms_disabled','La verificación por teléfono no está disponible todavía.');
 const limited=await enforceRateLimit(req,'dir-owner-phone-code',10,60_000);if(limited)return limited;
 const pepper=dirPepper('DIR_CLAIM_OTP_PEPPER');if(!pepper)return dirFail(503,'unavailable','Los códigos no están disponibles en este momento.');
 const user=await safeGetUser(await createClient());if(!user)return dirFail(401,'login','Inicie sesión.');
 const closed=await refuseClosed(user,req);if(closed)return closed;
 const suspended=await suspendedBusiness(req,user.id);if(suspended)return suspended;
 let raw:unknown;try{raw=await proBoundedJson(req,512);}catch{return dirFail(400,'invalid');}
 const parsed=body.safeParse(raw);if(!parsed.success)return dirFail(400,'invalid');
 const {placeId}=parsed.data,code=generateClaimCode(),key=ownerPhoneCodeKey(placeId);
 // The business may still be on its way (docs/infra/negocio-primero-d1.md).
 if(sealedFirst('places')&&!await (await import('@/lib/contact/first')).settleItem(placeId))return dirFail(503,'unavailable');
 const r=await createAdminClient().rpc('dir_owner_phone_send_code',{p_actor:user.id,p_input:{placeId,codeHash:await hashClaimCode(pepper,key,code)}});
 if(r.error)return isMissingFunction(r.error)?dirFail(503,'migration_missing'):dirDbError(r.error);
 const d=r.data as {destination:string;destinationMasked:string;codeExpiresAt:string;sendsLeft:number};
 const locale=req.headers.get('accept-language')?.toLowerCase().startsWith('en')?'en':'es';
 const sent=await claimCodeSenderFor('sms').send({claimId:key,channel:'sms',destination:d.destination,code,locale});
 if(!sent.accepted)return dirFail(503,'unavailable','No pudimos enviar el código. Intente de nuevo en un minuto.');
 const local=claimLocalEcho({nodeEnv:process.env.NODE_ENV,channel:'sms',emailMode:'mock',claimId:key,code});
 return dirOk({status:'code_sent',destinationMasked:d.destinationMasked,codeExpiresAt:d.codeExpiresAt,sendsLeft:d.sendsLeft,...local});
}
