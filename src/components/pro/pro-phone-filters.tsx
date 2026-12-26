'use client';
import {useState,type ReactNode} from 'react';
import {useLocale} from 'next-intl';
import {ChevronDown,SlidersHorizontal} from 'lucide-react';

/**
 * Phones (owner 2026-12-10): the filters of a list stay behind one «Filtros» row so the records are on the first
 * screen. From `sm` up they show as before.
 */
/**
 * With `leading` (the list's search) the phone shows one row: search, a square filters button and `trailing` (the «+»).
 */
/** `siempre`: the same at every width (search, one filters button, the filters behind it). A list whose filters are many
 * uses it so a computer shows what a phone and Mi panel show (Solicitudes, visual contract 2026-12-26). */
export function ProPhoneFilters({active=0,leading,trailing,children,siempre=false}:{active?:number;leading?:ReactNode;trailing?:ReactNode;children:ReactNode;siempre?:boolean}){
 const en=useLocale()==='en',[open,setOpen]=useState(false);
 const label=(en?'Filters and view':'Filtros y vista')+(active>0?` (${active})`:'');
 const compact=!!leading;
 return <div data-pro-filters className="min-w-0">
  <div className={compact?(siempre?'flex items-center gap-2':'flex items-center gap-2 sm:block'):(siempre?'':'sm:hidden')}>
   {compact&&<div className="min-w-0 flex-1">{leading}</div>}
   <button type="button" data-pro-filters-toggle aria-expanded={open} aria-label={compact?label:undefined} onClick={()=>setOpen(value=>!value)} className={(compact?'relative grid h-11 w-11 shrink-0 place-items-center rounded-xl border bg-white ':'flex min-h-11 w-full items-center gap-2 rounded-xl border bg-white px-3 text-left text-sm font-semibold text-[#162543] ')+(open?'border-[#009FD9]':'border-[#d7e1ea]')+(siempre?'':' sm:hidden')}>
    <SlidersHorizontal aria-hidden className={'shrink-0 text-[#52627a] '+(compact?'h-5 w-5':'h-4 w-4')}/>
    {compact?active>0&&<span aria-hidden className="absolute -right-1 -top-1 grid h-5 min-w-5 place-items-center rounded-full bg-[#009FD9] px-1 text-[11px] font-bold text-white">{active}</span>:<><span className="min-w-0 flex-1">{label}</span><ChevronDown aria-hidden className={'h-4 w-4 shrink-0 text-[#52627a] '+(open?'rotate-180':'')}/></>}
   </button>
   {trailing}
  </div>
  <div data-pro-filters-body className={(open?'mt-3 block':'hidden')+' space-y-4 '+(siempre?(open?'rounded-2xl border border-[#e5e7eb] bg-white p-4':''):'sm:block '+(compact?'sm:mt-4':'sm:mt-0'))}>{children}</div>
 </div>;
}
