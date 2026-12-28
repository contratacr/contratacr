import {Link} from '@/i18n/navigation';
import { LoadFailed } from '@/components/error/load-failed';
import {Fragment,type ReactNode} from 'react';
import {placeViewName} from '@/lib/directory/group-tree';
import {directorySectionHref,directorySectionLabel,type DirectoryLocation} from '@/lib/search/directory-search';
import {loadDirectorySearch,sectionValues} from '@/lib/directory/search-server';
import {fullListHref} from '@/lib/directory/full-list-link';
import {loadSectionAccounts} from '@/lib/directory/section-accounts';
import {accountValues} from '@/lib/directory/section-page-data';
import {withoutDuplicatePros} from '@/lib/directory/section-merge';
import {placeCardExtras,type CardExtra} from '@/lib/directory/card-extras';
import {narrows} from '@/lib/directory/section-filters';
import type {PlaceSearchItem,SearchVertical} from '@/lib/directory/search-schemas';
import {matchedBusinessSections} from '@/components/search/businesses-block';
import {PlaceResultRow} from './place-result-row';
import type {ChainCounts} from '@/lib/directory/chains';
import {AddListingCard} from '@/components/search/add-listing-card';

/**
 * Place results of /buscar on phones (Yelp app list): which section the search names, the places (filtered and sorted by
 * the chips of result-chips.tsx) and the numbered "Mejores resultados" list. Filters the section search already has
 * (open now, order, area) go to dir_search; price level and takeout are attributes of the place, applied here over the
 * loaded page (honest: only the places loaded are filtered). Sponsored sections do not exist in the data, so none is drawn.
 */
// kind/cuisine (taxonomy 2026-12-09): a service category that is one subcategory of the section (hotel, pizzería) lists only it.
export type PlaceFilters={abierto?:boolean;nivel?:number[];llevar?:boolean;orden?:'relevance'|'rating'|'distance'|'reviews';kind?:string;cuisine?:string;soda?:string;/** The word of a category by name (Barberías), not typed text. */q?:string};
export type PlaceResults={section:string;label:string;sectionHref:string;items:PlaceSearchItem[];extras:Record<string,CardExtra>;total:number;/** Branches of each chain in the whole list, when they were counted (chains.ts). */chains?:ChainCounts;/** Every result is in `items`. */complete?:boolean;/** What the page behind `sectionHref` counts (its places and its accounts); null: not known, the link says no number. */fullTotal:number|null;failed:boolean;/** What the chips may offer (offeredBy). */offered?:PlaceOffered};
/** The chips that change this list: price level and takeout narrow the loaded page, so they are counted on it. */
export type PlaceOffered={openNow:boolean;takeout:boolean;levels:number[];reviews:boolean};
const LIMIT=40;
const ACCOUNTS_PATIENCE_MS=1500;
const ADD_CARD_AFTER=5;

export function placeIntent(q:string|undefined,sections:readonly string[],locale:string){return matchedBusinessSections(q,sections,locale)[0]??null;}

/** Places of `section` (the business section the search is about, query-core businessSectionForSearch), filtered by the chips. */
export async function loadPlaceResults(q:string|undefined,section:string,locale:string,location:DirectoryLocation,f:PlaceFilters):Promise<PlaceResults|null>{
 const match={section,label:placeViewName(section,{kind:f.kind,cuisine:f.cuisine,soda:f.soda,q:f.q},locale)??directorySectionLabel(section,locale)};
 const text=(q??'').trim();
 const params=Object.fromEntries(new URLSearchParams(directorySectionHref(match.section,text,location).split('?')[1]??'')) as Record<string,string>;
 params.limit=String(LIMIT);
 if(f.abierto)params.openNow='1';
 if(f.kind)params.kind=f.kind;
 if(f.cuisine)params.cuisine=f.cuisine;
 if(f.soda)params.soda=f.soda;
 if(f.q)params.q=f.q;
 const hasPoint=!!params.lat&&!!params.lng;
 if(f.orden==='rating')params.sort='best_rated';
 else if(f.orden==='distance'&&hasPoint)params.sort='distance';
 const sectionHref=fullListHref(match.section,text,location,{openNow:params.openNow,kind:f.kind,cuisine:f.cuisine,soda:f.soda,q:f.q,sort:params.sort==='distance'?'distance':undefined,priceLevel:f.nivel?.length?f.nivel.join(','):undefined});
 const page=await loadDirectorySearch(match.section as SearchVertical,params).catch(()=>null);
 if(!page||!page.ok)return {section:match.section,label:match.label,sectionHref,items:[],extras:{},total:0,fullTotal:null,failed:true};
 let items=page.result.items.filter((i):i is PlaceSearchItem=>i.kind==='place');
 const loaded=items,has=(test:(i:PlaceSearchItem)=>boolean,pool:PlaceSearchItem[])=>narrows(pool.filter(test).length,pool.length);
 const isLevel=(i:PlaceSearchItem)=>!f.nivel?.length||f.nivel.includes(Number(i.attributes.priceLevel)),takesOut=(i:PlaceSearchItem)=>i.attributes.takeaway===true;
 if(f.nivel?.length)items=items.filter(i=>f.nivel!.includes(Number(i.attributes.priceLevel)));
 if(f.llevar)items=items.filter(i=>i.attributes.takeaway===true);
 if(f.orden==='reviews')items=[...items].sort((a,b)=>b.rating.count-a.rating.count);
 const total=typeof page.facets?.total==='number'?page.facets.total:items.length;
 const offered:PlaceOffered={openNow:!f.abierto&&narrows(page.facets?.facets.openNow??0,total),takeout:has(takesOut,loaded.filter(isLevel)),
  levels:[1,2,3,4].filter(n=>has(i=>Number(i.attributes.priceLevel)===n,f.llevar?loaded.filter(takesOut):loaded)),reviews:loaded.length>1&&loaded.some(i=>i.rating.count>0)};
 const places=items;
 // Price level and takeout only narrow the loaded cards here: their number is not the one of the full list.
 const counted=async():Promise<number|null>=>{
  if(total<=places.length||f.nivel?.length||f.llevar)return null;
  const target=Object.fromEntries(new URLSearchParams(sectionHref.split('?')[1]??''));
  const accounts=await Promise.race([loadSectionAccounts(match.section,accountValues(match.section as SearchVertical,sectionValues(match.section as SearchVertical,target))).catch(()=>null),
   new Promise<null>(r=>setTimeout(()=>r(null),ACCOUNTS_PATIENCE_MS))]);
  return accounts&&total+withoutDuplicatePros(accounts,places).length;
 };
 const [extras,fullTotal]=await Promise.all([placeCardExtras(items.map(i=>i.slug)),counted()]);
 // Price level and takeout are applied here: the counts of the search are not the ones of this list.
 const chains=f.nivel?.length||f.llevar?null:page.facets?.facets.options?.chains;
 return {section:match.section,label:match.label,sectionHref,items,extras,total,chains,complete:!page.result.nextCursor,fullTotal,failed:false,offered};
}

/**
 * `entries` (owner 2026-12-07, one list per section): the places AND the section's providers of the old model, already
 * ranked together (section-merge.ts); a provider row is rendered by the page. Without it, the places alone.
 */
export function PlaceResultsMobile({results,locale,query,nearText,entries}:{results:PlaceResults;locale:string;query:string;nearText:string|null;entries?:{key:string;place?:PlaceSearchItem;node?:ReactNode;chain?:ReactNode;branch?:boolean}[]}){
 const en=locale==='en',t=(es:string,english:string)=>en?english:es;
 const {items,extras}=results;
 const rows:NonNullable<typeof entries>=entries??items.map(item=>({key:item.key,place:item}));
 // A failed read is not «Sin resultados».
 if(rows.length===0&&results.failed)return <div data-place-empty><LoadFailed what="businesses"/></div>;
 if(rows.length===0)return <div data-place-empty className="px-1 py-5">
  <p className="text-[16px] font-extrabold text-[#162543]">{query.trim()?`${t('Sin resultados para: ','No results for: ')}${query.trim()}`:t('Sin resultados','No results')}</p>
  {nearText&&<p className="mt-0.5 text-[14px] font-semibold text-[#6b7280]">{t('Cerca de: ','Near: ')}{nearText}</p>}
  <p className="mt-2 text-[14px] leading-snug text-[#475569]">{results.failed?t('La búsqueda no está disponible en este momento. Intente de nuevo en unos minutos.','Search is not available right now. Please try again in a few minutes.'):t('Pruebe con otras palabras o mueva el mapa y repita la búsqueda aquí.','Try other words or move the map and search here again.')}</p>
  <div className="-mx-5 mt-5 border-y border-[#dbe4ec]"><AddListingCard kind="business" locale={locale}/></div>
 </div>;
 return <section data-place-results={results.section} aria-labelledby="place-results-title" className="pb-6">
  <h2 id="place-results-title" className="pt-4 text-[20px] font-extrabold text-[#162543]">{t('Mejores resultados','Top results')}</h2>
  {/* One numbering for the whole list (owner 2026-12-09): places and providers 1, 2, 3… like their map pins. */}
  {/* Production separation (owner 2026-12-09): the same full-width bands between cards as the /profesionales list
      (.ccr-search-results-list > .ccr-search-card-slot in globals.css). A provider row is already such a slot. */}
  <div className="ccr-search-results-list -mx-4 mt-3 flex w-[calc(100%+2rem)] min-w-0 flex-col" data-place-rows>{rows.map((row,i)=><Fragment key={row.key}>
   {row.place
    ?<div className="ccr-search-card-slot min-w-0"><PlaceResultRow item={row.place} extra={extras[row.place.slug]??null} rank={i+1} locale={locale} chain={row.chain} branch={row.branch}/></div>
    :row.node}
   {/* «¿Ofrece este servicio?» after the 5th result (or the last one of a shorter list), in its own band; numbering is unaffected. */}
   {i===Math.min(ADD_CARD_AFTER,rows.length)-1&&<div className="ccr-search-card-slot min-w-0"><AddListingCard kind="business" locale={locale}/></div>}
  </Fragment>)}</div>
  {results.total>items.length&&<p className="pt-4 text-center"><Link href={results.sectionHref} className="text-[14px] font-extrabold text-[#007fae]">{results.fullTotal==null?t('Ver todos los resultados','See all results'):t(`Ver los ${results.fullTotal.toLocaleString('es-CR')} resultados`,`See all ${results.fullTotal.toLocaleString('en-US')} results`)}</Link></p>}
 </section>;
}
