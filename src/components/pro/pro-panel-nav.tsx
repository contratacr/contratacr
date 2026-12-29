'use client';

import {type ReactNode} from 'react';
import {useLocale} from 'next-intl';
import {ChevronRight} from 'lucide-react';
import {navigatePro} from '@/lib/pro/navigation';
import {type ProMenuGroup,type ProMenuItem} from '@/lib/pro/pro-menu';
import {TOOLS_ROW} from '@/lib/pro/tools-catalog';
import {conTransicion} from '@/lib/motion/transiciones';
import {cn} from '@/lib/utils';
import {rowIconTono} from '@/lib/visuals/row-icon';
import {type TonoIcono} from '@/lib/iconos-tonos';
import {openProMenuItem} from './management-shell';

/**
 * The screen of one group of «Mi negocio» (?tab=pro_tools&grupo=<key>): its sections as rows and the summary that belongs to it. The menu
 * is the only place with the whole list (owner 2026-12-29); these addresses stay for links that were saved. Rows are Mi panel's (`TOOLS_ROW` = its phone home row; the side menu = its desktop side menu).
 */
export function openProGroup(key:string){navigatePro('pro_tools',{grupo:key});}

/** Mi panel itself (/dashboard/profesional, or /dashboard/pro on the Pro Worker): only there a row changes the screen in
 * place, so only there it can turn into the screen's header (movimiento fase 2). Elsewhere it is a document load. */
const PANEL=/^\/(?:es\/|en\/)?dashboard\/(?:profesional|pro)$/;
function Row({icon:Icon,label,hint,active=false,onClick,data,morph=true,tono='hielo',className}:{icon:ProMenuItem['icon'];label:string;hint?:string;active?:boolean;onClick:()=>void;data:Record<string,string>;morph?:boolean;tono?:TonoIcono;className?:string}){
 return <button type="button" {...data} aria-current={active?'page':undefined} onClick={e=>{const row=e.currentTarget;if(morph&&PANEL.test(window.location.pathname))conTransicion('fila',row,onClick);else onClick();}} className={cn(TOOLS_ROW,className)}>
  <span aria-hidden className={rowIconTono(tono)}><Icon/></span>
  <span className="min-w-0 flex-1 break-words">{label}{hint&&<span className="mt-0.5 block text-[13px] font-normal leading-5 text-[#52627a]">{hint}</span>}</span>
  <ChevronRight aria-hidden className="h-4 w-4 shrink-0 text-[#b6c4d4]"/>
 </button>;
}

/** The row of one section on the screen of its group. */
function EntryRow({item,className}:{item:ProMenuItem;className?:string}){
 const en=useLocale()==='en';
 return <Row icon={item.icon} label={item.label} onClick={()=>openProMenuItem(item,en)} data={{'data-pro-hub-card':item.key,'data-pro-hub-entry':item.key}} morph={!item.href&&!item.team} className={className}/>;
}

/** The screen of one group: its sections as rows, then the summary that belongs to the group, if any. */
export function ProGroupSections({group,top,before}:{group:ProMenuGroup;top?:ReactNode;before?:ReactNode}){
 return <div data-pro-group-screen={group.key} className="space-y-6">
  {/* What the whole group depends on goes first (Configuración: the switch of the advanced modules). */}
  {before}
  <nav aria-label={group.label} className="grid grid-cols-1 gap-2.5 lg:grid-cols-2">
   {group.items.map(item=><EntryRow key={item.key} item={item}/>)}
  </nav>
  {/* A summary that has nothing to show hides itself (empty or [hidden]); then its separator goes too. */}
  {top&&<div className="border-t border-[#eef2f6] pt-6 empty:hidden [&:has(>[hidden]:only-child)]:hidden">{top}</div>}
 </div>;
}
