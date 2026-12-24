import 'server-only';
import type {SupabaseClient} from '@supabase/supabase-js';
import {openClaimsFromCopy} from './d1/claims';

/**
 * Claims this account opened that are still waiting (owner test 2026-12-21): a code not entered yet, or staff review.
 * Read from Supabase (dir_place_claims) or its private copy (docs/infra/reclamos-d1.md), never from the browser. They grant NOTHING: ownership exists only after the
 * code is verified or staff approve (dir_claim_finish → dir_place_managers). Read-only; any error → none.
 */
export type OpenClaim={slug:string;name:string;waitingCode:boolean};
const CODE_METHODS=new Set(['email_listed','email_domain','phone_listed']);
export async function openClaims(db:SupabaseClient,userId:string):Promise<OpenClaim[]>{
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
