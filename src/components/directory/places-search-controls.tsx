'use client';
import { CandadoDeFondo } from "@/hooks/use-candado-de-fondo";
import { withPendingResults } from "@/lib/search/results-pending";
import { useCerrarConAtras } from "@/hooks/use-cerrar-con-atras";
import {FILTER_CHIP,FILTER_CHIP_IDLE,FILTER_CHIP_ON} from '@/components/search/filter-chip-classes';
import {useSearchParams} from 'next/navigation';
import {usePendingQuery} from '@/lib/ui/pending-query';
import {useEffect,useRef,useState,type ReactNode} from 'react';
import {useRouter} from 'next/navigation';
import {Check,ChevronDown,Navigation,SlidersHorizontal,X} from 'lucide-react';
import {CAPA_HOJA} from '@/lib/capas';
import {useGruposQuietos} from '@/hooks/use-grupos-quietos';
import {ChipSheet,FiltersButton,FiltersSidebar,OptionContent,PriceCellContent,SheetFooter,SheetGroup,priceCell,priceRow,sheetOption} from './result-chips';

/**
 * Filter chips + filters drawer of the places sections (/restaurantes, /farmacias…), 2026-11-19: the same row of pills
 * as /profesionales (same pill geometry) next to the title on desktop. Phones (owner 2026-12-10, Yelp/Airbnb): ONE
 * «Filtros» button with the active count (PhoneFilters); its bottom sheet holds every useful group with a heading
 * (Ordenar, Horario, Distancia, Tipo, Nivel de precio…), «Limpiar» and «Ver N resultados». No quick chips beside it.
 *
 * Changing a filter stays on the results view (owner 2026-12-09): links and the form to the SAME page are replaced in
 * place (router.replace, no scroll reset), so the map + sheet layout stays mounted, the sheet keeps its position and
 * the list and pins update. Everything is still a plain link / GET form without JavaScript.
 */
export const OPEN_DIR_FILTERS='ccr:dir-open-filters';
export type ChipOption={value:string;label:string;href:string;current:boolean;
 /** Price levels only: the short amount under the ₡ signs. */hint?:string;
 /** «Más cercanos» without a position: ask for it, then open the href with lat/lng (2 decimals, like the professionals search). */needsLocation?:boolean};
export type ChipMenu={key:string;label:string;active:boolean;options:ChipOption[];
 /** Group heading in the filters panel (the chip shows the current value instead). */title?:string;
 /** One line above the options (2026-11-29: the distance menu says it needs the position when there is none). */note?:string};
export type ChipToggle={key:string;label:string;href:string;active:boolean;
 /** «Cerca de mí» without a position: ask for it, then open the href with lat/lng (2 decimals). */needsLocation?:boolean;
 /** Short notice when the position cannot be read. */locationFailed?:string};

const pill=FILTER_CHIP,idle=FILTER_CHIP_IDLE,on=FILTER_CHIP_ON;

type Go=(href:string)=>void;
/** Asks for the position, then opens `href` with lat/lng (2 decimals, like the professionals search); `fail` otherwise. */
function goWithLocation(href:string,fail:()=>void,go:Go){
 if(!('geolocation' in navigator))return fail();
 navigator.geolocation.getCurrentPosition(pos=>{const u=new URL(href,location.href);u.searchParams.set('lat',pos.coords.latitude.toFixed(2));u.searchParams.set('lng',pos.coords.longitude.toFixed(2));go(u.pathname+u.search);},fail,{timeout:10000,maximumAge:300000});
}

/** In-place navigation for links and GET forms that point at the current page; anything else navigates normally. */
function useInPlace(after?:()=>void){
 const router=useRouter();
 const go:Go=href=>{router.replace(withPendingResults(href),{scroll:false});after?.();};
 const samePage=(url:URL)=>url.origin===location.origin&&url.pathname===location.pathname;
 const onClick=(e:React.MouseEvent)=>{
  if(e.defaultPrevented||e.button!==0||e.metaKey||e.ctrlKey||e.shiftKey||e.altKey)return;
  const a=(e.target as Element|null)?.closest?.('a[href]') as HTMLAnchorElement|null;
  if(!a||a.target==='_blank'||a.hasAttribute('download'))return;
  const url=new URL(a.href,location.href);
  if(!samePage(url))return;
  e.preventDefault();
  go(url.pathname+url.search);
 };
 const onSubmitCapture=(e:React.FormEvent)=>{
  const form=e.target as HTMLFormElement;
  if(!(form instanceof HTMLFormElement)||(form.method||'get').toLowerCase()!=='get')return;
  const url=new URL(form.action||location.href,location.href);
  if(!samePage(url))return;
  e.preventDefault();
  const params=new URLSearchParams();
  for(const [k,v] of new FormData(form))if(typeof v==='string'&&v!=='')params.append(k,v);
  const qs=params.toString();
  go(qs?`${url.pathname}?${qs}`:url.pathname);
 };
 return {go,onClick,onSubmitCapture};
}

function Menu({menu,openKey,setOpenKey,go}:{menu:ChipMenu;openKey:string|null;setOpenKey:(k:string|null)=>void;go:Go}){
 const open=openKey===menu.key;
 return <div className="relative" data-chip-menu={menu.key}>
  <button type="button" aria-expanded={open} aria-haspopup="true" onClick={()=>setOpenKey(open?null:menu.key)} className={menu.active?on:idle}>
   <span>{menu.label}</span><ChevronDown className={`h-3.5 w-3.5 shrink-0 transition-transform ${open?'rotate-180':''}`} aria-hidden="true"/></button>
  {open&&<ul className="absolute left-0 top-full z-[60] mt-1.5 max-h-80 min-w-[13rem] overflow-y-auto rounded-2xl border border-[#e5e7eb] bg-white p-1.5 shadow-[0_18px_40px_-18px_rgba(15,23,42,0.45)]">
   {menu.note&&<li className="px-3 pb-1.5 pt-1 text-[12.5px] font-medium leading-snug text-[#526277]" data-chip-note={menu.key}>{menu.note}</li>}
   {menu.options.map(o=><li key={o.value}><a href={o.href} data-chip={o.value} aria-current={o.current?'true':undefined}
    onClick={o.needsLocation?e=>{e.preventDefault();goWithLocation(o.href,()=>setOpenKey(null),go);}:()=>setOpenKey(null)}
    className={`flex min-h-10 items-center rounded-xl px-3 text-[13px] ${o.current?'bg-[#EBF5FB] font-bold text-[#007fae]':'font-semibold text-[#162543] hover:bg-[#f4f7fa]'}`}>{o.label}</a></li>)}
  </ul>}
 </div>;
}

export function PlacesFilterChips({variant,menus,toggles,filtersLabel,activeFilters,clear,en,phone}:{variant:'bar'|'sheet';menus:ChipMenu[];toggles:ChipToggle[];
 filtersLabel:string;activeFilters:number;clear?:{href:string;label:string};en:boolean;
 /** Phones only: the groups of the single filters sheet, in order, and the price range form. */phone?:PhonePanel}){
 const [openKey,setOpenKey]=useState<string|null>(null);
 const [failedKey,setFailedKey]=useState<string|null>(null);
 const root=useRef<HTMLDivElement>(null);
 const {go,onClick}=useInPlace();
 useEffect(()=>{
  if(!openKey)return;
  const away=(e:PointerEvent)=>{const t=e.target as Element;if(!root.current?.contains(t))setOpenKey(null);};
  const esc=(e:KeyboardEvent)=>{if(e.key==='Escape')setOpenKey(null);};
  document.addEventListener('pointerdown',away);document.addEventListener('keydown',esc);
  return ()=>{document.removeEventListener('pointerdown',away);document.removeEventListener('keydown',esc);};
 },[openKey]);
 if(variant==='sheet')return <PhoneFilters panel={phone??{groups:[]}} title={filtersLabel} count={activeFilters} clear={clear} en={en} go={go} onClick={onClick}/>;
 // Computers (owner 2026-12-11): the «Filtros» pill opens the very same panel as the phones (same groups, labels and
 // order); without `phone` (price comparison) it still opens the page's own drawer.
 const filters=<button type="button" data-dir-filters-button aria-haspopup="dialog" onClick={()=>window.dispatchEvent(new Event(OPEN_DIR_FILTERS))} className={activeFilters>0?on:idle}>
  <SlidersHorizontal className="h-3.5 w-3.5 shrink-0" aria-hidden="true"/><span>{filtersLabel}{activeFilters>0?` (${activeFilters})`:''}</span></button>;
 // A toggle that is on reads as on (owner 2026-11-26): filled brand blue, white text and a check.
 // «Cerca de mí» (owner 2026-11-26) asks for the position first; if it fails, the chip says so for a moment.
 const askLocation=(x:ChipToggle)=>(e:React.MouseEvent)=>{
  e.preventDefault();
  goWithLocation(x.href,()=>{setFailedKey(x.key);window.setTimeout(()=>setFailedKey(null),3500);},go);
 };
 const toggleChips=toggles.map(x=><a key={x.key} href={x.href} data-chip={x.key} aria-current={x.active?'true':undefined} onClick={x.needsLocation&&!x.active?askLocation(x):undefined} className={x.active?`${pill} border-[#009FD9] !bg-[#009FD9] text-white`:idle}>{x.active?<Check className="h-3.5 w-3.5 shrink-0" strokeWidth={3} aria-hidden="true"/>:x.needsLocation?<Navigation className="h-3.5 w-3.5 shrink-0" aria-hidden="true"/>:null}{failedKey===x.key&&x.locationFailed?x.locationFailed:x.label}</a>);
 const nearChip=toggles[0]?.key==='near-me'?toggleChips[0]:null;
 const otherToggles=nearChip?toggleChips.slice(1):toggleChips;
 return <div ref={root} onClick={onClick} className="flex min-w-0 flex-wrap items-center gap-1.5" aria-label={en?'Filters':'Filtros'} role="group">
  {nearChip}
  {menus.map(m=><Menu key={m.key} menu={m} openKey={openKey} setOpenKey={setOpenKey} go={go}/>)}
  {otherToggles}
  {filters}
  {clear&&<a href={clear.href} data-en-su-lugar="" className="ml-1 text-[12px] font-semibold text-[#007fae] hover:underline">{clear.label}</a>}
  {phone&&<PhoneFilters bar panel={phone} title={filtersLabel} count={activeFilters} clear={clear} en={en} go={go} onClick={onClick}/>}
 </div>;
}

/** A price range of the section (menu prices or one product's price): the panel's fields, as one group of the sheet. */
export type PriceRange={mode:'menu'|'product';
 /** The current page without priceMin / priceMax / product (and cursor): the range is appended to it. */baseHref:string;
 product?:string;priceMin?:string;priceMax?:string;example?:string;
 /** Only the two amounts, shown even in «menu» mode (no ₡ levels on that page), under these URL parameters. */amounts?:[min:string,max:string]};
/** One group of the phone filters sheet: a chip menu (its options) or a set of on/off filters. */
export type PanelGroup={key:string;title:string;menu?:ChipMenu;toggles?:ChipToggle[]};
export type PhonePanel={groups:PanelGroup[];priceRange?:PriceRange|null;
 /** «Ver N resultados»: the label with the current count. */seeLabel?:string};

/** Phones (owner 2026-12-10, Yelp/Airbnb): one «Filtros» button with the active count; its sheet holds every useful group
 *  in a fixed order. A tap applies at once (the URL is replaced in place, so the list, the pins and the count behind
 *  update) and the sheet stays open; «Ver N resultados» closes it, «Limpiar» removes every filter. */
/** Applies to `target` what going from `from` to `to` changes. «priceLevel» is a list: only the level tapped moves. */
function applyChange(target:URLSearchParams,from:URLSearchParams,to:URLSearchParams){
 for(const k of new Set([...from.keys(),...to.keys()])){
  const a=from.get(k),b=to.get(k);
  if(a===b)continue;
  if(k==='priceLevel'){
   const list=(v:string|null)=>(v??'').split(',').filter(Boolean),old=list(a),next=list(b);
   const out=new Set(list(target.get(k)).filter(x=>!old.includes(x)||next.includes(x)));
   for(const x of next)if(!old.includes(x))out.add(x);
   if(out.size)target.set(k,[...out].sort().join(','));else target.delete(k);
  }else if(b==null)target.delete(k);else target.set(k,b);
 }
}

function PhoneFilters({panel,title,count,clear,en,go,onClick,bar=false,inline=false,compact=false}:{panel:PhonePanel;title:string;count:number;clear?:{href:string;label:string};en:boolean;go:Go;onClick:(e:React.MouseEvent)=>void;
 /** Computers: no button of its own, the title row's «Filtros» pill opens it (OPEN_DIR_FILTERS). */bar?:boolean;
 /** Computers (owner 2026-12-11): the same groups in the always-open left sidebar instead of a sheet. */inline?:boolean;
 /** Square button beside a search field. */compact?:boolean}){
 const t=(es:string,e:string)=>en?e:es;
 const [open,setOpen]=useState(false);
 useEffect(()=>{
  if(!bar)return;
  const show=()=>setOpen(true);
  window.addEventListener(OPEN_DIR_FILTERS,show);
  return ()=>window.removeEventListener(OPEN_DIR_FILTERS,show);
 },[bar]);
 const shownGroups=useGruposQuietos(panel.groups,g=>g.key,open);
 const [failed,setFailed]=useState<string|null>(null);
 const current=useSearchParams().toString();
 const {query,ask}=usePendingQuery(current);
 const [marks,setMarks]=useState<Record<string,boolean>>({});
 if(query===current&&Object.keys(marks).length)setMarks({});
 const isOn=(key:string,applied:boolean)=>marks[key]??applied;
 /** Marks the option at once and asks for the page with every filter tapped so far. `others`: a one-choice group. */
 const tap=(key:string,applied:boolean,href:string,others?:{value:string}[])=>(e:React.MouseEvent)=>{
  e.preventDefault();
  const server=new URLSearchParams(current),{pathname,searchParams:wanted}=new URL(href,location.href),target=new URLSearchParams(query);
  const undo=key in marks&&marks[key]!==applied&&!others;
  applyChange(target,undo?wanted:server,undo?server:wanted);
  setMarks(m=>({...m,...Object.fromEntries((others??[]).map(o=>[o.value,false])),[key]:others?true:!isOn(key,applied)}));
  const qs=target.toString();
  ask(qs);
  go(qs?`${pathname}?${qs}`:pathname);
 };
 const clearAll=clear?()=>{setMarks({});ask(null);go(clear.href);}:undefined;
 // onClick: links to this same page are replaced in place (the sheet / sidebar stays mounted).
 const groups=<div onClick={onClick} data-filter-groups>
  {shownGroups.map(g=><SheetGroup key={g.key} id={g.key} title={g.title}>
   {g.menu?.note&&<p className="w-full text-[13px] font-medium leading-snug text-[#526277]" data-chip-note={g.key}>{g.menu.note}</p>}
   {g.key==='price-level'&&g.menu?<div className={priceRow(g.menu.options.length-1)}>
    {g.menu.options.filter(o=>o.value!=='price-level-all').map(o=><a key={o.value} href={o.href} data-chip={o.value} aria-current={isOn(o.value,o.current)?'true':undefined} aria-label={o.label} onClick={tap(o.value,o.current,o.href)} className={priceCell(isOn(o.value,o.current))}><PriceCellContent level={Number(o.value.slice('price-level-'.length))} hint={o.hint}/></a>)}
   </div>
   :g.menu?.options.map(o=><a key={o.value} href={o.href} data-chip={o.value} aria-current={isOn(o.value,o.current)?'true':undefined}
    onClick={o.needsLocation?e=>{e.preventDefault();goWithLocation(o.href,()=>setFailed(g.key),go);}:tap(o.value,o.current,o.href,g.menu!.options)}
    className={sheetOption(isOn(o.value,o.current))}><OptionContent checked={isOn(o.value,o.current)}>{o.label}</OptionContent></a>)}
   {g.toggles?.map(x=><a key={x.key} href={x.href} data-chip={x.key} aria-current={isOn(x.key,x.active)?'true':undefined}
    onClick={x.needsLocation&&!x.active?e=>{e.preventDefault();goWithLocation(x.href,()=>setFailed(g.key),go);}:tap(x.key,x.active,x.href)}
    className={sheetOption(isOn(x.key,x.active))}><OptionContent multi checked={isOn(x.key,x.active)}>{x.label}</OptionContent></a>)}
   {failed===g.key&&<p role="status" className="w-full text-[13px] font-semibold text-[#b91c1c]">{t('No pudimos leer su ubicación. Revise el permiso del navegador.','We could not read your location. Check the browser permission.')}</p>}
  </SheetGroup>)}
  {/* Menu prices are covered by the ₡ levels; only «precio de un producto» keeps its own fields. The page passes it
      only for sections with enough current prices (price-availability-server.ts). */}
  {(panel.priceRange?.mode==='product'||panel.priceRange?.amounts)&&<PriceRangeGroup range={panel.priceRange} en={en} go={go}/>}
 </div>;
 if(inline)return <FiltersSidebar title={title} clear={clearAll&&count>0?<button type="button" onClick={clearAll} data-filters-clear className="text-[13px] font-bold text-[#007fae] hover:underline">{t('Limpiar','Clear')} ({count})</button>:undefined}>{groups}</FiltersSidebar>;
 return <>
  {!bar&&<FiltersButton kind="places" compact={compact} count={count} label={title} onOpen={()=>setOpen(true)}/>}
  {open&&<ChipSheet title={title} onClose={()=>setOpen(false)}
   footer={<SheetFooter clear={t('Limpiar','Clear')} onClear={clearAll} seeLabel={panel.seeLabel??t('Ver resultados','Show results')} onSee={()=>setOpen(false)}/>}>
   {groups}
  </ChipSheet>}
 </>;
}

/** The one filters button with its sheet, at every width (a page without a filters column: «Comparar precios»). */
export function PlacesFiltersSheetButton({panel,title,count,clear,en,compact}:{panel:PhonePanel;title:string;count:number;clear?:{href:string;label:string};en:boolean;compact?:boolean}){
 const {go,onClick}=useInPlace();
 return <PhoneFilters compact={compact} panel={panel} title={title} count={count} clear={clear} en={en} go={go} onClick={onClick}/>;
}

/** Computers (owner 2026-12-11, Yelp): the places filters as the always-open left sidebar of the results. The very same
 *  groups, labels, order and taps as the phone sheet (PhoneFilters), so the two sizes cannot drift. */
export function PlacesFiltersSidebar({panel,title,count,clear,en}:{panel:PhonePanel;title:string;count:number;clear?:{href:string;label:string};en:boolean}){
 const {go,onClick}=useInPlace();
 return <PhoneFilters inline panel={panel} title={title} count={count} clear={clear} en={en} go={go} onClick={onClick}/>;
}

/** Price range (menu prices, or a product's price in pharmacies / supermarkets…): a small form inside the filters sheet. */
function PriceRangeGroup({range,en,go}:{range:PriceRange;en:boolean;go:Go}){
 const t=(es:string,e:string)=>en?e:es;
 const title=range.mode==='product'?t('Precio de un producto','Product price'):t('Rango de precio','Price range');
 const active=!!(range.product||range.priceMin||range.priceMax);
 const field='mt-1 min-h-11 w-full rounded-xl border border-slate-300 bg-white px-3 text-base text-[#162543]';
 const submit=(e:React.FormEvent<HTMLFormElement>)=>{
  e.preventDefault();
  const u=new URL(range.baseHref,location.href);
  for(const [k,v] of new FormData(e.currentTarget))if(typeof v==='string'&&v.trim())u.searchParams.set(k,v.trim());
  go(u.pathname+u.search);
 };
 return <SheetGroup id="price-range" title={title}>
  <form onSubmit={submit} className="w-full space-y-3 max-lg:pt-1" data-price-range-form={range.mode}>
   {range.mode==='product'&&<label className="block text-sm font-semibold">{t('Producto','Product')}{range.example?` (${t('por ejemplo','for example')}: ${range.example})`:''}
    <input type="text" name="product" maxLength={80} defaultValue={range.product??''} className={field} autoComplete="off"/></label>}
   <div className="grid grid-cols-2 gap-3 max-lg:grid-cols-1">
    <label className="block text-sm font-semibold">{t('Mínimo (₡)','Minimum (₡)')}<input type="number" inputMode="numeric" min={0} name={range.amounts?.[0]??'priceMin'} defaultValue={range.priceMin??''} className={field}/></label>
    <label className="block text-sm font-semibold">{t('Máximo (₡)','Maximum (₡)')}<input type="number" inputMode="numeric" min={0} name={range.amounts?.[1]??'priceMax'} defaultValue={range.priceMax??''} className={field}/></label>
   </div>
   <div className="flex gap-2 max-lg:flex-col-reverse">
    {active&&<a href={range.baseHref} onClick={e=>{e.preventDefault();go(range.baseHref);}} className="inline-flex min-h-11 flex-1 items-center justify-center rounded-full border border-[#d7e1ea] bg-white text-[14px] font-bold text-[#162543] max-lg:flex-none">{t('Quitar','Remove')}</a>}
    <button type="submit" className="min-h-11 flex-[2] rounded-full border border-[#009FD9] max-lg:flex-none bg-white text-[14px] font-extrabold text-[#007fae]">{t('Aplicar precio','Apply price')}</button>
   </div>
  </form>
 </SheetGroup>;
}

/** The filters panel of computers (left drawer, opened by the «Filtros» chip of the title row): the complete GET form.
 *  Phones use PhoneFilters instead (2026-12-10). */
export function PlacesFiltersDrawer({title,closeLabel,children}:{title:string;closeLabel:string;children:ReactNode}){
 const [open,setOpen]=useState(false);
 const panel=useRef<HTMLDivElement>(null);
 const {onClick,onSubmitCapture}=useInPlace(()=>setOpen(false));
 // Back closes the drawer instead of leaving the section; the filters applied in it rewrite the address, which stays.
 useCerrarConAtras(open,()=>setOpen(false),{sigueDireccion:true});
 useEffect(()=>{
  const show=()=>setOpen(true);
  window.addEventListener(OPEN_DIR_FILTERS,show);
  return ()=>window.removeEventListener(OPEN_DIR_FILTERS,show);
 },[]);
 useEffect(()=>{
  if(!open)return;
  const esc=(e:KeyboardEvent)=>{if(e.key==='Escape')setOpen(false);};
  document.addEventListener('keydown',esc);
  panel.current?.focus({preventScroll:true});// the dialog itself: focusing the search field would pop the phone keyboard
  return ()=>document.removeEventListener('keydown',esc);
 },[open]);
 // CAPA_HOJA: above the mobile tab bar (data-directory-tabs), which otherwise covered the «Aplicar filtros» footer.
 return <div className={open?`fixed inset-0 ${CAPA_HOJA}`:'hidden'} data-dir-filters-drawer={open?'open':'closed'} onClick={onClick} onSubmitCapture={onSubmitCapture}>
  {open&&<CandadoDeFondo/>}
  <div className="absolute inset-0 bg-black/40" onClick={()=>setOpen(false)} aria-hidden="true"/>
  <div ref={panel} tabIndex={-1} role="dialog" aria-modal="true" aria-labelledby="dir-filters-title" className="absolute inset-y-0 left-0 flex w-[88%] max-w-sm flex-col border-t-[length:var(--ccr-app-safe-top,0px)] border-t-transparent bg-white shadow-xl outline-none">
   <div className="flex h-14 shrink-0 items-center justify-between border-b border-[#eef2f6] px-4">
    <h2 id="dir-filters-title" className="text-base font-bold text-[#162543]">{title}</h2>
    <button type="button" onClick={()=>setOpen(false)} data-native-back="filters" aria-label={closeLabel} className="-mr-1 inline-flex h-9 w-9 items-center justify-center rounded-lg text-[#6b7280] hover:bg-[#f3f4f6] hover:text-[#162543]"><X className="h-[18px] w-[18px]"/></button>
   </div>
   <div className="min-h-0 flex-1 overflow-y-auto px-4 pt-4">
    {children}
   </div>
  </div>
 </div>;
}
