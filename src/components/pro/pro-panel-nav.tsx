'use client';

import {type ReactNode} from 'react';
import {useLocale} from 'next-intl';
import {ChevronRight} from 'lucide-react';
import {navigatePro} from '@/lib/pro/navigation';
import {proHubItemActive} from '@/lib/pro/hub-sections';
import {proMenuGroups,type ProMenuGroup,type ProMenuItem} from '@/lib/pro/pro-menu';
import {useProPlaceHub} from '@/lib/pro/place-hub-client';
import {TOOLS_ROW} from '@/lib/pro/tools-catalog';
import {rowIcon,ROW_ICON} from '@/lib/visuals/row-icon';
import {cn} from '@/lib/utils';
import {openProMenuItem} from './management-shell';
import {useProSearchParams} from './use-pro-search-params';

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

/** Mi panel's way to open a screen: its unsaved-changes check first, then the move. */
type Guard=(go:()=>void)=>void;
const direct:Guard=go=>go();

/**
 * The business groups in Mi panel's desktop side menu (owner 2026-12-12: ContrataCR Pro is part of Mi panel), with
 * Mi panel's rows: one row per group; while one of its sections is open, the group lists its sections below.
 */
export function ProSideNav({activeTab,onPick,guard=direct}:{activeTab:string;onPick?:()=>void;guard?:Guard}){
 const en=useLocale()==='en',params=useProSearchParams(),placeHub=useProPlaceHub(true);
 const groups=proMenuGroups(en,placeHub),all=groups.flatMap(group=>group.items);
 const isActive=(item:ProMenuItem)=>proHubItemActive(item,all,activeTab,params);
 const screenGroup=activeTab==='pro_tools'&&!params.get('prepararVisita')?params.get('grupo'):null;
 const activeGroup=groups.find(group=>group.key===screenGroup||group.items.some(isActive))?.key??null;
 const rowClass=(active:boolean)=>cn('relative flex min-h-[54px] w-full items-center gap-3 px-5 py-3 text-left text-[14px] font-semibold transition-colors',active?'bg-[#f6fbfe] text-[#009FD9]':'text-[#162543] hover:bg-[#f8fbfd] hover:text-[#009FD9]');
 return <nav aria-label={en?'Business navigation':'Navegación del negocio'} data-pro-side-nav className="flex flex-col divide-y divide-[#eef2f6]">
  {groups.map(group=>{
   // Owner 2026-12-12: groups only, no fold buttons. A group's sections show here only while one of them is open;
   // on the group's own screen the panel already lists them.
   const current=group.key===activeGroup,screen=group.key===screenGroup,expanded=current&&!screen;
   return <section key={group.key} aria-label={group.label} data-pro-menu-group={group.key}>
    <div className={cn('flex items-stretch',screen&&'bg-[#f6fbfe]')}>
     <button type="button" data-pro-side-group={group.key} aria-current={screen?'page':undefined} onClick={()=>guard(()=>{onPick?.();openProGroup(group.key);})} className={cn(rowClass(screen),'flex-1 bg-transparent',current&&!screen&&'text-[#009FD9]')}>
      <span aria-hidden className={rowIcon(screen?'active':'brand','sm')}><group.icon/></span><span className="min-w-0 flex-1 break-words">{group.label}</span>
     </button>
    </div>
    {expanded&&<div className="flex flex-col pb-2">{group.items.map(item=>{const active=isActive(item);return <button key={item.key} type="button" data-pro-hub-entry={item.key} aria-current={active?'page':undefined} onClick={()=>guard(()=>{onPick?.();openProMenuItem(item,en);})} className={cn('flex min-h-11 w-full items-center gap-3 py-1.5 pl-9 pr-5 text-left text-[14px] font-semibold transition-colors',active?'bg-[#f6fbfe] text-[#009FD9]':'text-[#162543] hover:bg-[#f8fbfd] hover:text-[#009FD9]')}>
     <span aria-hidden className={rowIcon(active?'active':'brand','sm')}><item.icon/></span><span className="min-w-0 flex-1 break-words">{item.label}</span>
    </button>;})}</div>}
   </section>;
  })}
 </nav>;
}

/** The business groups in Mi panel's phone list: the same rows as its other sections (icon circle, name, chevron). */
export function PanelProGroupRows({guard=direct}:{guard?:Guard}){
 const en=useLocale()==='en',placeHub=useProPlaceHub(true);
 return <div data-panel-pro-groups className="flex flex-col gap-2.5">
  {proMenuGroups(en,placeHub).map(group=><Row key={group.key} icon={group.icon} label={group.label} onClick={()=>guard(()=>openProGroup(group.key))} data={{'data-pro-hub-group':group.key,'data-testid':'panel-pro-group-'+group.key}}/>)}
 </div>;
}
