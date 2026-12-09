'use client';
import {useEffect,useRef,useState,type ReactNode} from 'react';
import {useRouter} from 'next/navigation';
import {Check,ChevronDown,Navigation,SlidersHorizontal,X} from 'lucide-react';
import {CAPA_HOJA} from '@/lib/capas';
import {ChipRow,ChipSheet,chipClass} from './result-chips';

/**
 * Filter chips + filters drawer of the places sections (/restaurantes, /farmacias…), 2026-11-19: the same row of pills
 * as /profesionales (same pill geometry) next to the title on desktop. Phones (owner 2026-12-09, Yelp/production): one
 * scrolling row of separate chips in the results sheet (SheetChips), each opening only its own small sheet or switching at
 * once; nothing else opens the filters drawer on phones.
 *
 * Changing a filter stays on the results view (owner 2026-12-09): links and the form to the SAME page are replaced in
 * place (router.replace, no scroll reset), so the map + sheet layout stays mounted, the sheet keeps its position and
 * the list and pins update. Everything is still a plain link / GET form without JavaScript.
 */
export const OPEN_DIR_FILTERS='ccr:dir-open-filters';
export type ChipOption={value:string;label:string;href:string;current:boolean;
 /** «Más cercanos» without a position: ask for it, then open the href with lat/lng (2 decimals, like the professionals search). */needsLocation?:boolean};
export type ChipMenu={key:string;label:string;active:boolean;options:ChipOption[];
 /** Group heading in the filters panel (the chip shows the current value instead). */title?:string;
 /** One line above the options (2026-11-29: the distance menu says it needs the position when there is none). */note?:string};
export type ChipToggle={key:string;label:string;href:string;active:boolean;
 /** «Cerca de mí» without a position: ask for it, then open the href with lat/lng (2 decimals). */needsLocation?:boolean;
 /** Short notice when the position cannot be read. */locationFailed?:string};

const pill='ccr-search-filter-chip inline-flex h-9 w-max shrink-0 items-center justify-center gap-1 whitespace-nowrap rounded-full border bg-white px-3 text-[12px] font-bold shadow-sm transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#009FD9]';
const idle=`${pill} border-[#d7e1ea] text-[#162543] hover:border-[#009FD9]`;
const on=`${pill} border-[#009FD9] bg-[#EBF5FB] text-[#007fae]`;
// Panel options wrap (a long value never gets cut): same colours, auto height.
const opt='inline-flex min-h-10 max-w-full items-center gap-1.5 rounded-full border px-3.5 py-1.5 text-left text-[13.5px] font-bold leading-snug transition-colors';

type Go=(href:string)=>void;
/** Asks for the position, then opens `href` with lat/lng (2 decimals, like the professionals search); `fail` otherwise. */
function goWithLocation(href:string,fail:()=>void,go:Go){
 if(!('geolocation' in navigator))return fail();
 navigator.geolocation.getCurrentPosition(pos=>{const u=new URL(href,location.href);u.searchParams.set('lat',pos.coords.latitude.toFixed(2));u.searchParams.set('lng',pos.coords.longitude.toFixed(2));go(u.pathname+u.search);},fail,{timeout:10000,maximumAge:300000});
}

/** In-place navigation for links and GET forms that point at the current page; anything else navigates normally. */
function useInPlace(after?:()=>void){
 const router=useRouter();
 const go:Go=href=>{router.replace(href,{scroll:false});after?.();};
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

export function PlacesFilterChips({variant,menus,toggles,filtersLabel,activeFilters,clear,en,more}:{variant:'bar'|'sheet';menus:ChipMenu[];toggles:ChipToggle[];
 filtersLabel:string;activeFilters:number;clear?:{href:string;label:string};en:boolean;
 /** Phones only: filters that used to live only in the panel's form, each as its own chip (24 horas, price range). */more?:SheetMore}){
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
 if(variant==='sheet')return <SheetChips menus={menus} toggles={toggles} more={more} en={en} go={go} onClick={onClick}/>;
 const filters=<button type="button" data-dir-filters-button aria-haspopup="dialog" onClick={()=>window.dispatchEvent(new Event(OPEN_DIR_FILTERS))} className={activeFilters>0?on:idle}>
  <SlidersHorizontal className="h-3.5 w-3.5 shrink-0" aria-hidden="true"/><span>{filtersLabel}{activeFilters>0?` (${activeFilters})`:''}</span></button>;
 // A toggle that is on reads as on (owner 2026-11-26): filled brand blue, white text and a check.
 // «Cerca de mí» (owner 2026-11-26) asks for the position first; if it fails, the chip says so for a moment.
 const askLocation=(x:ChipToggle)=>(e:React.MouseEvent)=>{
  e.preventDefault();
  goWithLocation(x.href,()=>{setFailedKey(x.key);window.setTimeout(()=>setFailedKey(null),3500);},go);
 };
 const toggleChips=toggles.map(x=><a key={x.key} href={x.href} data-chip={x.key} aria-pressed={x.active} onClick={x.needsLocation&&!x.active?askLocation(x):undefined} className={x.active?`${pill} border-[#009FD9] !bg-[#009FD9] text-white`:idle}>{x.active?<Check className="h-3.5 w-3.5 shrink-0" strokeWidth={3} aria-hidden="true"/>:x.needsLocation?<Navigation className="h-3.5 w-3.5 shrink-0" aria-hidden="true"/>:null}{failedKey===x.key&&x.locationFailed?x.locationFailed:x.label}</a>);
 const nearChip=toggles[0]?.key==='near-me'?toggleChips[0]:null;
 const otherToggles=nearChip?toggleChips.slice(1):toggleChips;
 return <div ref={root} onClick={onClick} className="flex min-w-0 flex-wrap items-center gap-1.5" aria-label={en?'Filters':'Filtros'} role="group">
  {nearChip}
  {menus.map(m=><Menu key={m.key} menu={m} openKey={openKey} setOpenKey={setOpenKey} go={go}/>)}
  {otherToggles}
  {filters}
  {clear&&<a href={clear.href} className="ml-1 text-[12px] font-semibold text-[#007fae] hover:underline">{clear.label}</a>}
 </div>;
}

/** A price range of the section (menu prices or one product's price): the panel's fields, as one chip and its sheet. */
export type PriceRange={mode:'menu'|'product';
 /** The current page without priceMin / priceMax / product (and cursor): the range is appended to it. */baseHref:string;
 product?:string;priceMin?:string;priceMax?:string;example?:string};
export type SheetMore={toggles?:ChipToggle[];priceRange?:PriceRange|null};

const check=<Check className="h-3.5 w-3.5 shrink-0" strokeWidth={3} aria-hidden="true"/>;
/** Chip titles on phones: idle chips say what they filter, active ones «Title: value» (owner 2026-12-09, «Precio: ₡₡»). */
function chipTitle(m:ChipMenu,en:boolean){
 const t=(es:string,e:string)=>en?e:es;
 const titles:Record<string,string>={sort:t('Ordenar','Sort'),rating:t('Calificación','Rating'),'price-level':t('Precio','Price'),distance:t('Distancia','Distance'),
  province:t('Provincia','Province'),kind:t('Tipo','Type'),cuisine:t('Tipo de comida','Cuisine')};
 return titles[m.key]??m.title??m.label;
}
/** Phone order (owner 2026-12-09): Ordenar, Abierto ahora, Calificación, Precio, the section's own filters, then the rest. */
const FIRST=['sort','open-now','rating','price-level'];
const SECTION_OWN=['cuisine','brand','soda','reservations','atm','public'];
const rank=(key:string)=>{const f=FIRST.indexOf(key);if(f>=0)return f;const o=SECTION_OWN.indexOf(key);return o>=0?10+o:100;};

/** Phones (owner 2026-12-09, Yelp/production): separate chips in one scrolling row, each opening only its own small sheet
 *  or switching at once; every change replaces the URL in place (the sheet keeps its position). No combined panel. */
function SheetChips({menus,toggles,more,en,go,onClick}:{menus:ChipMenu[];toggles:ChipToggle[];more?:SheetMore;en:boolean;go:Go;onClick:(e:React.MouseEvent)=>void}){
 const t=(es:string,e:string)=>en?e:es;
 const [openKey,setOpenKey]=useState<string|null>(null);
 const [failed,setFailed]=useState<string|null>(null);
 const allToggles=[...toggles,...(more?.toggles??[])];
 const range=more?.priceRange??null;
 const items:{key:string;node:ReactNode}[]=[
  ...menus.map(m=>{
   const title=chipTitle(m,en);
   const active=m.key==='sort'?!m.options[0]?.current:m.active;
   const text=active?`${title}: ${m.label}`:title;
   return {key:m.key,node:<button key={m.key} type="button" data-chip-menu={m.key} aria-haspopup="dialog" onClick={()=>setOpenKey(m.key)} className={chipClass(active)}>
    <span>{text}</span><ChevronDown className="h-3.5 w-3.5 shrink-0" aria-hidden="true"/></button>};
  }),
  ...allToggles.map(x=>({key:x.key,node:<a key={x.key} href={x.href} data-chip={x.key} aria-pressed={x.active}
   onClick={x.needsLocation&&!x.active?e=>{e.preventDefault();goWithLocation(x.href,()=>{setFailed(x.key);window.setTimeout(()=>setFailed(null),3500);},go);}:undefined}
   className={chipClass(x.active)}>{x.active&&check}{failed===x.key&&x.locationFailed?x.locationFailed:x.label}</a>})),
  ...(range?[{key:'price-range',node:<PriceRangeChip key="price-range" range={range} en={en} go={go} open={openKey==='price-range'} setOpen={v=>setOpenKey(v?'price-range':null)}/>}]:[]),
 ];
 items.sort((a,b)=>rank(a.key)-rank(b.key));
 const menu=menus.find(m=>m.key===openKey);
 const multi=menu?.key==='price-level';
 return <div onClick={onClick} className="w-full min-w-0">
  <ChipRow label={t('Filtros','Filters')} kind="places">{items.map(x=>x.node)}</ChipRow>
  {menu&&<ChipSheet title={chipTitle(menu,en)} onClose={()=>setOpenKey(null)}
   footer={multi?<button type="button" onClick={()=>setOpenKey(null)} className="mt-5 h-12 w-full rounded-full bg-[#009FD9] text-[15px] font-extrabold text-white">{t('Listo','Done')}</button>:undefined}>
   {menu.note&&<p className="pb-2 text-[13px] font-medium leading-snug text-[#526277]" data-chip-note={menu.key}>{menu.note}</p>}
   <ul role="list">{menu.options.map(o=><li key={o.value}><a href={o.href} data-chip={o.value} aria-current={o.current?'true':undefined}
    onClick={e=>{e.preventDefault();if(o.needsLocation)goWithLocation(o.href,()=>setFailed(menu.key),href=>{go(href);setOpenKey(null);});else{go(o.href);if(!multi)setOpenKey(null);}}}
    className="flex min-h-12 w-full items-center justify-between gap-3 border-b border-[#eef2f6] py-2 text-left text-[16px] font-semibold text-[#162543]">
    <span className={`min-w-0 break-words ${o.current?'text-[#008fbe]':''}`}>{o.label}</span>
    <span className={`grid h-6 w-6 shrink-0 place-items-center ${multi?'rounded-md':'rounded-full'} border-2 ${o.current?'border-[#009FD9] bg-[#009FD9]':'border-[#d7e1ea] bg-white'}`}>{o.current&&<Check className="h-4 w-4 text-white" strokeWidth={3} aria-hidden="true"/>}</span>
   </a></li>)}</ul>
   {failed===menu.key&&<p role="status" className="mt-2 text-[13px] font-semibold text-[#b91c1c]">{t('No pudimos leer su ubicación. Revise el permiso del navegador.','We could not read your location. Check the browser permission.')}</p>}
  </ChipSheet>}
 </div>;
}

/** Price range chip (menu prices, or a product's price in pharmacies / supermarkets…) with its own small form sheet. */
function PriceRangeChip({range,en,go,open,setOpen}:{range:PriceRange;en:boolean;go:Go;open:boolean;setOpen:(v:boolean)=>void}){
 const t=(es:string,e:string)=>en?e:es;
 const title=range.mode==='product'?t('Precio de un producto','Product price'):t('Rango de precio','Price range');
 const money=(v?:string)=>v?`₡${v.replace(/\B(?=(\d{3})+(?!\d))/g,'.')}`:'';
 const span=range.priceMin||range.priceMax?`${money(range.priceMin)||'₡0'} – ${money(range.priceMax)||'…'}`:'';
 const value=[range.product,span].filter(Boolean).join(' · ');
 const active=!!value;
 const field='mt-1 min-h-11 w-full rounded-xl border border-slate-300 bg-white px-3 text-base text-[#162543]';
 const submit=(e:React.FormEvent<HTMLFormElement>)=>{
  e.preventDefault();
  const u=new URL(range.baseHref,location.href);
  for(const [k,v] of new FormData(e.currentTarget))if(typeof v==='string'&&v.trim())u.searchParams.set(k,v.trim());
  go(u.pathname+u.search);setOpen(false);
 };
 return <>
  <button type="button" data-chip="price-range" aria-haspopup="dialog" onClick={()=>setOpen(true)} className={chipClass(active)}>
   <span>{active?`${title}: ${value}`:title}</span><ChevronDown className="h-3.5 w-3.5 shrink-0" aria-hidden="true"/></button>
  {open&&<ChipSheet title={title} onClose={()=>setOpen(false)}>
   <form onSubmit={submit} className="space-y-3 pt-1" data-price-range-form={range.mode}>
    {range.mode==='product'&&<label className="block text-sm font-semibold">{t('Producto','Product')}{range.example?` (${t('por ejemplo','for example')}: ${range.example})`:''}
     <input type="text" name="product" maxLength={80} defaultValue={range.product??''} className={field} autoComplete="off"/></label>}
    <div className="grid grid-cols-2 gap-3">
     <label className="block text-sm font-semibold">{t('Mínimo (₡)','Minimum (₡)')}<input type="number" inputMode="numeric" min={0} name="priceMin" defaultValue={range.priceMin??''} className={field}/></label>
     <label className="block text-sm font-semibold">{t('Máximo (₡)','Maximum (₡)')}<input type="number" inputMode="numeric" min={0} name="priceMax" defaultValue={range.priceMax??''} className={field}/></label>
    </div>
    <div className="flex gap-2 pt-2">
     {active&&<a href={range.baseHref} onClick={e=>{e.preventDefault();go(range.baseHref);setOpen(false);}} className="inline-flex h-12 flex-1 items-center justify-center rounded-full border border-[#d7e1ea] bg-white text-[15px] font-bold text-[#162543]">{t('Quitar','Remove')}</a>}
     <button type="submit" className="h-12 flex-[2] rounded-full bg-[#009FD9] text-[15px] font-extrabold text-white">{t('Aplicar','Apply')}</button>
    </div>
   </form>
  </ChipSheet>}
 </>;
}

/** The chip menus and toggles as groups of the filters panel (phones have no other place for them). */
function PanelGroups({menus,toggles,togglesTitle,locationFailed,go}:{menus:ChipMenu[];toggles:ChipToggle[];togglesTitle:string;locationFailed:string;go:Go}){
 const [failed,setFailed]=useState<string|null>(null);
 return <div className="space-y-5 pb-5 lg:hidden" data-filter-groups>
  {menus.map(m=><section key={m.key} data-filter-group={m.key} aria-label={m.title??m.label}>
   <h3 className="mb-2 text-[13px] font-extrabold uppercase tracking-wide text-[#5b6b82]">{m.title??m.label}</h3>
   {m.note&&<p className="mb-2 text-[13px] font-medium leading-snug text-[#526277]">{m.note}</p>}
   <div className="flex flex-wrap gap-2">{m.options.map(o=><a key={o.value} href={o.href} aria-current={o.current?'true':undefined} data-chip={o.value}
    onClick={o.needsLocation?e=>{e.preventDefault();goWithLocation(o.href,()=>setFailed(m.key),go);}:undefined}
    className={`${opt} ${o.current?'border-[#009FD9] bg-[#EBF5FB] text-[#007fae]':'border-[#d7e1ea] bg-white text-[#162543]'}`}>{o.current&&<Check className="h-3.5 w-3.5 shrink-0" strokeWidth={3} aria-hidden="true"/>}<span className="break-words">{o.label}</span></a>)}</div>
   {failed===m.key&&<p role="status" className="mt-2 text-[13px] font-semibold text-[#b91c1c]">{locationFailed}</p>}
  </section>)}
  {toggles.length>0&&<section data-filter-group="toggles" aria-label={togglesTitle}>
   <h3 className="mb-2 text-[13px] font-extrabold uppercase tracking-wide text-[#5b6b82]">{togglesTitle}</h3>
   <div className="flex flex-wrap gap-2">{toggles.map(x=><a key={x.key} href={x.href} aria-pressed={x.active} data-chip={x.key}
    className={`${opt} ${x.active?'border-[#009FD9] !bg-[#009FD9] text-white':'border-[#d7e1ea] bg-white text-[#162543]'}`}>{x.active&&<Check className="h-3.5 w-3.5 shrink-0" strokeWidth={3} aria-hidden="true"/>}<span className="break-words">{x.label}</span></a>)}</div>
  </section>}
 </div>;
}

/** The single filters panel (left drawer): optional chip groups on top, then the complete GET filters form. */
export function PlacesFiltersDrawer({title,closeLabel,children,groups}:{title:string;closeLabel:string;children:ReactNode;
 groups?:{menus:ChipMenu[];toggles:ChipToggle[];togglesTitle:string;locationFailed:string}}){
 const [open,setOpen]=useState(false);
 const panel=useRef<HTMLDivElement>(null);
 const {go,onClick,onSubmitCapture}=useInPlace(()=>setOpen(false));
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
  <div className="absolute inset-0 bg-black/40" onClick={()=>setOpen(false)} aria-hidden="true"/>
  <div ref={panel} tabIndex={-1} role="dialog" aria-modal="true" aria-labelledby="dir-filters-title" className="absolute inset-y-0 left-0 flex w-[88%] max-w-sm flex-col bg-white shadow-xl outline-none">
   <div className="flex h-14 shrink-0 items-center justify-between border-b border-[#eef2f6] px-4">
    <h2 id="dir-filters-title" className="text-base font-bold text-[#162543]">{title}</h2>
    <button type="button" onClick={()=>setOpen(false)} aria-label={closeLabel} className="-mr-1 inline-flex h-9 w-9 items-center justify-center rounded-lg text-[#6b7280] hover:bg-[#f3f4f6] hover:text-[#162543]"><X className="h-[18px] w-[18px]"/></button>
   </div>
   <div className="min-h-0 flex-1 overflow-y-auto px-4 pt-4">
    {groups&&<PanelGroups menus={groups.menus} toggles={groups.toggles} togglesTitle={groups.togglesTitle} locationFailed={groups.locationFailed} go={go}/>}
    {children}
   </div>
  </div>
 </div>;
}
