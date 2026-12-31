"use client";
import type {ReactNode} from 'react';
import {ChevronRight} from 'lucide-react';

/** The last row of a list of the home of «Mi negocio»: it leads to the whole section (owner 2026-12-30: no pill buttons under each list). */
export function FilaVerTodas({onClick,disabled,children,...atributos}:{onClick:()=>void;disabled?:boolean;children:ReactNode}&Record<`data-${string}`,string>){
 return <button {...atributos} type="button" data-ver-todas="" disabled={disabled} onClick={onClick} className="ccr-toque flex min-h-11 w-full items-center justify-between gap-3 text-left text-sm font-bold text-[#007eae] disabled:opacity-50">
  <span className="min-w-0 break-words">{children}</span><ChevronRight aria-hidden className="h-4 w-4 shrink-0 text-[#9aa8ba]"/>
 </button>;
}
