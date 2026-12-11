'use client';
import {useState,type ReactNode} from 'react';
import {useLocale} from 'next-intl';
import {ChevronDown,SlidersHorizontal} from 'lucide-react';

/**
 * Phones (owner 2026-12-10): the filters of a list stay behind one «Filtros» row so the records are on the first
 * screen. From `sm` up they show as before.
 */
export function ProPhoneFilters({active=0,children}:{active?:number;children:ReactNode}){
 const en=useLocale()==='en',[open,setOpen]=useState(false);
 return <div data-pro-filters className="min-w-0">
  <button type="button" data-pro-filters-toggle aria-expanded={open} onClick={()=>setOpen(value=>!value)} className="flex min-h-11 w-full items-center gap-2 rounded-xl border border-[#d7e1ea] bg-white px-3 text-left text-sm font-semibold text-[#162543] sm:hidden">
   <SlidersHorizontal aria-hidden className="h-4 w-4 shrink-0 text-[#52627a]"/>
   <span className="min-w-0 flex-1">{en?'Filters and view':'Filtros y vista'}{active>0?` (${active})`:''}</span>
   <ChevronDown aria-hidden className={'h-4 w-4 shrink-0 text-[#52627a] '+(open?'rotate-180':'')}/>
  </button>
  <div data-pro-filters-body className={(open?'mt-3 block':'hidden')+' space-y-4 sm:mt-0 sm:block'}>{children}</div>
 </div>;
}
