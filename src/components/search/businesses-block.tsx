import {DIRECTORY_READ_DEADLINE_MS} from '@/lib/directory/read-deadline';
import {directorySectionHref,directorySectionLabel,suggestDirectorySections,type DirectoryLocation} from '@/lib/search/directory-search';
import {loadDirectorySearch} from '@/lib/directory/search-server';
import {placeCardExtras} from '@/lib/directory/card-extras';
import {parseSectionParams,type DirectorySearchResult,type PlaceSearchItem} from '@/lib/directory/search-schemas';
import {publicRpc} from '@/lib/edge-cache/public-rpc';
import {businessLinksForCategory} from '@/lib/directory/service-business-sections';
import {getTranslations} from 'next-intl/server';
import {createAdminClient} from '@/lib/supabase/admin';
import {PLACE_SECTIONS} from '@/lib/directory/place-verticals';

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

export type BusinessMix={/** The read failed or ran out of time: the block says «No pudimos cargar», never «no hay». */failed?:boolean;/** A name search that is a chain: «Ver las N sucursales» goes to its /marca page. */brand?:{slug:string;name:string};section:string;label:string;href:string;total:number;items:PlaceSearchItem[];extras:Awaited<ReturnType<typeof placeCardExtras>>};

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

/**
 * A free-text search that names no service and no place section («Delta», «Musmanni»): the businesses whose NAME has
 * every word (owner 2026-12-21, Yelp), shown as their own block after the professionals, never mixed with them.
 * The same name lookup as /api/negocio/buscar (dir_places.name_normalized) finds the sections those businesses are in;
 * each section's ranked reader (dir_search with the text and the zone) then gives their cards. Null: nothing by that
 * name. `failed`: the read failed or passed DIRECTORY_READ_DEADLINE_MS.
 */
const nameWords=(v:string)=>v.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g,'').replace(/[^a-z0-9]+/g,' ').trim().split(' ').filter(w=>w.length>=2).slice(0,5);
export async function loadNameBusinessMix(text:string,sections:readonly string[],locale:string,location:DirectoryLocation):Promise<BusinessMix|null>{
 const words=nameWords(text);
 if(!words.length||!sections.length)return null;
 const label=async()=>(await getTranslations({locale,namespace:'directoryRoutes'}))('businessesLabel');
 const failed=async():Promise<BusinessMix>=>({failed:true,section:'nombre',label:await label(),href:'',total:0,items:[],extras:{}});
 const work=(async():Promise<BusinessMix|null>=>{
  const admin=createAdminClient();
  let query=admin.from('dir_places').select('id,vertical_id',{count:'exact'}).eq('status','published');
  for(const w of words)query=query.like('name_normalized',`%${w}%`);
  const r=await query.limit(40);
  if(r.error)throw r.error;
  // Every business with that name counts (a chain has dozens of branches): the block shows the first few and links to
  // the rest, the chain's /marca page when the name is a brand.
  const matchedTotal=r.count??(r.data?.length??0);
  const brandOf=async():Promise<{slug:string;name:string}|undefined>=>{
   const ids=((r.data??[]) as {id:string}[]).map(x=>x.id);
   if(!ids.length)return undefined;
   const links=await admin.from('dir_place_brands').select('brand_id').in('place_id',ids);
   const byBrand=new Map<string,number>();
   for(const l of (links.data??[]) as {brand_id:string}[])byBrand.set(l.brand_id,(byBrand.get(l.brand_id)??0)+1);
   const top=[...byBrand.entries()].sort((a,b)=>b[1]-a[1])[0];
   if(!top)return undefined;
   const b=await admin.from('dir_brands').select('slug,name,status').eq('id',top[0]).maybeSingle();
   const row=b.data as {slug:string;name:string;status:string}|null;
   // Only a brand that IS the typed name («Delta»), not one that merely shares a word with it.
   return row&&row.status==='active'&&words.every(w=>nameWords(row.name).join(' ').includes(w))?{slug:row.slug,name:row.name}:undefined;
  };
  const brandPromise=brandOf().catch(()=>undefined);
  const counts=new Map<string,number>();
  for(const row of (r.data??[]) as {vertical_id:string}[]){
   const section=PLACE_SECTIONS.find(x=>x.id===row.vertical_id)?.section;
   if(section&&sections.includes(section))counts.set(section,(counts.get(section)??0)+1);
  }
  const picked=[...counts.entries()].sort((a,b)=>b[1]-a[1]).slice(0,3).map(([section])=>section);
  if(!picked.length)return null;
  const pages=await Promise.all(picked.map(async section=>{
   const base=directorySectionHref(section,'',location);
   const params=new URLSearchParams(base.split('?')[1]??'');
   // 50 (the reader's maximum): the text also matches descriptions and kinds, and only names are kept below.
   params.set('vertical',section);params.set('limit','50');
   const {parsed}=parseSectionParams(params);
   if(!parsed.ok)return [] as PlaceSearchItem[];
   const res=await publicRpc('dir_search',{p_vertical:parsed.vertical,p_q:text,p_filters:parsed.filters,p_lat:parsed.lat,p_lng:parsed.lng,
    p_radius_km:parsed.radiusKm,p_sort:'relevance',p_cursor:null,p_limit:50},{freshSeconds:600});
   if(res.error)throw res.error;
   return ((res.data as DirectorySearchResult|null)?.items??[]).filter((i):i is PlaceSearchItem=>i.kind==='place');
  }));
  // Only the businesses whose name has every word: the section reader also matches descriptions and kinds.
  const seen=new Set<string>();
  const named=pages.flat().filter(i=>{const n=nameWords(i.name).join(' ');if(seen.has(i.slug)||!words.every(w=>n.includes(w)))return false;seen.add(i.slug);return true;});
  const items=named.slice(0,SHOWN);
  if(!items.length)return null;
  const extras=await placeCardExtras(items.map(i=>i.slug));
  const brand=await brandPromise;
  const href=brand?`/marca/${brand.slug}`:picked.length===1?directorySectionHref(picked[0]!,text,location):'';
  // A chain counts every branch with that name (the name lookup); otherwise what the sections' readers confirmed.
  return {section:'nombre',label:await label(),href,brand,total:brand?Math.max(matchedTotal,named.length):named.length,items,extras};
 })().catch(()=>failed());
 return Promise.race([work,new Promise<BusinessMix>(r=>setTimeout(()=>{void failed().then(r);},DIRECTORY_READ_DEADLINE_MS))]);
}
