'use client';
import {useEffect,useRef,useState,type ReactNode} from 'react';
import {SlidersHorizontal,X} from 'lucide-react';
import {CandadoDeFondo} from '@/hooks/use-candado-de-fondo';
import {useCerrarConAtras} from '@/hooks/use-cerrar-con-atras';
import {CAPA_HOJA} from '@/lib/capas';
import {manageModalFocus} from '@/lib/modal-focus';

/**
 * Container and filter rule (2026-12-31): on phones the listing filters are one row, the search field and a square button
 * with the number of active filters, which opens a bottom sheet with «Limpiar» and «Ver resultados». From lg they are the
 * column beside the results. The sheet is not portalled: its fields stay inside the same GET form, so it submits the same
 * open or closed, and nothing is lost when it closes.
 */
export function FiltersDisclosure({active,en,search,clearHref,children}:{active:number;en:boolean;search:ReactNode;clearHref:string;children:ReactNode}){
 const [open,setOpen]=useState(false);
 const sheet=useRef<HTMLDivElement>(null);
 const title=en?'Filters':'Filtros',label=title+(active>0?` (${active})`:'');
 const clear=en?'Clear':'Limpiar',apply=en?'Apply filters':'Aplicar filtros';
 useCerrarConAtras(open,()=>setOpen(false));
 useEffect(()=>open&&sheet.current?manageModalFocus(sheet.current,()=>setOpen(false)):undefined,[open]);
 const primary='min-h-11 rounded-xl bg-[#162543] px-5 font-semibold text-white focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#0b7fab]';
 return <div data-filters-disclosure data-active-filters={active} className="space-y-4">
  <div className="flex items-end gap-2">
   <div className="min-w-0 flex-1">{search}</div>
   <button type="button" data-filters-toggle aria-expanded={open} aria-haspopup="dialog" aria-label={label} onClick={()=>setOpen(true)}
    className={`relative grid h-11 w-11 shrink-0 place-items-center rounded-xl border bg-white text-[#162543] lg:hidden ${active>0?'border-[#009FD9]':'border-slate-300'}`}>
    <SlidersHorizontal className="h-5 w-5" aria-hidden="true"/>
    {active>0&&<span aria-hidden="true" className="absolute -right-1 -top-1 grid h-5 min-w-5 place-items-center rounded-full bg-[#009FD9] px-1 text-[11px] font-bold text-white">{active}</span>}
   </button>
  </div>
  <div ref={sheet} id="dir-filters-panel" tabIndex={-1} {...(open?{role:'dialog','aria-modal':true,'aria-label':title,'data-chip-sheet':''}:{})}
   onClick={event=>{if(event.target===event.currentTarget)setOpen(false);}}
   className={open?`outline-none max-lg:fixed max-lg:inset-0 max-lg:flex max-lg:items-end max-lg:bg-black/45 max-lg:!m-0 ${CAPA_HOJA}`:'max-lg:hidden'}>
   {open&&<CandadoDeFondo/>}
   <div className="max-lg:flex max-lg:max-h-[calc(100dvh-env(safe-area-inset-top)-12px)] max-lg:w-full max-lg:flex-col max-lg:rounded-t-3xl max-lg:bg-white">
    <div className="relative flex h-[68px] shrink-0 items-center justify-center border-b border-[#e8edf2] px-24 lg:hidden">
     <a href={clearHref} className="absolute left-4 inline-flex min-h-11 items-center rounded-full px-3 text-sm font-bold text-[#007fae]">{clear}</a>
     <h2 className="text-center text-lg font-extrabold">{title}</h2>
     <button type="button" data-filters-close data-native-back="filters" aria-label={en?'Close':'Cerrar'} onClick={()=>setOpen(false)} className="absolute right-4 inline-flex h-11 w-11 items-center justify-center rounded-full border border-[#d7e1ea] bg-white"><X className="h-5 w-5" aria-hidden="true"/></button>
    </div>
    <div className="space-y-4 max-lg:min-h-0 max-lg:overflow-y-auto max-lg:px-5 max-lg:py-4">{children}</div>
    <div className="shrink-0 px-5 pb-[calc(env(safe-area-inset-bottom)+12px)] pt-3 lg:hidden"><button type="submit" className={`w-full ${primary}`}>{en?'Show results':'Ver resultados'}</button></div>
   </div>
  </div>
  <div className="hidden gap-2 lg:flex lg:flex-col">
   <button type="submit" className={primary}>{apply}</button>
   <a href={clearHref} className="inline-flex min-h-11 items-center justify-center rounded-xl border border-slate-300 px-5 font-semibold">{clear}</a>
  </div>
 </div>;
}
