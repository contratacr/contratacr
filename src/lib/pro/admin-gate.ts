import {createServerClient} from '@supabase/ssr';
import {accountsFetch} from '@/lib/cuentas/puerta';
import type {NextRequest} from 'next/server';
import {hasAdminSessionMfa} from '@/lib/auth/admin-mfa-policy';
import type {GateFacts} from './request-gate';

// Pro «admins only» gate (owner 2026-12-14, PRO_ACCESS=admins, src/lib/pro/enabled.ts). Same meaning as getAdminAccess
// (src/lib/auth/admin.ts): verified session claims, profiles.role = 'admin', not disabled, TOTP second factor in this
// session. Edge-safe on purpose (no next-intl, react cache or redirect): it runs in the middleware for every Pro-only path.

export type AdminGateFacts={sub:string|null;claims:{aal?:unknown;amr?:unknown}|null;profile:{role?:unknown;is_disabled?:unknown}|null};
/** Pure decision, unit-tested (scripts/pro/admin-gate.test.mjs). */
export function adminGateAllows(facts:AdminGateFacts,now=Date.now()/1000):boolean{
 if(!facts.sub||!facts.claims||!facts.profile)return false;
 if(facts.profile.role!=='admin'||facts.profile.is_disabled===true)return false;
 return hasAdminSessionMfa(facts.claims,now);
}
const UUID=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
/** True only for a verified admin session. Any failure (no session, network, missing keys) answers false: fail closed. */
export async function isVerifiedAdminRequest(request:NextRequest,facts?:GateFacts|null):Promise<boolean>{
 // Asked with the rest of this request (request-gate.ts): the same decision over the same row.
 if(facts)return adminGateAllows({sub:facts.sub,claims:facts.claims,profile:facts.person.profile});
 const url=process.env.NEXT_PUBLIC_SUPABASE_URL,anon=process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY,service=process.env.SUPABASE_SERVICE_ROLE_KEY;
 if(!url||!anon||!service)return false;
 try{
  const supabase=createServerClient(url,anon,{global:{fetch:accountsFetch()},cookies:{getAll:()=>request.cookies.getAll(),setAll:()=>{}}});
  const {data,error}=await supabase.auth.getClaims();
  const claims=error?null:(data?.claims??null),sub=typeof claims?.sub==='string'&&UUID.test(claims.sub)?claims.sub:null;
  if(!sub)return false;
  const response=await fetch(`${url}/rest/v1/profiles?id=eq.${sub}&select=role,is_disabled`,{cache:'no-store',headers:{apikey:service,Authorization:'Bearer '+service,Accept:'application/json'}});
  if(!response.ok)return false;
  const rows=await response.json() as {role?:unknown;is_disabled?:unknown}[];
  return adminGateAllows({sub,claims,profile:Array.isArray(rows)?rows[0]??null:null});
 }catch{return false;}
}
