'use client';

import {type ReactNode} from 'react';
import {useLocale} from 'next-intl';
import {ChevronRight} from 'lucide-react';
import {navigatePro} from '@/lib/pro/navigation';
import {type ProMenuGroup,type ProMenuItem} from '@/lib/pro/pro-menu';
import {TOOLS_ROW} from '@/lib/pro/tools-catalog';
import {ROW_ICON} from '@/lib/visuals/row-icon';
import {openProMenuItem} from './management-shell';

/**
 * Pro navigation as «Mi panel» (owner 2026-12-11: «visiones grandes que pasen a visiones más pequeñas»): Inicio lists only
 * the big groups; a group opens its own screen (?tab=pro_tools&grupo=<key>) with its sections; a section opens with «←»
 * back to its group. Rows are Mi panel's (`TOOLS_ROW` = its phone home row; the side menu = its desktop side menu).
 */
export function openProGroup(key:string){navigatePro('pro_tools',{grupo:key});}

function Row({icon:Icon,label,hint,active=false,onClick,data}:{icon:ProMenuItem['icon'];label:string;hint?:string;active?:boolean;onClick:()=>void;data:Record<string,string>}){
 return <button type="button" {...data} aria-current={active?'page':undefined} onClick={onClick} className={TOOLS_ROW}>
  <span aria-hidden className={ROW_ICON}><Icon/></span>
  <span className="min-w-0 flex-1 break-words">{label}{hint&&<span className="mt-0.5 block text-[13px] font-normal leading-5 text-[#52627a]">{hint}</span>}</span>
  <ChevronRight aria-hidden className="h-4 w-4 shrink-0 text-[#b6c4d4]"/>
 </button>;
}

/** Pro Inicio: one row per group, with a one-line hint of what is inside. */
export function ProGroupRows({groups}:{groups:ProMenuGroup[]}){
 const en=useLocale()==='en';
 return <nav aria-label={en?'Pro sections':'Secciones de Pro'} data-pro-groups className="grid grid-cols-1 gap-2.5 lg:grid-cols-2">
  {groups.map(group=><Row key={group.key} icon={group.icon} label={group.label} hint={group.hint} onClick={()=>openProGroup(group.key)} data={{'data-pro-hub-group':group.key}}/>)}
 </nav>;
}

/** The screen of one group: its sections as rows, then the summary that belongs to the group, if any. */
export function ProGroupSections({group,top}:{group:ProMenuGroup;top?:ReactNode}){
 const en=useLocale()==='en';
 return <div data-pro-group-screen={group.key} className="space-y-6">
  <nav aria-label={group.label} className="grid grid-cols-1 gap-2.5 lg:grid-cols-2">
   {group.items.map(item=><Row key={item.key} icon={item.icon} label={item.label} onClick={()=>openProMenuItem(item,en)} data={{'data-pro-hub-card':item.key,'data-pro-hub-entry':item.key}}/>)}
  </nav>
  {/* A summary that has nothing to show hides itself (empty or [hidden]); then its separator goes too. */}
  {top&&<div className="border-t border-[#eef2f6] pt-6 empty:hidden [&:has(>[hidden]:only-child)]:hidden">{top}</div>}
 </div>;
}
