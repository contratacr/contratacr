import 'server-only';
import {createAdminClient} from '@/lib/supabase/admin';
import {despuesDeResponder} from '@/lib/after-response';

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
export type EdgeCacheState='HIT'|'STALE'|'MISS'|'BYPASS';
type RpcError={code?:string;message?:string}|null;
export type CachedRpc<T>={data:T|null;error:RpcError;cache:EdgeCacheState};
type Opts={freshSeconds:number;maxStaleSeconds?:number};

const VERSION='v1';
const KEEP_SECONDS=86_400;
const STORED_AT='x-ccr-stored-at';
const refreshing=new Map<string,Promise<unknown>>();

function edgeCache():Cache|null{
 try{return (globalThis as unknown as {caches?:{default?:Cache}}).caches?.default??null;}catch{return null;}
}

/** Same JSON for the same arguments whatever the key order (filters come from URL parsing). */
export function stableJson(value:unknown):string{
 if(Array.isArray(value))return '['+value.map(stableJson).join(',')+']';
 if(value&&typeof value==='object')return '{'+Object.keys(value as object).sort().filter(k=>(value as Record<string,unknown>)[k]!==undefined)
  .map(k=>JSON.stringify(k)+':'+stableJson((value as Record<string,unknown>)[k])).join(',')+'}';
 return JSON.stringify(value??null);
}

async function sha256Hex(text:string){
 const d=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(text));
 return Array.from(new Uint8Array(d),b=>b.toString(16).padStart(2,'0')).join('');
}

/** Cache key: an URL of this deployment's own host (test and production share the zone, so the host and the Supabase
 * project are part of the key), never shown to anyone. */
async function cacheKey(name:string,args:Record<string,unknown>):Promise<Request>{
 const app=(process.env.NEXT_PUBLIC_APP_URL||'https://contratacr.com').replace(/\/$/,'');
 const db=process.env.NEXT_PUBLIC_SUPABASE_URL||'';
 return new Request(`${app}/__ccr-edge-cache/${VERSION}/rpc/${name}/${await sha256Hex(db+'|'+name+'|'+stableJson(args))}`);
}

async function callRpc<T>(name:string,args:Record<string,unknown>):Promise<{data:T|null;error:RpcError}>{
 const r=await createAdminClient().rpc(name,args);
 return {data:(r.data??null) as T|null,error:(r.error as RpcError)??null};
}

async function store(cache:Cache,key:Request,data:unknown){
 await cache.put(key,new Response(JSON.stringify(data),{headers:{'Content-Type':'application/json','Cache-Control':`public, max-age=${KEEP_SECONDS}`,[STORED_AT]:String(Date.now())}}));
}

function refreshInBackground(cache:Cache,key:Request,name:string,args:Record<string,unknown>){
 if(refreshing.has(key.url))return;
 const work=callRpc(name,args).then(r=>{if(!r.error&&r.data!=null)return store(cache,key,r.data);}).finally(()=>refreshing.delete(key.url));
 refreshing.set(key.url,work);
 despuesDeResponder(work,'edge-cache refresh '+name);
}

async function lookup(cache:Cache,key:Request):Promise<{data:unknown;ageSeconds:number}|null>{
 try{
  const hit=await cache.match(key);if(!hit)return null;
  const at=Number(hit.headers.get(STORED_AT));
  return {data:await hit.json(),ageSeconds:Number.isFinite(at)?(Date.now()-at)/1000:KEEP_SECONDS};
 }catch{return null;}
}

/** A cached answer that may be served without touching the database (fresh, or stale with a background refresh).
 * null when there is none: the caller then applies its own limits and calls publicRpc. */
export async function peekPublicRpc<T>(name:string,args:Record<string,unknown>,opts:Opts):Promise<CachedRpc<T>|null>{
 const cache=edgeCache();if(!cache)return null;
 const key=await cacheKey(name,args),found=await lookup(cache,key);
 if(!found)return null;
 if(found.ageSeconds<opts.freshSeconds)return {data:found.data as T,error:null,cache:'HIT'};
 if(found.ageSeconds<(opts.maxStaleSeconds??opts.freshSeconds*10)){refreshInBackground(cache,key,name,args);return {data:found.data as T,error:null,cache:'STALE'};}
 return null;
}

/** supabase.rpc(name,args) through the edge cache. Same {data,error} shape plus the cache state. */
export async function publicRpc<T>(name:string,args:Record<string,unknown>,opts:Opts):Promise<CachedRpc<T>>{
 const cache=edgeCache();
 if(!cache)return {...await callRpc<T>(name,args),cache:'BYPASS'};
 const key=await cacheKey(name,args),found=await lookup(cache,key);
 if(found&&found.ageSeconds<opts.freshSeconds)return {data:found.data as T,error:null,cache:'HIT'};
 if(found&&found.ageSeconds<(opts.maxStaleSeconds??opts.freshSeconds*10)){refreshInBackground(cache,key,name,args);return {data:found.data as T,error:null,cache:'STALE'};}
 const fresh=await callRpc<T>(name,args).catch(e=>({data:null,error:{message:e instanceof Error?e.message:'fetch failed'}}));
 if(!fresh.error&&fresh.data!=null){
  try{await store(cache,key,fresh.data);}catch{/* the answer is still good */}
  return {...fresh,cache:'MISS'};
 }
 // Database failing (IO budget, PGRST002, timeouts): an old good answer beats an error page.
 if(found)return {data:found.data as T,error:null,cache:'STALE'};
 return {...fresh,cache:'MISS'};
}
