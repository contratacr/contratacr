import {markDegradedRender} from '../supabase/bounded-fetch';
import {notePlaceGone} from './gone-marks';

// The cache rules of public-rpc.ts (header there), without the server-only database client: tests load this file.
export type EdgeCacheState='HIT'|'STALE'|'MISS'|'BYPASS';
export type RpcError={code?:string;message?:string}|null;
/** `ageSeconds`: how old the answer is (0 when it was just read). */
export type CachedRpc<T>={data:T|null;error:RpcError;cache:EdgeCacheState;ageSeconds?:number};
export type PublicRpcOptions={freshSeconds:number;maxStaleSeconds?:number;/** How old an answer may be used when the database fails (default 6 h). */maxErrorSeconds?:number;
 /** Also keep the last good answer outside the data center (R2), and serve it, at most this old, when this data center has none:
  * nobody waits for a cold database, and one refresh runs behind. Only for a few fixed calls (one object per call). */lastGoodSeconds?:number;
 /** With `lastGoodSeconds`: all data centers share one refresh. The copy outside is rewritten every time, and a data center whose
  * own answer got old takes that copy, if it is still fresh, instead of asking the database again. */sharedRefresh?:boolean};

/** Where the last good answers live between data centers and deploys (R2; null when there is none, as in development). */
export type LastGoodStore={get(key:string):Promise<string|null>;/** When the kept answer was written, ms; null = none. */writtenAt(key:string):Promise<number|null>;put(key:string,value:string):Promise<unknown>;delete(key:string):Promise<unknown>};

/** What the cache needs from the server: the database call and work that outlives the answer. */
export type RpcSource={call(name:string,args:Record<string,unknown>):Promise<{data:unknown;error:RpcError}>;later(work:Promise<unknown>,label:string):void;lastGood?():Promise<LastGoodStore|null>};

const VERSION='v1';
const KEEP_SECONDS=86_400;// as long as the longest lastGoodSeconds
const ERROR_SECONDS=21_600;
const STORED_AT='x-ccr-stored-at';
const GONE_SECONDS=2*KEEP_SECONDS;
const goneKey=(key:Request)=>new Request(key.url+'/gone');
// The object outside the data center is rewritten at most this often: every data center refreshes the same call.
const LAST_GOOD_REWRITE_MS=600_000;
const lastGoodKey=(key:Request)=>'public-rpc'+new URL(key.url).pathname.replace(/^\/__ccr-edge-cache/,'');
const refreshing=new Map<string,Promise<unknown>>();
// One refresh per data center at a time, and none for a minute after one that failed: on a slow database every visit used to
// send the same heavy read again (2026-12-22).
const ATTEMPT_SECONDS=60;
const attemptKey=(key:Request)=>new Request(key.url+'/attempt');
async function claimRefresh(cache:Cache,key:Request):Promise<boolean>{
 try{
  if(await cache.match(attemptKey(key)))return false;
  await cache.put(attemptKey(key),new Response('1',{headers:{'Cache-Control':`public, max-age=${ATTEMPT_SECONDS}`}}));
 }catch{/* without the mark the refresh runs as before */}
 return true;
}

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


async function call<T>(source:RpcSource,name:string,args:Record<string,unknown>):Promise<{data:T|null;error:RpcError}>{
 const r=await source.call(name,args);
 return {data:(r.data??null) as T|null,error:r.error??null};
}

async function store(cache:Cache,key:Request,data:unknown,startedAt:number){
 await cache.put(key,new Response(JSON.stringify(data),{headers:{'Content-Type':'application/json','Cache-Control':`public, max-age=${KEEP_SECONDS}`,[STORED_AT]:String(startedAt)}}));
}

/** The database says there is nothing. A mark with the time (not only a delete): a read that started before it and ends after
 * it stores an answer that is already dead. */
async function noteGone(cache:Cache,key:Request){
 await cache.put(goneKey(key),new Response('gone',{headers:{'Cache-Control':`public, max-age=${GONE_SECONDS}`,[STORED_AT]:String(Date.now())}}));
 await cache.delete(key);
}

/** May this kept answer stand in for a failing database? Not if it started before a clean «nothing», or if that cannot be known. */
async function alive(cache:Cache,key:Request,storedAt:number):Promise<boolean>{
 try{
  const mark=await cache.match(goneKey(key));
  return !mark||storedAt>(Number(mark.headers.get(STORED_AT))||Infinity);
 }catch{return false;}
}

/** A copy from outside the data center is kept here with its own age: it stays as usable as it was there, until its refresh ends. */
const maxStale=(opts:PublicRpcOptions)=>Math.max(opts.maxStaleSeconds??opts.freshSeconds*10,opts.lastGoodSeconds??0);

/** Only good answers get here. Its own failure never matters to the page. */
async function keepLastGood(source:RpcSource,key:Request,data:unknown,startedAt:number,always=false){
 try{
  const kept=await source.lastGood?.();if(!kept)return;
  const at=always?null:await kept.writtenAt(lastGoodKey(key));
  if(at!=null&&Date.now()-at<LAST_GOOD_REWRITE_MS)return;
  await kept.put(lastGoodKey(key),JSON.stringify({at:startedAt,data}));
 }catch(e){console.warn('[public-rpc] last good answer not kept',e instanceof Error?e.message:e);}
}

async function readLastGood(source:RpcSource,key:Request,maxSeconds:number):Promise<{data:unknown;ageSeconds:number;storedAt:number}|null>{
 try{
  const kept=await source.lastGood?.();const text=kept?await kept.get(lastGoodKey(key)):null;if(!text)return null;
  const {at,data}=JSON.parse(text) as {at:number;data:unknown},ageSeconds=(Date.now()-at)/1000;
  return data!=null&&Number.isFinite(ageSeconds)&&ageSeconds<maxSeconds?{data,ageSeconds,storedAt:at}:null;
 }catch{return null;}
}

function refreshInBackground(source:RpcSource,cache:Cache,key:Request,name:string,args:Record<string,unknown>,opts:PublicRpcOptions){
 if(refreshing.has(key.url))return;
 const work=claimRefresh(cache,key).then(async mine=>{
  if(!mine)return;
  if(opts.sharedRefresh&&opts.lastGoodSeconds){
   const good=await readLastGood(source,key,opts.freshSeconds);
   if(good&&await alive(cache,key,good.storedAt)){await store(cache,key,good.data,good.storedAt);await cache.delete(attemptKey(key)).catch(()=>false);return;}
  }
  const startedAt=Date.now()-1,r=await source.call(name,args);
  if(r.error)return;
  await cache.delete(attemptKey(key)).catch(()=>false);
  if(r.data==null)return Promise.all([noteGone(cache,key),opts.lastGoodSeconds?source.lastGood?.().then(k=>k?.delete(lastGoodKey(key))):undefined]);
  return Promise.all([store(cache,key,r.data,startedAt),opts.lastGoodSeconds?keepLastGood(source,key,r.data,startedAt,opts.sharedRefresh):undefined]);
 }).finally(()=>refreshing.delete(key.url));
 refreshing.set(key.url,work);
 source.later(work,'edge-cache refresh '+name);
}

async function lookup(cache:Cache,key:Request):Promise<{data:unknown;ageSeconds:number;storedAt:number}|null>{
 try{
  const hit=await cache.match(key);if(!hit)return null;
  const at=Number(hit.headers.get(STORED_AT))||0;
  return {data:await hit.json(),ageSeconds:(Date.now()-at)/1000,storedAt:at};
 }catch{return null;}
}

/** A cached answer that may be served without touching the database (fresh, or stale with a background refresh).
 * null when there is none: the caller then applies its own limits and calls publicRpc. */
export async function peekThroughCache<T>(source:RpcSource,name:string,args:Record<string,unknown>,opts:PublicRpcOptions):Promise<CachedRpc<T>|null>{
 const cache=edgeCache();if(!cache)return null;
 const key=await cacheKey(name,args),found=await lookup(cache,key);
 if(!found)return null;
 if(found.ageSeconds<opts.freshSeconds)return {data:found.data as T,error:null,cache:'HIT',ageSeconds:found.ageSeconds};
 if(found.ageSeconds<maxStale(opts)){refreshInBackground(source,cache,key,name,args,opts);return {data:found.data as T,error:null,cache:'STALE',ageSeconds:found.ageSeconds};}
 return null;
}

/** supabase.rpc(name,args) through the edge cache. Same {data,error} shape plus the cache state. */
export async function readThroughCache<T>(source:RpcSource,name:string,args:Record<string,unknown>,opts:PublicRpcOptions):Promise<CachedRpc<T>>{
 const cache=edgeCache();
 if(!cache)return {...await call<T>(source,name,args),cache:'BYPASS'};
 const key=await cacheKey(name,args),found=await lookup(cache,key);
 if(found&&found.ageSeconds<opts.freshSeconds)return {data:found.data as T,error:null,cache:'HIT',ageSeconds:found.ageSeconds};
 if(found&&found.ageSeconds<maxStale(opts)){refreshInBackground(source,cache,key,name,args,opts);return {data:found.data as T,error:null,cache:'STALE',ageSeconds:found.ageSeconds};}
 if(opts.lastGoodSeconds&&!found){
  const good=await readLastGood(source,key,opts.lastGoodSeconds);
  if(good&&await alive(cache,key,good.storedAt)){
   // Kept here with its own age, so the next visitors of this data center do not read it again.
   try{await store(cache,key,good.data,good.storedAt);}catch{/* the answer is still good */}
   if(good.ageSeconds>=opts.freshSeconds)refreshInBackground(source,cache,key,name,args,opts);
   return {data:good.data as T,error:null,cache:'STALE',ageSeconds:good.ageSeconds};
  }
 }
 const startedAt=Date.now()-1;
 const fresh=await call<T>(source,name,args).catch(e=>({data:null,error:{message:e instanceof Error?e.message:'fetch failed'}}));
 if(!fresh.error&&fresh.data!=null){
  try{await store(cache,key,fresh.data,startedAt);}catch{/* the answer is still good */}
  if(opts.lastGoodSeconds)source.later(keepLastGood(source,key,fresh.data,startedAt,opts.sharedRefresh),'edge-cache last good '+name);
  return {...fresh,cache:'MISS'};
 }
 // A clean «there is nothing» (place removed or hidden): an earlier answer must not come back in the next outage.
 if(!fresh.error){try{await noteGone(cache,key);if(name==='dir_place_public')await notePlaceGone(String(args.p_slug));}catch(e){console.error('[public-rpc] a removal could not be noted',name,e);}return {...fresh,cache:'MISS'};}
 // Database failing (IO budget, PGRST002, timeouts): an old good answer beats an error page. The page it goes into is not
 // one to keep (page-cache.ts), whatever kind of error it was.
 if(found&&found.ageSeconds<(opts.maxErrorSeconds??ERROR_SECONDS)&&await alive(cache,key,found.storedAt)){
  markDegradedRender(`kept:${name}`);
  console.warn('[public-rpc] database failing, kept answer used',name,fresh.error?.message);
  return {data:found.data as T,error:null,cache:'STALE',ageSeconds:found.ageSeconds};
 }
 return {...fresh,cache:'MISS'};
}

/** A database answer that carries its fingerprint, and leaves the answer out when the fingerprint is the one we sent. */
export type ChangedAnswer={v:string;[field:string]:unknown};
/** A long answer that must be right on every visit but almost never changes: the database is asked every time and sends it whole
 * only when it is not the one kept here. The kept copy is used only when the database has just said it is still the same, so
 * it can never show something removed. `ask` gets the fingerprint kept (null = none); `field` is where the answer comes. */
export async function readChangedOnly(ask:(known:string|null)=>Promise<{data:unknown;error:RpcError}>,name:string,args:Record<string,unknown>,field:string):Promise<{data:unknown;error:RpcError}>{
 const cache=edgeCache(),key=cache?await cacheKey(name+'/changed',args):null;
 const kept=cache&&key?(await lookup(cache,key))?.data as ChangedAnswer|undefined:undefined;
 let r=await ask(kept?.v??null);
 if(r.error||r.data==null)return {data:null,error:r.error};
 let answer=r.data as ChangedAnswer;
 if(answer[field]===undefined&&kept&&kept.v===answer.v)return {data:kept[field],error:null};
 if(answer[field]===undefined){// «the same» as something not at hand: ask for all of it
  r=await ask(null);
  if(r.error||r.data==null)return {data:null,error:r.error};
  answer=r.data as ChangedAnswer;
 }
 if(cache&&key)try{await store(cache,key,answer,Date.now());}catch{/* the answer is still good */}
 return {data:answer[field]??null,error:null};
}
