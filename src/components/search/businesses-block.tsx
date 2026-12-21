import {DIRECTORY_READ_DEADLINE_MS} from '@/lib/directory/read-deadline';
import {directorySectionHref,directorySectionLabel,suggestDirectorySections,type DirectoryLocation} from '@/lib/search/directory-search';
import {loadDirectorySearch} from '@/lib/directory/search-server';
import {placeCardExtras} from '@/lib/directory/card-extras';
import {parseSectionParams,type DirectorySearchResult,type PlaceSearchItem} from '@/lib/directory/search-schemas';
import {publicRpc} from '@/lib/edge-cache/public-rpc';
import {businessLinksForCategory} from '@/lib/directory/service-business-sections';
import {getTranslations} from 'next-intl/server';

/**
 * Businesses mixed into the professionals' list of a SERVICE category (owner 2026-11-22 / 2026-12-03): same cards and
 * spacing, no tabs, no side note. A search that names a business section ("farmacias", "Veterinaria") is not a mix any
 * more: it is one list of the section (query-core businessSectionForSearch + section-merge.ts, owner 2026-12-07).
 */
const SHOWN=8;
export function matchedBusinessSections(q:string|undefined,sections:readonly string[],locale:string){
 const text=(q??'').trim();
 if(!sections.length||text.length<3)return [];
 return suggestDirectorySections(text,sections,locale,1);
}

export type BusinessMix={section:string;label:string;href:string;total:number;items:PlaceSearchItem[];extras:Awaited<ReturnType<typeof placeCardExtras>>};

/**
 * Businesses that offer the service of a category page (owner 2026-12-03), mixed into the professionals' list.
 * `direct` links keep the section's own order even when the name does not repeat the service; `related` links only keep
 * businesses whose text names it. First link with results wins. Null on none / failure / after 1.8 s.
 */
export async function loadCategoryBusinessMix(categoryId:string,groupId:string|undefined,serviceLabel:string,sections:readonly string[],locale:string,location:DirectoryLocation):Promise<BusinessMix|null>{
 const work=(async()=>{
  for(const link of businessLinksForCategory(categoryId,groupId)){
   if(!sections.includes(link.section))continue;
   for(const withText of link.direct?[true,false]:[true]){
    const base=directorySectionHref(link.section,'',location);
    const params=Object.fromEntries(new URLSearchParams(base.split('?')[1]??'')) as Record<string,string>;
    if(withText)params.q=serviceLabel;
    const href=`/${link.section}${Object.keys(params).length?`?${new URLSearchParams(params).toString()}`:''}`;
    params.limit=String(SHOWN);
    const page=await loadDirectorySearch(link.section as Parameters<typeof loadDirectorySearch>[0],params);
    if(!page.ok)continue;
    const items=page.result.items.filter((i):i is PlaceSearchItem=>i.kind==='place').slice(0,SHOWN);
    if(!items.length)continue;
    const total=typeof page.facets?.total==='number'?page.facets.total:items.length;
    const extras=await placeCardExtras(items.map(i=>i.slug));
    return {section:link.section,label:directorySectionLabel(link.section,locale),href,total,items,extras};
   }
  }
  return null;
 })().catch(()=>null);
 return Promise.race([work,new Promise<null>(r=>setTimeout(()=>r(null),DIRECTORY_READ_DEADLINE_MS))]);
}

/**
 * «Ver todo en {provincia}» (owner 2026-12-10): a province with no service picked lists professionals AND businesses.
 * The best-rated places of a few everyday sections in that province, interleaved, like the service mix above.
 */
const ZONE_SECTIONS=['restaurantes','farmacias','supermercados','cafes','talleres','belleza'] as const;
export async function loadZoneBusinessMix(sections:readonly string[],locale:string,location:DirectoryLocation):Promise<BusinessMix|null>{
 const work=(async()=>{
  const picked=ZONE_SECTIONS.filter(s=>sections.includes(s));
  const pages=await Promise.all(picked.map(async section=>{
   const base=directorySectionHref(section,'',location);
   const params=new URLSearchParams(base.split('?')[1]??'');
   params.set('vertical',section);params.set('limit','3');params.set('sort','best_rated');
   // The list only (no facets), edge-cached 10 min: the full section search of six sections did not fit the time limit,
   // so the businesses showed up one visit and not the next (owner 2026-12-10).
   const {parsed}=parseSectionParams(params);
   if(!parsed.ok)return [];
   const r=await publicRpc('dir_search',{p_vertical:parsed.vertical,p_q:null,p_filters:parsed.filters,p_lat:parsed.lat,p_lng:parsed.lng,
    p_radius_km:parsed.radiusKm,p_sort:parsed.sort,p_cursor:null,p_limit:3},{freshSeconds:600});
   return r.error||!r.data?[]:(r.data as DirectorySearchResult).items.filter((i):i is PlaceSearchItem=>i.kind==='place').slice(0,3);
  }).map(p=>Promise.race([p.catch(()=>[] as PlaceSearchItem[]),new Promise<PlaceSearchItem[]>(r=>setTimeout(()=>r([]),DIRECTORY_READ_DEADLINE_MS))])));
  const items:PlaceSearchItem[]=[];
  for(let r=0;r<3;r++)for(const list of pages){const it=list[r];if(it&&items.length<SHOWN*2)items.push(it);}
  if(!items.length)return null;
  const extras=await placeCardExtras(items.map(i=>i.slug));
  return {section:'zona',label:(await getTranslations({locale,namespace:'directoryRoutes'}))('businessesLabel'),href:'',total:items.length,items,extras};
 })().catch(()=>null);
 return Promise.race([work,new Promise<null>(r=>setTimeout(()=>r(null),DIRECTORY_READ_DEADLINE_MS))]);
}
