import 'server-only';
import type {SearchSort} from './search-schemas';
import {createAdminClient} from '@/lib/supabase/admin';
import {publicRpc} from '@/lib/edge-cache/public-rpc';
import {markDegradedRender,DIRECTORY_READER_TIMEOUT_MS} from '@/lib/supabase/bounded-fetch';
import {parseSectionParams,type DirectoryFacets,type DirectorySearchResult,type SearchParseError,type SearchVertical} from './search-schemas';
import {healthSearchAllowed,isHealthSearchVertical,withoutDisabledFacetValues,withoutDisabledVerticals} from './feature-flags';

// LOCAL PRO ONLY (multivertical F6): server-side search for the section pages (/restaurantes, /vehiculos, …).
// Same reader as /api/directorio/search (dir_search + dir_facets through the service role); the section is fixed by
// the page, never taken from the URL. Public data only; order never depends on payment (see /como-ordenamos).
export type SearchPageParams=Record<string,string|string[]|undefined>;
export type DirectorySearchPage=
 |{ok:true;values:Record<string,string|undefined>;result:DirectorySearchResult;facets:DirectoryFacets|null;/** «Buscar en esta zona» found nothing: the reach was widened to this many km around the map's centre. */widenedKm?:number}
 |{ok:false;values:Record<string,string|undefined>;reason:SearchParseError['reason']|'unavailable'};

/** URL values the form and the «Ver más» link keep (single values only; `vertical`/`locale` are set by the page). */
export function searchValues(sp:SearchPageParams):Record<string,string|undefined>{
 return Object.fromEntries(Object.entries(sp).flatMap(([k,v])=>typeof v==='string'&&v!==''&&k!=='vertical'&&k!=='locale'?[[k,v]]:[]));
}

export async function loadDirectorySearch(vertical:SearchVertical,sp:SearchPageParams,opts?:{defaultSort?:SearchSort}):Promise<DirectorySearchPage>{
 const raw=searchValues(sp),params=new URLSearchParams(raw as Record<string,string>);
 params.set('vertical',vertical);
 // Section pages open on «Mejor calificados» like the professionals search (owner 2026-11-26); `values` keeps no sort.
 if(opts?.defaultSort&&!params.get('sort'))params.set('sort',opts.defaultSort);
 // Campaign tags and parameters this section does not read are ignored (search-schemas.ts parseSectionParams); the form and
 // «Ver más» keep only what was used.
 const {parsed,kept}=parseSectionParams(params);
 const values=Object.fromEntries(Object.entries(raw).filter(([k,v])=>kept.get(k)===v));
 if(!parsed.ok)return {ok:false,values,reason:parsed.reason};
 // Launch flag: the health section is off (feature-flags.ts) → the page itself answers 404; never query it here. Only the
 // public kinds (Ópticas, ?kind=optician) are served then.
 if(isHealthSearchVertical(parsed.vertical)&&!healthSearchAllowed(parsed.filters))return {ok:false,values,reason:'invalid'};
 const searchArgs={p_vertical:parsed.vertical,p_q:parsed.q,p_filters:parsed.filters,p_lat:parsed.lat,p_lng:parsed.lng,
  p_radius_km:parsed.radiusKm,p_sort:parsed.sort,p_cursor:parsed.cursor,p_limit:parsed.limit};
 const facetArgs={p_vertical:parsed.vertical,p_q:parsed.q,p_filters:parsed.filters,p_lat:parsed.lat,p_lng:parsed.lng,p_radius_km:parsed.radiusKm};
 // IO budget (2026-11-29): same answer for every viewer → edge cache (public-rpc.ts). A search near the person's own
 // location (lat/lng in the URL) or in a map area (bbox, which sets the same centre) is not shared: straight to the database.
 const db=createAdminClient({timeoutMs:DIRECTORY_READER_TIMEOUT_MS}),near=parsed.lat!=null;
 const [search,facets]=await Promise.all([
  near?db.rpc('dir_search',searchArgs):publicRpc('dir_search',searchArgs,{freshSeconds:60}),
  near?db.rpc('dir_facets',facetArgs):publicRpc('dir_facets',facetArgs,{freshSeconds:120}),
 ]);
 if(search.error){
  if((search.error as {code?:string}).code==='22023')return {ok:false,values,reason:'invalid'};
  console.error('[directorio] search failed',(search.error as {code?:string}).code);
  // «La búsqueda no está disponible» is a 200 page without the list: never keep it, and prefer an earlier copy.
  markDegradedRender("search:degraded");
  return {ok:false,values,reason:'unavailable'};
 }
 let result=search.data as DirectorySearchResult,rawFacets=facets.error?null:facets.data as DirectoryFacets,widenedKm:number|undefined;
 // «Buscar en esta zona» with nothing in the visible map (owner 2026-12-10, «casi nunca hay cosas cerca»): first page only,
 // widen around the same centre (about a canton, then a province) and say so on the page, instead of an empty list.
 if(parsed.area&&!parsed.cursor&&!result.items.length&&parsed.lat!=null){
  for(const km of [10,25,60]){
   if(parsed.radiusKm!=null&&km<=parsed.radiusKm)continue;
   const wider=await db.rpc('dir_search',{...searchArgs,p_radius_km:km,p_sort:'distance'});
   if(wider.error)break;
   const found=wider.data as DirectorySearchResult;
   if(found.items.length){
    result=found;widenedKm=km;
    const wf=await db.rpc('dir_facets',{...facetArgs,p_radius_km:km});rawFacets=wf.error?rawFacets:wf.data as DirectoryFacets;
    break;
   }
  }
 }
 // A map area (bbox) measures from the centre of the map, not from the person: no «a 2 km» on the cards then.
 const items=withoutDisabledVerticals(result.items).map(it=>parsed.area?{...it,distanceKm:null}:it);
 return {ok:true,values,result:{...result,items},facets:rawFacets?{...rawFacets,facets:{...rawFacets.facets,vertical:withoutDisabledFacetValues(rawFacets.facets?.vertical)}}:null,...(widenedKm?{widenedKm}:{})};
}

/** ES/EN text for a search that could not run (bad filters, stale cursor, database down). */
export function searchProblemText(reason:Extract<DirectorySearchPage,{ok:false}>['reason'],en:boolean){
 const t=(es:string,english:string)=>en?english:es;
 switch(reason){
  case 'location':return t('Revise la ubicación o la distancia.','Please check the location or the distance.');
  case 'cursor':return t('La página solicitada ya no es válida. Vuelva a buscar.','That page is no longer valid. Please search again.');
  case 'sort':return t('Ese orden no está disponible en esta sección.','That order is not available in this section.');
  case 'product':return t('Escriba un producto para filtrar u ordenar por precio.','Please type a product to filter or sort by price.');
  case 'unavailable':return t('La búsqueda no está disponible en este momento. Intente de nuevo en unos minutos.','Search is not available right now. Please try again in a few minutes.');
  default:return t('Revise los filtros e intente de nuevo.','Please check the filters and try again.');
 }
}

/** Cheap total of places for a section with the same parameters the section page reads (dir_facets only, no list). null on any problem. */
export async function countDirectoryPlaces(vertical:SearchVertical,sp:SearchPageParams):Promise<number|null>{
 try{
  const params=new URLSearchParams(searchValues(sp) as Record<string,string>);params.set('vertical',vertical);
  const {parsed}=parseSectionParams(params,{facets:true});
  if(!parsed.ok)return null;
  if(isHealthSearchVertical(parsed.vertical)&&!healthSearchAllowed(parsed.filters))return null;
  const args={p_vertical:parsed.vertical,p_q:parsed.q,p_filters:parsed.filters,p_lat:parsed.lat,p_lng:parsed.lng,p_radius_km:parsed.radiusKm};
  const {data,error}=parsed.lat!=null?await createAdminClient({timeoutMs:DIRECTORY_READER_TIMEOUT_MS}).rpc('dir_facets',args):await publicRpc('dir_facets',args,{freshSeconds:120});
  if(error)return null;
  const total=(data as DirectoryFacets|null)?.total;
  return typeof total==='number'?total:null;
 }catch{return null;}
}
