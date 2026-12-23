import {createElement,type ReactNode} from 'react';
import {sectionIcon} from '@/lib/visuals/section-visuals';
import {ArrowLeft,Barcode,ChevronRight,ListChecks,MapPin,MessageSquarePlus,PackageSearch,Search,Store,TrendingDown} from 'lucide-react';
import {CR_PROVINCES} from '@/lib/directory/listing-public';
import {COMPARE_SORTS,CONFIDENCE_LABEL,bilingual,categoryLabel,crDay,money,perUnitLabel,
 type Basket,type CompareSort,type OnlineOffer,type PriceComparison,type PriceHistory,type PriceOffer,type PriceOverview,type PriceOverviewItem,type PriceQuery,type PriceSearchItem,type PriceSearchResult,priceItemName} from '@/lib/directory/price-compare';
import type {PublicPriceCurrent,PublicPriceObservation} from '@/lib/directory/price-schemas';
import {hrefWith} from './listing-home-parts';
import {PlacesFilterChips,PlacesFiltersDrawer,type ChipMenu} from './places-search-controls';
import {SELECT_CLASS,SELECT_STYLE} from './select-style';
import {IconBadge,IconCircle} from '@/lib/visuals/icon-badge';
import {ROW_ICON} from '@/lib/visuals/row-icon';
import {AddToListButton,ClearList,ListFloatingBar,ListLink,ListQty} from './price-list-client';

/**
 * LOCAL PRO ONLY (multivertical P3): public price comparison /precios (/en/precios). Server component, plain GET
 * (works without JavaScript; the filter chips and drawer are the places-section primitives). Every price shows its
 * source, date, staleness and confidence; unit price is normalized per kg / litre / unit; the order is the lowest unit
 * price first (current prices before out-of-date ones), ties by place name — never payment. Prescription medicines are
 * never searchable (filtered in SQL).
 * 2026-11-19 redesign (owner): one prominent product search; landing with categories (product counts), products with
 * prices, today's ARESEP fuel prices (→ /gasolineras) and invitations to publish/report prices; a product page lists
 * one row per store from lowest to highest price («Mejor precio» on the first current one), with «Actualizado el»,
 * source label, the lowest price of the last 30 days and a small 90-day history. Filters: chips + drawer like the
 * places sections. No explanatory paragraphs (they live in the Terms, 13.1, and /como-ordenamos).
 * 2026-12-12 redesign (owner: «la idea de AhorraYa, pero mejor y con nuestro estilo»): search first (with «Mi lista»
 * beside it), quick categories as wrapping chips (never a sideways scroll), product cards with the cheapest store, the
 * price per kg/L and «Ahorra ₡X» against the most expensive store (biggest difference first), «Agregar a mi lista» on
 * cards and product pages, and the list page (?lista=) that totals the same products per store, recommends where to
 * buy and what splitting the purchase would save. The list lives in the device (price-list-client.tsx).
 */
// Phone: the landing showed ~60 category chips in a row; the most stocked ones show, the rest behind «Ver todas».
const CAT_PREVIEW=10;
export type PricePageData={invalid:boolean;unavailable:boolean;search:PriceSearchResult|null;comparison:PriceComparison|null;history:PriceHistory|null;
 overview:PriceOverview|null;fuel:PublicPriceCurrent|null;basket?:Basket|null};
type Props={locale:string;query:PriceQuery;data:PricePageData};
type T=(es:string,english:string)=>string;

const ring='focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#009FD9]';
const card='rounded-2xl border border-[#e5e7eb] bg-white';
const field='flex flex-col gap-1 text-sm font-medium';
const input='min-h-11 w-full rounded-xl border border-slate-300 bg-white px-3 text-base text-[#162543] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#0b7fab]';
const primaryBtn=`inline-flex h-11 shrink-0 items-center justify-center gap-1.5 rounded-full bg-[#009FD9] px-5 text-sm font-bold text-white hover:bg-[#0089bb] ${ring}`;
const ghostBtn=`inline-flex h-11 shrink-0 items-center justify-center gap-1.5 rounded-full border border-[#d7e1ea] bg-white px-5 text-sm font-bold text-[#162543] hover:border-[#009FD9] ${ring}`;
const SORT_LABEL:Record<CompareSort,[string,string]>={unit_price:['Precio por unidad','Unit price'],price:['Precio','Price'],place:['Comercio','Store']};
const TIPO_LABEL={supermercados:['Supermercados','Supermarkets'],farmacias:['Farmacias','Pharmacies']} as const;
const SUGGESTIONS:[string,string][]=[['Arroz','Rice'],['Frijoles','Beans'],['Leche','Milk'],['Huevos','Eggs'],['Café','Coffee'],['Acetaminofén','Acetaminophen']];
const fmtInt=(n:number,en:boolean)=>String(n).replace(/\B(?=(\d{3})+(?!\d))/g,en?',':'.');

export function PriceComparePage({locale,query,data}:Props){
 const en=locale==='en',t:T=(es,english)=>en?english:es,prefix=en?'/en':'',base=prefix+'/precios';
 const {invalid,unavailable,search,comparison,history,overview,fuel,basket}=data;
 const listView=query.list!=null&&!query.item;
 const keep={q:query.q??undefined,tipo:query.verticalParam??undefined,provincia:query.province??undefined,orden:query.sort==='unit_price'?undefined:query.sort,
  precioMin:query.priceMin!=null?String(query.priceMin):undefined,precioMax:query.priceMax!=null?String(query.priceMax):undefined,
  categoria:query.category??undefined,producto:query.item??undefined};
 const link=(patch:Record<string,string|undefined>)=>hrefWith(base,{...keep,...patch});
 const menus:ChipMenu[]=[
  {key:'tipo',label:query.verticalParam?TIPO_LABEL[query.verticalParam][en?1:0]:t('Tipo de comercio','Type of store'),active:!!query.verticalParam,options:[
   {value:'tipo-todos',label:t('Todos los comercios','All stores'),href:link({tipo:undefined}),current:!query.verticalParam},
   ...(['supermercados','farmacias'] as const).map(v=>({value:`tipo-${v}`,label:TIPO_LABEL[v][en?1:0],href:link({tipo:v}),current:query.verticalParam===v}))]},
  {key:'provincia',label:query.province??t('Provincia','Province'),active:!!query.province,options:[
   {value:'provincia-todas',label:t('Todo el país','Whole country'),href:link({provincia:undefined}),current:!query.province},
   ...CR_PROVINCES.map(p=>({value:p,label:p,href:link({provincia:p}),current:query.province===p}))]},
 ];
 const activeFilters=[query.verticalParam,query.province,query.priceMin,query.priceMax].filter(v=>v!=null).length;
 const clear=activeFilters>0?{href:hrefWith(base,{q:keep.q,producto:keep.producto,categoria:keep.categoria}),label:t('Limpiar filtros','Clear filters')}:undefined;
 const filtersLabel=t('Filtros','Filters');
 const landing=!query.item&&!query.q&&!query.category&&!listView;
 // No product catalogue yet: the search, its suggestions and the departments would all lead to nothing, so the page is
 // just the official fuel prices.
 const noProducts=landing&&!query.verticalParam&&overview?.totals.items===0;
 // Category / product: a child screen whose phone bar is «← Lácteos» / «← Producto» (precios/page.tsx), so the strip's
 // title, the category heading and the in-page back links stay only from lg (owner 2026-11-27).
 const childScreen=!invalid&&!!(query.item||query.category||listView);
 const kindOfItem=comparison?.item.kind;
 const reportHref=`${prefix}/${kindOfItem==='medicine'||query.verticalParam==='farmacias'?'farmacias':'supermercados'}`;
 return <main id="contenido" data-price-compare className={`mx-auto w-full max-w-6xl space-y-5 px-4 pt-3 text-[#162543] sm:px-6 sm:pt-4 ${listView?'pb-10':'pb-28 lg:pb-10'}`}>
  {/* Title row: the same strip as the places sections (accent bar · H1 · chips). */}
  {/* With only the fuel card (no catalogue yet) the title lines up with that centred card (parity audit 2026-12-11). */}
  <div className={`flex flex-col gap-2.5 lg:flex-row lg:items-center lg:gap-4 ${noProducts?'mx-auto w-full max-w-2xl':''}`}>
   <div className="flex items-center gap-2.5">
    <span className={`h-5 w-1.5 shrink-0 rounded-full bg-[#009FD9] ${childScreen?'max-lg:hidden':''}`} aria-hidden/>
    <h1 className={`text-lg font-bold leading-tight ${childScreen?'max-lg:sr-only':''}`}>{listView?t('Mi lista','My list'):t('Comparar precios','Compare prices')}</h1>
    {!listView&&overview&&overview.totals.priced>0&&<p className="hidden whitespace-nowrap text-[13px] text-[#6b7280] sm:block" data-price-totals>· {fmtInt(overview.totals.priced,en)} {overview.totals.priced===1?t('producto con precios','product with prices'):t('productos con precios','products with prices')}</p>}
   </div>
   {!noProducts&&!listView&&<div className="min-w-0 lg:flex-1" data-price-chips>
    <PlacesFilterChips variant="bar" menus={menus} toggles={[]} filtersLabel={filtersLabel} activeFilters={activeFilters} clear={clear} en={en}/>
   </div>}
  </div>

  {!query.item&&!noProducts&&!listView&&<SearchHero query={query} keep={keep} base={base} t={t} en={en} compact={!landing} overview={overview}/>}

  {(query.priceMin!=null||query.priceMax!=null)&&<p className="inline-flex flex-wrap items-center gap-1 rounded-full bg-[#EBF5FB] px-3 py-1.5 text-[13px] font-semibold text-[#007fae]" data-price-range-note>
   {t('Rango de precio del producto: ','Product price range: ')}
   {query.priceMin!=null?money(query.priceMin,'CRC',en):t('sin mínimo','no minimum')} – {query.priceMax!=null?money(query.priceMax,'CRC',en):t('sin máximo','no maximum')}</p>}
  {invalid&&<p role="alert" className="rounded-2xl border border-amber-300 bg-amber-50 p-4 text-sm">{t('Revise la búsqueda e intente de nuevo.','Please check your search and try again.')}</p>}
  {unavailable&&<p role="alert" className="rounded-2xl border border-amber-300 bg-amber-50 p-4 text-sm">{t('Los precios no están disponibles en este momento. Intente de nuevo en unos minutos.','Prices are not available right now. Please try again in a few minutes.')}</p>}

  {search&&!comparison&&<section aria-labelledby="price-results" className="space-y-3" data-price-results>
   <SectionTitle id="price-results">{t(`Resultados para "${search.q??''}"`,`Results for "${search.q??''}"`)}</SectionTitle>
   {search.items.length===0
    ?<Invitation t={t} prefix={prefix} reportHref={reportHref} empty title={t(`No encontramos "${query.q??''}"`,`We did not find "${query.q??''}"`)} hint={t('Pruebe con otra palabra o con el código de barras.','Try another word or the barcode.')}/>
    :<ul className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">{search.items.map(i=><li key={i.slug}><ProductCard item={i} href={link({q:keep.q,producto:i.slug,categoria:undefined})} t={t} en={en} searchItem/></li>)}</ul>}
  </section>}

  {query.category&&overview&&!query.item&&<section aria-labelledby="price-category" className="space-y-3" data-price-category={query.category}>
   <div className="flex flex-wrap items-center gap-x-3 gap-y-1 max-lg:hidden">
    <a href={link({categoria:undefined})} data-price-back className={`inline-flex min-h-9 items-center gap-1 text-[13px] font-semibold text-[#007fae] hover:underline ${ring}`}><ArrowLeft className="h-4 w-4" aria-hidden/>{t('Todas las categorías','All categories')}</a>
   </div>
   <SectionTitle id="price-category" phoneHidden>{categoryLabel(query.category,en)}</SectionTitle>
   {overview.items.length===0
    ?<Invitation t={t} prefix={prefix} reportHref={reportHref} empty title={t('Todavía no hay productos en esta categoría','No products in this category yet')}/>
    :<ul className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">{overview.items.map(i=><li key={i.slug}><ProductCard item={i} href={link({producto:i.slug,categoria:undefined})} t={t} en={en}/></li>)}</ul>}
  </section>}

  {comparison&&<Comparison c={comparison} history={history} en={en} t={t} base={base} keep={keep} prefix={prefix} reportHref={reportHref}/>}
  {query.item&&!comparison&&!unavailable&&!invalid&&<div className="space-y-4">
   <BackLink href={hrefWith(base,{q:keep.q,tipo:keep.tipo,provincia:keep.provincia})} t={t}/>
   <Invitation t={t} prefix={prefix} reportHref={reportHref} empty title={t('Ese producto no está disponible.','That product is not available.')}/>
  </div>}

  {listView&&basket&&<BasketView b={basket} base={base} t={t} en={en}/>}

  {!query.item&&!query.category&&!listView&&<Landing noProducts={noProducts} overview={overview} fuel={fuel} landing={landing} link={link} t={t} en={en} prefix={prefix} reportHref={reportHref}/>}

  {!listView&&!noProducts&&<ListFloatingBar base={base} en={en}/>}
  <PlacesFiltersDrawer title={filtersLabel} closeLabel={t('Cerrar','Close')}>
   <FiltersForm query={query} base={base} keep={keep} t={t}/>
  </PlacesFiltersDrawer>
 </main>;
}

function SectionTitle({id,children,aside,phoneHidden}:{id:string;children:ReactNode;aside?:ReactNode;phoneHidden?:boolean}){
 return <div className={`flex items-baseline justify-between gap-3 ${phoneHidden?'max-lg:sr-only':''}`}>
  <h2 id={id} className="text-[17px] font-bold leading-tight text-[#162543]">{children}</h2>{aside}
 </div>;
}

function BackLink({href,t}:{href:string;t:T}){
 return <a href={href} data-price-back className={`max-lg:hidden lg:inline-flex min-h-9 items-center gap-1 text-[13px] font-semibold text-[#007fae] hover:underline ${ring}`}><ArrowLeft className="h-4 w-4" aria-hidden/>{t('Productos','Products')}</a>;
}

/** The one prominent product search (plain GET), with «Mi lista» beside it. Keeps the type/province/range filters as
 *  hidden fields. Landing: a short promise and today's figures above it, frequent searches below. */
function SearchHero({query,keep,base,t,en,compact,overview}:{query:PriceQuery;keep:Record<string,string|undefined>;base:string;t:T;en:boolean;compact:boolean;overview:PriceOverview|null}){
 const hidden={tipo:keep.tipo,provincia:keep.provincia,precioMin:keep.precioMin,precioMax:keep.precioMax};
 const priced=overview?.totals.priced??0,stores=overview?.totals.stores??0;
 return <section className={compact?'':'rounded-3xl bg-[linear-gradient(180deg,#EBF5FB_0%,#F5FBFE_100%)] px-4 py-6 sm:px-8 sm:py-9'} data-price-hero={compact?'compact':'full'}>
  {!compact&&<div className="mx-auto mb-4 max-w-2xl text-center">
   <p className="text-[22px] font-extrabold leading-tight text-[#162543] sm:text-[28px]">{t('Compare antes de comprar','Compare before you buy')}</p>
   {priced>0&&<p className="mt-1.5 text-[14px] text-[#526277]" data-price-hero-stats>{t(`${fmtInt(priced,en)} productos`,`${fmtInt(priced,en)} products`)}{stores>0?t(` · ${stores} ${stores===1?'tienda':'tiendas'} en línea`,` · ${stores} online ${stores===1?'store':'stores'}`):''} · {t('del más barato al más caro','cheapest first')}</p>}
  </div>}
  <div className="mx-auto flex w-full max-w-2xl flex-col gap-2 sm:flex-row sm:items-center">
   <form method="get" action={base} role="search" aria-label={t('Buscar un producto','Search for a product')} data-price-search-form
    className="flex min-w-0 flex-1 items-center gap-1.5 rounded-full border border-[#d7e1ea] bg-white p-1.5 pl-4 shadow-[0_10px_30px_-18px_rgba(22,37,67,0.45)] focus-within:border-[#009FD9]">
    {Object.entries(hidden).map(([k,v])=>v?<input key={k} type="hidden" name={k} value={v}/>:null)}
    <Search className="h-5 w-5 shrink-0 text-[#6b7280]" aria-hidden/>
    <label className="min-w-0 flex-1"><span className="sr-only">{t('Producto o código de barras','Product or barcode')}</span>
     <input type="search" name="q" maxLength={100} defaultValue={query.q??''} enterKeyHint="search" autoComplete="off"
      placeholder={t('Buscar un producto','Search for a product')}
      className="h-10 w-full min-w-0 bg-transparent text-base text-[#162543] placeholder:text-[#8a96a8] focus:outline-none"/></label>
    <button type="submit" className={`inline-flex h-10 shrink-0 items-center justify-center rounded-full bg-[#009FD9] px-4 text-sm font-bold text-white hover:bg-[#0089bb] sm:px-6 ${ring}`}>{t('Buscar','Search')}</button>
   </form>
   <div className="flex justify-center"><ListLink base={base} en={en}/></div>
  </div>
  {!compact&&<ul className="mx-auto mt-3 flex max-w-2xl flex-wrap justify-center gap-1.5" aria-label={t('Búsquedas frecuentes','Popular searches')}>
   {SUGGESTIONS.map(([es,english])=><li key={es}><a href={hrefWith(base,{...hidden,q:en?english:es})} data-price-suggestion
    className={`inline-flex h-8 items-center rounded-full border border-[#cfe3ef] bg-white/80 px-3 text-[12px] font-semibold text-[#162543] hover:border-[#009FD9] ${ring}`}>{en?english:es}</a></li>)}
  </ul>}
 </section>;
}

/** Complete GET filters form inside the «Filtros» drawer (product page: price range of the offers). */
function FiltersForm({query,base,keep,t}:{query:PriceQuery;base:string;keep:Record<string,string|undefined>;t:T}){
 const hidden=query.item?{producto:keep.producto,orden:keep.orden,q:keep.q}:{categoria:keep.categoria};
 return <form method="get" action={base} aria-label={t('Filtrar precios','Filter prices')} data-price-filters-form data-price-range-form={query.item?'':undefined} className="space-y-4 text-[#162543]">
  {Object.entries(hidden).map(([k,v])=>v?<input key={k} type="hidden" name={k} value={v}/>:null)}
  {!query.item&&<label className={field}>{t('Producto o código de barras','Product or barcode')}
   <input type="search" name="q" maxLength={100} defaultValue={query.q??''} className={input} enterKeyHint="search" autoComplete="off"/></label>}
  <label className={field}>{t('Tipo de comercio','Type of store')}
   <select name="tipo" defaultValue={query.verticalParam??''} className={`${input} ${SELECT_CLASS}`} style={SELECT_STYLE}>
    <option value="">{t('Todos','All')}</option><option value="supermercados">{t('Supermercados','Supermarkets')}</option><option value="farmacias">{t('Farmacias (venta libre)','Pharmacies (over the counter)')}</option>
   </select></label>
  <label className={field}>{t('Provincia','Province')}
   <select name="provincia" defaultValue={query.province??''} className={`${input} ${SELECT_CLASS}`} style={SELECT_STYLE}>
    <option value="">{t('Todo el país','Whole country')}</option>{CR_PROVINCES.map(p=><option key={p} value={p}>{p}</option>)}
   </select></label>
  <fieldset className="grid grid-cols-2 gap-3">
   <legend className="mb-2 text-base font-bold">{t('Precio','Price')}</legend>
   <label className={field}>{t('Precio mínimo (₡)','Minimum price (₡)')}
    <input type="number" inputMode="numeric" name="precioMin" min={0} max={99999999} step={1} defaultValue={query.priceMin??''} className={input} data-price-min/></label>
   <label className={field}>{t('Precio máximo (₡)','Maximum price (₡)')}
    <input type="number" inputMode="numeric" name="precioMax" min={0} max={99999999} step={1} defaultValue={query.priceMax??''} className={input} data-price-max/></label>
  </fieldset>
  <div className="sticky bottom-0 -mx-4 flex gap-2 border-t border-[#eef2f6] bg-white px-4 pb-4 pt-3">
   <a href={hrefWith(base,{producto:keep.producto,q:keep.q,categoria:keep.categoria})} className="inline-flex min-h-11 flex-1 items-center justify-center rounded-full border border-[#d7e1ea] bg-white px-4 text-sm font-bold text-[#162543] hover:border-[#009FD9]">{t('Limpiar','Clear')}</a>
   <button type="submit" className="inline-flex min-h-11 flex-[2] items-center justify-center rounded-full bg-[#009FD9] px-4 text-sm font-bold text-white hover:bg-[#0089bb] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#162543]">{t('Aplicar filtros','Apply filters')}</button>
  </div>
 </form>;
}

function KindIcon({kind,className}:{kind:string;className?:string}){
 return createElement(sectionIcon(kind==='medicine'||kind==='pharmacy'?'farmacias':'supermercados'),{className,'aria-hidden':true});
}

/** A product: cheapest price (the most expensive one struck through), price per kg / litre / unit, the store where it is
 *  cheapest and «Ahorra ₡X» against the most expensive store (only with 2+ stores). The name is the link (it covers the
 *  card); «Agregar a mi lista» sits above it. */
function ProductCard({item,href,t,en,searchItem}:{item:PriceSearchItem|PriceOverviewItem;href:string;t:T;en:boolean;searchItem?:boolean}){
 const min=item.minPrice??null,max=item.maxPrice??null,unit=item.minUnitPrice??null;
 const save=min!=null&&max!=null&&item.offers>1&&max>min?max-min:0;
 const showUnit=unit!=null&&min!=null&&Math.round(unit)!==Math.round(min);
 return <div data-price-product-card={item.slug} data-price-search-item={searchItem?item.slug:undefined} className={`group relative flex h-full flex-col gap-3 ${card} p-4 transition-colors hover:border-[#009FD9] focus-within:border-[#009FD9]`}>
  <div className="flex items-start gap-3">
   <IconCircle className="h-11 w-11"><KindIcon kind={item.kind} className="h-[22px] w-[22px]"/></IconCircle>
   <div className="min-w-0 flex-1">
    <a href={href} className={`block break-words text-[15px] font-bold leading-snug text-[#162543] after:absolute after:inset-0 after:rounded-2xl after:content-[''] ${ring}`}>{item.name}</a>
    <p className="mt-0.5 break-words text-[13px] text-[#6b7280]">{[item.presentation,item.brand].filter(Boolean).join(' · ')||categoryLabel(item.category,en)}</p>
   </div>
  </div>
  {min!=null?<div className="flex items-end justify-between gap-3">
   <div className="min-w-0">
    <p className="flex flex-wrap items-baseline gap-x-2"><span className="text-[22px] font-extrabold leading-none text-[#162543]" data-price-card-min={min}>{money(min,'CRC',en)}</span>
     {save>0&&<s className="text-[13px] text-[#8a96a8]">{money(max!,'CRC',en)}</s>}</p>
    {showUnit&&<p className="mt-1 text-[12px] font-semibold text-[#526277]">{money(Math.round(unit!),'CRC',en)} {perUnitLabel(item.normalizedUnit,en)}</p>}
   </div>
   {save>0&&<span className="inline-flex shrink-0 items-center gap-1 rounded-full bg-[#E7F6EE] px-2.5 py-1 text-[12px] font-bold text-[#0f7a45]" data-price-card-save={save}>
    <TrendingDown className="h-3.5 w-3.5" aria-hidden/>{t('Ahorra ','Save ')}{money(save,'CRC',en)}</span>}
  </div>:<p className="text-[13px] text-[#6b7280]">{t('Sin precios todavía','No prices yet')}</p>}
  <div className="mt-auto flex flex-wrap items-center justify-between gap-x-3 gap-y-2 border-t border-[#eef2f6] pt-3">
   <p className="min-w-0 text-[12px] leading-snug text-[#526277]">
    {item.bestStore&&item.offers>1?<><span className="font-bold text-[#162543]">{t('Más barato en ','Cheapest at ')}{item.bestStore}</span><br/></>:item.bestStore?<><span className="font-bold text-[#162543]">{item.bestStore}</span><br/></>:null}
    <span className={item.offers>0?'font-semibold text-[#007fae]':''}>{item.offers===0?t('Sin comercios todavía','No stores yet'):item.offers===1?t('1 comercio con precio vigente','1 store with a current price'):t(`${item.offers} comercios con precio vigente`,`${item.offers} stores with a current price`)}</span>
   </p>
   {item.offers>0&&<AddToListButton slug={item.slug} en={en}/>}
  </div>
 </div>;
}

/** Polished empty state turned into an invitation: claimed businesses publish their prices; people report them. */
function Invitation({t,prefix,reportHref,title,hint,empty}:{t:T;prefix:string;reportHref:string;title?:string;hint?:string;empty?:boolean}){
 return <div className={`${card} overflow-hidden`} data-price-empty={empty?'':undefined} data-price-invite role={empty?'status':undefined}>
  {title&&<div className="flex flex-col items-center gap-2 px-5 pb-5 pt-7 text-center">
   <IconBadge icon={PackageSearch} size="xl"/>
   <p className="text-base font-bold">{title}</p>
   {hint&&<p className="text-sm text-[#526277]">{hint}</p>}
  </div>}
  <div className={`grid grid-cols-1 sm:grid-cols-2 ${title?'border-t border-[#eef2f6]':''}`}>
   <div className="flex items-start gap-3 p-5 sm:border-r sm:border-[#eef2f6]">
    <IconBadge icon={Store} className="h-10 w-10" glyphClassName="h-5 w-5"/>
    <div className="min-w-0 space-y-2.5">
     <p className="text-[15px] font-bold leading-tight">{t('¿Tiene un comercio? Publique sus precios gratis','Own a store? Publish your prices for free')}</p>
     <a href={`${prefix}/dashboard/negocio`} data-price-invite-business className={primaryBtn}>{t('Publicar precios','Publish prices')}</a>
    </div>
   </div>
   <div className="flex items-start gap-3 border-t border-[#eef2f6] p-5 sm:border-t-0">
    <IconBadge icon={MessageSquarePlus} className="h-10 w-10" glyphClassName="h-5 w-5"/>
    <div className="min-w-0 space-y-2.5">
     <p className="text-[15px] font-bold leading-tight">{t('¿Vio un precio en un comercio?','Saw a price at a store?')}</p>
     <a href={reportHref} data-price-invite-report className={ghostBtn}>{t('Reporte un precio','Report a price')}</a>
    </div>
   </div>
  </div>
 </div>;
}

function Landing({noProducts,overview,fuel,landing,link,t,en,prefix,reportHref}:{noProducts:boolean;overview:PriceOverview|null;fuel:PublicPriceCurrent|null;landing:boolean;
 link:(p:Record<string,string|undefined>)=>string;t:T;en:boolean;prefix:string;reportHref:string}){
 const cats=overview?.categories??[],items=overview?.items??[];
 const count=(v:'grocery'|'pharmacy')=>cats.filter(c=>c.vertical===v||c.vertical==='mixed').reduce((s,c)=>s+c.items,0);
 const departments=[
  {key:'supermercados' as const,label:t('Supermercado','Supermarket'),n:count('grocery'),stores:`${prefix}/supermercados`},
  {key:'farmacias' as const,label:t('Farmacia (venta libre)','Pharmacy (over the counter)'),n:count('pharmacy'),stores:`${prefix}/farmacias`},
 ];
 // No invitations here: without a catalogue there is nothing to publish or report yet.
 if(noProducts)return <div className="mx-auto max-w-2xl" data-price-fuel-only>
  {fuel&&<FuelCard fuel={fuel} t={t} en={en} prefix={prefix}/>}
 </div>;
 // Quick categories: wrapping chips (no sideways scroll), the most stocked first; the rest behind «Ver todas».
 const ranked=[...cats].sort((a,b)=>b.priced-a.priced||b.items-a.items);
 const pill=`inline-flex min-h-10 items-center gap-2 rounded-full border border-[#e5e7eb] bg-white py-1.5 pl-1.5 pr-3.5 text-[13px] font-bold leading-tight text-[#162543] hover:border-[#009FD9] ${ring}`;
 const chip=(c:typeof cats[number])=><li key={c.category} className="max-w-full">
  <a href={link({categoria:c.category,q:undefined})} data-price-category-chip={c.category} data-price-category-count={c.items} className={pill}>
   <span className="grid h-7 w-7 shrink-0 place-items-center rounded-full bg-[#EBF5FB]"><KindIcon kind={c.vertical} className="h-4 w-4 text-[#007fae]"/></span>
   <span className="break-words">{categoryLabel(c.category,en)}</span><span className="font-semibold text-[#8a96a8]">{fmtInt(c.items,en)}</span></a></li>;
 const first=ranked.slice(0,CAT_PREVIEW),rest=ranked.slice(CAT_PREVIEW);
 return <div className="space-y-6">
  {cats.length>0&&<section aria-labelledby="price-categories" className="space-y-3" data-price-categories>
   <SectionTitle id="price-categories">{t('Categorías','Categories')}</SectionTitle>
   <ul className="flex flex-wrap gap-2" aria-label={t('Categorías de productos','Product categories')}>
    {departments.map(d=><li key={d.key} className="max-w-full"><a href={d.n>0?link({tipo:d.key,q:undefined}):d.stores} data-price-department={d.key}
     className={`inline-flex min-h-10 items-center gap-2 rounded-full bg-[#162543] py-1.5 pl-1.5 pr-3.5 text-[13px] font-bold text-white hover:bg-[#1f3259] ${ring}`}>
     <span className="grid h-7 w-7 shrink-0 place-items-center rounded-full bg-white/15"><KindIcon kind={d.key==='farmacias'?'pharmacy':'grocery'} className="h-4 w-4"/></span>
     {d.label}<span className="font-semibold text-[#9fdcf3]">{d.n>0?fmtInt(d.n,en):t('Ver comercios','See stores')}</span></a></li>)}
    {first.map(chip)}
   </ul>
   {rest.length>0&&<details className="group/cats" data-price-categories-more><summary className={`inline-flex min-h-10 cursor-pointer list-none items-center gap-1.5 rounded-full px-1 text-[14px] font-bold text-[#007fae] hover:underline [&::-webkit-details-marker]:hidden ${ring}`}>
    <span className="group-open/cats:hidden">{t(`Ver todas las categorías (${fmtInt(cats.length,en)})`,`See all categories (${fmtInt(cats.length,en)})`)}</span><span className="hidden group-open/cats:inline">{t('Ver menos','See less')}</span>
    <ChevronRight className="h-4 w-4 rotate-90 group-open/cats:-rotate-90" aria-hidden/></summary>
    <ul className="mt-2 flex flex-wrap gap-2">{rest.map(chip)}</ul></details>}
  </section>}

  <div className="grid grid-cols-1 gap-6 lg:grid-cols-[minmax(0,1fr)_340px] lg:items-start">
   {items.length>0?<section aria-labelledby="price-popular" className="space-y-3" data-price-popular>
    <SectionTitle id="price-popular">{t('Donde más se ahorra hoy','Biggest savings today')}</SectionTitle>
    <ul className="grid grid-cols-1 gap-3 sm:grid-cols-2">{items.map(i=><li key={i.slug}><ProductCard item={i} href={link({producto:i.slug,q:undefined})} t={t} en={en}/></li>)}</ul>
   </section>:landing&&<Invitation t={t} prefix={prefix} reportHref={reportHref}/>}
   {fuel&&<div className="lg:sticky lg:top-20"><FuelCard fuel={fuel} t={t} en={en} prefix={prefix}/></div>}
  </div>

  {landing&&items.length>0&&<Invitation t={t} prefix={prefix} reportHref={reportHref}/>}
 </div>;
}

/** Today's national fuel prices (ARESEP): resolution and validity, linking to /gasolineras. */
function FuelCard({fuel,t,en,prefix}:{fuel:PublicPriceCurrent;t:T;en:boolean;prefix:string}){
 const items=fuel.items.filter(i=>i.current&&(i.item.kind==='fuel'||i.item.kind==='lpg'));
 if(!items.length)return null;
 const ref=items[0]!.current!;
 // Cheapest first, like every price list of this page.
 items.sort((a,b)=>a.current!.price-b.current!.price);
 return <section aria-labelledby="price-fuel" className={`${card} flex flex-col overflow-hidden`} data-price-fuel>
  <div className="flex items-center gap-3 border-b border-[#eef2f6] px-4 py-3.5">
   <span className={ROW_ICON}>{createElement(sectionIcon('gasolineras'),{'aria-hidden':true})}</span>
   <div className="min-w-0"><h2 id="price-fuel" className="text-[15px] font-bold leading-tight">{t('Combustibles','Fuel')}</h2>
    <p className="text-[12px] text-[#6b7280]">{t('Precio oficial de hoy','Official price today')}</p></div>
   <span className="ml-auto rounded-full bg-[#EBF5FB] px-2 py-0.5 text-[11px] font-bold text-[#007fae]">ARESEP</span>
  </div>
  <ul className="divide-y divide-[#eef2f6] px-4">{items.map(i=>{const [main,sub]=priceItemName(i.item,en).split(' (');return <li key={i.item.slug} data-price-fuel-item={i.item.slug} className="flex items-center justify-between gap-3 py-2.5">
   <span className="min-w-0 text-[14px] font-semibold leading-tight">{main}{sub&&<span className="ml-1 text-[12px] font-normal text-[#6b7280]">{sub.replace(/\)$/,'')}</span>}</span>
   <span className="shrink-0 whitespace-nowrap text-[15px] font-bold">{money(i.current!.price,i.current!.currency,en)}<span className="text-[12px] font-normal text-[#6b7280]"> / {i.item.unitBase==='l'?t('litro','liter'):i.item.unitBase}</span></span>
  </li>;})}</ul>
  <div className="mt-auto space-y-2 bg-[#F7FAFC] px-4 py-3">
   <p className="text-[12px] text-[#526277]" data-price-fuel-ref>{ref.sourceRef?`${t('Resolución','Resolution')} ${ref.sourceRef} · `:''}{t('Vigente desde el ','Valid from ')}{crDay(ref.validFrom,en)}{ref.validTo?`${t(' hasta el ',' to ')}${crDay(ref.validTo,en)}`:''}</p>
   {ref.source.url&&<a href={ref.source.url} rel="noopener noreferrer" target="_blank" className={`mr-4 inline-flex min-h-9 items-center text-[13px] font-semibold text-[#007fae] hover:underline ${ring}`}>{t('Ver fuente','View source')}</a>}
   <a href={`${prefix}/gasolineras`} className={`inline-flex min-h-9 items-center gap-1 text-[13px] font-bold text-[#007fae] hover:underline ${ring}`}>{t('Ver gasolineras','See fuel stations')}<ChevronRight className="h-4 w-4" aria-hidden/></a>
  </div>
 </section>;
}

/** Short source label of one price: official attribution (+ survey/resolution) or who reported it. */
function sourceLabel(o:PublicPriceObservation,en:boolean){
 const src=o.sourceKind.startsWith('official')?bilingual(o.source.attribution,en):CONFIDENCE_LABEL[o.confidence][en?'en':'es'];
 return `${src}${o.sourceRef?` · ${o.sourceRef}`:''}`;
}
function validLine(o:PublicPriceObservation,t:T,en:boolean){
 if(o.stale)return o.staleReason==='expired'?t('Vencido: ya no está vigente','Expired: no longer valid'):t('Desactualizado: puede haber cambiado','Out of date: it may have changed');
 return `${t('Vigente hasta el ','Valid until ')}${crDay(o.validTo&&o.validTo<o.staleAfter?o.validTo:o.staleAfter,en)}`;
}

/** One row of the store list: a price published by a place, or a store's online price (chain-wide, no place). */
type Row={key:string;name:string;price:number;currency:string;unitPrice:number;stale:boolean;o?:PriceOffer;w?:OnlineOffer};

function Comparison({c,history,en,t,base,keep,prefix,reportHref}:{c:PriceComparison;history:PriceHistory|null;en:boolean;t:T;base:string;keep:Record<string,string|undefined>;prefix:string;reportHref:string}){
 const unit=c.item.normalizedUnit;
 // Places and online stores in one list, sorted like the reader: current first, then the chosen key, then the name.
 const key=(r:Row)=>c.sort==='price'?r.price:c.sort==='unit_price'?r.unitPrice:0;
 const rows:Row[]=[...c.offers.map(o=>({key:o.place.slug,name:o.place.name,price:o.observation.price,currency:o.observation.currency,unitPrice:o.unitPrice,stale:o.observation.stale,o})),
  ...(c.online??[]).map(w=>({key:'web-'+w.storeId,name:w.store,price:w.price,currency:'CRC',unitPrice:w.unitPrice,stale:false,w}))]
  .sort((a,b)=>Number(a.stale)-Number(b.stale)||key(a)-key(b)||a.name.localeCompare(b.name,'es'));
 const best=rows.find(r=>!r.stale)??null;
 // «Usted ahorra ₡X» against the most expensive current price (same product, same presentation).
 const current=rows.filter(r=>!r.stale),dear=current.reduce<Row|null>((m,r)=>!m||r.price>m.price?r:m,null);
 const cheapest=current.reduce<Row|null>((m,r)=>!m||r.price<m.price?r:m,null);
 const save=cheapest&&dear&&dear.price>cheapest.price?dear.price-cheapest.price:0;
 // Online prices keep no history in the database (it is archived outside): until a place has a history, the lowest
 // known price is today's cheapest online one.
 const web=(c.online??[]).reduce<OnlineOffer|null>((m,w)=>!m||w.price<m.price?w:m,null);
 const low30=history?.low30??(web?{day:new Intl.DateTimeFormat('en-CA',{timeZone:'America/Costa_Rica'}).format(new Date(web.observedAt)),price:web.price}:null);
 return <section aria-labelledby="price-compare-title" className="space-y-5" data-price-comparison={c.item.slug}>
  <BackLink href={hrefWith(base,{q:keep.q,tipo:keep.tipo,provincia:keep.provincia,precioMin:keep.precioMin,precioMax:keep.precioMax})} t={t}/>
  {/* Product header: identity on the left, best price / 30-day low / history on the right. */}
  <div className={`${card} grid grid-cols-1 gap-0 overflow-hidden lg:grid-cols-[minmax(0,1fr)_380px]`}>
   <div className="flex items-start gap-4 p-4 sm:p-5">
    <IconCircle className="h-16 w-16"><KindIcon kind={c.item.kind} className="h-8 w-8"/></IconCircle>
    <div className="min-w-0 space-y-1">
     <h2 id="price-compare-title" className="break-words text-xl font-bold leading-tight sm:text-2xl">{c.item.name}</h2>
     <p className="text-[14px] text-[#526277]">{[c.item.presentation,c.item.brand,c.item.category&&categoryLabel(c.item.category,en)].filter(Boolean).join(' · ')}</p>
     {c.item.gtin&&<p className="inline-flex items-center gap-1.5 text-[12px] text-[#6b7280]"><Barcode className="h-4 w-4" aria-hidden/>{c.item.gtin}</p>}
     {rows.length>0&&<div className="pt-2"><AddToListButton slug={c.item.slug} en={en} size="lg"/></div>}
    </div>
   </div>
   <div className="grid grid-cols-2 gap-px border-t border-[#eef2f6] bg-[#eef2f6] lg:border-l lg:border-t-0">
    <div className="bg-white p-4" data-price-best>
     <p className="text-[12px] font-semibold text-[#6b7280]">{t('Mejor precio','Best price')}</p>
     {best?<><p className="mt-0.5 text-2xl font-extrabold leading-tight text-[#162543]">{money(best.price,best.currency,en)}</p>
      <p className="break-words text-[12px] text-[#526277]">{best.name}</p></>
      :<p className="mt-1 text-[13px] text-[#6b7280]">{t('Sin precios vigentes','No current prices')}</p>}
    </div>
    <div className="bg-white p-4" data-price-low30>
     <p className="flex items-center gap-1 text-[12px] font-semibold text-[#6b7280]"><TrendingDown className="h-3.5 w-3.5 text-[#009FD9]" aria-hidden/>{t('Precio más bajo en 30 días','Lowest price in 30 days')}</p>
     {low30?<><p className="mt-0.5 text-2xl font-extrabold leading-tight">{money(low30.price,'CRC',en)}</p>
      <p className="text-[12px] text-[#526277]">{crDay(low30.day+'T12:00:00-06:00',en)}</p></>
      :<p className="mt-1 text-[13px] text-[#6b7280]">{t('Sin datos todavía','No data yet')}</p>}
    </div>
    {save>0&&<div className="col-span-2 flex items-start gap-2.5 bg-[#F3FBF6] px-4 py-3" data-price-save={save}>
     <TrendingDown className="mt-0.5 h-4 w-4 shrink-0 text-[#0f7a45]" aria-hidden/>
     <p className="text-[13px] leading-snug text-[#162543]"><span className="font-bold text-[#0f7a45]">{t('Usted ahorra ','You save ')}{money(save,'CRC',en)} ({Math.round(save/dear!.price*100)} %)</span>{' '}
      {t(`comprando en ${cheapest!.name} en lugar de ${dear!.name} (${money(dear!.price,'CRC',en)}).`,`buying at ${cheapest!.name} instead of ${dear!.name} (${money(dear!.price,'CRC',en)}).`)}</p>
    </div>}
    {history&&history.points.length>=2&&<div className="col-span-2 bg-white px-4 pb-3 pt-2"><Sparkline h={history} t={t} en={en}/></div>}
   </div>
  </div>

  {c.regions.length>0&&<ul className="flex flex-wrap gap-1.5 pb-0.5" data-price-regions aria-label={t('Por provincia (precios vigentes)','By province (current prices)')}>{c.regions.map(r=><li key={r.province} data-price-region={r.province} className="max-w-full">
   <a href={hrefWith(base,{...keep,provincia:r.province||undefined})} className={`inline-flex min-h-9 flex-wrap items-center gap-x-1.5 rounded-2xl border border-[#d7e1ea] bg-white px-3 py-1 text-[12px] text-[#162543] hover:border-[#009FD9] ${ring}`}>
    <MapPin className="h-3.5 w-3.5 text-[#009FD9]" aria-hidden/><span className="font-bold">{r.province||t('Sin provincia','No province')}</span>
    <span className="text-[#526277]">{t('desde ','from ')}{money(r.minUnitPrice,'CRC',en)} {perUnitLabel(unit,en)} · {r.offers===1?t('1 comercio','1 store'):t(`${r.offers} comercios`,`${r.offers} stores`)}</span></a></li>)}</ul>}

  <section aria-labelledby="price-offers" className="space-y-3">
   <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
    <h3 id="price-offers" className="text-[17px] font-bold">{t('Precios por comercio','Prices by store')} <span className="font-normal text-[#6b7280]">({rows.length})</span></h3>
    <nav aria-label={t('Ordenar por','Sort by')} className="flex items-center gap-1 self-start rounded-full bg-[#f1f5f9] p-1">
     {COMPARE_SORTS.map(s=><a key={s} data-chip={s} href={hrefWith(base,{...keep,producto:c.item.slug,orden:s==='unit_price'?undefined:s})} aria-current={c.sort===s?'true':undefined}
      className={`inline-flex h-8 items-center rounded-full px-3 text-[12px] font-bold ${c.sort===s?'bg-white text-[#007fae] shadow-sm':'text-[#526277] hover:text-[#162543]'} ${ring}`}>{SORT_LABEL[s][en?1:0]}</a>)}
    </nav>
   </div>
   {rows.length===0
    ?<Invitation t={t} prefix={prefix} reportHref={reportHref} empty title={t('Todavía no hay precios para este producto','No prices for this product yet')}/>
    :<ol className="space-y-2.5" data-price-offers>{rows.map((r,idx)=>r.o?<OfferRow key={r.key} o={r.o} idx={idx} best={best===r} unit={unit} t={t} en={en} prefix={prefix} more={!r.stale&&cheapest?r.price-cheapest.price:0}/>
     :<OnlineOfferRow key={r.key} w={r.w!} idx={idx} best={best===r} unit={unit} t={t} en={en} more={cheapest?r.price-cheapest.price:0}/>)}</ol>}
  </section>
  {rows.length>0&&<Invitation t={t} prefix={prefix} reportHref={reportHref}/>}
  <p className="text-xs text-[#6b7280]">{t('Consultado el ','Checked on ')}{crDay(c.asOf,en)}</p>
 </section>;
}

/** «+₡70 más que el más barato» under the price of every current row that is not the cheapest. */
function MoreThan({more,t,en}:{more:number;t:T;en:boolean}){
 return more>0?<p className="mt-0.5 text-[12px] font-semibold text-[#b45309]" data-price-more={more}>+{money(more,'CRC',en)} {t('más','more')}</p>:null;
}

function OfferRow({o,idx,best,unit,t,en,prefix,more}:{o:PriceOffer;idx:number;best:boolean;unit:string;t:T;en:boolean;prefix:string;more:number}){
 const ob=o.observation,where=[o.place.locality??o.place.canton,o.place.province].filter(Boolean).join(', ');
 return <li data-price-offer={o.place.slug} data-price-stale={ob.stale?'1':undefined} data-price-best-offer={best?'':undefined}
  className={`rounded-2xl border p-4 ${best?'border-[#009FD9] bg-[#F5FBFE] shadow-[0_8px_24px_-18px_rgba(0,159,217,0.8)]':ob.stale?'border-[#e5e7eb] bg-[#f8fafc]':'border-[#e5e7eb] bg-white'}`}>
  <div className="flex items-start gap-3">
   <span className={`mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-full text-[12px] font-bold ${best?'bg-[#009FD9] text-white':ob.stale?'bg-[#e5e7eb] text-[#6b7280]':'bg-[#162543] text-white'}`} aria-hidden>{idx+1}</span>
   <div className="min-w-0 flex-1">
    <div className="flex items-start justify-between gap-3">
     <div className="min-w-0">
      {best&&<span className="mb-1 inline-flex rounded-full bg-[#009FD9] px-2 py-0.5 text-[11px] font-bold text-white" data-price-best-label>{t('Mejor precio','Best price')}</span>}
      <a href={`${prefix}/negocios/${o.place.slug}`} className={`block text-[15px] font-bold leading-snug text-[#162543] hover:underline ${ring}`}>{!ob.stale?<span className="sr-only">{idx+1}. </span>:null}{o.place.name}</a>
      {where&&<p className="mt-0.5 flex items-center gap-1 text-[13px] text-[#526277]"><MapPin className="h-3.5 w-3.5 shrink-0" aria-hidden/><span className="break-words">{where}</span></p>}
     </div>
     <div className="shrink-0 text-right">
      <p className={`text-xl font-extrabold leading-tight ${ob.stale?'text-[#6b7280]':'text-[#162543]'}`} data-price-value={ob.price}>{money(ob.price,ob.currency,en)}</p>
      <p className="text-[12px] font-semibold text-[#526277]" data-price-unit>{money(o.unitPrice,ob.currency,en)} {perUnitLabel(unit,en)}</p>
      <MoreThan more={more} t={t} en={en}/>
      {ob.stale&&<span className="mt-1 inline-flex rounded-full border border-slate-300 bg-white px-2 py-0.5 text-[11px] font-semibold text-[#526277]">{t('desactualizado','out of date')}</span>}
     </div>
    </div>
    <div className="mt-2 flex flex-wrap items-center gap-x-1.5 gap-y-1 border-t border-[#eef2f6] pt-2 text-[12px] leading-5 text-[#526277]">
     <span data-price-updated className="font-semibold text-[#162543]">{t('Actualizado el ','Updated on ')}{crDay(ob.observedAt,en)}</span>
     <span aria-hidden>·</span><span data-price-source>{sourceLabel(ob,en)}</span>
     <span aria-hidden>·</span><span data-price-staleness>{validLine(ob,t,en)}</span>
     {ob.sourceKind.startsWith('official')&&<span data-price-confidence className="rounded-full bg-[#EBF5FB] px-2 font-semibold text-[#007fae]">{CONFIDENCE_LABEL[ob.confidence][en?'en':'es']}</span>}
     {o.provenance&&<span data-price-provenance><a href={o.provenance.sourceUrl} rel="noopener noreferrer" target="_blank" className={`inline-flex min-h-6 items-center font-semibold text-[#007fae] underline-offset-2 hover:underline ${ring}`}>{t('Ver fuente','View source')}</a></span>}
    </div>
   </div>
  </div>
 </li>;
}

/** A store's online price: no place link (it is chain-wide), «Precio en línea · tienda · fecha» and the source page. */
function OnlineOfferRow({w,idx,best,unit,t,en,more}:{w:OnlineOffer;idx:number;best:boolean;unit:string;t:T;en:boolean;more:number}){
 return <li data-price-offer={'web-'+w.storeId} data-price-online={w.storeId} data-price-best-offer={best?'':undefined}
  className={`rounded-2xl border p-4 ${best?'border-[#009FD9] bg-[#F5FBFE] shadow-[0_8px_24px_-18px_rgba(0,159,217,0.8)]':'border-[#e5e7eb] bg-white'}`}>
  <div className="flex items-start gap-3">
   <span className={`mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-full text-[12px] font-bold text-white ${best?'bg-[#009FD9]':'bg-[#162543]'}`} aria-hidden>{idx+1}</span>
   <div className="min-w-0 flex-1">
    <div className="flex items-start justify-between gap-3">
     <div className="min-w-0">
      {best&&<span className="mb-1 inline-flex rounded-full bg-[#009FD9] px-2 py-0.5 text-[11px] font-bold text-white" data-price-best-label>{t('Mejor precio','Best price')}</span>}
      <p className="break-words text-[15px] font-bold leading-snug text-[#162543]"><span className="sr-only">{idx+1}. </span>{w.store}</p>
      {w.regularPrice!=null&&<p className="mt-0.5 text-[13px] text-[#526277]">{t('Precio regular ','Regular price ')}<s>{money(w.regularPrice,'CRC',en)}</s></p>}
     </div>
     <div className="shrink-0 text-right">
      <p className="text-xl font-extrabold leading-tight text-[#162543]" data-price-value={w.price}>{money(w.price,'CRC',en)}</p>
      <p className="text-[12px] font-semibold text-[#526277]" data-price-unit>{money(w.unitPrice,'CRC',en)} {perUnitLabel(unit,en)}</p>
      <MoreThan more={more} t={t} en={en}/>
     </div>
    </div>
    <div className="mt-2 flex flex-wrap items-center gap-x-1.5 gap-y-1 border-t border-[#eef2f6] pt-2 text-[12px] leading-5 text-[#526277]">
     <span data-price-source className="font-semibold text-[#162543]">{t('Precio en línea','Online price')} · {w.store} · {crDay(w.observedAt,en)}</span>
     <a href={w.sourceUrl} rel="noopener noreferrer nofollow" target="_blank" data-price-provenance className={`inline-flex min-h-6 items-center font-semibold text-[#007fae] underline-offset-2 hover:underline ${ring}`}>{t('Ver en la tienda','View at the store')}</a>
    </div>
   </div>
  </div>
 </li>;
}

/** «Mi lista» (?lista=): where the same products cost least, the totals per store, what splitting the purchase saves
 *  and the products with their cheapest store. Stores that lack a product are listed apart (never ranked against
 *  complete ones). */
function BasketView({b,base,t,en}:{b:Basket;base:string;t:T;en:boolean}){
 const n=b.items.reduce((s,i)=>s+i.qty,0);
 if(!b.items.length)return <div className={`${card} mx-auto flex max-w-xl flex-col items-center gap-3 px-5 py-9 text-center`} data-price-list-empty role="status">
  <IconBadge icon={ListChecks} size="xl"/>
  <p className="text-lg font-bold">{t('Su lista está vacía','Your list is empty')}</p>
  <p className="max-w-sm text-sm text-[#526277]">{t('Agregue productos con "Agregar a mi lista" y aquí verá en qué tienda le sale más barata la compra.','Add products with "Add to my list" and here you will see which store has the cheapest total.')}</p>
  <a href={base} className={primaryBtn}>{t('Buscar productos','Find products')}</a>
 </div>;
 const complete=b.stores.filter(s=>s.missing.length===0),partial=b.stores.filter(s=>s.missing.length>0);
 const best=complete[0]??null,dear=complete.length>1?complete[complete.length-1]!:null;
 const names=new Map(b.items.map(i=>[i.slug,i.name])),storeName=new Map(b.stores.map(s=>[s.id,s.name]));
 const unpriced=b.items.filter(i=>i.minPrice==null);
 const mixSaves=best&&b.mix&&b.mix.stores>1&&b.mix.total<best.total?best.total-b.mix.total:0;
 // No store has everything: the useful answer is buying each product where it is cheapest.
 const mixOnly=!best&&b.mix&&b.mix.total>0?b.mix:null;
 const count=(k:number)=>k===1?t('1 producto','1 product'):t(`${k} productos`,`${k} products`);
 return <div className="grid grid-cols-1 gap-5 lg:grid-cols-[minmax(0,1fr)_400px] lg:items-start" data-price-list>
  {/* Recommendation and totals: first on phones, the right column on computers. */}
  <div className="space-y-4 lg:sticky lg:top-20 lg:order-2">
   <section className="overflow-hidden rounded-2xl border border-[#009FD9] bg-[#F5FBFE] shadow-[0_8px_24px_-18px_rgba(0,159,217,0.8)]" data-price-list-best={best?.id??''} aria-labelledby="price-list-best">
    <div className="space-y-1 p-4 sm:p-5">
     <p className="text-[12px] font-bold uppercase tracking-wide text-[#007fae]">{best?t('Le conviene comprar en','Your best option'):t('Ninguna tienda tiene todo','No store has everything')}</p>
     {best?<>
      <h2 id="price-list-best" className="break-words text-2xl font-extrabold leading-tight">{best.name}</h2>
      <p className="text-[15px]"><span className="text-[26px] font-extrabold leading-tight" data-price-list-total={best.total}>{money(best.total,'CRC',en)}</span> <span className="text-[#526277]">{t('por ','for ')}{count(n)}</span></p>
      {dear&&dear.total>best.total&&<p className="inline-flex items-center gap-1.5 rounded-full bg-[#E7F6EE] px-2.5 py-1 text-[13px] font-bold text-[#0f7a45]" data-price-list-save={dear.total-best.total}>
       <TrendingDown className="h-4 w-4" aria-hidden/>{t(`Ahorra ${money(dear.total-best.total,'CRC',en)} frente a ${dear.name}`,`Save ${money(dear.total-best.total,'CRC',en)} compared with ${dear.name}`)}</p>}
     </>:mixOnly?<>
      <h2 id="price-list-best" className="text-[15px] font-semibold leading-snug text-[#162543]">{t('Comprando cada producto donde está más barato:','Buying each product where it is cheapest:')}</h2>
      <p className="text-[15px]" data-price-list-mix={mixOnly.total}><span className="text-[26px] font-extrabold leading-tight">{money(mixOnly.total,'CRC',en)}</span> <span className="text-[#526277]">{mixOnly.stores===1?t('en 1 tienda','at 1 store'):t(`en ${mixOnly.stores} tiendas`,`across ${mixOnly.stores} stores`)}</span></p>
      <p className="text-[13px] text-[#526277]">{t('Cada producto muestra abajo dónde está más barato.','Each product below shows where it is cheapest.')}</p>
     </>:<h2 id="price-list-best" className="text-[15px] font-semibold leading-snug text-[#162543]">{t('Ninguno de sus productos tiene precios en línea hoy.','None of your products has online prices today.')}</h2>}
    </div>
    {mixSaves>0&&b.mix&&<p className="border-t border-[#cfe3ef] bg-white px-4 py-3 text-[13px] leading-snug text-[#162543] sm:px-5" data-price-list-mix={b.mix.total}>
     {t(`Si compra cada producto donde está más barato, paga ${money(b.mix.total,'CRC',en)} en ${b.mix.stores} tiendas: ${money(mixSaves,'CRC',en)} menos.`,
        `Buying each product where it is cheapest costs ${money(b.mix.total,'CRC',en)} across ${b.mix.stores} stores: ${money(mixSaves,'CRC',en)} less.`)}</p>}
   </section>

   {b.stores.length>0&&<section aria-labelledby="price-list-stores" className={`${card} overflow-hidden`} data-price-list-stores>
    <h3 id="price-list-stores" className="border-b border-[#eef2f6] px-4 py-3 text-[15px] font-bold">{t('Total por tienda','Total per store')}</h3>
    <ol className="divide-y divide-[#eef2f6]">
     {complete.map((st,i)=><li key={st.id} data-price-list-store={st.id} className="flex items-center gap-3 px-4 py-3">
      <span className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-full text-[12px] font-bold text-white ${i===0?'bg-[#009FD9]':'bg-[#162543]'}`} aria-hidden>{i+1}</span>
      <span className="min-w-0 flex-1"><span className="block break-words text-[14px] font-bold leading-tight">{st.name}</span>
       <span className="block text-[12px] text-[#526277]">{t('Todos sus productos','All your products')}</span></span>
      <span className="shrink-0 text-right"><span className="block text-[16px] font-extrabold">{money(st.total,'CRC',en)}</span>
       {i===0?<span className="block text-[12px] font-bold text-[#007fae]">{t('Más barata','Cheapest')}</span>:<span className="block text-[12px] font-semibold text-[#b45309]">+{money(st.total-complete[0]!.total,'CRC',en)}</span>}</span>
     </li>)}
     {partial.map(st=><li key={st.id} data-price-list-store={st.id} data-price-list-partial={st.missing.length} className="flex items-start gap-3 bg-[#f8fafc] px-4 py-3">
      <span className="mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-[#e5e7eb] text-[12px] font-bold text-[#6b7280]" aria-hidden>–</span>
      <span className="min-w-0 flex-1"><span className="block break-words text-[14px] font-bold leading-tight">{st.name}</span>
       <span className="block break-words text-[12px] text-[#526277]">{t(`Le faltan ${st.missing.length}: `,`Missing ${st.missing.length}: `)}{st.missing.map(m=>names.get(m)).join(', ')}</span></span>
      <span className="shrink-0 text-right"><span className="block text-[15px] font-bold text-[#526277]">{money(st.total,'CRC',en)}</span>
       <span className="block text-[12px] text-[#6b7280]">{t('sin esos productos','without those')}</span></span>
     </li>)}
    </ol>
   </section>}
  </div>

  <section aria-labelledby="price-list-items" className="space-y-3 lg:order-1">
   <div className="flex flex-wrap items-baseline justify-between gap-2">
    <h2 id="price-list-items" className="text-[17px] font-bold">{t('Sus productos','Your products')} <span className="font-normal text-[#6b7280]">({count(n)})</span></h2>
    <ClearList base={base} en={en}/>
   </div>
   <ul className="space-y-2.5">{b.items.map(i=><li key={i.slug} data-price-list-item={i.slug} className={`${card} flex items-start gap-3 p-4`}>
    <div className="flex min-w-0 flex-1 items-start gap-3">
     <IconCircle className="h-10 w-10"><KindIcon kind={i.kind} className="h-5 w-5"/></IconCircle>
     <div className="min-w-0 flex-1">
      <a href={hrefWith(base,{producto:i.slug})} className={`block break-words text-[15px] font-bold leading-snug text-[#162543] hover:underline ${ring}`}>{i.name}</a>
      {i.presentation&&<p className="text-[13px] text-[#6b7280]">{i.presentation}</p>}
      <div className="mt-1.5 flex flex-wrap items-center justify-between gap-x-3 gap-y-2">
      <p className="text-[13px] text-[#526277]">{i.minPrice!=null?<><span className="font-bold text-[#162543]">{money(i.minPrice,'CRC',en)}</span>{t(' en ',' at ')}{storeName.get(i.minStore!)}{i.qty>1?<> · {t('subtotal ','subtotal ')}<span className="font-bold text-[#162543]">{money(i.minPrice*i.qty,'CRC',en)}</span></>:null}</>:t('Sin precios en línea hoy','No online prices today')}</p>
      <ListQty slug={i.slug} qty={i.qty} base={base} en={en}/>
      </div>
     </div>
    </div>
   </li>)}</ul>
   {unpriced.length>0&&<p className="text-[13px] text-[#526277]">{t('Los productos sin precios en línea hoy no cuentan en los totales.','Products without online prices today do not count in the totals.')}</p>}
   <p className="text-xs text-[#6b7280]">{t('Su lista se guarda en este dispositivo. Precios en línea de cada tienda, consultados el ','Your list is saved on this device. Online prices of each store, checked on ')}{crDay(b.asOf,en)}.</p>
  </section>
 </div>;
}

/** Skeletons of /precios (prod style: shimmer bones, shown after 180 ms): the same frame as each final screen. */
export function PriceCompareSkeleton({kind}:{kind:'landing'|'results'|'product'|'list'}){
 const bone=(c:string)=><span aria-hidden className={`ccr-skeleton-shimmer block ${c}`}/>;
 const cardBone=(k:number)=><div key={k} className={`${card} flex flex-col gap-3 p-4`}>
  <div className="flex items-start gap-3">{bone('h-11 w-11 shrink-0 rounded-full')}<div className="flex-1 space-y-2">{bone('h-4 w-4/5 rounded-full')}{bone('h-3 w-1/2 rounded-full')}</div></div>
  <div className="flex items-end justify-between">{bone('h-6 w-24 rounded-full')}{bone('h-6 w-24 rounded-full')}</div>
  <div className="flex items-center justify-between border-t border-[#eef2f6] pt-3">{bone('h-3 w-32 rounded-full')}{bone('h-9 w-36 rounded-full')}</div>
 </div>;
 // The title strip: accent bar + title (phones: only on the landing; child screens have the bar) and the filter chips.
 const strip=(title:boolean)=><div className="flex flex-col gap-2.5 lg:flex-row lg:items-center lg:gap-4">
  <div className={`flex items-center gap-2.5 ${title?'':'max-lg:hidden'}`}>{bone('h-5 w-1.5 rounded-full')}{bone('h-5 w-40 rounded-full')}</div>
  <div className="flex gap-2">{bone('h-10 w-36 rounded-full')}{bone('h-10 w-28 rounded-full')}{bone('h-10 w-24 rounded-full')}</div>
 </div>;
 return <div aria-busy="true" data-price-skeleton={kind} className="ccr-delayed-loading mx-auto w-full max-w-6xl space-y-5 px-4 pb-10 pt-3 sm:px-6 sm:pt-4">
  {kind==='landing'&&<>
   {strip(true)}
   <div className="space-y-4 rounded-3xl bg-[#F5FBFE] px-4 py-6 sm:px-8 sm:py-9">
    <div className="mx-auto max-w-md space-y-2">{bone('mx-auto h-7 w-64 max-w-full rounded-full')}{bone('mx-auto h-4 w-72 max-w-full rounded-full')}{bone('mx-auto h-4 w-40 rounded-full sm:hidden')}</div>
    <div className="mx-auto flex max-w-2xl flex-col gap-2 sm:flex-row">{bone('h-[52px] w-full rounded-full sm:w-auto sm:flex-1')}{bone('mx-auto h-11 w-36 rounded-full')}</div>
    <div className="mx-auto flex max-w-md flex-wrap justify-center gap-1.5">{['w-16','w-20','w-16','w-20','w-14','w-28'].map((w,i)=><span key={i}>{bone(`h-8 rounded-full ${w}`)}</span>)}</div>
   </div>
   {bone('h-5 w-28 rounded-full')}
   <div className="flex flex-wrap gap-2">{['w-40','w-32','w-36','w-28','w-44','w-32','w-36','w-40'].map((w,i)=><span key={i}>{bone(`h-10 rounded-full ${w}`)}</span>)}</div>
   <div className="grid grid-cols-1 gap-6 lg:grid-cols-[minmax(0,1fr)_340px]">
    <div className="space-y-3">{bone('h-5 w-52 rounded-full')}<div className="grid grid-cols-1 gap-3 sm:grid-cols-2">{[0,1,2,3].map(cardBone)}</div></div>
    {bone('h-72 rounded-2xl max-lg:hidden')}
   </div>
  </>}
  {kind==='results'&&<>
   {strip(true)}
   <div className="mx-auto flex max-w-2xl flex-col gap-2 sm:flex-row">{bone('h-[52px] w-full rounded-full sm:w-auto sm:flex-1')}{bone('mx-auto h-11 w-36 rounded-full')}</div>
   {bone('h-5 w-48 rounded-full')}
   <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">{[0,1,2,3,4,5].map(cardBone)}</div>
  </>}
  {kind==='product'&&<>
   {strip(false)}
   {bone('h-4 w-24 rounded-full max-lg:hidden')}
   <div className={`${card} grid grid-cols-1 overflow-hidden lg:grid-cols-[minmax(0,1fr)_380px]`}>
    <div className="flex items-start gap-4 p-4 sm:p-5">{bone('h-16 w-16 shrink-0 rounded-full')}<div className="flex-1 space-y-2.5">{bone('h-6 w-3/4 rounded-full')}{bone('h-6 w-1/2 rounded-full lg:hidden')}{bone('h-4 w-1/2 rounded-full')}{bone('h-4 w-1/3 rounded-full')}{bone('h-11 w-48 rounded-full')}</div></div>
    <div className="grid grid-cols-2 gap-px border-t border-[#eef2f6] bg-[#eef2f6] lg:border-l lg:border-t-0">
     {[0,1].map(i=><div key={i} className="space-y-2 bg-white p-4">{bone('h-3 w-20 rounded-full')}{bone('h-7 w-28 rounded-full')}{bone('h-3 w-16 rounded-full')}</div>)}
    </div>
   </div>
   {bone('h-5 w-48 rounded-full')}
   <div className="space-y-2.5">{[0,1,2].map(i=><div key={i} className="flex items-start gap-3 rounded-2xl border border-[#e5e7eb] p-4">{bone('h-7 w-7 shrink-0 rounded-full')}<div className="flex-1 space-y-2">{bone('h-4 w-32 rounded-full')}{bone('h-3 w-56 max-w-full rounded-full')}</div>{bone('h-6 w-20 rounded-full')}</div>)}</div>
  </>}
  {kind==='list'&&<div className="flex items-center gap-2.5 max-lg:hidden">{bone('h-5 w-1.5 rounded-full')}{bone('h-5 w-28 rounded-full')}</div>}
  {kind==='list'&&<div className="grid grid-cols-1 gap-5 lg:grid-cols-[minmax(0,1fr)_400px]">
   <div className="space-y-4 lg:order-2">{bone('h-40 rounded-2xl')}{bone('h-48 rounded-2xl')}</div>
   <div className="space-y-2.5 lg:order-1">{bone('h-5 w-40 rounded-full')}{[0,1,2].map(i=><div key={i} className={`${card} flex items-start gap-3 p-4`}>{bone('h-10 w-10 shrink-0 rounded-full')}<div className="flex-1 space-y-2">{bone('h-4 w-2/3 rounded-full')}{bone('h-3 w-1/3 rounded-full')}</div>{bone('h-9 w-32 rounded-full')}</div>)}</div>
  </div>}
 </div>;
}

/** 90-day lowest price per day: one 2px line, the last point marked, min/max labels; a compact list for screen readers. */
function Sparkline({h,t,en}:{h:PriceHistory;t:T;en:boolean}){
 const W=320,H=56,pad=6,pts=h.points;
 const first=new Date(pts[0]!.day+'T12:00:00Z').getTime(),last=new Date(pts[pts.length-1]!.day+'T12:00:00Z').getTime();
 const span=Math.max(1,last-first),vals=pts.map(p=>p.price),lo=Math.min(...vals),hi=Math.max(...vals),range=hi-lo||1;
 const x=(d:string)=>pad+(new Date(d+'T12:00:00Z').getTime()-first)/span*(W-2*pad);
 const y=(v:number)=>hi===lo?H/2:pad+(1-(v-lo)/range)*(H-2*pad);
 const path=pts.map((p,i)=>`${i?'L':'M'}${x(p.day).toFixed(1)},${y(p.price).toFixed(1)}`).join(' ');
 const end=pts[pts.length-1]!;
 return <figure className="space-y-1" data-price-history={pts.length}>
  <figcaption className="flex items-baseline justify-between text-[12px] text-[#6b7280]">
   <span className="font-semibold">{t(`Precio más bajo por día · ${h.days} días`,`Lowest price per day · ${h.days} days`)}</span>
   <span>{money(lo,'CRC',en)} – {money(hi,'CRC',en)}</span>
  </figcaption>
  <svg viewBox={`0 0 ${W} ${H}`} className="block h-auto w-full" aria-hidden>
   <line x1={pad} x2={W-pad} y1={y(lo)} y2={y(lo)} stroke="#e5e7eb" strokeWidth="1" strokeDasharray="3 3"/>
   <path d={path} fill="none" stroke="#009FD9" strokeWidth="2" strokeLinejoin="round" strokeLinecap="round"/>
   {pts.map(p=><circle key={p.day} cx={x(p.day)} cy={y(p.price)} r="6" fill="transparent"><title>{`${crDay(p.day+'T12:00:00-06:00',en)}: ${money(p.price,'CRC',en)}`}</title></circle>)}
   <circle cx={x(end.day)} cy={y(end.price)} r="3.5" fill="#162543" stroke="#fff" strokeWidth="2"/>
  </svg>
  <ul className="sr-only">{pts.map(p=><li key={p.day}>{crDay(p.day+'T12:00:00-06:00',en)}: {money(p.price,'CRC',en)}</li>)}</ul>
 </figure>;
}
