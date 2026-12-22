import {despuesDeResponder} from '@/lib/after-response';
import {firstFound,orLate,type BlockRead} from '@/lib/directory/business-mix-core';
import {freshPlaces} from '@/lib/directory/open-now';
import {DIRECTORY_READ_DEADLINE_MS} from '@/lib/directory/read-deadline';
import {directorySectionHref,directorySectionLabel,suggestDirectorySections,type DirectoryLocation} from '@/lib/search/directory-search';
import {loadDirectorySearch} from '@/lib/directory/search-server';
import {placeCardExtras} from '@/lib/directory/card-extras';
import {parseSectionParams,type DirectorySearchResult,type PlaceSearchItem} from '@/lib/directory/search-schemas';
import {publicRpc} from '@/lib/edge-cache/public-rpc';
import {businessLinksForCategory} from '@/lib/directory/service-business-sections';
import {mergedRowOfService} from '@/lib/directory/group-tree';
import {getTranslations} from 'next-intl/server';
import {createAdminClient} from '@/lib/supabase/admin';
import {asStoredText,nameHasWords,namePatterns,typedNameWords} from '@/lib/search/business-name';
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

export type BusinessMix={/** The list was kept for more than 10 minutes (search-server.ts). */stale?:boolean;/** The read failed or ran out of time: the block says «No pudimos cargar», never «no hay». */failed?:boolean;/** A name search that is a chain: «Ver las N sucursales» goes to its /marca page. */brand?:{slug:string;name:string};section:string;label:string;href:string;total:number;items:PlaceSearchItem[];extras:Awaited<ReturnType<typeof placeCardExtras>>};

const failedMix=(section:string,label:string):BusinessMix=>({failed:true,section,label,href:'',total:0,items:[],extras:{}});
const behind=(work:Promise<unknown>)=>despuesDeResponder(work,'businesses block');

/**
 * Businesses that offer the service of a category page (owner 2026-12-03), their own block after the professionals.
 * `direct` links keep the section's own order even when the name does not repeat the service; `related` links only keep
 * businesses whose text names it. First link with results wins. Null: every read said there are none. `failed`: a read
 * failed or passed DIRECTORY_READ_DEADLINE_MS (2026-12-22: the block just disappeared then). The reads go out together and
 * without the counts (they were up to four section scans in a row, which on a cold database did not fit the deadline).
 */
export async function loadCategoryBusinessMix(categoryId:string,groupId:string|undefined,serviceLabel:string,sections:readonly string[],locale:string,location:DirectoryLocation):Promise<BusinessMix|null>{
 // A service merged into a business category (category-tree.ts `services`, owner 2026-12-22) shows that category's own list
 // first: tyre shops for «Llantas y aros», not every workshop.
 const merged=mergedRowOfService(categoryId,sections);
 const candidates:{link:{section:string};withText:boolean;filter?:Record<string,string>}[]=[
  ...(merged?.row.section?[{link:{section:merged.row.section},withText:false,filter:Object.fromEntries(new URLSearchParams(merged.href.split('?')[1]??''))}]:[]),
  ...businessLinksForCategory(categoryId,groupId).filter(l=>sections.includes(l.section)).flatMap(link=>(link.direct?[true,false]:[true]).map(withText=>({link,withText}))),
 ];
 if(!candidates.length)return null;
 const read=async({link,withText,filter}:(typeof candidates)[number]):Promise<BlockRead<BusinessMix>>=>{
  const base=directorySectionHref(link.section,'',location);
  const params=Object.fromEntries(new URLSearchParams(base.split('?')[1]??'')) as Record<string,string>;
  Object.assign(params,filter);
  if(withText)params.q=serviceLabel;
  const href=`/${link.section}${Object.keys(params).length?`?${new URLSearchParams(params).toString()}`:''}`;
  params.limit=String(SHOWN);
  const page=await loadDirectorySearch(link.section as Parameters<typeof loadDirectorySearch>[0],params,{lastGood:true,knownText:true,noFacets:true});
  // A filter this section does not take is an answer («nothing here»); a database that did not answer is not.
  if(!page.ok)return {status:page.reason==='unavailable'?'failed':'empty'};
  const listed=page.result.items.filter((i):i is PlaceSearchItem=>i.kind==='place').slice(0,SHOWN);
  if(!listed.length)return {status:'empty'};
  return {status:'found',value:{section:link.section,label:directorySectionLabel(link.section,locale),href,items:listed,extras:{},stale:page.stale,
   // Only says whether there are more than the ones shown («Ver todos»).
   total:listed.length+(page.result.nextCursor?1:0)}};
 };
 const work=(async():Promise<BusinessMix|null>=>{
  const first=await firstFound(candidates.map(read));
  if(first.status==='empty')return null;
  if(first.status==='failed')return failedMix(candidates[0]!.link.section,directorySectionLabel(candidates[0]!.link.section,locale));
  const mix=first.value,gone=new Set<string>(),extras=await placeCardExtras(mix.items.map(i=>i.slug),gone);
  const items=freshPlaces(mix.items,mix.stale,extras,gone);
  return items.length?{...mix,items,extras}:null;
 })();
 const failed=()=>failedMix(candidates[0]!.link.section,directorySectionLabel(candidates[0]!.link.section,locale));
 return orLate(work.catch(failed),failed,DIRECTORY_READ_DEADLINE_MS,behind);
}

/**
 * «Ver todo en {provincia}» (owner 2026-12-10): a province with no service picked lists professionals AND businesses.
 * The best-rated places of a few everyday sections in that province, interleaved, like the service mix above. Null: none
 * there. `failed`: nothing to show and some read failed or was late.
 */
const ZONE_SECTIONS=['restaurantes','farmacias','supermercados','cafes','talleres','belleza'] as const;
export async function loadZoneBusinessMix(sections:readonly string[],locale:string,location:DirectoryLocation):Promise<BusinessMix|null>{
 const work=(async()=>{
  const picked=ZONE_SECTIONS.filter(s=>sections.includes(s));
  let missing=0;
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
   if(r.error||!r.data){missing++;return [];}
   return (r.data as DirectorySearchResult).items.filter((i):i is PlaceSearchItem=>i.kind==='place').slice(0,3);
  }).map(p=>orLate(p.catch(()=>{missing++;return [] as PlaceSearchItem[];}),()=>{missing++;return [];},DIRECTORY_READ_DEADLINE_MS,behind)));
  const items:PlaceSearchItem[]=[];
  for(let r=0;r<3;r++)for(const list of pages){const it=list[r];if(it&&items.length<SHOWN*2)items.push(it);}
  if(!items.length)return missing?failedMix('zona',''):null;
  const extras=await placeCardExtras(items.map(i=>i.slug));
  return {section:'zona',label:(await getTranslations({locale,namespace:'directoryRoutes'}))('businessesLabel'),href:'',total:items.length,items,extras};
 })();
 // The lists have their own limit above; this one is for the cards' extras after them.
 return orLate(work.catch(()=>failedMix('zona','')),()=>failedMix('zona',''),DIRECTORY_READ_DEADLINE_MS+2_000,behind);
}

/**
 * A free-text search that names no service and no place section («Delta», «Musmanni»): the businesses whose NAME has
 * every word (owner 2026-12-21, Yelp), shown as their own block after the professionals, never mixed with them.
 * The same name lookup as /api/negocio/buscar (dir_places.name_normalized) finds the sections those businesses are in;
 * each section's ranked reader (dir_search with the text and the zone) then gives their cards. Null: nothing by that
 * name. `failed`: the read failed or passed DIRECTORY_READ_DEADLINE_MS.
 */
export async function loadNameBusinessMix(text:string,sections:readonly string[],locale:string,location:DirectoryLocation):Promise<BusinessMix|null>{
 const words=typedNameWords(text);
 if(!words.length||!sections.length)return null;
 const label=async()=>(await getTranslations({locale,namespace:'directoryRoutes'}))('businessesLabel');
 const failed=async():Promise<BusinessMix>=>({failed:true,section:'nombre',label:await label(),href:'',total:0,items:[],extras:{}});
 const work=(async():Promise<BusinessMix|null>=>{
  const admin=createAdminClient();
  let query=admin.from('dir_places').select('id,vertical_id,name_normalized',{count:'exact'}).eq('status','published');
  for(const w of words){const patterns=namePatterns(w);query=patterns.length===1?query.like('name_normalized',patterns[0]!):query.or(patterns.map(p=>`name_normalized.like.${p}`).join(','));}
  const r=await query.limit(40);
  if(r.error)throw r.error;
  const stored=asStoredText(text,words,((r.data??[]) as {name_normalized:string}[]).map(x=>x.name_normalized));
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
   return row&&row.status==='active'&&nameHasWords(row.name,words)?{slug:row.slug,name:row.name}:undefined;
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
   const res=await publicRpc('dir_search',{p_vertical:parsed.vertical,p_q:stored,p_filters:parsed.filters,p_lat:parsed.lat,p_lng:parsed.lng,
    p_radius_km:parsed.radiusKm,p_sort:'relevance',p_cursor:null,p_limit:50},{freshSeconds:600});
   if(res.error)throw res.error;
   return ((res.data as DirectorySearchResult|null)?.items??[]).filter((i):i is PlaceSearchItem=>i.kind==='place');
  }));
  // Only the businesses whose name has every word: the section reader also matches descriptions and kinds.
  const seen=new Set<string>();
  const named=pages.flat().filter(i=>{if(seen.has(i.slug)||!nameHasWords(i.name,words))return false;seen.add(i.slug);return true;});
  const items=named.slice(0,SHOWN);
  if(!items.length)return null;
  const extras=await placeCardExtras(items.map(i=>i.slug));
  const brand=await brandPromise;
  const href=brand?`/marca/${brand.slug}`:picked.length===1?directorySectionHref(picked[0]!,stored,location):'';
  // A chain counts every branch with that name (the name lookup); otherwise what the sections' readers confirmed.
  return {section:'nombre',label:await label(),href,brand,total:brand?Math.max(matchedTotal,named.length):named.length,items,extras};
 })().catch(()=>failed());
 return orLate<BusinessMix|null>(work,failed,DIRECTORY_READ_DEADLINE_MS,behind);
}
