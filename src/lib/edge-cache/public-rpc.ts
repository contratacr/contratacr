import 'server-only';
import {createAdminClient} from '@/lib/supabase/admin';
import {DIRECTORY_READER_TIMEOUT_MS} from '@/lib/supabase/bounded-fetch';
import {withPromiseTimeout} from '@/lib/promise-timeout';
import {despuesDeResponder} from '@/lib/after-response';
import {readCopy} from '@/lib/directory/read-directory';
import {businessFromCopy} from '@/lib/directory/d1/business';
import {placeFromCopy} from '@/lib/directory/d1/place';
import {pricesFromCopy} from '@/lib/directory/d1/prices';
import {cacheArgs,readWithShared} from '@/lib/directory/shared-kinds';
import {peekThroughCache,readChangedOnly,readThroughCache,type CachedRpc,type LastGoodStore,type PublicRpcOptions,type RpcError,type RpcSource} from '@/lib/edge-cache/public-rpc-core';

// Supabase IO budget (2026-11-29, docs/infra/supabase-io-budget.md): the public directory readers (dir_search,
// dir_facets, dir_section_filter_stats) are identical for every viewer and expensive (a section search reads every
// published place of the section: ~40k buffers and, before migration 591, a temp spill per call). Their answers are
// kept in the Cloudflare Cache API of the data center (caches.default, free on every plan, not replicated):
// - fresh for `freshSeconds` (HIT, no database call);
// - then served once more while one background refresh runs (STALE, stale-while-revalidate by hand: cache.match does
//   not honour that directive), up to `maxStaleSeconds`; older entries are only used when the database fails;
// - only successful answers are stored (never an error or an empty/degraded read).
// Only for RPCs that take no person, session or device: never pass an actor, a visitor key or a user location here.
// Outside the Worker (next dev, next start in CI) there is no caches.default and every call goes to the database.
export type {CachedRpc,EdgeCacheState} from '@/lib/edge-cache/public-rpc-core';

// The last good answers of the few calls that ask for it (`lastGoodSeconds`, 2026-12-22): caches.default is per data center and
// a quiet night empties it, so the first visitor waited for the whole cold database (11 s on /gasolineras in production).
// They live in the R2 bucket of the data cache (free tier; at most one write per call every 10 minutes, public-rpc-core.ts),
// outside the per-build prefix, so a deploy does not empty them.
type R2={get(key:string):Promise<{text():Promise<string>}|null>;head(key:string):Promise<{uploaded:Date}|null>;put(key:string,value:string):Promise<unknown>;delete(key:string):Promise<unknown>};
async function lastGood():Promise<LastGoodStore|null>{
 try{
  const {getCloudflareContext}=await import('@opennextjs/cloudflare');
  const r2=(getCloudflareContext().env as {NEXT_INC_CACHE_R2_BUCKET?:R2}).NEXT_INC_CACHE_R2_BUCKET;
  if(!r2)return null;
  return {
   get:async key=>withPromiseTimeout(r2.get(key).then(o=>o?o.text():null),1_500,'last good answer: read timeout'),
   writtenAt:async key=>(await r2.head(key))?.uploaded.getTime()??null,
   put:(key,value)=>r2.put(key,value),
   delete:key=>r2.delete(key),
  };
 }catch{return null;/* next dev, next start: no Worker */}
}

const SECTION_READERS=new Set(['dir_search','dir_facets','dir_section_filter_stats']);
// The brand with all its branches (~220 bytes each) is asked for on every visit of its page: the database sends it whole only when
// it changed (migration 796). While that function is not in the database, the whole brand as before.
let brandWholeUntil=0;
async function readBrand(args:Record<string,unknown>):Promise<{data:unknown;error:RpcError}>{
 const ask=async(name:string,a:Record<string,unknown>)=>{const r=await createAdminClient({timeoutMs:DIRECTORY_READER_TIMEOUT_MS}).rpc(name,a);return {data:(r.data??null) as unknown,error:(r.error??null) as RpcError};};
 if(Date.now()>=brandWholeUntil){
  const r=await readChangedOnly(known=>ask('dir_brand_public_if_changed',{...args,p_known:known}),'dir_brand_public',args,'brand');
  if(r.error?.code!=='PGRST202')return r;
  brandWholeUntil=Date.now()+300_000;
 }
 return ask('dir_brand_public',args);
}
const source:RpcSource={
 lastGood,
 async call(name,args){
  // Photos, brands, the page of a place and prices from their private copies (docs/infra/ficha-d1.md, negocio-d1.md, precios-d1.md; off by default): behind this
  // cache, like the database.
  const own=await placeFromCopy(name,args)??await businessFromCopy(name,args)??await pricesFromCopy(name,args);if(own)return own;
  if(name==='dir_brand_public')return readBrand(args);
  // The copy in Cloudflare D1 first (docs/infra/directorio-d1.md; off by default): null = not there, ask the database.
  const copy=await readCopy(name,args);if(copy)return copy;
  return readWithShared(async(n,a)=>{
   const r=await createAdminClient(SECTION_READERS.has(n)?{directory:true}:{timeoutMs:DIRECTORY_READER_TIMEOUT_MS}).rpc(n,a);
   return {data:r.data??null,error:r.error??null};
  },name,args);
 },
 later:despuesDeResponder,
};

/** A cached answer that may be served without touching the database (fresh, or stale with a background refresh).
 * null when there is none: the caller then applies its own limits and calls publicRpc. */
export const peekPublicRpc=<T>(name:string,args:Record<string,unknown>,opts:PublicRpcOptions)=>peekThroughCache<T>(source,name,cacheArgs(name,args),opts);

/** supabase.rpc(name,args) through the edge cache. Same {data,error} shape plus the cache state. */
export async function publicRpc<T>(name:string,args:Record<string,unknown>,opts:PublicRpcOptions):Promise<CachedRpc<T>>{
 // A list of places from the D1 copy costs a few rows and is never kept: a place that was hidden is out of the next answer.
 // Counts and filter data (no places in them) keep their cache, whatever answers them.
 if(name==='dir_search'){const copy=await readCopy(name,args);if(copy)return {data:copy.data as T,error:null,cache:'BYPASS',ageSeconds:0};}
 return readThroughCache<T>(source,name,cacheArgs(name,args),opts);
}

/** The same cache for a public answer computed from several reads (`name` is its key, unique and versioned). `read` throws when
 * any of them failed, so a partial answer is never kept. Throws when there is neither a new answer nor a kept one. */
export async function publicValue<T>(name:string,read:()=>Promise<T>,opts:PublicRpcOptions):Promise<T>{
 const own:RpcSource={...source,call:async()=>{try{return {data:await read(),error:null};}catch(e){return {data:null,error:{message:e instanceof Error?e.message:'read failed'}};}}};
 const r=await readThroughCache<T>(own,name,{},opts);
 if(r.error||r.data==null)throw new Error(r.error?.message??name);
 return r.data;
}
