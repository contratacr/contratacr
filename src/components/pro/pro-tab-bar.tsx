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

/** The Pro work app's own bottom tab bar on phones and tablets (< lg): Inicio · Proyectos · Crear · Clientes · Más
 * (2026-12-10). «Crear» opens what can be added from anywhere; «Más» is the full section list (the desktop side menu)
 * plus messages, help and settings. The directory's 5-tab bar is not shown inside Pro (see native-bottom-nav.tsx). */
const TABS:[string,LucideIcon][]=[['pro_tools',House],['pro_projects',ClipboardList],['pro_clients',UsersRound]];
export const PRO_TAB_BAR_TABS=TABS.map(([key])=>key);

function tabLabels(en:boolean):Record<string,string>{
 return en?{pro_tools:'Home',pro_projects:'Projects',create:'Create',pro_clients:'Customers',more:'More'}:{pro_tools:'Inicio',pro_projects:'Proyectos',create:'Crear',pro_clients:'Clientes',more:'Más'};
}

export function ProTabBar({tab,navigating}:{tab:string;navigating:boolean}){
 const en=useLocale()==='en',labels=tabLabels(en),[more,setMore]=useState(false),[creating,setCreating]=useState(false);
 // «Clientes» also covers the leads that are about to become customers.
 const current=tab==='pro_leads'?'pro_clients':tab,inBar=PRO_TAB_BAR_TABS.includes(current);
 const cell=(active:boolean)=>cn('flex min-h-11 min-w-0 flex-1 basis-0 flex-col items-center justify-center gap-1 rounded-xl px-0 text-[11px] leading-none tracking-tight disabled:opacity-60',active?'font-semibold text-[#008bb5]':'font-semibold text-[#52627a]');
 const button=([key,Icon]:[string,LucideIcon])=>{const active=current===key;return <button key={key} type="button" data-pro-tab={key} aria-current={active?'page':undefined} disabled={navigating} onClick={()=>navigatePro(key)} className={cell(active)}><Icon aria-hidden className="h-[22px] w-[22px]" strokeWidth={active?2.4:1.9}/><span className="max-w-full break-words">{labels[key]}</span></button>;};
 return <>
  <nav data-pro-tab-bar aria-label={en?'Pro sections':'Secciones de Pro'} style={{paddingBottom:'env(safe-area-inset-bottom, 0px)'}} className={cn('fixed inset-x-0 bottom-0 border-t border-[#e5e7eb] bg-white shadow-[0_-6px_20px_-16px_rgba(22,37,67,0.45)] lg:hidden',CAPA_BARRA_ABAJO)}>
   <div className="mx-auto flex h-16 max-w-xl items-stretch gap-0.5 px-1 py-1">
    {TABS.slice(0,2).map(button)}
    <button type="button" data-pro-tab="create" aria-haspopup="dialog" aria-expanded={creating} disabled={navigating} onClick={()=>setCreating(true)} className={cell(false)}><span className="grid h-8 w-12 place-items-center rounded-full bg-[#009FD9] text-white"><Plus aria-hidden className="h-5 w-5" strokeWidth={2.6}/></span><span className="max-w-full break-words">{labels.create}</span></button>
    {TABS.slice(2).map(button)}
    <button type="button" data-pro-tab="more" aria-haspopup="dialog" aria-expanded={more} aria-current={!inBar?'page':undefined} disabled={navigating} onClick={()=>setMore(true)} className={cell(!inBar)}><Menu aria-hidden className="h-[22px] w-[22px]" strokeWidth={!inBar?2.4:1.9}/><span className="max-w-full break-words">{labels.more}</span></button>
   </div>
  </nav>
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
