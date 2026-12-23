import {createAdminClient} from '@/lib/supabase/admin';
import {DIRECTORY_LISTINGS_ENABLED,healthSearchAllowed,isHealthSearchVertical,isListingSearchVertical,withoutDisabledFacetValues,DIR_ENABLED} from '@/lib/directory/feature-flags';
import {enforceRateLimit,enforceRateLimitKey} from '@/lib/rate-limit';
import {peekPublicRpc,publicRpc,type EdgeCacheState} from '@/lib/edge-cache/public-rpc';
import {readDirectoryCopy} from '@/lib/directory/d1';
import {parseSearchParams,type DirectoryFacets} from '@/lib/directory/search-schemas';

// Multivertical F6 (LOCAL development only): GET /api/directorio/facets → dir_facets (disjunctive counts).
// Same parameters as /api/directorio/search (sort/cursor/limit are ignored). Facets cost several scans, so the
// limit is tighter and the cache a little longer than search. In-memory limits are per instance (not valid on Workers).
export const dynamic='force-dynamic';
const base={'X-Content-Type-Options':'nosniff','Referrer-Policy':'no-referrer'};
const fail=(status:number,reason:string,error:string)=>Response.json({error,reason},{status,headers:{...base,'Cache-Control':'no-store'}});

export async function GET(req:Request){
 if(!DIR_ENABLED)return new Response(null,{status:404,headers:base});
 const parsed=parseSearchParams(new URL(req.url).searchParams,{facets:true});
 // IO budget (2026-11-29): cached counts (public-rpc.ts) are served before the limits (each limit is a database
 // write). Never shared for counts near the person's own location.
 const args=parsed.ok?{p_vertical:parsed.vertical,p_q:parsed.q,p_filters:parsed.filters,p_lat:parsed.lat,p_lng:parsed.lng,p_radius_km:parsed.radiusKm}:null;
 const shared=!!parsed.ok&&parsed.lat==null&&(DIRECTORY_LISTINGS_ENABLED||!isListingSearchVertical(parsed.vertical))&&(!isHealthSearchVertical(parsed.vertical)||healthSearchAllowed(parsed.filters));
 if(shared&&args){const hit=await peekPublicRpc<DirectoryFacets>('dir_facets',args,{freshSeconds:120});if(hit?.data)return ok(hit.data,hit.cache);}
 const limited=await enforceRateLimit(req,'dir-facets',30,60_000);if(limited)return limited;
 if(!parsed.ok)return fail(400,parsed.reason,parsed.reason==='vertical'?'Elija una sección.':'Revise los filtros.');
 // Classified listings (vehiculos/inmuebles) are OFF by owner decision: the section does not exist publicly.
 if(!DIRECTORY_LISTINGS_ENABLED&&isListingSearchVertical(parsed.vertical))return fail(404,'vertical','Esta sección no está disponible.');
 if(isHealthSearchVertical(parsed.vertical)&&!healthSearchAllowed(parsed.filters))return fail(404,'vertical','Esta sección no está disponible.');
 const global=await enforceRateLimitKey('dir-facets:'+parsed.vertical,600,60_000);if(global)return global;
 const r=shared?await publicRpc<DirectoryFacets>('dir_facets',args!,{freshSeconds:120}):{...await readDirectoryCopy('dir_facets',args!)??await createAdminClient().rpc('dir_facets',args!),cache:'BYPASS' as const};
 const {data,error}=r;
 if(error){
  const code=(error as {code?:string}).code;
  if(code==='22023')return fail(400,'invalid','Revise los filtros.');
  console.error('[directorio/facets] failed',code);
  return fail(503,'unavailable','Los filtros no están disponibles en este momento.');
 }
 return ok(data as DirectoryFacets,r.cache);
}
function ok(raw:DirectoryFacets,cache:EdgeCacheState){
 const facets={...raw,facets:{...raw.facets,vertical:withoutDisabledFacetValues(raw.facets?.vertical)}};
 return Response.json(facets,{headers:{...base,'Cache-Control':'public, max-age=60, s-maxage=120, stale-while-revalidate=120','X-CCR-Edge-Cache':cache}});
}
