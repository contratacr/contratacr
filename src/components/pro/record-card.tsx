'use client';
import type {ReactNode} from 'react';
import type {LucideIcon} from 'lucide-react';
import {ChevronRight,Pencil} from 'lucide-react';
import {Card} from '@/components/ui/card';
import {Button} from '@/components/ui/button';
import {CardActionsMenu,type CardAction} from '@/components/dashboard/card-actions-menu';

/** Uses the panel's existing project card, icon tile and separated action row.
 * Phones (2026-12-10): one compact row. The whole row opens the record; «edit», the menu and the arrow sit on the right. */
export function ProRecordCard({icon:Icon,title,subtitle,meta,amount,onOpen,openLabel,openAriaLabel,onEdit,editLabel,actions,actionsLabel,disabled=false}:{
 icon:LucideIcon;title:string;subtitle?:ReactNode;meta?:ReactNode;amount?:ReactNode;
 onOpen:()=>void;openLabel:string;openAriaLabel?:string;onEdit?:()=>void;editLabel?:string;
 actions?:CardAction[];actionsLabel?:string;disabled?:boolean;
}){
 return <Card data-pro-record-card className="overflow-hidden max-sm:overflow-visible"><article className="max-sm:flex max-sm:items-center max-sm:gap-1">
  <button type="button" disabled={disabled} onClick={onOpen} aria-label={openAriaLabel} className="group flex w-full items-start gap-3.5 rounded-t-2xl p-4 text-left transition-colors hover:bg-[#f9fbfd] disabled:opacity-60 max-sm:min-w-0 max-sm:flex-1 max-sm:rounded-none max-sm:px-0 max-sm:py-2.5 sm:p-5">
   <span className="ccr-caja-icono !shadow-none grid h-[52px] w-[52px] shrink-0 place-items-center rounded-full max-sm:hidden"><Icon aria-hidden className="h-5 w-5"/></span>
   <span className="min-h-11 min-w-0 flex-1 whitespace-normal px-3 leading-snug max-sm:px-0">
    <h3 className="break-words text-[15px] font-bold leading-snug text-[#162543] sm:text-base">{title}</h3>
    {subtitle&&<span className="mt-1 block break-words text-[13px] text-[#52627a]">{subtitle}</span>}
    {meta&&<span className="mt-1 block break-words text-xs text-[#68778d] max-sm:mr-2 max-sm:mt-0.5 max-sm:inline-block">{meta}</span>}
    {amount&&<span className="mt-2 block text-sm font-bold text-[#162543] max-sm:mt-0.5 max-sm:inline-block">{amount}</span>}
   </span>
   <ChevronRight aria-hidden className="mt-1 h-4 w-4 shrink-0 text-[#009FD9] max-sm:hidden"/>
  </button>
  <div className="mx-4 flex items-center gap-2 border-t border-[#eef2f6] py-4 max-sm:mx-0 max-sm:shrink-0 max-sm:gap-0 max-sm:border-0 max-sm:py-0 sm:mx-5">
   <Button variant="secondary" disabled={disabled} onClick={onOpen} className="min-h-11 min-w-0 flex-1 whitespace-normal px-3 leading-snug max-sm:order-3 max-sm:h-11 max-sm:w-8 max-sm:flex-none max-sm:border-0 max-sm:bg-transparent max-sm:p-0 max-sm:shadow-none"><ChevronRight aria-hidden className="h-5 w-5 text-[#94a3b8] sm:hidden"/><span className="max-sm:sr-only">{openLabel}</span></Button>
   {onEdit&&<Button disabled={disabled} onClick={onEdit} className="min-h-11 min-w-0 flex-1 whitespace-normal px-3 leading-snug max-sm:order-1 max-sm:h-11 max-sm:w-11 max-sm:flex-none max-sm:border-0 max-sm:bg-transparent max-sm:p-0 max-sm:text-[#008bb5] max-sm:shadow-none"><Pencil aria-hidden className="h-[18px] w-[18px] sm:hidden"/><span className="max-sm:sr-only">{editLabel}</span></Button>}
   {!!actions?.length&&<span className="max-sm:order-2"><CardActionsMenu label={actionsLabel??title} actions={disabled?[]:actions} triggerClassName="border-0 hover:border-transparent"/></span>}
  </div>
 </article></Card>;
}
