'use client';
import type {ReactNode} from 'react';
import type {LucideIcon} from 'lucide-react';
import {ChevronRight} from 'lucide-react';
import {CardActionsMenu,type CardAction} from '@/components/dashboard/card-actions-menu';
import {FILA_DE_REGISTRO} from '@/components/ui/fila-de-registro';
import {ROW_ICON} from '@/lib/visuals/row-icon';
import {cn} from '@/lib/utils';

/**
 * A record of «Administrar mi negocio» in a list (a customer, a product, an appointment, an invoice draft, an expense,
 * a payment): the record row of the visual contract (docs/pro/contrato-visual-mi-negocio.md, section 3), the same at
 * every width: icon circle, name, one or two grey lines, the amount on the right. The whole row opens the record.
 * Secondary actions live in ONE «…» (edit first); there is no pencil and no second row of buttons any more.
 * The arrow keeps the name of the action («Ver cliente», «Ver cita»…) for screen readers.
 */
export function ProRecordCard({icon:Icon,title,subtitle,meta,amount,onOpen,openLabel,openAriaLabel,onEdit,editLabel,actions,actionsLabel,disabled=false,keyboardNavigation=false}:{
 icon:LucideIcon;title:string;subtitle?:ReactNode;meta?:ReactNode;amount?:ReactNode;
 onOpen:()=>void;openLabel:string;openAriaLabel?:string;onEdit?:()=>void;editLabel?:string;
 actions?:CardAction[];actionsLabel?:string;disabled?:boolean;keyboardNavigation?:boolean;
}){
 const menu:CardAction[]=[...(onEdit&&editLabel?[{label:editLabel,onClick:onEdit}]:[]),...(actions??[])];
 return <article data-pro-record-card data-fila-de-registro="" className={cn(FILA_DE_REGISTRO,'gap-1 pr-1.5 hover:border-[#bfe3f5] hover:bg-[#f8fcfe]',disabled&&'opacity-60')}>
  <button type="button" disabled={disabled} onClick={onOpen} aria-label={openAriaLabel} className="ccr-toque flex min-w-0 flex-1 items-center gap-3.5 text-left">
   <span className={ROW_ICON}><Icon aria-hidden/></span>
   <span className="min-w-0 flex-1">
    <h3 className="break-words text-[15px] font-extrabold text-[#162543] [text-wrap:wrap]">{title}</h3>
    {subtitle&&<span className="block break-words text-[13px] text-[#52627a]">{subtitle}</span>}
    {meta&&<span className="mt-0.5 block break-words text-[12px] text-[#68778d]">{meta}</span>}
    {/* Phones: the amount goes under the text, so a long name keeps the width (nothing is cut or split mid-word). */}
    {amount&&<span className="mt-1 block text-[15px] font-extrabold text-[#162543] sm:hidden">{amount}</span>}
   </span>
   {amount&&<span className="hidden shrink-0 whitespace-nowrap pl-1 text-right text-[17px] font-extrabold text-[#162543] sm:block">{amount}</span>}
  </button>
  {menu.length>0&&<CardActionsMenu keyboardNavigation={keyboardNavigation} label={actionsLabel??title} actions={disabled?[]:menu} triggerClassName="border-0 hover:border-transparent"/>}
  <button type="button" disabled={disabled} onClick={onOpen} className="ccr-toque grid h-11 w-7 shrink-0 place-items-center"><ChevronRight aria-hidden className="h-4 w-4 text-[#9aa8ba]"/><span className="sr-only">{openLabel}</span></button>
 </article>;
}
