import 'server-only';

// Supabase IO budget (2026-11-29, docs/infra/supabase-io-budget.md): small markers and approximate counters kept in the
// Cloudflare Cache API of the data center (caches.default; free, not replicated, may be evicted at any time). Used to
// answer repeated telemetry (the place activity beacon) without a database write. They are an optimisation only: the
// database keeps the exact rule (one count per device, place, metric and day). Outside the Worker every helper answers
// «unknown» (null/false) and the caller falls back to the database.
const STORED_AT='x-ccr-stored-at';

function edgeCache():Cache|null{
 try{return (globalThis as unknown as {caches?:{default?:Cache}}).caches?.default??null;}catch{return null;}
}
function keyOf(name:string):Request{
 const app=(process.env.NEXT_PUBLIC_APP_URL||'https://contratacr.com').replace(/\/$/,'');
 return new Request(`${app}/__ccr-edge-cache/v1/mark/${name}`);
}

/** True when the marker exists (and has not expired). */
export async function edgeMarkExists(name:string):Promise<boolean>{
 const cache=edgeCache();if(!cache)return false;
 try{return !!(await cache.match(keyOf(name)));}catch{return false;}
}
/** Writes the marker for `seconds`. Never throws. */
export async function edgeMarkSet(name:string,seconds:number):Promise<void>{
 const cache=edgeCache();if(!cache)return;
 try{await cache.put(keyOf(name),new Response('1',{headers:{'Cache-Control':`public, max-age=${Math.max(1,Math.trunc(seconds))}`}}));}catch{/* optional */}
}
/** Approximate fixed-window counter (read, add one, write; not atomic). Returns the count including this call, or null
 * when there is no edge cache. Good enough to cut abusive bursts of one device before the database. */
export async function edgeWindowHit(name:string,windowSeconds:number):Promise<number|null>{
 const cache=edgeCache();if(!cache)return null;
 const win=Math.floor(Date.now()/1000/windowSeconds),key=keyOf(`${name}/${win}`);
 try{
  const prev=await cache.match(key),n=(prev?Number(await prev.text())||0:0)+1;
  await cache.put(key,new Response(String(n),{headers:{'Cache-Control':`public, max-age=${windowSeconds*2}`,[STORED_AT]:String(Date.now())}}));
  return n;
 }catch{return null;}
}
