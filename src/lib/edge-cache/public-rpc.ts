import 'server-only';
import {createAdminClient} from '@/lib/supabase/admin';
import {DIRECTORY_READER_TIMEOUT_MS} from '@/lib/supabase/bounded-fetch';
import {despuesDeResponder} from '@/lib/after-response';
import {peekThroughCache,readThroughCache,type PublicRpcOptions,type RpcSource} from '@/lib/edge-cache/public-rpc-core';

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

const source:RpcSource={
 async call(name,args){
  const r=await createAdminClient({timeoutMs:DIRECTORY_READER_TIMEOUT_MS}).rpc(name,args);
  return {data:r.data??null,error:r.error??null};
 },
 later:despuesDeResponder,
};

/** A cached answer that may be served without touching the database (fresh, or stale with a background refresh).
 * null when there is none: the caller then applies its own limits and calls publicRpc. */
export const peekPublicRpc=<T>(name:string,args:Record<string,unknown>,opts:PublicRpcOptions)=>peekThroughCache<T>(source,name,args,opts);

/** supabase.rpc(name,args) through the edge cache. Same {data,error} shape plus the cache state. */
export const publicRpc=<T>(name:string,args:Record<string,unknown>,opts:PublicRpcOptions)=>readThroughCache<T>(source,name,args,opts);
