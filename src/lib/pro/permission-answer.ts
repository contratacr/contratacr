import type {ProGrant} from './access';

// The answer of pro_request_permission (851), read the same way by the routes (permission.ts) and by the middleware (request-gate.ts).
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
const KEYS=['account','banned','grant','module','on','profile'];
const plain=(v:unknown):v is Record<string,unknown>=>typeof v==='object'&&v!==null&&!Array.isArray(v);
const flag=(v:unknown):v is boolean|null=>v===null||typeof v==='boolean';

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
