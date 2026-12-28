import {boxOfPlace} from '@/lib/data/canton-centers';
import {filtersOn,narrowedBy,searchedKeys} from '@/lib/directory/filters-on';
import {Fragment,type ReactNode} from 'react';
import {DirectoryQuickNav} from '@/components/landing/directory-nav';
import {CR_PROVINCES} from '@/lib/directory/listing-public';
import {placeSection,sectionRatingSort} from '@/lib/directory/place-verticals';
import {encodeCursor,parseBbox,placePriceMode,RADIUS_KM_OPTIONS,RATING_MIN_VALUES,type SearchSort} from '@/lib/directory/search-schemas';
import {searchProblemText} from '@/lib/directory/search-server';
import {LoadFailed} from '@/components/error/load-failed';
import {LandingNavbar} from '@/components/landing/landing-navbar';
import {LandingFooter} from '@/components/landing/landing-footer';
import {SearchResultsLayout} from '@/components/search/search-results-layout';
import {PlacesMap} from '@/components/maps/places-map';
import {hrefWith} from './listing-home-parts';
import {PlaceCard} from './place-card';
import {AddListingCard} from '@/components/search/add-listing-card';
import {placeMapPoints} from '@/lib/directory/place-map-points';
import {InfiniteMore} from '@/components/search/infinite-more';
import {morePlaces} from '@/app/actions/more-places';
import {placeCardExtras} from '@/lib/directory/card-extras';
import {sortLabel} from './search-filters';
import {placeViewLabel,sectionTypes,servicesOfView,sharedServicesOfView,viewRow} from '@/lib/directory/group-tree';
import {accountsNotListed} from '@/lib/directory/section-accounts';
import {SectionAccountCard} from './section-account-card';
import {sectionList} from '@/lib/directory/section-list';
import {chainListId,foldChains} from '@/lib/directory/chains';
import {chainNode} from './chain-line';
import {DIRECTORY_SECTION_LABELS} from '@/lib/search/directory-search';
import {EnlaceDeFiltro} from '@/components/search/enlace-de-filtro';
import {fmtCount,resultsHeadline,sectionWhat,type HeadlineWhat} from '@/lib/search/results-headline';
import {PlacesFilterChips,PlacesFiltersSidebar,type ChipMenu,type ChipToggle,type PanelGroup} from './places-search-controls';
import {CUISINE_LABELS,MIN_VALUE_PLACES,narrows,openNowUseful,sectionExtraFilters,cuisineLabel} from '@/lib/directory/section-filters';
import {freshPlaces} from '@/lib/directory/open-now';
import type {SectionPageData} from '@/lib/directory/section-page-data';
import {activeSubcategory,pinVisual} from '@/lib/directory/place-subcategories';
import {DIR_HEALTH_ENABLED,HEALTH_PUBLIC_KINDS} from '@/lib/directory/feature-flags';

/**
 * LOCAL PRO ONLY (multivertical F6): landing of a places section (/restaurantes, /farmacias, /supermercados,
 * /gasolineras and, since the owner approval of 2026-11-17, /cafes, /pulperias, /ferreterias, /hospedaje, /salud,
 * /veterinarias, /talleres, /belleza, /gimnasios, /tours, /bancos). Server component built from the server result of
 * loadDirectorySearch; new sections add a «Tipo» chip (attributes.kind) next to the province chip.
 *
 * 2026-11-19 (owner: «buscar lugares y negocios debería tener la misma lógica estética y orden que buscar
 * profesionales»): the page is now the /profesionales results screen — compact title row with the count and the filter
 * chips, numbered cards on the left, the places map on the right (phones: the same map + draggable results sheet,
 * SearchResultsLayout). The explanatory and legal notes (`lead`, `note`, `policy`, order and price explanations) are no
 * longer shown here: their substance lives in the Terms («Directorio de lugares y negocios») and /como-ordenamos
 * (Ley 10.946 ranking parameters), linked from the footer and the Terms.
 */
// Owner, 2026-11-26: people pick these by photos and reviews, so they keep result cards; every other business section is
// map and pins only on phones (the nearest one open now).
// Owner 2026-11-27 (Yelp): every section has the card list. The «need it now» sections open on the map first, with the
// list one swipe up; the rest open on the list.
const FIRST_CARDS=20;
const MAP_FIRST_SECTIONS=new Set(['gasolineras','farmacias','parqueos','bancos','transporte']);
export type PlaceSection='restaurantes'|'farmacias'|'supermercados'|'gasolineras'|'cafes'|'pulperias'|'ferreterias'|'hospedaje'|'salud'|
 'veterinarias'|'talleres'|'belleza'|'gimnasios'|'tours'|'bancos'|'parqueos'|'lavacar'|
 'atracciones'|'tiendas'|'centros-comerciales'|'mercados-y-carnicerias'|'tramites'|'educacion'|'transporte';
type Copy={title:[string,string]};
/** H1 of each section (the metadata title of its page). */
const COPY:Record<PlaceSection,Copy>={
 restaurantes:{title:['Restaurantes en Costa Rica','Restaurants in Costa Rica']},
 farmacias:{title:['Farmacias en Costa Rica','Pharmacies in Costa Rica']},
 supermercados:{title:['Supermercados en Costa Rica','Supermarkets in Costa Rica']},
 gasolineras:{title:['Gasolineras en Costa Rica','Fuel stations in Costa Rica']},
 cafes:{title:['Cafeterías, panaderías y bares en Costa Rica','Coffee shops, bakeries and bars in Costa Rica']},
 pulperias:{title:['Pulperías y minisúper en Costa Rica','Corner stores and mini-markets in Costa Rica']},
 ferreterias:{title:['Ferreterías y pinturas en Costa Rica','Hardware and paint stores in Costa Rica']},
 hospedaje:{title:['Hospedaje en Costa Rica','Lodging in Costa Rica']},
 salud:{title:['Centros de salud en Costa Rica','Health centers in Costa Rica']},
 veterinarias:{title:['Veterinarias y tiendas de mascotas en Costa Rica','Vets and pet stores in Costa Rica']},
 talleres:{title:['Talleres y repuestos en Costa Rica','Auto repair and parts in Costa Rica']},
 belleza:{title:['Belleza en Costa Rica','Beauty in Costa Rica']},
 gimnasios:{title:['Gimnasios y deporte en Costa Rica','Gyms and sports in Costa Rica']},
 tours:{title:['Tours y museos en Costa Rica','Tours and museums in Costa Rica']},
 bancos:{title:['Bancos y cajeros en Costa Rica','Banks and ATMs in Costa Rica']},
 parqueos:{title:['Parqueos en Costa Rica','Parking in Costa Rica']},
 lavacar:{title:['Lavacar en Costa Rica','Car washes in Costa Rica']},
 atracciones:{title:['Atracciones en Costa Rica','Attractions in Costa Rica']},
 tiendas:{title:['Tiendas en Costa Rica','Stores in Costa Rica']},
 'centros-comerciales':{title:['Centros comerciales en Costa Rica','Shopping centers in Costa Rica']},
 'mercados-y-carnicerias':{title:['Mercados y carnicerías en Costa Rica','Markets and butchers in Costa Rica']},
 tramites:{title:['Oficinas públicas en Costa Rica','Public offices in Costa Rica']},
 educacion:{title:['Centros educativos en Costa Rica','Schools and universities in Costa Rica']},
 transporte:{title:['Transporte y terminales en Costa Rica','Transport and terminals in Costa Rica']},
};
const fmt=fmtCount;

export async function PlacesSectionHome({section,locale,data,basePath,banner}:{section:PlaceSection;locale:string;/** The page's reads, already under way (section-page-data.ts). */data:SectionPageData;basePath:string;banner?:ReactNode}){
 const page=await data.page;
 const en=locale==='en',i=en?1:0,t=(es:string,english:string)=>en?english:es;
 // Ópticas (group tree, owner 2026-12-09): with Salud off only the opticians view is served, so it offers only that kind and
 // carries its own title (no «Todos los tipos»: every other kind answers 404).
 const opticasOnly=section==='salud'&&!DIR_HEALTH_ENABLED;
 const c=opticasOnly?{title:['Ópticas en Costa Rica','Opticians in Costa Rica'] as [string,string]}:COPY[section];
 const values=page.values,def=placeSection(section),kinds=(def?.kinds??[]).filter(k=>!opticasOnly||HEALTH_PUBLIC_KINDS.includes(k.value)),priceMode=placePriceMode(section);
 const link=(patch:Record<string,string|undefined>)=>hrefWith(basePath,{...values,cursor:undefined,...patch});
 const activeFilters=filtersOn(section,values),narrowed=narrowedBy(values);
 // Owner 2026-12-22 («los filtros tienen que ir en base a los resultados»): an option is offered only when some result of this
 // page has it (counts of dir_facets, each without its own filter), or while it is on. No counts (failed read) = as before.
 const found=page.ok?page.facets?.facets??null:null;
 const countOf=(kind?:string)=>(kind??'').split(',').reduce((n,k)=>n+(found?.kind?.find(x=>String(x.value)===k)?.count??0),0);
 const byCount=<T,>(list:T[],kind:(x:T)=>string|undefined,isOn:(x:T)=>boolean)=>!found?.kind?list:list.filter(x=>countOf(kind(x))>0||isOn(x)).sort((a,b)=>countOf(kind(b))-countOf(kind(a)));
 // The options dir_facets does not count (food, brand, price level, services), with the other filters on. null (the database
 // answered, not the copy) = the counts of the whole section, as before.
 const counts=found?.options??null;
 const priceOn=!!(values.priceMin||values.priceMax)||values.sort==='price_asc'||values.sort==='price_desc';
 const withPrices=!found||(found.withPrice??(found.price?.max!=null?1:0))>0||priceOn;
 // Same sort rule as the filters form: price sorts only where a price exists; distance only with the visitor's position.
 const priceSorts=withPrices&&(!found||priceOn||(found.withPrice??2)>1)&&(priceMode==='menu'||(priceMode==='product'&&!!values.product));
 // Like the professionals search in production (owner 2026-11-26): Mejor calificados by default, Más cercanos (asks for the
 // position), and the price sorts where prices exist. The chip shows the current order. Sections where some or all places
 // take no reviews (trámites, centros comerciales, educación, transporte) never sort by rating: Más relevantes by default.
 const rated=sectionRatingSort(section),defSort:SearchSort=rated?'best_rated':'relevance';
 const sorts=([defSort,'distance',...(priceSorts?['price_asc','price_desc'] as const:[])] as SearchSort[]);
 const sort=(values.sort as SearchSort|undefined)??defSort;
 // «Tipo» (owner 2026-12-26: every category is one kind of business): the rows of the category tree for this section, one by one,
 // and the types without a row. A group of an old address (Moda) shows as chosen while it is on, and is never offered.
 const row=viewRow(section,values),chosen=row?.q??values.kind;
 const types=sectionTypes(section).filter(x=>!opticasOnly||HEALTH_PUBLIC_KINDS.includes(x.kind??'')).map(x=>({...x,name:x.label[en?'en':'es']}));
 const isType=(x:{kind?:string;q?:string})=>row?.q?x.q===row.q:!!values.kind&&x.kind===values.kind;
 if(values.kind&&!types.some(isType)){const v=placeViewLabel(section,values);if(v)types.push({key:values.kind,label:v,name:v[en?'en':'es'],kind:values.kind,q:undefined});}
 // A category by name has no count of its own: offered over the whole country only, where it always has places.
 const shownTypes=byCount(types.filter(x=>!x.q||isType(x)||(!values.province&&!values.canton&&!values.bbox&&!values.kind&&countOf(kinds.map(k=>k.value).join(','))>MIN_VALUE_PLACES)),x=>x.kind,x=>!!x.q||isType(x));
 const typeText=(x:{q?:string})=>x.q??(row?.q?undefined:values.q);
 const menus:ChipMenu[]=[
  {key:'sort',label:sortLabel(sorts.includes(sort)?sort:defSort,en),active:false,options:sorts.map(s=>({value:`sort-${s}`,label:sortLabel(s,en),href:link({sort:s===defSort?undefined:s,...(s==='distance'?{bbox:undefined}:{})}),current:s===sort,...(s==='distance'&&!values.lat?{needsLocation:true}:{})}))},
  {key:'province',label:values.province??t('Provincia','Province'),active:!!values.province,options:[{value:'province-all',label:t('Todo el país','Whole country'),href:link({province:undefined,canton:undefined,bbox:undefined}),current:!values.province},
   ...CR_PROVINCES.filter(p=>!found?.province||p===values.province||found.province.some(x=>String(x.value)===p&&x.count>0)).map(p=>({value:p,label:p,href:link({province:p,canton:undefined,bbox:undefined}),current:values.province===p}))]},
  ...(shownTypes.length>1||(shownTypes.length&&chosen&&!opticasOnly)?[{key:'kind',label:types.find(isType)?.name??(section==='tiendas'?t('Tipo de tienda','Type of store'):t('Tipo','Type')),active:!!chosen,
   options:[...(opticasOnly?[]:[{value:'kind-all',label:t('Todos los tipos','All types'),href:link({kind:undefined,q:typeText({})}),current:!chosen}]),
    ...shownTypes.map(x=>({value:`kind-${x.key}`,label:x.name,href:link({kind:x.kind,q:typeText(x)}),current:isType(x)}))]}]:[]),
 ];
 const on=(k:string)=>values[k]==='1'||values[k]==='true';
 const facets=page.ok?page.facets:null;
 // 2026-11-27 (owner «aplica tus recomendaciones», migration 546): section chips with data only. Value lists come from
 // the section's places (count order, ≥ MIN_VALUE_PLACES each); «Abierto ahora» only where enough places have hours.
 const extra=sectionExtraFilters(section),stats=await data.stats;
 const sodaInCuisine=section==='restaurantes'&&extra.includes('soda')&&(((stats?.soda??0)>=MIN_VALUE_PLACES&&(!counts||narrows(counts.soda,counts.base.cuisine)))||on('soda'));
 const listMenu=(key:'cuisine'|'brand',label:string,all:string,list:{value:string;label:string;count:number}[]):ChipMenu|null=>{
  const current=values[key],here=(v:string)=>counts?.[key].find(x=>String(x.value)===v)?.count??0;
  const shown=list.filter(x=>x.value===current||(x.count>=MIN_VALUE_PLACES&&(!counts||narrows(here(x.value),counts.base[key]))));
  if(counts)shown.sort((a,b)=>here(b.value)-here(a.value));
  // One option alone is no choice (in Restaurantes the sodas are the other one).
  if(shown.length<(key==='cuisine'&&sodaInCuisine?1:2)&&!current)return null;
  // A value from the URL that the (cached, 10 min) section stats do not list yet keeps its proper label (QA 2026-11-28 bug 8).
  if(current&&!shown.some(x=>x.value===current))shown.push({value:current,label:key==='cuisine'?cuisineLabel(current,en):current,count:0});
  return {key,label:shown.find(x=>x.value===current)?.label??label,active:!!current,
   options:[{value:`${key}-all`,label:all,href:link({[key]:undefined}),current:!current},...shown.map(x=>({value:`${key}-${x.value}`,label:x.label,href:link({[key]:x.value}),current:x.value===current}))]};
 };
 const extraMenus:ChipMenu[]=[];
 if(extra.includes('cuisine')){const m=listMenu('cuisine',t('Tipo de comida','Cuisine'),t('Todos los tipos de comida','All cuisines'),
  // «Sodas y comida típica» already covers the typical food.
  (stats?.cuisines??[]).flatMap(x=>CUISINE_LABELS[x.value]&&!(sodaInCuisine&&x.value==='comida-tipica'&&values.cuisine!==x.value)?[{...x,label:CUISINE_LABELS[x.value][en?'en':'es']}]:[]));
  // Restaurantes (owner 2026-12-10): «Sodas y comida típica» (the soda filter) is the FIRST type of food, then the cuisines.
  // One type at a time: soda and cuisine are joined with AND, so picking one clears the other (same links as the
  // subcategory row). data-chip="soda" keeps the hook of the old «Sodas» chip.
  if(sodaInCuisine&&(m||on('soda'))){
   const pick=(o:ChipMenu['options'][number])=>o.value==='cuisine-all'?{...o,href:link({cuisine:undefined,soda:undefined}),current:!values.cuisine&&!on('soda')}
    :{...o,href:link({cuisine:o.value.slice('cuisine-'.length),soda:undefined})};
   const base=m??{key:'cuisine',label:t('Tipo de comida','Cuisine'),active:false,options:[{value:'cuisine-all',label:t('Todos los tipos de comida','All cuisines'),href:'',current:!values.cuisine}]};
   const [all,...rest]=base.options.map(pick);
   const sodaLabel=t('Sodas y comida típica','Sodas and Costa Rican food');
   extraMenus.push({...base,label:on('soda')&&!values.cuisine?sodaLabel:base.label,active:base.active||on('soda'),
    options:[all!,{value:'soda',label:sodaLabel,href:link({soda:on('soda')?undefined:'1',cuisine:undefined}),current:on('soda')},...rest]});
  }else if(m)extraMenus.push(m);}
 if(extra.includes('brand')){
  const [label,all]=section==='bancos'?[t('Banco','Bank'),t('Todos los bancos','All banks')]:section==='supermercados'?[t('Cadena','Chain'),t('Todas las cadenas','All chains')]:[t('Marca','Brand'),t('Todas las marcas','All brands')];
  const m=listMenu('brand',label,all,stats?.brands??[]);if(m)extraMenus.push(m);}
 menus.splice(2,0,...extraMenus);// after Ordenar and Provincia, before Tipo
 // 2026-11-29 (Yelp Y02, migration 602): distance, minimum rating and price level. They only narrow the results (the order
 // stays the chosen one). Distance sets radiusKm around the shared position; without one, the menu says so and each
 // option asks for it first (same flow as «Más cercanos»).
 const hasPoint=!!values.lat&&!!values.lng,radius=values.radiusKm;
 const kmLabel=(n:string|number)=>`${t('Hasta','Within')} ${n} km`;
 // Everything already loaded with its distance: only the radii that leave some place out and some place in.
 const kms=page.ok&&hasPoint&&!radius&&!page.result.nextCursor?page.result.items.flatMap(x=>x.kind==='place'?[x.distanceKm==null?Infinity:Number(x.distanceKm)]:[]):null;
 const radii=!radius&&page.ok&&page.facets&&page.facets.total<2?[]:RADIUS_KM_OPTIONS.filter(n=>!kms||narrows(kms.filter(k=>k<=n).length,kms.length));
 const yelpMenus:ChipMenu[]=!radii.length?[]:[{key:'distance',label:radius&&hasPoint?kmLabel(radius):t('Distancia','Distance'),active:!!radius&&hasPoint,
  options:[{value:'distance-all',label:t('Cualquier distancia','Any distance'),href:link({radiusKm:undefined}),current:!radius},
   ...radii.map(n=>({value:`distance-${n}`,label:kmLabel(n),href:link({radiusKm:String(n),bbox:undefined}),current:radius===String(n),...(hasPoint?{}:{needsLocation:true})}))]}];
 // Sections whose places take no reviews (sectionRatingSort false) get no rating filter.
 // Owner 2026-12-09: no «Calificación» chip, «Ordenar → Mejor calificados» covers it; shown only while it is on.
 if(rated&&values.ratingMin){const r=values.ratingMin,stars=(v:string)=>t(`${v}+ estrellas`,`${v}+ stars`);
  yelpMenus.push({key:'rating',label:r?stars(r):t('Calificación','Rating'),active:!!r,
   options:[{value:'rating-all',label:t('Cualquier calificación','Any rating'),href:link({ratingMin:undefined}),current:!r},
    // From the chosen one down there is always some result; above it, only when one of the loaded places reaches it.
    ...RATING_MIN_VALUES.filter(v=>Number(v)<=Number(r)||(page.ok&&page.result.items.some(x=>x.kind==='place'&&Number(x.rating.average??0)>=Number(v)))).map(v=>({value:`rating-${v}`,label:stars(v),href:link({ratingMin:v}),current:r===v}))]});}
 // Price level only where enough places of the section have one (dir_section_filter_stats.priceLevel), or when it is on.
 const levels=String(values.priceLevel??'').split(',').filter(x=>/^[1-4]$/.test(x));
 const levelsHere=[1,2,3,4].filter(n=>levels.includes(String(n))||!counts||narrows(counts.priceLevel.find(x=>String(x.value)===String(n))?.count??0,counts.base.priceLevel));
 if(((stats?.priceLevel??0)>=MIN_VALUE_PLACES&&levelsHere.length>1)||levels.length){
  const names=[t('Económico','Inexpensive'),t('Moderado','Moderate'),t('Caro','Pricey'),t('Muy caro','Very pricey')];
  const sign=(n:number)=>'₡'.repeat(n);
  // Owner 2026-12-10: colones signs plus an approximate amount where it means something (per person to eat, per night
  // to sleep), so «₡₡» is not a guess. Other sections keep the name only.
  const food=section==='restaurantes'||section==='cafes',stay=section==='hospedaje';
  const ranges=food?[t('menos de ₡5 000 por persona','under ₡5,000 per person'),t('₡5 000 a ₡10 000','₡5,000 to ₡10,000'),t('₡10 000 a ₡20 000','₡10,000 to ₡20,000'),t('más de ₡20 000','over ₡20,000')]
   :stay?[t('menos de ₡30 000 la noche','under ₡30,000 a night'),t('₡30 000 a ₡60 000','₡30,000 to ₡60,000'),t('₡60 000 a ₡120 000','₡60,000 to ₡120,000'),t('más de ₡120 000','over ₡120,000')]:null;
  const hints=food?[t('menos de 5 mil','under 5k'),t('5 a 10 mil','5k–10k'),t('10 a 20 mil','10k–20k'),t('más de 20 mil','over 20k')]
   :stay?[t('menos de 30 mil','under 30k'),t('30 a 60 mil','30k–60k'),t('60 a 120 mil','60k–120k'),t('más de 120 mil','over 120k')]:null;
  yelpMenus.push({key:'price-level',label:levels.length?levels.map(Number).sort().map(sign).join(' · '):t('Nivel de precio','Price level'),active:levels.length>0,
   options:[{value:'price-level-all',label:t('Cualquier precio','Any price'),href:link({priceLevel:undefined}),current:!levels.length},
    ...levelsHere.map(n=>{const has=levels.includes(String(n)),next=has?levels.filter(x=>x!==String(n)):[...levels,String(n)];
     return {value:`price-level-${n}`,hint:hints?.[n-1],label:`${sign(n)} ${names[n-1]}${ranges?` · ${ranges[n-1]}`:''}`,href:link({priceLevel:next.map(Number).sort().join(',')||undefined}),current:has};})]});
 }
 menus.splice(2+extraMenus.length,0,...yelpMenus);
 const flag=(key:'soda'|'reservations'|'atm'|'public',label:string,count:number,min=MIN_VALUE_PLACES):ChipToggle[]=>
  extra.includes(key)&&((count>=min&&(!counts||narrows(counts[key],counts.base[key==='soda'?'cuisine':key])))||on(key))?[{key,label,href:link({[key]:on(key)?undefined:'1'}),active:on(key)}]:[];
 // Without a filter of hours on, the total is what each of the two is compared with.
 const hoursOn=on('openNow')||on('open24h'),allPlaces=page.ok&&!hoursOn?page.facets?.total??Infinity:Infinity;
 const offersHours=(key:'openNow'|'open24h')=>on(key)||(openNowUseful(stats)&&(!found||narrows(found[key]??0,allPlaces)));
 // In Bancos «Con cajero» repeats the type «Cajero automático» while no branch says it has one.
 const atmIsType=!!counts&&counts.atm>0&&!values.kind&&counts.atm===countOf('atm');
 const toggles:ChipToggle[]=[
  // «Cerca de mí» left the chips (owner 2026-11-26): it lives in the search's location field; «Más cercanos» stays in Ordenar.
  // «Abierto ahora» (2026-11-27): only where the hours are known for enough places (openNowUseful), or when it is on.
  ...(offersHours('openNow')?[{key:'open-now',label:t('Abierto ahora','Open now'),href:link({openNow:on('openNow')?undefined:'1'}),active:on('openNow')}]:[]),
  // «24 horas» left the chips (owner 2026-11-26): «Abierto ahora» already covers it.
  // Restaurantes: «Sodas y comida típica» lives in «Tipo de comida» (owner 2026-12-10), not as an option of its own.
  ...(sodaInCuisine?[]:flag('soda',t('Sodas','Sodas'),stats?.soda??0)),
  ...flag('reservations',t('Acepta reservas','Takes reservations'),stats?.reservations??0,1),
  ...(atmIsType&&!on('atm')?[]:flag('atm',t('Con cajero','With ATM'),stats?.atm??0)),
  ...flag('public',section==='educacion'?t('Pública (MEP)','Public (MEP)'):t('CCSS','CCSS (public)'),stats?.public??0),
  // «Promociones» (603) only while it is on (owner 2026-12-09: almost no business publishes promotions, so the chip
  // mostly led to an empty page, e.g. in Bancos). Bring it back per section once there are places with promotions.
  ...(on('offers')?[{key:'offers',label:t('Promociones','Promotions'),href:link({offers:undefined}),active:true}]:[]),
 ];
 // A page filtered to one row of the category tree (Panaderías, Pizza, Playas...) carries its name everywhere.
 const sub=activeSubcategory(section,values),view=placeViewLabel(section,values),subTitle=view?(en?view.en:view.es):null;
 const place=values.canton??values.province,title=subTitle?`${subTitle} ${t('en','in')} ${place??'Costa Rica'}`:c.title[i];
 const clearLabel=t('Limpiar filtros','Clear filters'),clear=activeFilters>0?{href:hrefWith(basePath,{q:values.q,...Object.fromEntries(searchedKeys(section,values).map(k=>[k,values[k]]))}),label:clearLabel}:undefined;
 // Nothing chosen in the panel: an empty page speaks of what was searched, not of filters nobody put (owner 2026-12-27).
 const onlySearched=activeFilters===0&&!values.q&&!values.bbox;
 const clearAll=hrefWith(basePath,{q:values.q,...(opticasOnly?{kind:values.kind}:{})});
 const items=page.ok?page.result.items:[];
 const plainValues=Object.fromEntries(Object.entries(values).filter(([k,v])=>k!=='cursor'&&typeof v==='string'&&v)) as Record<string,string>;
 const listed=items.flatMap(it=>it.kind==='place'?[it]:[]);
 // Yelp result-card model (2026-11-19): cover photo + newest review snippet for the places of this page.
 // The accounts of this kind of business with a professional profile: section-accounts.ts.
 const gone=new Set<string>();
 const [extras,allAccounts]=await Promise.all([placeCardExtras(listed.map(p=>p.slug),gone),data.accounts]);
 const places=freshPlaces(listed,page.ok?page.stale:false,extras,gone);
 const {accounts,viewerId}=await accountsNotListed(allAccounts,places),services=[...servicesOfView(section,values),...(sharedServicesOfView(section,values)?.services??[])];
 // One list, one numbering (section-list.ts, owner 2026-12-22): never a block of its own above the results.
 const entries=sectionList(places,accounts,rated&&sort==='best_rated');
 // One card per chain (chains.ts); its other branches open under it and their pins carry its number.
 const {rows:folded}=foldChains(entries,e=>e.kind==='place'?e.place:null,{q:values.q,brand:values.brand});
 const rankOf=new Map(folded.flatMap(({row:e,branches},n)=>[...(e.kind==='place'?[e.place]:[]),...branches].map(p=>[p.slug,n+1] as const)));
 const list=chainListId(section,plainValues),nextCursor=page.ok?page.result.nextCursor:null;
 const chains=folded.map(f=>chainNode(f,{counts:counts?.chains,complete:!nextCursor,href:link({}),list,locale,extras}));
 const openChains=Object.fromEntries(folded.flatMap((f,n)=>chains[n]&&f.chain?[[f.chain.key,n+1] as const]:[]));
 const total=facets?.total==null?null:facets.total+accounts.length,where=values.canton??values.province;
 // «Buscar en esta zona» (2026-12-09): the visible map of the person's last search (bbox in the URL).
 const area=parseBbox(values.bbox);
 const widenedKm=page.ok?page.widenedKm:undefined;
 // One-line heading (owner 2026-12-11), computers and phones: «6.646 restaurantes en Costa Rica», «12 farmacias en Heredia».
 // A page of one category says its own noun («12 panaderías en Atenas») or «N resultados de Pizza en …»; the widened-search notice stays as it was.
 const headlineWhat:HeadlineWhat=sectionWhat(section,DIRECTORY_SECTION_LABELS[section]?.[en?'en':'es']??c.title[i],values,en);
 const count=total==null?null:widenedKm?t(`No hay en esta zona · los más cercanos, hasta ${widenedKm} km`,`None in this area · the nearest, up to ${widenedKm} km`)
  :resultsHeadline({count:total,en,area:!!area,where,what:headlineWhat});
 // The pins carry the number of their card.
 const points=placeMapPoints(places,locale,1,true,pinVisual(section,values,sub),extras).map(p=>({...p,rank:rankOf.get(p.id)??p.rank}));
 const filtersLabel=t('Filtros','Filters');
 // Group headings of the phone filters sheet (the desktop chips show the current value instead).
 const groupTitles:Record<string,string>={sort:t('Ordenar','Sort'),kind:section==='tiendas'?t('Tipo de tienda','Type of store'):t('Tipo','Type'),cuisine:t('Tipo de comida','Cuisine'),distance:t('Distancia','Distance'),
  rating:t('Calificación','Rating'),'price-level':t('Nivel de precio','Price level'),
  brand:section==='bancos'?t('Banco','Bank'):section==='supermercados'?t('Cadena','Chain'):t('Marca','Brand')};
 // Phones (owner 2026-12-10, Yelp/Airbnb): only the «Filtros» button; its sheet holds every useful group in this order:
 // Ordenar, Horario (Abierto ahora · Abierto 24 horas), Distancia, Tipo, Nivel de precio, Calificación, Marca/Cadena,
 // Tipo de comida, Provincia (only while it is on: the place goes in the search's location field), Opciones, Rango de precio.
 // Each group keeps its usefulness rule (openNowUseful, MIN_VALUE_PLACES…): a group without data is not offered.
 const hours=[
  ...(offersHours('openNow')?[{key:'open-now',label:t('Abierto ahora','Open now'),href:link({openNow:on('openNow')?undefined:'1'}),active:on('openNow')}]:[]),
  // Two different needs (owner 2026-12-10): open at this moment, or open any time of day or night.
  ...(offersHours('open24h')?[{key:'open-24h',label:t('Abierto 24/7','Open 24/7'),href:link({open24h:on('open24h')?undefined:'1'}),active:on('open24h')}]:[])];
 const PANEL_ORDER=['sort',...(section==='tiendas'?['kind']:[]),'hours','distance','kind','price-level','rating','brand','cuisine','province','options'];
 const panelGroups:PanelGroup[]=[
  ...menus.filter(m=>m.key!=='province'||m.active).map(m=>({key:m.key,title:groupTitles[m.key]??(m.key==='province'?t('Provincia','Province'):m.label),menu:m})),
  ...(hours.length?[{key:'hours',title:t('Horario','Opening hours'),toggles:hours}]:[]),
  ...(()=>{const rest=toggles.filter(x=>x.key!=='open-now'&&x.key!=='open-24h');return rest.length?[{key:'options',title:t('Servicios y facilidades','Services and amenities'),toggles:rest}]:[];})(),
 ].sort((a,b)=>PANEL_ORDER.indexOf(a.key)-PANEL_ORDER.indexOf(b.key));
 // Phones offer «Precio de un producto» only once the section has current prices in enough places (or while it is on).
 const productPrices=priceMode==='product'&&(!!(values.product||values.priceMin||values.priceMax)||await data.productPrices);
 const phone={groups:panelGroups,
  priceRange:priceMode&&productPrices&&withPrices?{mode:priceMode,baseHref:link({priceMin:undefined,priceMax:undefined,product:undefined}),product:values.product,priceMin:values.priceMin,priceMax:values.priceMax}:null,
  seeLabel:total==null?t('Ver resultados','Show results'):t(`Ver ${fmt(total,en)} ${total===1?'resultado':'resultados'}`,`Show ${fmt(total,en)} ${total===1?'result':'results'}`)};
 // Owner 2026-12-09: no «Provincia» chip, the place goes in the search's location field; shown only while it is on.
 const chipMenus=menus.filter(m=>m.key!=='province'||m.active);
 // Computers (owner 2026-12-11): the title row's «Filtros» opens this same panel, so both sizes offer the same filters.
 const chips=(variant:'bar'|'sheet')=><PlacesFilterChips variant={variant} menus={chipMenus} toggles={toggles} filtersLabel={filtersLabel} activeFilters={activeFilters} clear={clear} en={en} phone={phone}/>;
 // Twenty cards at a time (owner 2026-12-22): accounts beyond the first 20 wait in InfiniteMore, before the next places.
 const cards=folded.map(({row:e,asked,branches},n)=><Fragment key={e.kind==='place'?e.place.key:e.account.id}>
           <li className="ccr-search-card-slot min-w-0" data-section-account={e.kind==='account'?e.account.slug:undefined}>{e.kind==='place'?<PlaceCard item={e.place} locale={locale} rank={n+1} extra={extras[e.place.slug]??null} chain={chains[n]} branch={asked||branches.length>0}/>
            // The trade this list is about, not the person's main one («Plomería» read wrong under Llanteras).
            :<SectionAccountCard account={e.account} rank={n+1} activeCategory={services.find(id=>(e.account.professions??[]).includes(id))} viewerProfileId={viewerId}/>}</li>
           {/* «¿Ofrece este servicio?» after the 5th result, or the last of a shorter list (owner 2026-12-09; computers too since 2026-12-11). */}
           {n===Math.min(5,folded.length)-1&&<li className="ccr-search-card-slot min-w-0"><AddListingCard kind="business" locale={locale}/></li>}
          </Fragment>);
 // With a map area the map stays even without results, so the person can move it and search again.
 // A place without results shows that place, not San José.
 const mapArea=area??(points.length?null:boxOfPlace(values.province,values.canton));
 const map=points.length||mapArea?<PlacesMap cluster bare cooperative={false} searchArea area={mapArea} points={points} locale={locale} zoom={14} className="h-full w-full"
  label={t(`Mapa de ${points.length} resultados`,`Map of ${points.length} results`)}/>:null;
 return <div className="ccr-buscar-pagina flex min-h-screen flex-col bg-white" data-places-home={section}>
  <LandingNavbar forceCompactSearch mobileSearch/>
  <div className="ccr-navbar-spacer hidden h-16 lg:block" aria-hidden/>
  <DirectoryQuickNav floating={{title:subTitle??DIRECTORY_SECTION_LABELS[section]?.[en?'en':'es']??c.title[i],subtitle:where??'Costa Rica',back:t('Volver al inicio','Back to home'),listToggle:{list:t('Ver lista','Show list'),map:t('Ver mapa','Show map')}}}/>
  {/* Title row: the same strip as /profesionales (accent bar · H1 · count · chips). Phones carry the title in the sheet. */}
  <div className="hidden bg-white lg:block">
   <div className="mx-auto max-w-[1920px] px-4 pb-2.5 pt-3 sm:px-6 lg:px-8">
    <div className="flex items-center gap-2.5">
     <span className="h-5 w-1.5 shrink-0 rounded-full bg-[#009FD9]" aria-hidden/>
     <div className="flex min-w-0 shrink items-baseline gap-x-2">
      {count&&!widenedKm
       ?<h1 className="break-words text-lg font-bold leading-tight text-[#162543]" data-places-count={total}>{count}</h1>
       :<><h1 className="break-words text-lg font-bold leading-tight text-[#162543]">{title}</h1>
        {count&&<p className="break-words text-[13px] leading-tight text-[#6b7280]" data-places-count={total}>· {count}</p>}</>}
     </div>
     {/* No chips here (owner 2026-12-11): every filter lives in the «Filtros» sidebar on the left. */}
    </div>
   </div>
  </div>
  {/* No «Ver también profesionales de este rubro» link (owner 2026-11-27). */}
  <main id="contenido" className="flex-1 bg-white">
   <div className="mx-auto max-w-[1920px] px-0 py-0 lg:px-8 lg:pb-0 lg:pt-0">
    <SearchResultsLayout movimiento="seccion" hojaAbiertaAlInicio={data.openList} locale={locale} filters={null} map={map} countLabel={count??undefined} mapaPrimero={points.length>0&&MAP_FIRST_SECTIONS.has(section)}
     limpiar={clear} resetKey={JSON.stringify(values)} sinResultados={entries.length===0}
     // Phones: only «Filtros» (owner 2026-12-11: no filters outside Filtros, so no «Abierto ahora» chip over the map).
     sidebar={<PlacesFiltersSidebar panel={phone} title={filtersLabel} count={activeFilters} clear={clear} en={en}/>}
     quickFilters={<><h1 className="sr-only">{title}</h1>{chips('sheet')}</>}>
     <div className="min-w-0 space-y-0 lg:space-y-3 lg:pb-6" data-search-results={section}>
      {banner&&<div className="-mx-4 border-b border-[#eef2f6] px-4 py-3 lg:mx-0 lg:border-0 lg:p-0">{banner}</div>}
      {page.ok&&page.result.priceProduct&&<p className="py-2 text-[13px] text-[#526277] lg:py-0" data-price-product={page.result.priceProduct.slug}>{t('Precios de: ','Prices for: ')}
       <strong className="text-[#162543]">{page.result.priceProduct.name}{page.result.priceProduct.presentation?` (${page.result.priceProduct.presentation})`:''}</strong>{' · '}
       <a className="font-semibold text-[#007fae] hover:underline" href={`${en?'/en':''}/precios?producto=${encodeURIComponent(page.result.priceProduct.slug)}`}>{t('Comparar este producto','Compare this product')}</a></p>}
      {page.ok&&!page.result.priceProduct&&values.product&&priceMode==='product'&&<p className="py-2 text-[13px] text-[#526277] lg:py-0" data-price-product-missing>
       {t(`No encontramos "${values.product}" en el catálogo de precios. Pruebe con otro nombre o con el código de barras.`,`We did not find "${values.product}" in the price catalog. Try another name or the barcode.`)}</p>}
      {!page.ok
       ?(page.reason==='unavailable'?<div data-search-problem={page.reason}><LoadFailed what="businesses"/></div>:<p role="alert" data-search-problem={page.reason} className="my-3 rounded-2xl border border-amber-300 bg-amber-50 p-4 text-sm text-[#162543]">{searchProblemText(page.reason,en)}</p>)
       :entries.length===0
        ?<><div role="status" className="my-3 rounded-2xl border border-[#e5e7eb] bg-white px-6 py-10 text-center text-[#162543] lg:my-0">
          <p className="text-base font-bold">{onlySearched?`${resultsHeadline({count:0,en,where,what:headlineWhat}).replace(/^0 /,en?'We found no ':'No encontramos ')}.`:t('No encontramos resultados con estos filtros.','No results with these filters.')}</p>
          <p className="mt-1 text-sm text-[#526277]">{onlySearched?(where?t('Puede buscar en otra zona o en todo el país.','You can search another area or the whole country.'):t('Pruebe con otra búsqueda.','Try another search.')):t('Pruebe con menos filtros u otra zona.','Try fewer filters or another area.')}</p>
          {area&&<EnlaceDeFiltro href={link({bbox:undefined})} data-empty-remove="area" className="mt-4 mr-2 inline-flex min-h-11 items-center justify-center rounded-full border border-[#d7e1ea] bg-white px-6 text-sm font-bold text-[#162543] hover:border-[#009FD9]">{t('Buscar en todo el país','Search the whole country')}</EnlaceDeFiltro>}
          {on('openNow')&&narrowed>1&&<EnlaceDeFiltro href={link({openNow:undefined})} data-empty-remove="open-now" className="mt-4 mr-2 inline-flex min-h-11 items-center justify-center rounded-full border border-[#d7e1ea] bg-white px-6 text-sm font-bold text-[#162543] hover:border-[#009FD9]">{t('Quitar "Abierto ahora"','Remove "Open now"')}</EnlaceDeFiltro>}
          {onlySearched&&where&&<EnlaceDeFiltro href={link({province:undefined,canton:undefined})} data-empty-remove="place" className="mt-4 inline-flex min-h-11 items-center justify-center rounded-full bg-[#009FD9] px-6 text-sm font-bold text-white hover:bg-[#0089bb]">{t('Buscar en todo el país','Search the whole country')}</EnlaceDeFiltro>}
          {!onlySearched&&narrowed>0&&<EnlaceDeFiltro href={clearAll} className="mt-4 inline-flex min-h-11 items-center justify-center rounded-full bg-[#009FD9] px-6 text-sm font-bold text-white hover:bg-[#0089bb]">{t('Limpiar filtros','Clear filters')}</EnlaceDeFiltro>}
         </div>
         {/* Below the message, in its own band like in the list (owner 2026-12-09). */}
         <div className="-mx-4 border-t border-[#eef2f6] lg:mx-0 lg:mt-3 lg:border-t-0"><AddListingCard kind="business" locale={locale}/></div></>
        :<ol className="ccr-search-results-list -mx-4 flex w-[calc(100%+2rem)] min-w-0 flex-col gap-1.5 bg-white lg:mx-0 lg:w-full lg:gap-3 lg:bg-transparent" aria-label={t('Resultados','Results')}>
          {cards.slice(0,FIRST_CARDS)}
          {/* Owner 2026-11-26: the next 20 load by themselves while scrolling (skeleton meanwhile). */}
          <InfiniteMore key={JSON.stringify(plainValues)} ready={cards.slice(FIRST_CARDS)} initialNext={nextCursor?encodeCursor(nextCursor):null} startRank={folded.length+1} list={list} openChains={openChains} load={morePlaces.bind(null,section,plainValues,locale)} label={t('Cargando más resultados','Loading more results')}/>
         </ol>}
     </div>
    </SearchResultsLayout>
   </div>
  </main>
  <LandingFooter/>
 </div>;
}
