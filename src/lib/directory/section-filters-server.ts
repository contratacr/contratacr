import 'server-only';
import { cleanCache } from '@/lib/edge-cache/clean-cache';
import {createAdminClient} from '@/lib/supabase/admin';
import type {SectionFilterStats} from './section-filters';
import {subcategoryCounts,type SubcategoryCounts} from './place-subcategories';
import {parseSectionParams,type DirectoryFacets} from './search-schemas';
import {DIRECTORY_READER_TIMEOUT_MS} from '@/lib/supabase/bounded-fetch';

// LOCAL PRO ONLY (2026-11-27): chip data of a place section (dir_section_filter_stats, migration 546; + priceLevel in 599), cached 10 minutes
// per section so the section page does not count the whole section on every visit. null on any problem: the page then
// shows only the filters that need no list (and hides «Abierto ahora», which needs the hours coverage).
const cached=cleanCache(async(section:string):Promise<SectionFilterStats|null>=>{
 const {data,error}=await createAdminClient().rpc('dir_section_filter_stats',{p_vertical:section});
 // Thrown (not returned) so a failure is never cached.
 if(error){console.error('[directorio] filter stats failed',(error as {code?:string}).code);throw new Error('dir_section_filter_stats');}
 return data as SectionFilterStats;
},['dir-section-filter-stats-v2'],{revalidate:600});

export async function loadSectionFilterStats(section:string):Promise<SectionFilterStats|null>{
 try{return await cached(section);}catch{return null;}
}

// Taxonomy step 1 (2026-12-09): places per subcategory of Tiendas, Restaurantes and Cafés (lib/directory/place-subcategories.ts),
// for /servicios. Same cached readers as the section pages (filter stats + the plain section's dir_facets), kept 10 minutes;
// null when any of them fails, and then every subcategory row is shown (the static list).
/** Kind counts of a whole section (dir_facets of the plain section page). Thrown on error so a failure is never cached. */
async function sectionKindFacets(vertical:'tiendas'|'cafes'){
 const {parsed}=parseSectionParams(new URLSearchParams({vertical}),{facets:true});
 if(!parsed.ok)throw new Error('dir_facets args');
 const {data,error}=await createAdminClient({timeoutMs:DIRECTORY_READER_TIMEOUT_MS}).rpc('dir_facets',{p_vertical:parsed.vertical,p_q:parsed.q,p_filters:parsed.filters,p_lat:parsed.lat,p_lng:parsed.lng,p_radius_km:parsed.radiusKm});
 const kind=error?null:(data as DirectoryFacets|null)?.facets?.kind;
 if(!kind)throw new Error('dir_facets');
 return kind;
}
const cachedSubcategoryCounts=cleanCache(async():Promise<SubcategoryCounts>=>{
 const [stats,tiendas,cafes]=await Promise.all([cached('restaurantes'),sectionKindFacets('tiendas'),sectionKindFacets('cafes')]);
 if(!stats)throw new Error('dir_section_filter_stats');
 return subcategoryCounts({kinds:{tiendas,cafes},cuisines:stats.cuisines,soda:stats.soda});
},['dir-subcategory-counts-v1'],{revalidate:600});

export async function loadPlaceSubcategoryCounts():Promise<SubcategoryCounts|null>{
 try{return await cachedSubcategoryCounts();}catch{return null;}
}
