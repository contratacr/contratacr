import type {ReactNode} from 'react';
import {PenLine} from 'lucide-react';
import {cn} from '@/lib/utils';

/**
 * Computers (lg and up), owner 2026-12-14, the Yelp pattern: TWO stacked cards in the right column, the same for the
 * professional profile and the business page.
 *  - SideCard: small title + ONE primary button (+ status line).
 *  - SideCard with SideList: rows separated by thin lines, text on the left, small outline icon on the right, the whole
 *    row is the link; it ends with SideSuggest, a full-width outline button.
 * Only the look lives here; each page decides which rows exist (a row without data is never drawn).
 */
export const SIDE_CARD='rounded-2xl border border-[#e5e9ee] bg-white p-6 shadow-[0_8px_30px_rgba(22,37,67,0.08)]';
export const SIDE_TITLE='min-w-0 text-[19px] font-extrabold leading-tight text-[#162543]';
export const SIDE_ROW='flex min-h-14 w-full items-center justify-between gap-4 py-3 text-left transition-colors hover:text-[#007fae] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#009FD9]';
/** Class for a button that must look like a row (icon first in the DOM, drawn on the right). */
export const SIDE_ROW_REVERSED=cn(SIDE_ROW,'flex-row-reverse !justify-between !border-0 !bg-transparent !px-0 !shadow-none !rounded-none !h-auto text-[16px] font-semibold text-[#162543] [&>svg]:h-5 [&>svg]:w-5 [&>svg]:shrink-0 [&>svg]:text-[#52627a]');
export const SIDE_BUTTON_OUTLINE='inline-flex h-12 w-full items-center justify-center gap-2 rounded-full border border-[#c9d5e1] bg-white px-4 text-[15px] font-bold text-[#162543] transition-colors hover:border-[#9fb3c6] hover:bg-[#f6f9fb] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#009FD9]';

/** Wrapper of the two cards (sticky below the header). */
export function SideCards({children,className,...data}:{children:ReactNode;className?:string}&Record<`data-${string}`,string|undefined>){
 return <div className={cn('sticky top-24 flex flex-col gap-4',className)} {...data}>{children}</div>;
}
export function SideCard({children,className,...data}:{children:ReactNode;className?:string}&Record<`data-${string}`,string|undefined>){
 return <div className={cn(SIDE_CARD,className)} {...data}>{children}</div>;
}
export function SideList({children}:{children:ReactNode}){
 return <ul className="divide-y divide-[#e5e9ee] empty:hidden">{children}</ul>;
}
/** Row content: `text` (and `sub` under it) on the left, the icon on the right. `tone="link"` = the link color. */
export function SideRowBody({text,sub,icon,tone='plain',big=false}:{text:ReactNode;sub?:ReactNode;icon:ReactNode;tone?:'plain'|'link';big?:boolean}){
 return <>
  <span className="flex min-w-0 flex-1 flex-col text-left">
   <span className={cn('[overflow-wrap:anywhere]',big?'text-[20px] font-extrabold leading-snug tabular-nums':'text-[16px] font-semibold leading-snug',tone==='link'?'text-[#007fae]':'text-[#162543]')}>{text}</span>
   {sub&&<span className="text-[14px] font-normal leading-snug text-[#68778d] [overflow-wrap:anywhere]">{sub}</span>}
  </span>
  <span aria-hidden="true" className="grid h-6 w-6 shrink-0 place-items-center text-[#52627a] [&>svg]:h-5 [&>svg]:w-5">{icon}</span>
 </>;
}
/** «Sugerir un cambio» (or the page's report action): full-width outline button at the end of the second card. */
export function SideSuggest({label,href,onClick,...data}:{label:string;href?:string;onClick?:()=>void}&Record<`data-${string}`,string|undefined>){
 const inner=<><PenLine aria-hidden="true" className="h-4 w-4 shrink-0"/>{label}</>;
 return <div className="mt-4">{href
  ?<a href={href} className={SIDE_BUTTON_OUTLINE} {...data}>{inner}</a>
  :<button type="button" onClick={onClick} className={SIDE_BUTTON_OUTLINE} {...data}>{inner}</button>}</div>;
}
