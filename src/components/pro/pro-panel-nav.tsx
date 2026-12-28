'use client';

import {type ReactNode} from 'react';
import {useLocale} from 'next-intl';
import {ChevronRight} from 'lucide-react';
import {navigatePro} from '@/lib/pro/navigation';
import {type ProMenuGroup,type ProMenuItem} from '@/lib/pro/pro-menu';
import {TOOLS_ROW} from '@/lib/pro/tools-catalog';
import {conTransicion} from '@/lib/motion/transiciones';
import {rowIconTono} from '@/lib/visuals/row-icon';
import {type TonoIcono} from '@/lib/iconos-tonos';
import {openProMenuItem} from './management-shell';
import {AssistantMark} from './assistant/assistant-mark';
import {PRO_ASSISTANT_OPEN_EVENT} from '@/lib/pro/assistant/section-context';

/**
 * Pro navigation as «Mi panel» (owner 2026-12-11: «visiones grandes que pasen a visiones más pequeñas»): Inicio lists only
 * the big groups; a group opens its own screen (?tab=pro_tools&grupo=<key>) with its sections; a section opens with «←»
 * back to its group. Rows are Mi panel's (`TOOLS_ROW` = its phone home row; the side menu = its desktop side menu).
 */
export function openProGroup(key:string){navigatePro('pro_tools',{grupo:key});}

/** Mi panel itself (/dashboard/profesional, or /dashboard/pro on the Pro Worker): only there a row changes the screen in
 * place, so only there it can turn into the screen's header (movimiento fase 2). Elsewhere it is a document load. */
const PANEL=/^\/(?:es\/|en\/)?dashboard\/(?:profesional|pro)$/;
function Row({icon:Icon,label,hint,active=false,onClick,data,morph=true,tono='hielo'}:{icon:ProMenuItem['icon'];label:string;hint?:string;active?:boolean;onClick:()=>void;data:Record<string,string>;morph?:boolean;tono?:TonoIcono}){
 return <button type="button" {...data} aria-current={active?'page':undefined} onClick={e=>{const row=e.currentTarget;if(morph&&PANEL.test(window.location.pathname))conTransicion('fila',row,onClick);else onClick();}} className={TOOLS_ROW}>
  <span aria-hidden className={rowIconTono(tono)}><Icon/></span>
  <span className="min-w-0 flex-1 break-words">{label}{hint&&<span className="mt-0.5 block text-[13px] font-normal leading-5 text-[#52627a]">{hint}</span>}</span>
  <ChevronRight aria-hidden className="h-4 w-4 shrink-0 text-[#b6c4d4]"/>
 </button>;
}

/** The row of one section, on the home («Modo sencillo») or on the screen of its group. */
function EntryRow({item}:{item:ProMenuItem}){
 const en=useLocale()==='en';
 return <Row icon={item.icon} label={item.label} onClick={()=>openProMenuItem(item,en)} data={{'data-pro-hub-card':item.key,'data-pro-hub-entry':item.key}} morph={!item.href&&!item.team}/>;
}

/** The rows can be on screen before the rest of the panel (mi-panel-en-pro.tsx): a tap waits for the assistant, it is not lost. */
function askAssistant(){
 const until=Date.now()+8000,ask=()=>{if(window.dispatchEvent(new Event(PRO_ASSISTANT_OPEN_EVENT,{cancelable:true}))&&Date.now()<until)window.setTimeout(ask,150);};
 ask();
}

/** Pro Inicio: one row per group, with a one-line hint of what is inside; in «Modo sencillo», the sections of the daily flow and «Más». */
export function ProGroupRows({groups}:{groups:ProMenuGroup[]}){
 const en=useLocale()==='en';
 return <nav aria-label={en?'Pro sections':'Secciones de Pro'} data-pro-groups className="grid grid-cols-1 gap-2.5 lg:grid-cols-2">
  {/* The assistant is the main help of the business (owner 2026-12-14): first row, same pattern as the others. */}
  <div className="lg:col-span-2"><Row icon={AssistantMark as ProMenuItem['icon']} label={en?'Ask the assistant':'Pregúntele al asistente'} hint={en?'Create a quote, an appointment, a customer or a task, find things, or have a screen explained.':'Cree una cotización, una cita, un cliente o una tarea, encuentre lo que busca o pídale que le explique una pantalla.'} onClick={askAssistant} data={{'data-pro-hub-assistant':'1'}} morph={false}/></div>
  {groups.map(group=>group.directo?group.items.map(item=><EntryRow key={item.key} item={item}/>):<Row key={group.key} icon={group.icon} label={group.label} hint={group.hint} onClick={()=>openProGroup(group.key)} data={{'data-pro-hub-group':group.key}}/>)}
 </nav>;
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
