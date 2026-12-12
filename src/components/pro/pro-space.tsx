'use client';

import {useEffect,useRef,useState,type CSSProperties,type ReactNode} from 'react';
import {ProAppSupport} from './pro-app-support';
import dynamic from 'next/dynamic';
import {reconnectingImport} from '@/lib/reconnecting-import';
import {ProWorkspaceLazy} from './pro-workspace-lazy';
import {useLocale} from 'next-intl';
import {useAuth} from '@/hooks/use-auth';
import {ContrataCRLogo,ContrataCRMark} from '@/components/landing/landing-navbar';
import {Button} from '@/components/ui/button';
import {usePathname} from 'next/navigation';
import {currentProPath,proDashboardPath,proJobRoute,proUp,pushProPath,setProNavigationAccount} from '@/lib/pro/navigation';
import {documentoRecienAbierto,iniciarSeccionArriba} from '@/lib/ir-al-inicio';
import {useProSearchParams} from './use-pro-search-params';
import {useProSectionNavigation} from './use-pro-section-navigation';
import {useLocalProAccess} from './use-local-pro-access';
import {ProTools} from './simple-workspace';
import {companyViews} from '@/lib/pro/company-views';
import {proCompanyViewTitle,proMenuGroups,proMenuLocate} from '@/lib/pro/pro-menu';
import {useIsProPhone} from './use-is-pro-phone';
import {useNativeApp} from '@/hooks/use-native-app';
import {ProStackTables} from './pro-stack-tables';
import {ArrowLeft,ExternalLink,Plus} from 'lucide-react';
import {cn} from '@/lib/utils';
import {Modal} from '@/components/ui/modal';
import {Avatar,AvatarFallback} from '@/components/ui/avatar';
import {profileIdentityAvatarClass} from '@/components/professionals/profile-identity-name';
import {CABECERA_BOTON,CABECERA_GLIFO,CABECERA_TITULO} from '@/components/layout/cabecera';
import {ProCreate} from './pro-create';
import {ProSideNav} from './pro-panel-nav';
import {useProPlaceHub} from '@/lib/pro/place-hub-client';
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
import {ProTabBar} from './pro-tab-bar';
import {PanelListSkeleton} from '@/components/ui/content-loading';
import {ProSkeleton} from '@/components/ui/section-skeletons';
/** Titles of the Pro space sections (also the mobile section picker). */
export function proSectionLabels(en:boolean):Record<string,string>{return en?{pro_tools:'Overview',pro_company:'Business',pro_projects:'Projects',pro_files:'Files',pro_tasks:'Tasks',pro_hours:'Timesheets',pro_notifications:'Notifications',pro_leads:'Leads',pro_agenda:'Appointments',pro_clients:'Customers',quotes:'Quotes',pro_inventory:'Products and services',pro_expenses:'Expenses',pro_payments:'Payments',statistics:'Statistics',pro_billing:'Invoice drafts',pro_team:'Team',pro_editions:'Pro edition'}:{pro_tools:'Inicio',pro_company:'Negocio',pro_projects:'Proyectos',pro_files:'Archivos',pro_tasks:'Tareas',pro_hours:'Horas',pro_notifications:'Avisos',pro_leads:'Solicitudes',pro_agenda:'Citas',pro_clients:'Clientes',quotes:'Cotizaciones',pro_inventory:'Productos y servicios',pro_expenses:'Gastos',pro_payments:'Pagos',statistics:'Estadísticas',pro_billing:'Facturación',pro_team:'Equipo',pro_editions:'Edición de Pro'};}
export type ProSpaceProfile={actorId:string;name:string;slug:string|null;professional:boolean;callsEnabled:boolean;memberId?:string|null};
export function ProSpace({profile}:{profile:ProSpaceProfile}){
 const locale=useLocale(),en=locale==='en',{user,loading}=useAuth(),access=useLocalProAccess(user?.id),params=useProSearchParams(),sameAccount=!!user&&(user.id===profile.actorId||!!profile.memberId&&user.id===profile.memberId);
 // A company view is titled by its own menu entry («Proveedores», «Sitio web»…), never «Empresa».
 // An unknown view falls back to Clientes (contactos), so it keeps that title, not the section's «Negocio».
 const companyTitle=proCompanyViewTitle(en,(companyViews as readonly string[]).includes(params.get('empresa')??'')?params.get('empresa'):'contactos'),baseLabels=proSectionLabels(en),labels=companyTitle?{...baseLabels,pro_company:companyTitle}:baseLabels;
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
 return <ProFrame tab={tab} labels={labels} subtitle={profile.name} slug={profile.slug} navigating={navigating} jobRoute={jobRoute}>
    {/* The «Solicitudes | Clientes» switch is gone (owner 2026-12-11): both are rows of «Clientes y ventas», as in Mi panel. */}
    {/* Inicio and the group screens (?grupo=): the rows of lib/pro/pro-menu, as Mi panel's home list. */}
    {tab==='pro_tools'&&<div data-pro-home={params.get('grupo')?undefined:''}><ProTools taskCenter/></div>}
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

/** The Pro space chrome, built as «Mi panel» (owner 2026-12-11): on phones one header «← title» (Inicio «← ContrataCR»), the
 * identity card on Inicio, the rows; on desktop the identity card, Mi panel's side menu (groups that unfold to their
 * sections) and the section in a card with its title. Shared by the Pro document and the team page (/dashboard/pro/equipo). */
export function ProFrame({tab,labels,subtitle,slug=null,navigating,jobRoute=false,children}:{tab:string;labels:Record<string,string>;subtitle?:string;slug?:string|null;navigating:boolean;jobRoute?:boolean;children:ReactNode}){
 const en=useLocale()==='en',params=useProSearchParams(),placeHub=useProPlaceHub(true);
 const exit=()=>pushProPath((en?'/en':'')+'/dashboard/profesional?tab=home');
 const phone=useIsProPhone(),native=useNativeApp();
 const groupKey=tab==='pro_tools'&&!params.get('prepararVisita')?params.get('grupo'):null;
 const group=groupKey?proMenuGroups(en,placeHub).find(entry=>entry.key===groupKey)??null:null;
 const home=tab==='pro_tools'&&!group;
 const located=home||group?null:proMenuLocate(en,placeHub,tab,params);
 const heading=home?(phone?'ContrataCR Pro':(en?'Pro home':'Inicio de Pro')):group?group.label:located?.item.label??labels[tab];
 const up=()=>{if(home)exit();else if(group)proUp(null);else proUp(located?.group.key??null);};
 const slot=tab==='pro_files'?'pro-company-file-actions':tab==='pro_leads'?'pro-lead-actions':tab==='quotes'?'pro-estimate-actions':null;
 const actions=<div className="flex shrink-0 items-center justify-end">{slot&&<div id={slot} className="h-11 w-11 shrink-0"/>}<div data-pro-section-actions-slot className="flex shrink-0 items-center"/></div>;
 const backLabel=home?(en?'Back to ContrataCR':'Volver a ContrataCR'):(en?'Back':'Volver');
 const timer=<div className="empty:hidden"><RunningTimerIndicator/></div>;
 if(jobRoute)return <div data-independent-pro className="flex min-h-screen flex-col bg-white text-[#162543]">
  {phone?<div style={{paddingTop:"var(--ccr-safe-top, env(safe-area-inset-top))"}} className="bg-white"><div className="px-4 py-1 empty:hidden"><RunningTimerIndicator/></div><ProBlockedNavigationNotice/></div>:<ProDesktopHeader/>}
  <main className="mx-auto w-full max-w-7xl flex-1 space-y-5 px-4 py-5 sm:px-6 max-lg:pt-0 lg:px-8"><ProWorkspaceBanner/><ProAppSupport/><ProStackTables/><div data-pro-section-content inert={navigating} aria-busy={navigating}>{children}</div></main>
 </div>;
 return <div data-independent-pro className="flex min-h-screen flex-col bg-white text-[#162543]">
  {/* Phones: Mi panel's section header — «←», the title centred, the section's own actions on the right. */}
  {phone?<header data-pro-phone-header style={{paddingTop:"var(--ccr-safe-top, env(safe-area-inset-top))"}} className="sticky top-0 z-20 border-b border-[#e5e7eb] bg-white">
   <div style={{gridTemplateColumns:'56px minmax(0, 1fr) minmax(56px, auto)'}} className="grid min-h-16 items-center px-4 py-2">
    <button type="button" data-pro-space-back aria-label={backLabel} disabled={navigating} onClick={up} className={cn(CABECERA_BOTON,'justify-self-start disabled:opacity-60')}><ArrowLeft aria-hidden className={CABECERA_GLIFO}/></button>
    <div data-pro-title-bar className="min-w-0 px-2 text-center"><h1 className={CABECERA_TITULO}>{heading}</h1></div>
    <div className="flex items-center justify-end">{home?<><NotificationBell/><ProBlockedNavigationNotice/></>:<>{actions}<ProBlockedNavigationNotice/></>}</div>
   </div>
   <div className="px-4 empty:hidden [&>div:not(:empty)]:pb-2">{timer}</div>
  </header>:<ProDesktopHeader/>}
  <main style={native&&phone?{'--ccr-pro-tab-bar':'calc(4.5rem + env(safe-area-inset-bottom, 0px))'} as CSSProperties:undefined} className={cn('mx-auto w-full max-w-7xl flex-1 px-4 pb-6 pt-6 sm:px-6 lg:px-8 lg:pb-8 lg:pt-8',phone&&!home&&'px-0 pt-0 sm:px-0',native&&phone&&'pb-[calc(var(--ccr-pro-tab-bar)+1.5rem)]')}>
   <div className={cn('space-y-4 empty:hidden',phone&&!home&&'px-4 pt-4')}><ProWorkspaceBanner/><ProAppSupport/><ProStackTables/></div>
   {navigating&&<p data-pro-transition role="status" aria-live="polite" style={{top:'calc(var(--ccr-safe-top, 0px) + 1rem)'}} className="fixed left-1/2 z-[110] -translate-x-1/2 rounded-xl border border-[#d7e1ea] bg-white px-4 py-3 text-sm font-semibold shadow-sm">{en?'Opening section…':'Abriendo sección…'}</p>}
   {/* Mi panel's identity card: on phones only on Inicio, on desktop above every screen. */}
   {(!phone||home)&&<ProIdentityCard name={subtitle??''} slug={slug}/>}
   <div className="flex flex-col gap-5 lg:flex-row lg:items-stretch">
    {!phone&&<aside className="hidden lg:block lg:w-[260px] lg:shrink-0"><div className="sticky top-6 max-h-[calc(100vh-3rem)] overflow-y-auto overflow-x-hidden rounded-[22px] border border-[#e5e7eb] bg-white shadow-[0_12px_34px_-28px_rgba(15,23,42,0.55)]"><ProSideNav activeTab={tab}/></div></aside>}
    <div data-pro-section-content inert={navigating} aria-busy={navigating} className={cn('min-w-0 flex-1',!phone&&'lg:overflow-hidden lg:rounded-[22px] lg:border lg:border-[#e5e7eb] lg:bg-white lg:shadow-[0_12px_34px_-28px_rgba(15,23,42,0.55)]')}>
     {!phone&&<div data-pro-title-bar className="flex items-center gap-3 border-b border-[#eef2f6] bg-white px-6 py-4"><h1 className={cn(CABECERA_TITULO,'min-w-0 flex-1')}>{heading}</h1>{actions}</div>}
     <div className={cn(phone?(home?'':'px-4 pb-6 pt-4'):'px-6 pb-6 pt-5')}>{children}</div>
    </div>
   </div>
  </main>
  {native&&phone&&<ProTabBar tab={tab} navigating={navigating}/>}
 </div>;
}

/** Desktop header of the Pro space: the logo back to ContrataCR, search, messages and the bell. */
function ProDesktopHeader(){
 const en=useLocale()==='en';
 return <header style={{paddingTop:"var(--ccr-safe-top, env(safe-area-inset-top))"}} className="border-b border-[#e5e7eb] bg-white"><div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-x-3 gap-y-2 px-4 py-3 sm:px-6 lg:px-8">
  <div className="flex shrink-0 items-center gap-2 sm:gap-3"><a href={en?'/en':'/'} aria-label={en?'Go to ContrataCR':'Ir a ContrataCR'} data-pro-home-link className="inline-flex items-center rounded-lg focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#009FD9]"><ContrataCRMark className="sm:hidden"/><span className="hidden sm:inline-flex"><ContrataCRLogo/></span></a><span className="rounded-lg bg-[#eaf7fb] px-2 py-1 text-sm font-bold text-[#008bb5]">Pro</span></div>
  <div className="order-last w-full empty:hidden lg:order-none lg:ml-auto lg:w-auto"><RunningTimerIndicator/></div>
  <div className="flex items-center gap-1 sm:gap-2"><ProQuickMenus/><NotificationBell/><ProBlockedNavigationNotice/></div>
 </div></header>;
}

/** «Mi panel»'s identity card for the business: initials, name, «Crear» and, with a public profile, «Ver perfil». */
function ProIdentityCard({name,slug}:{name:string;slug:string|null}){
 const en=useLocale()==='en',[creating,setCreating]=useState(false),initials=name.split(/\s+/).filter(Boolean).slice(0,2).map(word=>word[0]!.toLocaleUpperCase()).join('')||'P';
 const profile=slug?(en?'/en':'')+'/profesionales/'+slug:null;
 const back=(en?'/en':'')+'/dashboard/profesional?tab=home';
 return <div data-pro-identity-card className="mb-6 w-full rounded-2xl border border-[#e5e7eb] bg-white px-4 py-5 shadow-sm sm:px-6">
  <div className="flex min-w-0 items-center gap-3">
   <Avatar className={profileIdentityAvatarClass}><AvatarFallback className="text-lg font-bold">{initials}</AvatarFallback></Avatar>
   <div className="min-w-0 flex-1"><p className="text-[13px] font-semibold text-[#526277]">ContrataCR Pro</p><p data-pro-identity-name className="min-w-0 break-words pr-1 text-[17px] font-bold leading-[1.15] text-[#162543] sm:text-2xl sm:leading-tight">{name}</p></div>
   <div className="ml-auto hidden shrink-0 items-center gap-5 pl-4 sm:flex">
    {profile&&<a href={profile} className={IDENTITY_LINK}><ExternalLink aria-hidden className={IDENTITY_ICON}/>{en?'View profile':'Ver perfil'}</a>}
    <a href={back} data-volver-directo onClick={event=>{if(!proDashboardPath(currentProPath()))return;/* /dashboard/pro/equipo: an ordinary link */event.preventDefault();pushProPath(back);}} className={IDENTITY_LINK}><ArrowLeft aria-hidden className={IDENTITY_ICON}/>{en?'Back to ContrataCR':'Volver a ContrataCR'}</a>
    <button type="button" data-pro-create-open onClick={()=>setCreating(true)} className="inline-flex h-11 items-center gap-1.5 rounded-full bg-[#009FD9] px-5 text-[14px] font-bold text-white hover:bg-[#008fc3]"><Plus aria-hidden className="h-4 w-4"/>{en?'Create':'Crear'}</button>
   </div>
  </div>
  <div className={cn('mt-4 grid w-full gap-2 sm:hidden',profile?'grid-cols-2':'grid-cols-1')}>
   <button type="button" data-pro-create-open onClick={()=>setCreating(true)} className="inline-flex h-11 w-full items-center justify-center gap-1.5 rounded-full bg-[#009FD9] text-[13px] font-bold text-white active:bg-[#008fc3]"><Plus aria-hidden className="h-4 w-4"/>{en?'Create':'Crear'}</button>
   {profile&&<a href={profile} className="inline-flex h-11 w-full items-center justify-center rounded-full border border-[#d7e1ea] bg-white text-[13px] font-bold text-[#162543] transition active:bg-[#f6f9fb]">{en?'View profile':'Ver perfil'}</a>}
  </div>
  {creating&&<Modal manageFocus open title={en?'Create':'Crear'} closeLabel={en?'Close':'Cerrar'} onClose={()=>setCreating(false)}><ProCreate all onPick={()=>setCreating(false)}/></Modal>}
 </div>;
}
const IDENTITY_LINK='group/enlace inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap text-[13px] font-semibold leading-none text-[#526277] transition hover:text-[#009FD9] focus-visible:outline-none focus-visible:underline';
const IDENTITY_ICON='h-3 w-3 shrink-0 stroke-[1.9] text-[#9aa7b6] transition-colors group-hover/enlace:text-[#009FD9]';
