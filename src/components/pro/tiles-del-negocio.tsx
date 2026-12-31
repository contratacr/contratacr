"use client";
import type {MouseEvent} from 'react';
import {CalendarDays,FileText,Inbox,ReceiptText,UsersRound,Wrench} from 'lucide-react';
import {useLocale} from 'next-intl';
import {prefijoDeIdioma} from '@/lib/prefijo-de-idioma';
import {navigatePro,panelProTab} from '@/lib/pro/navigation';
import {deUnaVez} from '@/lib/pro/cambio-de-una-vez';
import {proMenuItemModule} from '@/lib/pro/pro-menu';

export type SeccionDelInicio='leads'|'quotes'|'agenda'|'projects'|'customers'|'billing';
/** What is pending in each section. A section without its number yet (or with nothing) shows no badge. */
export type Pendientes=Partial<Record<SeccionDelInicio,number>>;

const SECCIONES=[
 {key:'leads',tab:'pro_leads',icon:Inbox,es:'Solicitudes',en:'Leads'},
 {key:'quotes',tab:'quotes',icon:FileText,es:'Cotizaciones',en:'Quotes'},
 {key:'agenda',tab:'pro_agenda',icon:CalendarDays,es:'Citas',en:'Appointments'},
 {key:'projects',tab:'pro_projects',icon:Wrench,es:'Proyectos',en:'Projects'},
 {key:'customers',tab:'pro_clients',icon:UsersRound,es:'Clientes',en:'Customers'},
 {key:'billing',tab:'pro_billing',icon:ReceiptText,es:'Cobros',en:'Invoices'},
] as const;

/**
 * The main sections at the top of the home of «Mi negocio» (owner 2026-12-30), painted with the page: the numbers come in over them
 * without moving anything. A member whose role does not see a section does not see its tile (`data-pro-view`, globals.css).
 */
export function TilesDelNegocio({sencillo,pendientes}:{sencillo:boolean;pendientes?:Pendientes}){
 const locale=useLocale(),en=locale==='en';
 const abrir=(tab:string)=>(evento:MouseEvent)=>{if(evento.button!==0||evento.metaKey||evento.ctrlKey||evento.shiftKey||evento.altKey)return;evento.preventDefault();deUnaVez();navigatePro(tab);};
 return <nav data-pro-tiles aria-label={en?'Sections':'Secciones'} className="grid grid-cols-3 lg:grid-cols-6">
  {SECCIONES.map(({key,tab,icon:Icono,es,en:english})=>{
   const nombre=key==='projects'&&sencillo?(en?'Jobs':'Trabajos'):en?english:es,cuantos=pendientes?.[key]??0,numero=cuantos>99?'99+':String(cuantos);
   return <a key={key} data-pro-tile={key} data-pro-view={proMenuItemModule({key})} href={`${prefijoDeIdioma(locale)}/dashboard/pro?tab=${panelProTab(tab)}`} onClick={abrir(tab)} aria-label={cuantos?`${nombre}: ${numero} ${en?'pending':cuantos===1?'pendiente':'pendientes'}`:undefined} className="ccr-toque relative flex min-h-[88px] min-w-0 flex-col items-center justify-center gap-2 border-[#eceef1] bg-white px-1 py-3 text-center transition-colors hover:bg-[#f8fcfe] [&:nth-child(-n+3)]:border-b lg:[&:nth-child(-n+3)]:border-b-0 [&:not(:nth-child(3n))]:border-r lg:[&:nth-child(3)]:border-r">
    <Icono aria-hidden strokeWidth={1.75} className="h-7 w-7 shrink-0 text-[#162543]"/>
    <span className="max-w-full break-words text-[13px] font-bold leading-tight text-[#162543]">{nombre}</span>
    {cuantos>0&&<span aria-hidden data-pro-tile-badge className="absolute right-1.5 top-1.5 grid h-[22px] min-w-[22px] place-items-center rounded-full bg-[#e5484d] px-1 text-[12px] font-bold leading-none text-white tabular-nums">{numero}</span>}
   </a>;})}
 </nav>;
}
