'use client';
import {useState,useSyncExternalStore} from 'react';
import {useLocale} from 'next-intl';
import {ChevronRight,FileSpreadsheet,MessageSquareText,Plus,type LucideIcon} from 'lucide-react';
import {Button} from '@/components/ui/button';
import {TOOLS_ROW} from '@/lib/pro/tools-catalog';
import {rowIconTono} from '@/lib/visuals/row-icon';

/**
 * Leads area: a strip under the list that points to the three ways of bringing leads in (create, import a file, contact form).
 * The person can hide it; that choice is a per-viewer convenience kept in the browser.
 */
const storeKey='contratacr-pro-lead-onboarding-hidden-v1';
// Carga inmediata (2026-11-29, docs/qa/carga-inmediata-2026-11-29.md): `hidden` used to start true (nothing rendered) and a
// setTimeout(0) effect read the saved choice and then showed the strip, so the lead list jumped down after the first
// paint. The stored choice is now read during render through useSyncExternalStore. The server snapshot is «not
// hidden», the state of a first-time visitor (the most common case and the strip's purpose); only someone who
// already pressed «Ocultar» and lands on this strip during hydration sees it once before it goes away. When the strip
// mounts after hydration (the usual case: the lead list loads on the client), the real value is used from the start.
function subscribeHidden(change:()=>void){window.addEventListener('storage',change);return()=>window.removeEventListener('storage',change);}
function readHidden(){try{return localStorage.getItem(storeKey)==='1';}catch{return false;}}
const serverHidden=()=>false;
export function LeadOnboardingTiles({disabled,onCreate,onImport,onContactForm}:{disabled?:boolean;onCreate:()=>void;onImport:()=>void;onContactForm:()=>void}){
 const en=useLocale()==='en',stored=useSyncExternalStore(subscribeHidden,readHidden,serverHidden),[dismissed,setHidden]=useState(false),hidden=dismissed||stored;
 if(hidden)return null;
 const tiles:[string,LucideIcon,string,string,()=>void][]=[
  ['create',Plus,en?'Create lead':'Crear solicitud',en?'Add one by hand with its customer, source and forecast.':'Agregue una a mano con su cliente, origen y previsión.',onCreate],
  ['import',FileSpreadsheet,en?'Import from file':'Importar archivo',en?'Bring many at once from a CSV file and match its columns.':'Traiga muchas a la vez desde un archivo CSV y relacione sus columnas.',onImport],
  ['contact-form',MessageSquareText,en?'Contact form':'Formulario de contacto',en?'Publish a form and share its link; each submission becomes a lead.':'Publique un formulario y comparta su enlace; cada envío se vuelve una solicitud.',onContactForm],
 ];
 return <section data-lead-onboarding className="min-w-0 space-y-2">
  <div className="flex flex-wrap items-center justify-between gap-2"><h3 className="min-w-0 text-[17px] font-extrabold text-[#162543]">{en?'How leads reach you':'Cómo le llegan las solicitudes'}</h3>
   <Button type="button" variant="ghost" size="sm" data-lead-onboarding-hide onClick={()=>{setHidden(true);try{localStorage.setItem(storeKey,'1');}catch{/* browser storage unavailable */}}}>{en?'Hide':'Ocultar'}</Button></div>
  <ul className="grid min-w-0 gap-2">{tiles.map(([key,Icon,title,text,action])=><li key={key} className="min-w-0"><button type="button" data-lead-onboarding-tile={key} disabled={disabled} onClick={action} className={TOOLS_ROW+' disabled:opacity-60'}><span aria-hidden className={rowIconTono('hielo')}><Icon/></span><span className="min-w-0 flex-1 break-words">{title}<span className="mt-0.5 block text-[13px] font-normal leading-5 text-[#52627a]">{text}</span></span><ChevronRight aria-hidden className="h-4 w-4 shrink-0 text-[#b6c4d4]"/></button></li>)}</ul>
 </section>;
}
