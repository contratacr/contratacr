'use client';

import {useEffect,useRef,useState,type ReactNode} from 'react';
import {useLocale} from 'next-intl';
import {ChevronDown,ChevronRight} from 'lucide-react';
import {navigatePro} from '@/lib/pro/navigation';
import {openTeamSpace} from '@/lib/pro/team-navigation';
import {useProSearchParams} from './use-pro-search-params';
import {proHubGroups,proHubItemActive,type ProHubItem,type ProPlaceHub} from '@/lib/pro/hub-sections';
import {menuWithout} from '@/lib/pro/parts-by-route';
import {useHasRoute} from './use-has-route';
import {proMenuGroups,proMenuHomeLabel,PRO_MENU_HOME_ICON,type ProMenuGroup} from '@/lib/pro/pro-menu';
import {openProModulePage,useProPlaceHub} from '@/lib/pro/place-hub-client';
import {PRO_TOOL_ICONS,TOOLS_ROW} from '@/lib/pro/tools-catalog';
import {rowIcon,rowIconTono} from '@/lib/visuals/row-icon';
import {useStoredSimpleMode} from '@/lib/pro/simple-mode-client';
import {cn} from '@/lib/utils';

const sections=new Set(['pro_tools','pro_company','pro_projects','pro_files','pro_tasks','pro_hours','pro_notifications','pro_leads','pro_agenda','pro_clients','pro_inventory','pro_expenses','quotes','pro_reports','pro_payments','pro_billing','team','pro_team','pro_editions']);

/** A second navigation level for business tools; public marketplace stays intact. */
export function ProManagementShell({enabled,activeTab,children,taskCenter=false}:{enabled:boolean;activeTab:string;children:ReactNode;taskCenter?:boolean}){
 const en=useLocale()==='en',placeHub=useProPlaceHub(taskCenter);
 if(!enabled||!sections.has(activeTab)||['pro_tasks','pro_hours','pro_notifications','pro_files','pro_leads','pro_projects','pro_company'].includes(activeTab)&&!taskCenter)return children;
 // Pro space Inicio IS the grouped list (as «Mi panel» home on desktop): no side menu beside it, so nothing is listed twice.
 if(taskCenter&&activeTab==='pro_tools')return children;
 // Desktop: the full grouped menu on the left, as the side menu of «Mi panel» (same card, rows and icons).
 return <div data-pro-management-shell className={cn('min-w-0 lg:grid lg:items-start lg:gap-6',taskCenter?'lg:grid-cols-[260px_minmax(0,1fr)]':'lg:grid-cols-[190px_minmax(0,1fr)]')}>
  <aside className={cn('hidden min-w-0 lg:block',taskCenter?'lg:sticky lg:top-4 lg:max-h-[calc(100vh-2rem)] lg:overflow-y-auto lg:rounded-[22px] lg:border lg:border-[#e5e7eb] lg:bg-white lg:py-2 lg:shadow-[0_12px_34px_-28px_rgba(15,23,42,0.55)]':'rounded-2xl border border-[#e5e7eb] bg-white p-3')}>
   <ProHubNav label={en?'Business navigation':'Navegación del negocio'} activeTab={activeTab} taskCenter={taskCenter} placeHub={placeHub} variant="sidebar"/>
  </aside>
  <div className="min-w-0">{children}</div>
 </div>;
}

/** Opens one entry of the Pro menu (a section, a view of a section, a directory module page or the team space). */
export function openProMenuItem(item:ProHubItem,en:boolean){
 if(item.href)openProModulePage(item.href);else if(item.team)openTeamSpace(en);else navigatePro(item.tab,item.extra);
}

const OPEN_KEY='ccrProMenuGroups';
/** Groups open by default in the desktop side menu; the rest unfold with one click (and the one holding the current entry is always open). */
const DEFAULT_OPEN=['sales','work','business','directory'];
function savedOpenGroups():string[]{
 if(typeof window==='undefined')return DEFAULT_OPEN;
 try{const saved=JSON.parse(window.localStorage.getItem(OPEN_KEY)??'null');return Array.isArray(saved)?saved.filter((key):key is string=>typeof key==='string'):DEFAULT_OPEN;}catch{return DEFAULT_OPEN;}
}

/**
 * The full list of Pro sections. `sidebar`: the desktop side menu (compact rows, collapsible groups). `list`: the phone home
 * and the «Menú» sheet, with the rows of «Mi panel» (rounded row, improved icon, name that wraps, chevron).
 */
export function ProHubNav({label,activeTab,taskCenter,placeHub,onPick,variant='sidebar',home=true}:{label:string;activeTab:string;taskCenter:boolean;placeHub:ProPlaceHub|null|undefined;onPick?:()=>void;variant?:'sidebar'|'list';home?:boolean}){
 const en=useLocale()==='en',params=useProSearchParams();
 const simple=useStoredSimpleMode()===true;
 const has=useHasRoute();
 const groups:Pick<ProMenuGroup,'key'|'label'|'items'>[]=taskCenter?menuWithout(proMenuGroups(en,placeHub,simple),has):proHubGroups(en,false,placeHub).map(group=>({...group,items:group.items.map(item=>({...item,icon:PRO_TOOL_ICONS[item.key]}))}));
 const all=groups.flatMap(group=>group.items);
 const activeGroup=groups.find(group=>group.items.some(item=>proHubItemActive(item,all,activeTab,params)))?.key;
 // The menu renders only after the session is known (client), so the saved choice is read once, without a flash.
 const [open,setOpen]=useState<string[]>(savedOpenGroups);
 const toggle=(key:string)=>setOpen(current=>{const next=current.includes(key)?current.filter(entry=>entry!==key):[...current,key];try{window.localStorage.setItem(OPEN_KEY,JSON.stringify(next));}catch{}return next;});
 // Desktop: a section deep in the list (Configuración, Próximamente) shows its row without scrolling the side menu by hand.
 const navRef=useRef<HTMLElement>(null),activeKey=activeGroup+':'+activeTab+':'+(params.get('empresa')??'');
 useEffect(()=>{if(variant!=='sidebar')return;const aside=navRef.current?.parentElement,row=navRef.current?.querySelector<HTMLElement>('[aria-current="page"]');if(!aside||!row)return;const top=row.offsetTop;/* the sticky aside is the rows' offset parent */if(top<aside.scrollTop||top+row.offsetHeight>aside.scrollTop+aside.clientHeight)aside.scrollTop=Math.max(0,top-aside.clientHeight/3);},[variant,activeKey]);
 const pick=(item:ProHubItem)=>{onPick?.();openProMenuItem(item,en);};
 const list=variant==='list',HomeIcon=PRO_MENU_HOME_ICON,homeLabel=taskCenter?proMenuHomeLabel(en):(en?'Tools overview':'Herramientas'),homeActive=activeTab==='pro_tools'&&!params.get('prepararVisita');
 const row=(key:string,text:string,Icon:typeof HomeIcon|undefined,active:boolean,onClick:()=>void,extra?:Record<string,string>)=>list
  ?<button key={key} type="button" {...extra} aria-current={active?'page':undefined} onClick={onClick} className={cn(TOOLS_ROW,active&&'border-[#bfe6f4] bg-[#f6fbfe] text-[#007aa0]')}>{Icon&&<span aria-hidden className={active?rowIcon('active'):rowIconTono("hielo")}><Icon/></span>}<span className="min-w-0 flex-1 break-words">{text}</span><ChevronRight aria-hidden className="h-4 w-4 shrink-0 text-[#b6c4d4]"/></button>
  :<button key={key} type="button" {...extra} aria-current={active?'page':undefined} onClick={onClick} className={cn('flex min-h-11 w-full items-center gap-3 px-4 py-1.5 text-left text-[14px] font-semibold transition-colors',active?'bg-[#f6fbfe] text-[#009FD9]':'text-[#162543] hover:bg-[#f8fbfd] hover:text-[#009FD9]')}>{Icon&&<span aria-hidden className={rowIcon(active?'active':'brand','sm')}><Icon/></span>}<span className="min-w-0 flex-1 break-words">{text}</span></button>;
 return <nav ref={navRef} aria-label={label} data-pro-menu={variant} className={list?(home?'flex flex-col gap-6':'flex flex-col gap-6 lg:block lg:columns-2 lg:gap-6 2xl:columns-3 [&>section]:lg:mb-6 [&>section]:lg:break-inside-avoid'):'flex flex-col'}>
  {home&&(list
   ?<div className="flex flex-col gap-2.5">{row('home',homeLabel,HomeIcon,homeActive,()=>{onPick?.();navigatePro('pro_tools');},{'data-pro-hub-entry':'home'})}</div>
   :<div className="border-b border-[#eef2f6] pb-1">{row('home',homeLabel,HomeIcon,homeActive,()=>{onPick?.();navigatePro('pro_tools');},{'data-pro-hub-entry':'home'})}</div>)}
  {groups.map(group=>{
   // «Modo sencillo»: four short groups, all open.
   const expanded=list||!taskCenter||simple||group.key===activeGroup||open.includes(group.key);
   const heading=list||!taskCenter
    ?<h2 className={list?'px-1 text-[13px] font-bold uppercase tracking-wide text-[#68778d]':'px-4 pt-3 text-xs font-bold uppercase tracking-wide text-[#68778d]'}>{group.label}</h2>
    :<h2><button type="button" aria-expanded={expanded} disabled={group.key===activeGroup} onClick={()=>toggle(group.key)} className="flex min-h-10 w-full items-center gap-2 px-4 pt-2 text-left text-xs font-bold uppercase tracking-wide text-[#68778d] hover:text-[#162543] disabled:cursor-default disabled:hover:text-[#68778d]"><span className="min-w-0 flex-1 break-words">{group.label}</span><ChevronDown aria-hidden className={cn('h-4 w-4 shrink-0 transition-transform',expanded?'rotate-180':'')}/></button></h2>;
   return <section key={group.key} aria-label={group.label} data-pro-menu-group={group.key} data-pro-hub-group={list&&!home?group.key:undefined} className={list?'space-y-2.5':'border-b border-[#eef2f6] pb-1 last:border-b-0'}>
    {heading}
    {expanded&&<div className={list?'flex flex-col gap-2.5':'mt-1 flex flex-col'}>{group.items.map(item=>row(item.key,item.label,item.icon,proHubItemActive(item,all,activeTab,params),()=>pick(item),{'data-pro-hub-entry':item.key,...(list&&!home?{'data-pro-hub-card':item.key}:{})}))}</div>}
   </section>;
  })}
 </nav>;
}
