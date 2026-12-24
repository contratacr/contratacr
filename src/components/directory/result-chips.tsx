'use client';
import { withPendingResults } from "@/lib/search/results-pending";
import {Children,cloneElement,createContext,isValidElement,useContext,useEffect,useRef,useState,type ReactElement,type ReactNode} from 'react';
import {createPortal} from 'react-dom';
import {useCerrarConAtras} from '@/hooks/use-cerrar-con-atras';
import {useSearchParams} from 'next/navigation';
import {useLocale} from 'next-intl';
import {Check,ChevronDown,SlidersHorizontal,X} from 'lucide-react';
import {usePathname,useRouter} from '@/i18n/navigation';
import {TAKEOUT_SECTIONS} from '@/lib/directory/section-filters';
import type {PlaceOffered} from './place-results';
import {SHEET_EXIT_MS} from '@/lib/ui/sheet-exit';
import {manageModalFocus} from '@/lib/modal-focus';
import {usePendingQuery} from '@/lib/ui/pending-query';
import {AgarreDeHoja,useArrastrarParaCerrar} from '@/lib/ui/hoja-arrastrable';
import {animar,recordar,valorPrevio} from '@/lib/motion/animar';

/**
 * Chips of the app results (phones, inside the draggable sheet header). Two modes:
 * - place: Ordenar | Abierto ahora | Precio | Para llevar, each its own chip (all real: open now goes to the section search,
 *   price level and takeout are attributes of the place, sort by reviews is over the loaded page);
 * - service: FiltersIconChip first and ServiceChipExtras (Diagnóstico for auto, Solicitar cotización, Consultas virtuales,
 *   Más filtros) inside the existing professional chip row (SearchFilters), each one a parameter the professional search
 *   already understands (precio=quote, modalidad=video, q). There is no response-time or opening-hours data for
 *   professionals, so "Respuesta rápida" and "Abierto ahora" are not offered for services.
 * Every control writes the URL (the server page re-renders); the full filter sheet of places is built here.
 */
const OPEN_FILTERS='ccr:open-filters';
const pill='ccr-search-filter-chip inline-flex h-9 w-max shrink-0 items-center justify-center gap-1 whitespace-nowrap rounded-full border px-3 text-[13px] font-bold transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:outline-[#009FD9]';
const idle=`${pill} border-[#d7e1ea] bg-white text-[#162543]`;
const on=`${pill} border-[#009FD9] bg-[#EBF5FB] text-[#00688f]`;

function useParamWriter(){
 const sp=useSearchParams(),router=useRouter(),pathname=usePathname();
 const {query,ask}=usePendingQuery(sp.toString());
 const get=(k:string)=>new URLSearchParams(query).get(k);
 const write=(patch:Record<string,string|null>)=>{
  const p=new URLSearchParams(query);
  for(const [k,v] of Object.entries(patch)){if(v==null||v==='')p.delete(k);else p.set(k,v);}
  p.delete('page');
  const qs=p.toString();
  ask(qs);
  router.replace(withPendingResults(qs?`${pathname}?${qs}`:pathname),{scroll:false});
 };
 return {get,write};
}

/** Lets the footer's «Ver resultados» close the sheet through the same slide-down as the X and the dimmer. */
const SheetClose=createContext<((then:()=>void)=>void)|null>(null);

function Sheet({title,onClose,children,footer}:{title:string;onClose:()=>void;children:ReactNode;footer?:ReactNode}){
 const locale=useLocale(),en=locale==='en';
 // Phones (owner 2026-12-10): it rises from the bottom and goes back down; it unmounts once the slide ends.
 const [closing,setClosing]=useState(false);
 const close=(then:()=>void)=>{if(closing)return;setClosing(true);window.setTimeout(then,SHEET_EXIT_MS);};
 // Keyboard and screen readers (2026-12-22): focus goes in, Tab stays inside, Escape closes, and it returns to the button.
 // Phone's back closes it (2026-12-23); the filters chosen in it stay.
 useCerrarConAtras(!closing,()=>close(onClose),{sigueDireccion:true});
 const dialogRef=useRef<HTMLDivElement>(null),closeRef=useRef<()=>void>(()=>{});
 useEffect(()=>{closeRef.current=()=>close(onClose);});
 useEffect(()=>dialogRef.current?manageModalFocus(dialogRef.current,()=>closeRef.current()):undefined,[]);
 // Movimiento fase 2: se cierra también arrastrándola hacia abajo desde la cabecera (el mismo cierre de la X).
 const arrastrar=useArrastrarParaCerrar({cerrar:()=>close(onClose),media:'(max-width: 1023px)'});
 // Portalled to <body> (2026-11-27): the chips live inside the results sheet, which moves with a CSS transform, and a
 // transformed ancestor turns «fixed» into «relative to it» — the sheet opened below the screen, only its dimmer showed.
 // It only opens from a tap, so `document` always exists here. A footer (2026-12-10: «Limpiar» · «Ver resultados») stays
 // fixed under the scrolling groups. Phones (owner 2026-12-10, Yelp): nearly full height, «Filtros» centred, round X on
 // the right; the footer's «Limpiar» moves up to the left of this header (SheetFooter), hence the `relative`.
 return createPortal(<SheetClose.Provider value={close}><div ref={dialogRef} tabIndex={-1} className="fixed inset-0 z-[100] flex items-end outline-none lg:z-[1400] lg:items-center lg:justify-center lg:p-6" data-sheet-closing={closing||undefined} onClick={()=>close(onClose)} role="dialog" aria-modal="true" aria-label={title}>
  {/* The dimmer is its own layer (2026-12-21): it fades by opacity on the compositor, the panel never fades with it. */}
  <div className="ccr-sheet-dim absolute inset-0 bg-black/45" aria-hidden="true"/>
  <div onClick={e=>e.stopPropagation()} onPointerDown={arrastrar} className="ccr-sheet-panel relative flex max-h-[90dvh] w-full flex-col rounded-t-3xl bg-white text-[#162543] max-lg:h-[calc(100dvh-env(safe-area-inset-top)-12px)] max-lg:max-h-none lg:max-h-[80dvh] lg:max-w-xl lg:rounded-3xl lg:pb-1" data-chip-sheet>
   <AgarreDeHoja className="lg:hidden"/>
   <div className="flex shrink-0 items-center justify-between px-5 pb-2 pt-4 max-lg:touch-none max-lg:h-[68px] max-lg:justify-center max-lg:border-b max-lg:border-[#e8edf2] max-lg:px-24 max-lg:py-0"><h2 className="text-[18px] font-extrabold max-lg:text-center">{title}</h2>
    <button type="button" data-filters-close data-native-back="filters" onClick={()=>close(onClose)} aria-label={en?'Close':'Cerrar'} className="inline-flex h-11 w-11 items-center justify-center rounded-full hover:bg-[#f4f7fa] max-lg:absolute max-lg:right-4 max-lg:top-3 max-lg:border max-lg:border-[#d7e1ea] max-lg:bg-white"><X className="h-5 w-5" aria-hidden="true"/></button></div>
   <div className={`min-h-0 flex-1 overflow-y-auto px-5 ${footer?'pb-3':'pb-[calc(env(safe-area-inset-bottom)+88px)]'}`}>{children}</div>
   {footer&&<div className="shrink-0 px-5 pb-[calc(env(safe-area-inset-bottom)+12px)]">{footer}</div>}
  </div>
 </div></SheetClose.Provider>,document.body);
}

/** Filters icon, first chip of the service row (opens the full professional filters drawer of the layout). */
export function FiltersIconChip(){
 const en=useLocale()==='en';
 return <button type="button" data-chip="filters" aria-haspopup="dialog" aria-label={en?'Filters':'Filtros'} onClick={()=>window.dispatchEvent(new Event(OPEN_FILTERS))} className={`${idle} !px-2.5`}>
  <SlidersHorizontal className="h-4 w-4" aria-hidden="true"/></button>;
}

/** Service chips that map to parameters the professional search already reads. */
export function ServiceChipExtras({auto=false,videoOk=false}:{auto?:boolean;videoOk?:boolean}){
 const en=useLocale()==='en',t=(es:string,e:string)=>en?e:es;
 const {get,write}=useParamWriter();
 const diag=(get('q')??'').toLowerCase()==='diagnóstico';
 return <>
  {auto&&<button type="button" data-chip="diagnostic" aria-pressed={diag} onClick={()=>write({q:diag?null:'diagnóstico'})} className={diag?on:idle}>{t('Diagnóstico','Diagnostic')}</button>}
  <button type="button" data-chip="quote" aria-pressed={get('precio')==='quote'} onClick={()=>write({precio:get('precio')==='quote'?null:'quote'})} className={get('precio')==='quote'?on:idle}>{t('Solicitar cotización','Request a quote')}</button>
  {videoOk&&<button type="button" data-chip="virtual" aria-pressed={get('modalidad')==='video'} onClick={()=>write({modalidad:get('modalidad')==='video'?null:'video'})} className={get('modalidad')==='video'?on:idle}>{t('Consultas virtuales','Virtual consultations')}</button>}
  <button type="button" data-chip="more" onClick={()=>window.dispatchEvent(new Event(OPEN_FILTERS))} className={idle}>{t('Más filtros','More filters')}</button>
 </>;
}


/** C2 (movimiento 2026-12-16): the active-filter badge pops (scale 1.2 → 1, 300 ms) when its number changes after a
 *  filter, never on first paint. The results page remounts per filter, so the last number is remembered (valorPrevio). */
function useInsigniaQueSalta(count:number,kind:string){
 const ref=useRef<HTMLSpanElement>(null);
 useEffect(()=>{
  const canal='filtros-'+kind,antes=valorPrevio(canal,String(count));
  if(antes!==undefined&&count>0)animar(ref.current,[{transform:'scale(1.2)'},{transform:'scale(1)'}],{duration:300});
  return()=>recordar(canal,String(count));
 },[count,kind]);
 return ref;
}

/** The small bottom sheet of one chip (portalled to <body>, see Sheet). */
export const ChipSheet=Sheet;
/** The single «Filtros» button of the phone results (owner 2026-12-10, Yelp/Airbnb): sliders icon, the number of active
 *  filters as a badge, 44 px tall. Everything else lives in the one sheet it opens. */
export function FiltersButton({count,label,onOpen,kind,compact=false}:{count:number;label:string;onOpen:()=>void;kind:string;/** Square icon button that sits beside a search field (phone boards, owner 2026-12-10). */compact?:boolean}){
 const badge=useInsigniaQueSalta(count,compact?kind+'-icono':kind);
 if(compact)return <div className="relative shrink-0" data-chip-row={kind}>
  <button type="button" data-chip="filters" aria-haspopup="dialog" aria-label={label} title={label} onClick={onOpen}
   className={`grid h-12 w-12 place-items-center rounded-xl border transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:outline-[#009FD9] ${count>0?'border-[#009FD9] bg-[#EBF5FB] text-[#00688f]':'border-[#e5e7eb] bg-white text-[#162543]'}`}>
   <SlidersHorizontal className="h-5 w-5" aria-hidden="true"/>
  </button>
  {count>0&&<span ref={badge} data-filters-count={count} className="pointer-events-none absolute -right-1.5 -top-1.5 inline-flex h-5 min-w-5 items-center justify-center rounded-full bg-[#009FD9] px-1.5 text-[12px] font-extrabold text-white">{count}</span>}
 </div>;
 return <div className="flex w-full min-w-0 items-center" data-chip-row={kind}>
  <button type="button" data-chip="filters" aria-haspopup="dialog" aria-label={label} onClick={onOpen}
   className={`inline-flex h-11 shrink-0 items-center gap-2 whitespace-nowrap rounded-full border px-4 text-[14px] font-bold shadow-sm transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:outline-[#009FD9] ${count>0?'border-[#009FD9] bg-[#EBF5FB] text-[#00688f]':'border-[#d7e1ea] bg-white text-[#162543]'}`}>
   <SlidersHorizontal className="h-4 w-4 shrink-0" aria-hidden="true"/><span data-filters-label>{label}</span>
   {count>0&&<span ref={badge} data-filters-count={count} className="inline-flex h-5 min-w-5 items-center justify-center rounded-full bg-[#009FD9] px-1.5 text-[12px] font-extrabold text-white">{count}</span>}
  </button>
 </div>;
}

/** Computers (owner 2026-12-11, Yelp): the filters live in a left sidebar that is always open. Inside it the SAME groups
 *  render as compact rows with their checkbox / radio on the left (styles in globals.css, [data-filters-sidebar]) and a
 *  long group folds behind «Ver todas» at every width. */
export const FilterSidebarContext=createContext(false);
/** The column that holds FiltersSidebar on computers: 220 px, 250 px from 1280 px, with its own scroll. The searches and the
 *  boards (Empleos, Promociones, Solicitudes) use this same one; phones and tablets keep the «Filtros» button. */
export function FiltersColumn({children,className=''}:{children:ReactNode;className?:string}){
 return <aside data-results-sidebar className={`hidden min-h-0 min-w-0 shrink-0 lg:order-1 lg:block lg:w-[220px] lg:overflow-y-auto lg:overscroll-contain lg:pr-1 xl:w-[250px] ${className}`}>{children}</aside>;
}
export function FiltersSidebar({title,clear,children}:{title:string;clear?:ReactNode;children:ReactNode}){
 return <FilterSidebarContext.Provider value={true}>
  <div data-filters-sidebar className="pb-6">
   <div className="flex items-baseline justify-between gap-2 pb-2"><h2 className="text-[18px] font-extrabold text-[#162543]">{title}</h2>{clear}</div>
   {children}
  </div>
 </FilterSidebarContext.Provider>;
}
/** A group with more than LONG_GROUP options shows the first SHORT_GROUP on phones, until «Ver todas». */
const SHORT_GROUP=5,LONG_GROUP=6;
type OptionProps={className?:string;'aria-pressed'?:boolean|'true'|'false';'aria-current'?:string|boolean};
const isOption=(c:ReactNode):c is ReactElement<OptionProps>=>isValidElement(c)&&(c.type==='a'||c.type==='button');
const isChosen=(c:ReactElement<OptionProps>)=>[c.props['aria-pressed'],c.props['aria-current']].some(v=>v===true||v==='true');

/** Group of the filters sheet: a heading and its options. Phones (owner 2026-12-10, Yelp): large heading and one full-width
 *  row per option; a long list shows the first five (and any chosen one) with a centred «Ver todas (N)» row that expands it
 *  in place and turns into «Ver menos». Computers: pills. */
export function SheetGroup({id,title,children,className=''}:{id:string;title:string;children:ReactNode;className?:string}){
 const en=useLocale()==='en';
 const sidebar=useContext(FilterSidebarContext);
 const [all,setAll]=useState(false);
 const items=Children.toArray(children),options=items.filter(isOption);
 const long=options.length>LONG_GROUP,collapsed=long&&!all;
 const hidden=new Set<ReactNode>(collapsed?options.slice(SHORT_GROUP).filter(c=>!isChosen(c)):[]);
 return <section data-filter-group={id} aria-label={title} className={`border-b border-[#eef2f6] py-4 first:pt-1 last:border-0 max-lg:border-[#d5dde5] max-lg:pb-5 max-lg:pt-7 max-lg:first:pt-5 max-lg:last:pb-2 ${className}`}>
  <h3 className="mb-2.5 text-[15px] font-extrabold text-[#162543] max-lg:mb-2 max-lg:text-[22px] max-lg:leading-tight">{title}</h3>
  <div className="flex flex-wrap gap-2 max-lg:flex-col max-lg:flex-nowrap max-lg:gap-0">
   {items.map(c=>isOption(c)&&hidden.has(c)?cloneElement(c,{className:`${c.props.className??''} ${sidebar?'!hidden':'max-lg:!hidden'}`}):c)}
   {long&&<button type="button" data-filter-more={id} aria-expanded={all} onClick={()=>setAll(!all)} className={`flex min-h-[52px] w-full items-center justify-center gap-2 py-3 text-center text-[16px] font-bold text-[#007fae] ${sidebar?'lg:min-h-9 lg:justify-start lg:py-1.5 lg:text-[14px]':'lg:hidden'}`}>
    {all?(en?'See less':'Ver menos'):(en?`See all (${options.length})`:`Ver ${id==='language'?'todos':'todas'} (${options.length})`)}<ChevronDown className={`h-4 w-4 shrink-0 ${all?'rotate-180':''}`} strokeWidth={2.5} aria-hidden="true"/></button>}
  </div>
 </section>;
}
/** Price like Yelp (owner 2026-12-10): one row of four joined buttons, ₡ to ₡₡₡₡, any number of them on. `hint` is the
 *  short amount under the signs, only where it means something (per person to eat, per night to sleep). */
const PRICE_COLUMNS=['','grid-cols-1','grid-cols-2','grid-cols-3','grid-cols-4'];
export const priceRow=(cells:number)=>`grid w-full ${PRICE_COLUMNS[cells]??PRICE_COLUMNS[4]} overflow-hidden rounded-xl border border-[#c3ced9] lg:max-w-sm`;
export const priceCell=(active:boolean)=>`flex min-h-[52px] flex-col items-center justify-center border-l border-[#c3ced9] px-1 py-2 text-center first:border-l-0 ${active?'bg-[#EBF5FB] text-[#00688f]':'bg-white text-[#162543]'}`;
export function PriceCellContent({level,hint}:{level:number;hint?:string}){
 return <><span className="text-[16px] font-extrabold leading-tight">{'₡'.repeat(level)}</span>
  {hint&&<span className="mt-0.5 text-[11px] font-semibold leading-tight text-[#68778d]">{hint}</span>}</>;
}
/** Option of the filters sheet. Phones: a full-width row of at least 52 px, label left, mark right (OptionContent).
 *  Computers: a 44 px pill. A long label wraps, never cut. */
export const sheetOption=(active:boolean)=>`flex min-h-[52px] w-full items-center gap-4 border-b border-[#e8edf2] py-3 text-left text-[16px] font-medium leading-snug text-[#162543] transition-colors max-lg:last:border-b-0 lg:inline-flex lg:min-h-11 lg:w-auto lg:max-w-full lg:gap-1.5 lg:rounded-full lg:border lg:px-4 lg:py-2 lg:text-[14px] lg:font-bold ${active?'lg:border-[#009FD9] lg:bg-[#009FD9] lg:text-white':'lg:border-[#d7e1ea] lg:bg-white lg:text-[#162543]'}`;
/** Phones: the radio circle (one choice) or the square checkbox (`multi`, on/off) of an option row. */
function OptionMark({checked,multi}:{checked:boolean;multi:boolean}){
 return <span aria-hidden="true" data-option-mark={multi?'checkbox':'radio'} className={`grid h-6 w-6 shrink-0 place-items-center border-2 ${multi?'rounded-[6px]':'rounded-full'} ${checked?`border-[#009FD9] ${multi?'bg-[#009FD9]':'bg-white'}`:'border-[#c3ced9] bg-white'}`}>
  {checked&&(multi?<Check className="h-4 w-4 text-white" strokeWidth={3}/>:<span className="h-3 w-3 rounded-full bg-[#009FD9]"/>)}
 </span>;
}
/** Inside an option: the label and, on phones, its mark on the right. Computers keep the check before the label of a
 *  chosen pill. */
export function OptionContent({checked,multi=false,children}:{checked:boolean;multi?:boolean;children:ReactNode}){
 // Computer sidebar: the checkbox / radio first, then the label (Yelp).
 if(useContext(FilterSidebarContext))return <><span className="shrink-0"><OptionMark checked={checked} multi={multi}/></span><span className="min-w-0 flex-1 break-words">{children}</span></>;
 return <>
  {checked&&<Check className="h-3.5 w-3.5 shrink-0 max-lg:hidden" strokeWidth={3} aria-hidden="true"/>}
  <span className="min-w-0 break-words max-lg:flex-1">{children}</span>
  <span className="shrink-0 lg:hidden"><OptionMark checked={checked} multi={multi}/></span>
 </>;
}
/** Footer of the filters sheet: «Limpiar» and «Ver N resultados» (closes; the filters already applied on tap). On phones
 *  «Limpiar» sits at the left of the sheet header and «Ver N resultados» takes the whole footer. */
export function SheetFooter({clear,onClear,seeLabel,onSee}:{clear:string;onClear?:()=>void;seeLabel:string;onSee:()=>void}){
 const close=useContext(SheetClose);
 return <div className="-mx-5 flex gap-2 border-t border-[#eef2f6] bg-white px-5 pt-3" data-filters-footer>
  <button type="button" onClick={onClear} disabled={!onClear} data-filters-clear className="inline-flex min-h-12 flex-1 items-center justify-center rounded-full border border-[#d7e1ea] bg-white px-4 text-[15px] font-bold text-[#162543] disabled:opacity-40 max-lg:absolute max-lg:left-4 max-lg:top-3 max-lg:z-20 max-lg:min-h-11">{clear}</button>
  <button type="button" onClick={()=>close?close(onSee):onSee()} data-filters-see className="inline-flex min-h-12 flex-[2] items-center justify-center rounded-full bg-[#009FD9] px-4 py-2 text-[15px] font-extrabold text-white max-lg:min-h-[52px] max-lg:text-[16px]">{seeLabel}</button>
 </div>;
}

/** Place results of the app search (owner 2026-12-10, Yelp/Airbnb): on phones ONE «Filtros» button with the active count;
 *  its sheet holds every group (Ordenar, Horario, Precio, Opciones). This search has no 24-hours, rating or delivery
 *  parameter, so those groups are not offered. Every tap writes the URL in place; «Ver resultados» closes the sheet. */
export function ResultChips({section,total,offered,bar=false,sidebar=false}:{section?:string;
 /** The options with results in this search (place-results.tsx); until they are known, only the order and what is chosen. */offered?:PlaceOffered;
 /** Computers (owner 2026-12-11): the same groups in the always-open left sidebar (no button, no sheet). */sidebar?:boolean;
 /** Places of this search, for «Ver N resultados» (re-rendered by the server page after each change). */total?:number;
 /** Computers (owner 2026-12-11): a «Filtros» pill of the title row that opens this same panel. */bar?:boolean}={}){
 const locale=useLocale(),en=locale==='en',t=(es:string,e:string)=>en?e:es;
 const {get,write}=useParamWriter();
 const [open,setOpen]=useState(false);
 const [geoMsg,setGeoMsg]=useState<string|null>(null);
 const placeSort=get('orden')??'relevance';
 const hasPoint=!!get('lat')&&!!get('lng');
 const food=!section||TAKEOUT_SECTIONS.has(section);
 const abierto=get('abierto')==='1'||get('mod')==='open';
 const llevar=food&&(get('llevar')==='1'||get('mod')==='takeout');
 const niveles=(get('nivel')??'').split(',').filter(Boolean);
 const withLocation=(apply:(lat:string,lng:string)=>void)=>{
  if(hasPoint){apply(get('lat')!,get('lng')!);return;}
  if(!navigator.geolocation){setGeoMsg(t('Su navegador no ofrece ubicación.','Your browser does not provide location.'));return;}
  navigator.geolocation.getCurrentPosition(p=>{setGeoMsg(null);apply(p.coords.latitude.toFixed(5),p.coords.longitude.toFixed(5));},
   ()=>setGeoMsg(t('Active la ubicación para ordenar por distancia.','Turn on location to sort by distance.')),{timeout:8000,maximumAge:300000});
 };
 const toggle=(k:'abierto'|'llevar',v:boolean)=>write({[k]:v?null:'1',mod:null});
 const toggleLevel=(n:number)=>{const has=niveles.includes(String(n));const next=has?niveles.filter(x=>x!==String(n)):[...niveles,String(n)].sort();write({nivel:next.join(',')||null});};
 const options:{v:string;label:string}[]=[
  {v:'relevance',label:t('Recomendado','Recommended')},{v:'distance',label:t('Distancia','Distance')},
  {v:'rating',label:t('Calificación','Rating')},{v:'reviews',label:t('Más reseñas','Most reviewed')}].filter(o=>(o.v!=='rating'&&o.v!=='reviews')||offered?.reviews||placeSort===o.v);
 const levels=[1,2,3,4].filter(n=>offered?.levels.includes(n)||niveles.includes(String(n)));
 const count=(abierto?1:0)+(llevar?1:0)+(niveles.length?1:0);
 const anything=count>0||placeSort!=='relevance';
 const title=t('Filtros','Filters');
 const groups=<>
   <SheetGroup id="sort" title={t('Ordenar','Sort')}>
    {options.map(o=><button key={o.v} type="button" data-sort-option={o.label} aria-pressed={placeSort===o.v} className={sheetOption(placeSort===o.v)}
     onClick={()=>{const apply=(extra:Record<string,string|null>={})=>write({orden:o.v==='relevance'?null:o.v,...extra});if(o.v==='distance')withLocation((lat,lng)=>apply({lat,lng}));else apply();}}>
     <OptionContent checked={placeSort===o.v}>{o.label}{o.v==='distance'&&!hasPoint?t(' (pedirá su ubicación)',' (will ask for your location)'):''}</OptionContent></button>)}
   </SheetGroup>
   {geoMsg&&<p role="status" className="-mt-2 pb-2 text-[13px] font-semibold text-[#c0392b]">{geoMsg}</p>}
   {(abierto||offered?.openNow)&&<SheetGroup id="hours" title={t('Horario','Opening hours')}>
    <button type="button" data-chip="open-now" aria-pressed={abierto} onClick={()=>toggle('abierto',abierto)} className={sheetOption(abierto)}><OptionContent multi checked={abierto}>{t('Abierto ahora','Open now')}</OptionContent></button>
   </SheetGroup>}
   {(levels.length>1||niveles.length>0)&&<SheetGroup id="price" title={t('Nivel de precio','Price level')}>
    <div className={priceRow(levels.length)}>{levels.map(n=><button key={n} type="button" data-price-level={n} aria-pressed={niveles.includes(String(n))} onClick={()=>toggleLevel(n)} className={priceCell(niveles.includes(String(n)))}><PriceCellContent level={n}/></button>)}</div>
   </SheetGroup>}
   {food&&(llevar||offered?.takeout)&&<SheetGroup id="options" title={t('Servicios y facilidades','Services and amenities')}>
    <button type="button" data-chip="takeout" aria-pressed={llevar} onClick={()=>toggle('llevar',llevar)} className={sheetOption(llevar)}><OptionContent multi checked={llevar}>{t('Para llevar','Takeout')}</OptionContent></button>
   </SheetGroup>}
</>;
 if(sidebar)return <FiltersSidebar title={title} clear={anything?<button type="button" data-filters-clear onClick={()=>write({orden:null,abierto:null,llevar:null,nivel:null,mod:null})} className="text-[13px] font-bold text-[#007fae] hover:underline">{t('Limpiar','Clear')}{count>0?` (${count})`:''}</button>:undefined}>{groups}</FiltersSidebar>;
 return <>
  {bar
   ?<button type="button" data-chip="filters" aria-haspopup="dialog" onClick={()=>setOpen(true)} className={`${count>0?on:idle} gap-1.5 !text-[12px] shadow-sm`}>
    <SlidersHorizontal className="h-3.5 w-3.5 shrink-0" aria-hidden="true"/><span>{title}{count>0?` (${count})`:''}</span></button>
   :<FiltersButton kind="place" count={count} label={title} onOpen={()=>setOpen(true)}/>}
  {open&&<Sheet title={title} onClose={()=>setOpen(false)}
   footer={<SheetFooter clear={t('Limpiar','Clear')} onClear={anything?()=>write({orden:null,abierto:null,llevar:null,nivel:null,mod:null}):undefined}
    seeLabel={total==null?t('Ver resultados','Show results'):t(`Ver ${String(total).replace(/\B(?=(\d{3})+(?!\d))/g,'.')} ${total===1?'resultado':'resultados'}`,`Show ${String(total).replace(/\B(?=(\d{3})+(?!\d))/g,',')} ${total===1?'result':'results'}`)} onSee={()=>setOpen(false)}/>}>
   {groups}
  </Sheet>}
 </>;
}
