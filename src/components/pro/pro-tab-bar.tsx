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
import {TOOLS_ROW} from '@/lib/pro/tools-catalog';
import {ROW_ICON} from '@/lib/visuals/row-icon';

/** Pro's own bottom bar, only inside the installed app (owner 2026-12-11): Inicio · Proyectos · Crear · Clientes · Más.
 * «Crear» opens what can be added from anywhere; «Más» is the full grouped list of sections (the same as Inicio and the
 * desktop side menu). In the mobile web, where Safari's own bar sits at the bottom, there is no bar: Inicio is the list
 * and a section has «Menú» in its header (ProMenuButton). */
const TABS:[string,LucideIcon][]=[['pro_tools',House],['pro_projects',ClipboardList],['pro_clients',UsersRound]];
export const PRO_TAB_BAR_TABS=TABS.map(([key])=>key);

function tabLabels(en:boolean):Record<string,string>{
 return en?{pro_tools:'Home',pro_projects:'Projects',create:'Create',pro_clients:'Customers',more:'More'}:{pro_tools:'Inicio',pro_projects:'Proyectos',create:'Crear',pro_clients:'Clientes',more:'Más'};
}

export function ProTabBar({tab,navigating}:{tab:string;navigating:boolean}){
 const en=useLocale()==='en',labels=tabLabels(en),[more,setMore]=useState(false),[creating,setCreating]=useState(false);
 // «Clientes» also covers the leads that are about to become customers.
 const current=tab==='pro_leads'?'pro_clients':tab,inBar=PRO_TAB_BAR_TABS.includes(current);
 const cell=(active:boolean)=>cn('ccr-toque-barra grid h-full min-w-0 flex-1 basis-0 place-items-center rounded-full transition-colors disabled:opacity-60',active?'bg-[#009FD9]/12 text-[#009FD9]':'text-[#1A2744]');
 const content=(Icon:LucideIcon,label:string,active:boolean)=><><Icon aria-hidden className="h-[22px] w-[22px]" strokeWidth={active?2.4:2}/><span className="sr-only">{label}</span></>;
 const button=([key,Icon]:[string,LucideIcon])=>{const active=current===key;return <button key={key} type="button" data-pro-tab={key} aria-current={active?'page':undefined} disabled={navigating} onClick={()=>navigatePro(key)} className={cell(active)}>{content(Icon,labels[key],active)}</button>;};
 return <>
  <nav data-pro-tab-bar="bottom" aria-label={en?'Pro sections':'Secciones de Pro'} className={cn('ccr-native-bottom-nav ccr-barra-flotante pointer-events-none fixed inset-x-0 bottom-0 px-4 lg:hidden',CAPA_BARRA_ABAJO)}>
   <div className="ccr-barra-flotante-pastilla pointer-events-auto mx-auto flex h-[44px] w-full max-w-[420px] items-stretch rounded-full p-1">
    {TABS.slice(0,2).map(button)}
    <button type="button" data-pro-tab="create" aria-haspopup="dialog" aria-expanded={creating} disabled={navigating} onClick={()=>setCreating(true)} className={cell(false)}>
     <span className="grid h-8 w-11 place-items-center rounded-full bg-[#009FD9] text-white"><Plus aria-hidden className="h-5 w-5" strokeWidth={2.6}/></span><span className="sr-only">{labels.create}</span>
    </button>
    {TABS.slice(2).map(button)}
    <button type="button" data-pro-tab="more" aria-haspopup="dialog" aria-expanded={more} aria-current={!inBar?'page':undefined} disabled={navigating} onClick={()=>setMore(true)} className={cell(!inBar)}>{content(Menu,labels.more,!inBar)}</button>
   </div>
  </nav>
  {creating&&<Modal manageFocus open title={en?'Create':'Crear'} closeLabel={en?'Close':'Cerrar'} onClose={()=>setCreating(false)}><ProCreate all onPick={()=>setCreating(false)}/></Modal>}
  {more&&<ProMenuSheet tab={tab} close={()=>setMore(false)}/>}
 </>;
}

/** «Menú» in the phone header of a section (mobile web): opens the full grouped list. */
export function ProMenuButton({tab,navigating}:{tab:string;navigating:boolean}){
 const en=useLocale()==='en',[open,setOpen]=useState(false),label=en?'Menu':'Menú';
 return <>
  <button type="button" data-pro-menu-button aria-haspopup="dialog" aria-expanded={open} aria-label={label} disabled={navigating} onClick={()=>setOpen(true)} className="grid h-11 w-11 shrink-0 place-items-center rounded-xl text-[#162543] disabled:opacity-60"><Menu aria-hidden className="h-6 w-6"/></button>
  {open&&<ProMenuSheet tab={tab} close={()=>setOpen(false)}/>}
 </>;
}

function ProMenuSheet({tab,close}:{tab:string;close:()=>void}){
 const en=useLocale()==='en',title=en?'All sections':'Todas las secciones';
 return <Modal manageFocus open title={title} closeLabel={en?'Close':'Cerrar'} onClose={close} mobilePresentation="fullscreen"><ProMoreSections tab={tab} close={close}/></Modal>;
}

function ProMoreSections({tab,close}:{tab:string;close:()=>void}){
 const en=useLocale()==='en',placeHub=useProPlaceHub(true);
 return <div data-pro-more-sections className="space-y-6">
  <ProHubNav label={en?'All Pro sections':'Todas las secciones de Pro'} activeTab={tab} taskCenter placeHub={placeHub} onPick={close} variant="list"/>
  <section aria-label={en?'Messages and exit':'Mensajes y salida'} className="space-y-2.5">
   <h2 className="px-1 text-[13px] font-bold uppercase tracking-wide text-[#68778d]">{en?'More':'Más'}</h2>
   <ProQuickMenus menu onPick={close}/>
   <a href={en?'/en':'/'} data-pro-leave className={TOOLS_ROW}><span aria-hidden className={ROW_ICON}><ArrowUpRight/></span><span className="min-w-0 flex-1 break-words">{en?'Go to ContrataCR':'Volver a ContrataCR'}</span></a>
  </section>
 </div>;
}
