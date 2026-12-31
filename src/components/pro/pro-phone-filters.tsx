'use client';
import {useState,type ReactNode} from 'react';
import {useLocale} from 'next-intl';
import {SlidersHorizontal} from 'lucide-react';
import {ChipSheet,SheetFooter} from '@/components/directory/result-chips';

/**
 * The filters of a list of Mi negocio (container and filter rule, 2026-12-31): the same button and bottom sheet as Empleos,
 * at every width (a window in the middle on computers). With `leading` (the list's search) it is one row: search, a square
 * button with the count and `trailing` (the «+»); without it the button says «Filtros». Every change applies at once;
 * «Ver resultados» only closes the sheet. The sheet lives in <body>: its fields are not inside the section that draws it.
 */
export function ProPhoneFilters({active=0,leading,trailing,children,onClear,total}:{active?:number;leading?:ReactNode;trailing?:ReactNode;children:ReactNode;
 /** «Limpiar»: every filter back to its usual value. */
 onClear?:()=>void;
 /** Results with the current filters, when the list knows them all. */
 total?:number}){
 const en=useLocale()==='en',[open,setOpen]=useState(false);
 const title=en?'Filters':'Filtros';
 const label=title+(active>0?` (${active})`:'');
 const compact=!!leading;
 const see=total==null?(en?'Show results':'Ver resultados'):en?`Show ${total} ${total===1?'result':'results'}`:`Ver ${total} ${total===1?'resultado':'resultados'}`;
 return <div data-pro-filters className="min-w-0">
  <div className={compact?'flex items-center gap-2':''}>
   {compact&&<div className="min-w-0 flex-1">{leading}</div>}
   <button type="button" data-pro-filters-toggle aria-haspopup="dialog" aria-expanded={open} aria-label={compact?label:undefined} onClick={()=>setOpen(true)} className={(compact?'relative grid h-11 w-11 shrink-0 place-items-center rounded-xl border bg-white ':'flex min-h-11 w-full items-center justify-center gap-2 rounded-xl border bg-white px-3 text-sm font-semibold text-[#162543] sm:w-auto sm:px-5 ')+(active>0?'border-[#009FD9]':'border-[#d7e1ea]')}>
    <SlidersHorizontal aria-hidden className={'shrink-0 text-[#52627a] '+(compact?'h-5 w-5':'h-4 w-4')}/>
    {compact?active>0&&<span aria-hidden className="absolute -right-1 -top-1 grid h-5 min-w-5 place-items-center rounded-full bg-[#009FD9] px-1 text-[11px] font-bold text-white">{active}</span>:<span className="min-w-0 break-words">{label}</span>}
   </button>
   {trailing}
  </div>
  {open&&<ChipSheet title={title} onClose={()=>setOpen(false)} footer={<SheetFooter clear={en?'Clear':'Limpiar'} onClear={active>0?onClear:undefined} seeLabel={see} onSee={()=>setOpen(false)}/>}>
   <div data-pro-filters-body className="space-y-4 py-3">{children}</div>
  </ChipSheet>}
 </div>;
}
