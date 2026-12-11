'use client';

import {useState} from 'react';
import {useLocale} from 'next-intl';
import {ArrowUpRight,ClipboardList,House,Menu,Plus,UsersRound,type LucideIcon} from 'lucide-react';
import {Modal} from '@/components/ui/modal';
import {CAPA_BARRA_ABAJO} from '@/lib/capas';
import {navigatePro} from '@/lib/pro/navigation';
import {useProPlaceHub} from '@/lib/pro/place-hub-client';
import {cn} from '@/lib/utils';
import {ProHubNav} from './management-shell';
import {ProCreate} from './pro-create';
import {ProQuickMenus} from './pro-quick-menus';
import {ROW_ICON_SM} from '@/lib/visuals/row-icon';

/** Pro's own navigation below lg: Inicio · Proyectos · Crear · Clientes · Más. «Crear» opens what can be added from
 * anywhere; «Más» is the full section list (the desktop side menu) plus messages, help and settings. Same rule as the
 * main app (owner 2026-12-11): the floating bottom bar exists only inside the installed app; in the mobile web, where
 * Safari's own bar sits at the bottom, these are a row under the Pro header. */
const TABS:[string,LucideIcon][]=[['pro_tools',House],['pro_projects',ClipboardList],['pro_clients',UsersRound]];
export const PRO_TAB_BAR_TABS=TABS.map(([key])=>key);

function tabLabels(en:boolean):Record<string,string>{
 return en?{pro_tools:'Home',pro_projects:'Projects',create:'Create',pro_clients:'Customers',more:'More'}:{pro_tools:'Inicio',pro_projects:'Proyectos',create:'Crear',pro_clients:'Clientes',more:'Más'};
}

export function ProTabBar({tab,navigating,floating}:{tab:string;navigating:boolean;floating:boolean}){
 const en=useLocale()==='en',labels=tabLabels(en),[more,setMore]=useState(false),[creating,setCreating]=useState(false);
 // «Clientes» also covers the leads that are about to become customers.
 const current=tab==='pro_leads'?'pro_clients':tab,inBar=PRO_TAB_BAR_TABS.includes(current);
 const cell=(active:boolean)=>floating
  ?cn('ccr-toque-barra grid h-full min-w-0 flex-1 basis-0 place-items-center rounded-full transition-colors disabled:opacity-60',active?'bg-[#009FD9]/12 text-[#009FD9]':'text-[#1A2744]')
  :cn('flex min-h-12 flex-auto items-center justify-center gap-1 border-b-[3px] px-1 pt-[3px] text-[14px] font-semibold leading-tight disabled:opacity-60',active?'border-[#009FD9] text-[#007aa0]':'border-transparent text-[#52627a]');
 const content=(Icon:LucideIcon,label:string,active:boolean)=>floating?<><Icon aria-hidden className="h-[22px] w-[22px]" strokeWidth={active?2.4:2}/><span className="sr-only">{label}</span></>:<span>{label}</span>;
 const button=([key,Icon]:[string,LucideIcon])=>{const active=current===key;return <button key={key} type="button" data-pro-tab={key} aria-current={active?'page':undefined} disabled={navigating} onClick={()=>navigatePro(key)} className={cell(active)}>{content(Icon,labels[key],active)}</button>;};
 const items=<>
  {TABS.slice(0,2).map(button)}
  <button type="button" data-pro-tab="create" aria-haspopup="dialog" aria-expanded={creating} disabled={navigating} onClick={()=>setCreating(true)} className={cell(false)}>
   {floating?<><span className="grid h-8 w-11 place-items-center rounded-full bg-[#009FD9] text-white"><Plus aria-hidden className="h-5 w-5" strokeWidth={2.6}/></span><span className="sr-only">{labels.create}</span></>
    :<span className="inline-flex min-h-9 items-center gap-1 rounded-full bg-[#009FD9] pl-2 pr-3 text-white"><Plus aria-hidden className="h-4 w-4" strokeWidth={2.8}/>{labels.create}</span>}
  </button>
  {TABS.slice(2).map(button)}
  <button type="button" data-pro-tab="more" aria-haspopup="dialog" aria-expanded={more} aria-current={!inBar?'page':undefined} disabled={navigating} onClick={()=>setMore(true)} className={cell(!inBar)}>{content(Menu,labels.more,!inBar)}</button>
 </>;
 const aria=en?'Pro sections':'Secciones de Pro';
 return <>
  {floating?<nav data-pro-tab-bar="bottom" aria-label={aria} className={cn('ccr-native-bottom-nav ccr-barra-flotante pointer-events-none fixed inset-x-0 bottom-0 px-4 lg:hidden',CAPA_BARRA_ABAJO)}>
   <div className="ccr-barra-flotante-pastilla pointer-events-auto mx-auto flex h-[44px] w-full max-w-[420px] items-stretch rounded-full p-1">{items}</div>
  </nav>:<nav data-pro-tab-bar="top" aria-label={aria} style={{top:'var(--ccr-safe-top, 0px)'}} className="sticky z-30 border-b border-[#e5e7eb] bg-white lg:hidden">
   <div className="mx-auto flex max-w-xl items-stretch px-2">{items}</div>
  </nav>}
  {creating&&<Modal manageFocus open title={en?'Create':'Crear'} closeLabel={en?'Close':'Cerrar'} onClose={()=>setCreating(false)}><ProCreate all onPick={()=>setCreating(false)}/></Modal>}
  {more&&<Modal manageFocus open title={en?'All sections':'Todas las secciones'} closeLabel={en?'Close':'Cerrar'} onClose={()=>setMore(false)}><ProMoreSections tab={tab} close={()=>setMore(false)}/></Modal>}
 </>;
}

function ProMoreSections({tab,close}:{tab:string;close:()=>void}){
 const en=useLocale()==='en',placeHub=useProPlaceHub(true);
 return <div data-pro-more-sections className="space-y-5">
  <ProHubNav label={en?'All Pro sections':'Todas las secciones de Pro'} activeTab={tab} taskCenter placeHub={placeHub} onPick={close}/>
  <section aria-label={en?'Account and help':'Cuenta y ayuda'} className="space-y-3 border-t-8 border-[#f2f4f7] pt-4">
   <h2 className="px-1 text-xs font-bold uppercase tracking-wide text-[#68778d]">{en?'Account and help':'Cuenta y ayuda'}</h2>
   <ProQuickMenus menu onPick={close}/>
   <a href={en?'/en':'/'} data-pro-leave className="flex min-h-[52px] items-center gap-3 px-1 text-[15px] font-semibold text-[#52627a]"><span aria-hidden className={ROW_ICON_SM}><ArrowUpRight/></span>{en?'Go to ContrataCR':'Volver a ContrataCR'}</a>
  </section>
 </div>;
}
