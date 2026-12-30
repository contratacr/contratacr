import 'server-only';
import type {SupabaseClient} from '@supabase/supabase-js';
import {openClaimsFromCopy} from './d1/claims';
import {sealedFirst} from '@/lib/contact/parts';

/**
 * Claims this account opened that are still waiting (owner test 2026-12-21): a code not entered yet, or staff review.
 * Read from Supabase (dir_place_claims) or its private copy (docs/infra/reclamos-d1.md), never from the browser. They grant NOTHING: ownership exists only after the
 * code is verified or staff approve (dir_claim_finish → dir_place_managers). Read-only; any error → none.
 */
export type OpenClaim={slug:string;name:string;waitingCode:boolean};
const CODE_METHODS=new Set(['email_listed','email_domain','phone_listed']);
export async function openClaims(db:SupabaseClient,userId:string):Promise<OpenClaim[]>{
 // First what they sent and Supabase does not have yet (docs/infra/negocio-primero-d1.md): one that arrives now is already in the others.
 const waits=await claimsOnTheirWay(userId),rest=await claimsHere(db,userId);
 return waits.length?[...waits,...rest.filter(c=>!waits.some(w=>w.slug===c.slug))]:rest;
}
/** Only for whoever sent them. */
export const claimsOnTheirWay=async(userId:string):Promise<OpenClaim[]>=>sealedFirst('claims')?(await import('./reclamo-primero')).claimsWaiting(userId).catch(()=>[]):[];
async function claimsHere(db:SupabaseClient,userId:string):Promise<OpenClaim[]>{
 try{
  const copied=await openClaimsFromCopy(userId);
  if(copied)return copied.filter((c,i)=>copied.findIndex(x=>x.slug===c.slug)===i).map(c=>({slug:c.slug,name:c.name,waitingCode:CODE_METHODS.has(c.method)}));
  const c=await db.from('dir_place_claims').select('place_id,status,method').eq('claimant_id',userId).in('status',['open','code_sent']).order('created_at',{ascending:false}).limit(5);
  const rows=(c.data??[]) as {place_id:string;status:string;method:string}[];if(c.error||!rows.length)return [];
  const p=await db.from('dir_places').select('id,slug,name').in('id',[...new Set(rows.map(r=>r.place_id))]);
  const byId=new Map(((p.data??[]) as {id:string;slug:string;name:string}[]).map(x=>[x.id,x]));
  const seen=new Set<string>(),out:OpenClaim[]=[];
  for(const r of rows){const x=byId.get(r.place_id);if(!x||seen.has(x.slug))continue;seen.add(x.slug);out.push({slug:x.slug,name:x.name,waitingCode:CODE_METHODS.has(r.method)});}
  return out;
 }catch{return [];}
}

export type ClaimToFinish={claimId:string;method:'email_listed'|'email_domain'|'phone_listed'};
/** The claim that `userId` (from the session) left waiting for its code on that place, or null: somebody else's, one under staff review and a
 * closed one never come back. Always from the database. It grants nothing: sending and checking the code verify the account again (dir_claim_*_code). */
export async function claimToFinish(db:SupabaseClient,userId:string,slug:string):Promise<ClaimToFinish|null>{
 try{
  const p=await db.from('dir_places').select('id').eq('slug',slug).maybeSingle(),place=(p.data as {id:string}|null)?.id;if(p.error||!place)return null;
  const c=await db.from('dir_place_claims').select('id,method').eq('place_id',place).eq('claimant_id',userId).in('status',['open','code_sent']).in('method',[...CODE_METHODS]).limit(1).maybeSingle();
  const row=c.data as {id:string;method:ClaimToFinish['method']}|null;return c.error||!row?null:{claimId:row.id,method:row.method};
 }catch{return null;}
}
