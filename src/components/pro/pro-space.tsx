'use client';

import {useEffect,useRef,type CSSProperties,type ReactNode} from 'react';
import {ProAppSupport} from './pro-app-support';
import dynamic from 'next/dynamic';
import {reconnectingImport} from '@/lib/reconnecting-import';
import {ProWorkspaceLazy} from './pro-workspace-lazy';
import {useLocale} from 'next-intl';
import {useAuth} from '@/hooks/use-auth';
import {ContrataCRLogo,ContrataCRMark} from '@/components/landing/landing-navbar';
import {Button} from '@/components/ui/button';
import {usePathname} from 'next/navigation';
import {backPro,navigatePro,proJobRoute,pushProPath,setProNavigationAccount} from '@/lib/pro/navigation';
import {documentoRecienAbierto,iniciarSeccionArriba} from '@/lib/ir-al-inicio';
import {useProSearchParams} from './use-pro-search-params';
import {useProSectionNavigation} from './use-pro-section-navigation';
import {useLocalProAccess} from './use-local-pro-access';
import {ProManagementShell} from './management-shell';
import {ProTools,ProDay} from './simple-workspace';
import {LeadFollowupSummary} from './lead-followup-summary';
import {ProHomeCreate} from './pro-home';
import {proCompanyViewTitle,proMenuHomeLabel} from '@/lib/pro/pro-menu';
import {useIsProPhone} from './use-is-pro-phone';
import {useNativeApp} from '@/hooks/use-native-app';
import {ProStackTables} from './pro-stack-tables';
import {ArrowLeft} from 'lucide-react';
import './pro-mobile.css';

function SectionLoading(){
 return <PanelListSkeleton compacto rows={3} />;
}
// Stable, module-level boundaries: visiting a section loads its code, without
// changing the existing editor lifecycle or its navigation/draft guards.
// One shared loader for ProWorkspace (pro-workspace-lazy.tsx): a single chunk in the Worker.
const ProWorkspace=ProWorkspaceLazy;
const SalesWorkspace=dynamic(()=>reconnectingImport(()=>import('./sales-workspace')).then(module=>module.SalesWorkspace),{loading:SectionLoading});
const CompanyFiles=dynamic(()=>reconnectingImport(()=>import('./company-files')).then(module=>module.CompanyFiles),{loading:SectionLoading});
const TimeReportView=dynamic(()=>reconnectingImport(()=>import('./time-report')).then(module=>module.TimeReportView),{loading:SectionLoading});
const NotificationCenter=dynamic(()=>reconnectingImport(()=>import('./notification-center')).then(module=>module.NotificationCenter),{loading:SectionLoading});
const TaskCenter=dynamic(()=>reconnectingImport(()=>import('./task-center')).then(module=>module.TaskCenter),{loading:SectionLoading});
const ProjectsWorkspace=dynamic(()=>reconnectingImport(()=>import('./projects-workspace')).then(module=>module.ProjectsWorkspace),{loading:SectionLoading});
const LeadsWorkspace=dynamic(()=>reconnectingImport(()=>import('./leads-workspace')).then(module=>module.LeadsWorkspace),{loading:SectionLoading});
const StatisticsPanel=dynamic(()=>reconnectingImport(()=>import('@/components/dashboard/statistics/statistics-panel')).then(module=>module.StatisticsPanel),{loading:SectionLoading});
const CompanyHub=dynamic(()=>reconnectingImport(()=>import('./company-hub')).then(module=>module.CompanyHub),{loading:SectionLoading});
const ProReports=dynamic(()=>reconnectingImport(()=>import('./pro-reports')).then(module=>module.ProReports),{loading:SectionLoading});
const LeadOriginMetrics=dynamic(()=>reconnectingImport(()=>import('./lead-origin-metrics')).then(module=>module.LeadOriginMetrics),{loading:SectionLoading});
// Gaps round (2026-11-17): «Equipo» and «Ediciones» are sections of the Pro space (same header and side menu).
const ProTeamSection=dynamic(()=>reconnectingImport(()=>import('./pro-team-section')).then(module=>module.ProTeamSection),{loading:SectionLoading});
const EditionSettings=dynamic(()=>reconnectingImport(()=>import('./edition-settings')).then(module=>module.EditionSettings),{loading:SectionLoading});

import {ProWorkspaceBanner} from './company-team';
import {RunningTimerIndicator} from './work-timer';
import {NotificationBell} from './notification-center';
import {ProQuickMenus} from './pro-quick-menus';
import {ProBlockedNavigationNotice} from './pro-blocked-navigation-notice';
import {ProMenuButton,ProTabBar} from './pro-tab-bar';
import {PanelListSkeleton} from '@/components/ui/content-loading';
import {ProSkeleton} from '@/components/ui/section-skeletons';
/** Titles of the Pro space sections (also the mobile section picker). */
export function proSectionLabels(en:boolean):Record<string,string>{return en?{pro_tools:'Overview',pro_company:'Business',pro_projects:'Projects',pro_files:'Files',pro_tasks:'Tasks',pro_hours:'Timesheets',pro_notifications:'Notifications',pro_leads:'Leads',pro_agenda:'Appointments',pro_clients:'Customers',quotes:'Quotes',pro_inventory:'Products and services',pro_expenses:'Expenses',pro_payments:'Payments',statistics:'Statistics',pro_billing:'Invoice drafts',pro_team:'Team',pro_editions:'Pro edition'}:{pro_tools:'Inicio',pro_company:'Negocio',pro_projects:'Proyectos',pro_files:'Archivos',pro_tasks:'Tareas',pro_hours:'Horas',pro_notifications:'Avisos',pro_leads:'Solicitudes',pro_agenda:'Citas',pro_clients:'Clientes',quotes:'Cotizaciones',pro_inventory:'Productos y servicios',pro_expenses:'Gastos',pro_payments:'Pagos',statistics:'Estadísticas',pro_billing:'Facturación',pro_team:'Equipo',pro_editions:'Edición de Pro'};}
export type ProSpaceProfile={actorId:string;name:string;slug:string|null;professional:boolean;callsEnabled:boolean;memberId?:string|null};
export function ProSpace({profile}:{profile:ProSpaceProfile}){
 const locale=useLocale(),en=locale==='en',{user,loading}=useAuth(),access=useLocalProAccess(user?.id),params=useProSearchParams(),sameAccount=!!user&&(user.id===profile.actorId||!!profile.memberId&&user.id===profile.memberId);
 // A company view is titled by its own menu entry («Proveedores», «Sitio web»…), never «Empresa».
 const companyTitle=proCompanyViewTitle(en,params.get('empresa')||'contactos'),baseLabels=proSectionLabels(en),labels=companyTitle?{...baseLabels,pro_company:companyTitle}:baseLabels;
 const requested=params.get('tab')||'pro_tools',tab=Object.hasOwn(baseLabels,requested)?requested:'pro_tools';

 // Round 9: on the job's own route the job page brings its own title and back arrow.
 const jobRoute=!!proJobRoute(usePathname()??'');
 useEffect(()=>{setProNavigationAccount(user?.id??null);return()=>setProNavigationAccount(null);},[user?.id]);
 const navigating=useProSectionNavigation(user?.id);
 // The section a fresh document opens on already starts at the top (see documentoRecienAbierto).
 const firstSection=useRef(true);
 useEffect(()=>{const first=firstSection.current;firstSection.current=false;if(first&&documentoRecienAbierto())return;iniciarSeccionArriba();},[tab]);

 // It always takes over from the route skeleton (loading.tsx), so it shows at once: one skeleton, not skeleton, blank, skeleton.
 if(loading||sameAccount&&!access.ready&&!access.error)return <main aria-busy="true"><ProSkeleton inmediato/></main>;
 if(!sameAccount||!access.enabled)return <main className="space-y-4 p-6"><p role="alert">{access.error?(en?'Could not verify Pro access.':'No se pudo comprobar el acceso a Pro.'):(en?'Pro access is unavailable for this session.':'Pro no está disponible para esta sesión.')}</p>{access.error&&<Button onClick={access.retry}>{en?'Retry':'Reintentar'}</Button>}<Button variant="secondary" onClick={()=>window.location.assign((en?'/en':'')+'/dashboard/profesional')}>{en?'Back to My panel':'Volver a Inicio'}</Button></main>;
 return <ProFrame tab={tab} labels={labels} subtitle={profile.name} navigating={navigating} jobRoute={jobRoute}>
    {(tab==='pro_leads'||tab==='pro_clients')&&<div role="tablist" aria-label={en?'Leads and customers':'Solicitudes y clientes'} data-pro-sales-switch className="mb-2 grid grid-cols-2 gap-1 rounded-2xl bg-[#e9eff5] p-1 sm:hidden">{(['pro_leads','pro_clients'] as const).map(key=><button key={key} type="button" role="tab" aria-selected={tab===key} onClick={()=>{if(tab!==key)navigatePro(key);}} className={'min-h-11 min-w-0 rounded-xl px-2 text-sm font-semibold '+(tab===key?'bg-white text-[#008bb5] shadow-sm':'text-[#52627a]')}>{labels[key]}</button>)}</div>}
    {/* Inicio (owner 2026-12-11, «como Mi panel»): «Crear», today's work when there is any, then the grouped list of every
        section (phones; desktop has it as the side menu) and the follow-ups. */}
    {tab==='pro_tools'&&<div data-pro-home className="space-y-6"><ProHomeCreate/><ProDay/><ProTools taskCenter/><LeadFollowupSummary/></div>}
    {(['pro_agenda','pro_clients','pro_inventory','pro_expenses'].includes(tab))&&<ProWorkspace key={user.id+':'+tab} server embedded section={tab==='pro_agenda'?'Agenda':tab==='pro_clients'?'Clientes':tab==='pro_inventory'?'Inventario':'Gastos'}/>}
    {['quotes','pro_payments','pro_billing'].includes(tab)&&<SalesWorkspace proName={profile.name} proSlug={profile.slug} puedeCrear={profile.professional} privateEstimates disabled={navigating}/>}
    {tab==='pro_projects'&&<ProjectsWorkspace key={user.id} disabled={navigating}/>}{tab==='pro_tasks'&&<TaskCenter key={user.id}/>}{tab==='pro_hours'&&<TimeReportView key={user.id}/>}{tab==='pro_notifications'&&<NotificationCenter key={user.id}/>}{tab==='pro_leads'&&<LeadsWorkspace key={user.id} headerActionsId="pro-lead-actions" disabled={navigating} profileSlug={profile.slug}/>}
    {tab==='pro_company'&&<CompanyHub key={user.id} profileSlug={profile.slug} disabled={navigating}/>}
    {tab==='pro_files'&&<CompanyFiles key={user.id} headerActionsId="pro-company-file-actions" disabled={navigating}/>}
    {tab==='statistics'&&<div className="space-y-6"><ProReports/><LeadOriginMetrics/><StatisticsPanel professional={profile.professional} callsEnabled={profile.callsEnabled}/></div>}
    {tab==='pro_team'&&<ProTeamSection key={user.id} accountId={user.id}/>}
    {tab==='pro_editions'&&<EditionSettings key={user.id}/>}
 </ProFrame>;
}

/** The Pro space chrome (header, section title, phone «Menú» and side menu). Shared by the Pro
 * document and the team page (/dashboard/pro/equipo) so «Equipo» never looks like another site. */
export function ProFrame({tab,labels,subtitle,navigating,jobRoute=false,children}:{tab:string;labels:Record<string,string>;subtitle?:string;navigating:boolean;jobRoute?:boolean;children:ReactNode}){
 const en=useLocale()==='en',base=(en?'/en':'')+'/dashboard/pro';
 const exit=()=>pushProPath((en?'/en':'')+'/dashboard/profesional?tab=home');
 const phone=useIsProPhone(),native=useNativeApp(),home=tab==='pro_tools';
 const slot=tab==='pro_files'?'pro-company-file-actions':tab==='pro_leads'?'pro-lead-actions':tab==='quotes'?'pro-estimate-actions':null;
 // Inicio is «ContrataCR Pro» (the business name above it); a section is titled by its menu entry.
 const heading=home?'ContrataCR Pro':labels[tab];
 const title=<><h1 className="min-w-0 break-words text-lg font-bold leading-tight lg:text-2xl">{heading}</h1>{slot&&<div id={slot} className="h-11 w-11 shrink-0"/>}</>;
 // One way back (owner 2026-12-11): Inicio → «← ContrataCR» (Mi panel), a section → Inicio de Pro.
 const back=<Button data-pro-space-back variant="secondary" disabled={navigating} onClick={home?exit:()=>backPro(base)} aria-label={home?(en?'Back to ContrataCR':'Volver a ContrataCR'):phone?(en?'Back':'Volver'):undefined}
  className={phone?(home?'min-h-11 shrink-0 gap-1 border-0 bg-transparent px-1 text-[13px] text-[#007aa0] shadow-none':'h-11 w-11 shrink-0 border-0 bg-transparent p-0 shadow-none'):'min-h-9 gap-1.5 border-0 bg-transparent px-0 text-sm font-semibold text-[#007aa0] shadow-none hover:bg-transparent hover:underline'}>
  <ArrowLeft aria-hidden className={phone&&!home?'h-6 w-6':'h-5 w-5'}/>{phone&&!home?<span className="sr-only">{en?'Back':'Volver'}</span>:<span>{home?'ContrataCR':proMenuHomeLabel(en)}</span>}
 </Button>;
 return <div data-independent-pro className="flex min-h-screen flex-col bg-[#f7f9fc] text-[#162543]">
  {/* Phones and tablets: ONE header row, like the rest of the app: back, title, search, the bell and, inside a section,
      «Menú» (every Pro section, the same list as Inicio). A running timer takes its own row. */}
  {/* A project page brings its own header (back and name), so on phones Pro does not stack a second one on it. */}
  {phone&&jobRoute?<div style={{paddingTop:"var(--ccr-safe-top, env(safe-area-inset-top))"}} className="bg-white"><div className="px-4 py-1 empty:hidden"><RunningTimerIndicator/></div><ProBlockedNavigationNotice/></div>:phone?<header data-pro-phone-header style={{paddingTop:"var(--ccr-safe-top, env(safe-area-inset-top))"}} className="border-b border-[#e5e7eb] bg-white px-2">
   <div className="flex min-h-14 items-center gap-1 py-1">
    {back}<div data-pro-title-bar className="min-w-0 flex-1">{home&&subtitle&&<p className="break-words text-xs leading-4 text-[#52627a]">{subtitle}</p>}<div className="flex items-center gap-1">{title}<div data-pro-section-actions-slot className="flex shrink-0 items-center"/></div></div>
    <div className="flex shrink-0 items-center">{/* Inside a section (mobile web) «Buscar» is in «Menú», so a long title keeps its width at 360 px. */}{(home||native)&&<ProQuickMenus only={['search']}/>}<NotificationBell/>{!home&&!native&&<ProMenuButton tab={tab} navigating={navigating}/>}<ProBlockedNavigationNotice/></div>
   </div>
   <div className="pb-2 empty:hidden"><RunningTimerIndicator/></div>
  </header>:<header style={{paddingTop:"var(--ccr-safe-top, env(safe-area-inset-top))"}} className="border-b border-[#e5e7eb] bg-white"><div className="mx-auto flex max-w-[90rem] flex-wrap items-center justify-between gap-x-3 gap-y-2 px-4 py-3 sm:px-6 sm:py-4">
   <div className="flex shrink-0 items-center gap-2 sm:gap-3">{/* The logo goes back to ContrataCR (owner 2026-12-10, «opción de volver a ContrataCR»): a full page load, since the Pro space runs in its own Worker. */}<a href={en?'/en':'/'} aria-label={en?'Go to ContrataCR':'Ir a ContrataCR'} data-pro-home-link className="inline-flex items-center rounded-lg focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#009FD9]"><ContrataCRMark className="sm:hidden"/><span className="hidden sm:inline-flex"><ContrataCRLogo/></span></a><span className="rounded-lg bg-[#eaf7fb] px-2 py-1 text-sm font-bold text-[#008bb5]">Pro</span></div>
   <div className="order-last w-full empty:hidden lg:order-none lg:ml-auto lg:w-auto"><RunningTimerIndicator/></div>
   <div className="flex items-center gap-1 sm:gap-2"><ProQuickMenus/><NotificationBell/><ProBlockedNavigationNotice/></div>
  </div></header>}
  {/* Gaps round: one content width at 1440 px for the hub, its sections and the job page (was 80rem vs 90rem). */}
  {/* Mobile web has no bar of its own (Safari's bar sits at the bottom): Inicio is the list and «Menú» opens it. The app keeps its floating bar. */}
  <main style={jobRoute||!native?undefined:{'--ccr-pro-tab-bar':'calc(4.5rem + env(safe-area-inset-bottom, 0px))'} as CSSProperties} className={'mx-auto w-full max-w-[90rem] flex-1 space-y-5 px-4 py-5 sm:px-6'+(jobRoute?' max-lg:pt-0':native?' max-lg:pb-[calc(var(--ccr-pro-tab-bar)+1.25rem)] max-lg:pt-4':' max-lg:pt-4')}>
   <ProWorkspaceBanner/>
   <ProAppSupport/>
   <ProStackTables/>
   {navigating&&<p data-pro-transition role="status" aria-live="polite" style={{top:'calc(var(--ccr-safe-top, 0px) + 1rem)'}} className="fixed left-1/2 z-[110] -translate-x-1/2 rounded-xl border border-[#d7e1ea] bg-white px-4 py-3 text-sm font-semibold shadow-sm">{en?'Opening section…':'Abriendo sección…'}</p>}
   <div data-pro-section-content inert={navigating} aria-busy={navigating}>
   <ProManagementShell enabled={!jobRoute} taskCenter activeTab={tab}>
    {/* Desktop: «← ContrataCR» / «← Inicio de Pro» above the title, in the column next to the side menu. */}
    {!jobRoute&&!phone&&<div data-pro-title-bar className="mb-5 space-y-1">{back}{home&&subtitle&&<p className="text-sm text-[#52627a]">{subtitle}</p>}<div className="flex items-center gap-3">{title}</div></div>}
    {children}
   </ProManagementShell>
   </div>
  </main>
  {!jobRoute&&native&&<ProTabBar tab={tab} navigating={navigating}/>}
 </div>;
}
