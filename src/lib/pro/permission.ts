import type {SupabaseClient} from '@supabase/supabase-js';
import {getApiAdminKnown} from '@/lib/auth/admin-known';
import {readProPermission,type ProPermission} from './permission-answer';
import {permissionOfThisRequest} from './request-known';

// What a request to /api/pro asks about the account, in one question (docs/infra/pro-permiso-una-pregunta.md, migration 851). Off by default.
// The function answers the same rows the routes read one by one (profiles, professionals, pro_memberships and, when asked, pro_has_module); every
// rule is still decided by the code that decided it before, over that answer. `null` means "ask as always": variable off, switch off, function
// missing, error, or an answer that is not exactly the expected one. Nothing is kept between requests.

export {readProPermission,type ProPermission} from './permission-answer';
const UUID=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
export const proPermissionOn=()=>process.env.PRO_PERMISSION_ONE_QUESTION==='1';

/** One question for this account. `account` must come from the verified session, never from the request. Null: ask as always. */
export async function proPermission(db:Pick<SupabaseClient,'rpc'>,account:string,module?:string):Promise<ProPermission|null>{
 // Answered already in this request, in the middleware (section 9). A module is asked here.
 if(module===undefined){const known=await permissionOfThisRequest(account);if(known)return known;}
 if(!proPermissionOn()||!UUID.test(account))return null;
 try{
  const {data,error}=await db.rpc('pro_request_permission',module===undefined?{p_account:account}:{p_account:account,p_module:module});
  return error?null:readProPermission(data,account,module!==undefined);
 }catch{return null;}
}

/**
 * The profile read of a Pro route (`is_disabled`, `role`), from the one question when it answers and from `profiles` as always when it does not.
 * Same shape as the read it replaces; `known` goes to proAdmin so the administration check does not read the same row again.
 */
export async function proProfile(db:Pick<SupabaseClient,'rpc'|'from'>,account:string):Promise<{data:{role:string;is_disabled:boolean|null}|null;error:unknown;known:ProPermission|null}>{
 const known=await proPermission(db,account);
 if(known)return {data:known.profile,error:null,known};
 const {data,error}=await db.from('profiles').select('is_disabled,role').eq('id',account).maybeSingle();
 return {data,error,known:null};
}
/** getApiAdmin for a route that has just read the account with proProfile. */
export const proAdmin=(profile:{known:ProPermission|null}):Promise<boolean>=>getApiAdminKnown(profile.known);
