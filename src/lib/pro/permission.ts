import type {SupabaseClient} from '@supabase/supabase-js';
import {getApiAdminKnown} from '@/lib/auth/admin-known';
import type {ProGrant} from './access';

// What a request to /api/pro asks about the account, in one question (docs/infra/pro-permiso-una-pregunta.md, migration 851). Off by default.
// The function answers the same rows the routes read one by one (profiles, professionals, pro_memberships and, when asked, pro_has_module); every
// rule is still decided by the code that decided it before, over that answer. `null` means "ask as always": variable off, switch off, function
// missing, error, or an answer that is not exactly the expected one. Nothing is kept between requests.

export type ProPermission={
 /** The account that was asked about: the one of the verified session, or the owner the gate signed for a team member. */
 account:string;
 profile:{role:string;is_disabled:boolean|null;is_provider:boolean|null}|null;
 /** professionals.is_banned of that account; false without a business. */
 banned:boolean;
 grant:ProGrant;
 /** pro_has_module, only when a module was asked about. */
 module:boolean|null;
};
const UUID=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const KEYS=['account','banned','grant','module','on','profile'];
const plain=(v:unknown):v is Record<string,unknown>=>typeof v==='object'&&v!==null&&!Array.isArray(v);
const flag=(v:unknown):v is boolean|null=>v===null||typeof v==='boolean';

export const proPermissionOn=()=>process.env.PRO_PERMISSION_ONE_QUESTION==='1';

/** The answer of pro_request_permission, only if it is whole and about this account. Anything else is no answer. */
export function readProPermission(data:unknown,account:string,withModule:boolean):ProPermission|null{
 if(!plain(data)||data.on!==true||Object.keys(data).sort().join()!==KEYS.join())return null;
 if(data.account!==account||typeof data.banned!=='boolean')return null;
 const {profile,grant,module}=data;
 if(profile!==null&&(!plain(profile)||Object.keys(profile).sort().join()!=='is_disabled,is_provider,role'||typeof profile.role!=='string'||!profile.role||!flag(profile.is_disabled)||!flag(profile.is_provider)))return null;
 if(grant!==null&&(!plain(grant)||Object.keys(grant).sort().join()!=='expires_at,status'||typeof grant.status!=='string'||grant.expires_at!==null&&typeof grant.expires_at!=='string'))return null;
 if(withModule?typeof module!=='boolean':module!==null)return null;
 return {account,profile:profile as ProPermission['profile'],banned:data.banned,grant:grant as ProGrant,module:module as boolean|null};
}

/** One question for this account. `account` must come from the verified session, never from the request. Null: ask as always. */
export async function proPermission(db:Pick<SupabaseClient,'rpc'>,account:string,module?:string):Promise<ProPermission|null>{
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
