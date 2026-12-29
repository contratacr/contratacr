'use client';

import {useContext,useEffect,useRef,type ReactNode} from 'react';
import {EnPanelDeNegocio} from './en-panel-de-negocio';
import {ProAppSupport} from './pro-app-support';
import dynamic from 'next/dynamic';
import {reconnectingImport} from '@/lib/reconnecting-import';
import {ProWorkspaceLazy} from './pro-workspace-lazy';
import {useLocale} from 'next-intl';
import {useAuth} from '@/hooks/use-auth';
import {Navbar} from '@/components/layout/navbar';
import {Button} from '@/components/ui/button';
import {usePathname} from 'next/navigation';
import {proJobRoute,setProNavigationAccount} from '@/lib/pro/navigation';
import {documentoRecienAbierto,iniciarSeccionArriba} from '@/lib/ir-al-inicio';
import {useProSearchParams} from './use-pro-search-params';
import {useProSectionNavigation} from './use-pro-section-navigation';
import {useLocalProAccess} from './use-local-pro-access';
import {ProTools} from './simple-workspace';
import {companyViews} from '@/lib/pro/company-views';
import {proCompanyViewTitle} from '@/lib/pro/pro-menu';
import {useIsProPhone} from './use-is-pro-phone';
import {ProStackTables} from './pro-stack-tables';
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
import {ProBlockedNavigationNotice} from './pro-blocked-navigation-notice';
import {PanelListSkeleton} from '@/components/ui/content-loading';
import {ProSkeleton} from '@/components/ui/section-skeletons';
/** Titles of the Pro space sections (also the mobile section picker). */
export function proSectionLabels(en:boolean):Record<string,string>{return en?{pro_tools:'Overview',pro_company:'Business',pro_projects:'Projects',pro_files:'Files',pro_tasks:'Tasks',pro_hours:'Timesheets',pro_notifications:'Notifications',pro_leads:'Leads',pro_agenda:'Appointments',pro_clients:'Customers',quotes:'Quotes',pro_inventory:'Products and services',pro_expenses:'Expenses',pro_payments:'Payments',statistics:'My profile statistics',pro_reports:'My business statistics',pro_billing:'Invoices',pro_team:'Team',pro_editions:'Simple mode and modules'}:{pro_tools:'Inicio',pro_company:'Negocio',pro_projects:'Proyectos',pro_files:'Archivos',pro_tasks:'Tareas',pro_hours:'Horas',pro_notifications:'Avisos',pro_leads:'Solicitudes',pro_agenda:'Citas',pro_clients:'Clientes',quotes:'Cotizaciones',pro_inventory:'Productos y servicios',pro_expenses:'Gastos',pro_payments:'Pagos',statistics:'Estadísticas de mi perfil',pro_reports:'Estadísticas de mi negocio',pro_billing:'Cobros',pro_team:'Equipo',pro_editions:'Modo sencillo y módulos'};}
export type ProSpaceProfile={actorId:string;name:string;slug:string|null;professional:boolean;callsEnabled:boolean;memberId?:string|null};
export function ProSpace({profile}:{profile:ProSpaceProfile}){
 const locale=useLocale(),en=locale==='en',{user,loading}=useAuth(),access=useLocalProAccess(user?.id),params=useProSearchParams(),sameAccount=!!user&&(user.id===profile.actorId||!!profile.memberId&&user.id===profile.memberId);
 // A company view is titled by its own menu entry («Proveedores», «Sitio web»…), never «Empresa».
 // An unknown view falls back to Clientes (contactos), so it keeps that title, not the section's «Negocio».
 const companyTitle=proCompanyViewTitle(en,(companyViews as readonly string[]).includes(params.get('empresa')??'')?params.get('empresa'):'contactos'),baseLabels=proSectionLabels(en),labels=companyTitle?{...baseLabels,pro_company:companyTitle}:baseLabels;
 const requested=params.get('tab')||'pro_tools',tab=Object.hasOwn(baseLabels,requested)?requested:'pro_tools';

 // Round 9: on the job's own route the job page brings its own title and back arrow.
 const dentro=useContext(EnPanelDeNegocio),jobRoute=!!proJobRoute(usePathname()??'');
 // Inside the panel the account of the history belongs to the panel, which outlives this page.
 useEffect(()=>{if(dentro)return;setProNavigationAccount(user?.id??null);return()=>setProNavigationAccount(null);},[dentro,user?.id]);
 const navigating=useProSectionNavigation(user?.id);
 // The section a fresh document opens on already starts at the top (see documentoRecienAbierto).
 const firstSection=useRef(true);
 useEffect(()=>{const first=firstSection.current;firstSection.current=false;if(first&&documentoRecienAbierto())return;iniciarSeccionArriba();},[tab]);

 // It always takes over from the route skeleton (loading.tsx), so it shows at once: one skeleton, not skeleton, blank, skeleton.
 if(loading||sameAccount&&!access.ready&&!access.error)return dentro?<ProSkeleton inmediato/>:<main aria-busy="true"><ProSkeleton inmediato/></main>;
 if(!sameAccount||!access.enabled)return <main className="space-y-4 p-6"><p role="alert">{access.error?(en?'Could not verify your access. Try again.':'No se pudo comprobar su acceso. Intente de nuevo.'):(en?'My business is not available for this session.':'Mi negocio no está disponible para esta sesión.')}</p>{access.error&&<Button onClick={access.retry}>{en?'Retry':'Reintentar'}</Button>}<Button variant="secondary" onClick={()=>window.location.assign((en?'/en':'')+'/dashboard/profesional')}>{en?'Back to My panel':'Volver a Inicio'}</Button></main>;
 return <ProFrame tab={tab} labels={labels} subtitle={profile.name} slug={profile.slug} navigating={navigating} jobRoute={jobRoute}>
    {/* The «Solicitudes | Clientes» switch is gone (owner 2026-12-11): both are rows of «Clientes y ventas», as in Mi panel. */}
    {/* Inicio and the group screens (?grupo=): the rows of lib/pro/pro-menu, as Mi panel's home list. */}
    {tab==='pro_tools'&&<div data-pro-home={params.get('grupo')?undefined:''}><ProTools taskCenter/></div>}
    {(['pro_agenda','pro_clients','pro_inventory','pro_expenses'].includes(tab))&&<ProWorkspace key={user.id+':'+tab} server embedded section={tab==='pro_agenda'?'Agenda':tab==='pro_clients'?'Clientes':tab==='pro_inventory'?'Inventario':'Gastos'}/>}
    {['quotes','pro_payments','pro_billing'].includes(tab)&&<SalesWorkspace proName={profile.name} proSlug={profile.slug} puedeCrear={profile.professional} privateEstimates disabled={navigating}/>}
    {tab==='pro_projects'&&<ProjectsWorkspace key={user.id} disabled={navigating}/>}{tab==='pro_tasks'&&<TaskCenter key={user.id}/>}{tab==='pro_hours'&&<TimeReportView key={user.id}/>}{tab==='pro_notifications'&&<NotificationCenter key={user.id}/>}{tab==='pro_leads'&&<LeadsWorkspace key={user.id} headerActionsId="pro-lead-actions" disabled={navigating} profileSlug={profile.slug}/>}
    {tab==='pro_company'&&<CompanyHub key={user.id} profileSlug={profile.slug} disabled={navigating}/>}
    {tab==='pro_files'&&<CompanyFiles key={user.id} headerActionsId="pro-company-file-actions" disabled={navigating}/>}
    {tab==='pro_reports'&&<div className="space-y-6"><ProReports/><LeadOriginMetrics/></div>}
    {tab==='statistics'&&<StatisticsPanel professional={profile.professional} callsEnabled={profile.callsEnabled}/>}
    {tab==='pro_team'&&<ProTeamSection key={user.id} accountId={user.id}/>}
    {tab==='pro_editions'&&<EditionSettings key={user.id}/>}
 </ProFrame>;
}

/** Chrome of the job route (/dashboard/pro/trabajo/<id>), the one Pro page that is not a Mi panel section. Owner
 * 2026-12-12: ContrataCR is part of Mi panel, so the header is the site's own (as in Mi panel) and there is no Pro
 * badge, Pro home, «Volver a ContrataCR» or Pro bottom bar; the job page brings its own title and back arrow. */
export function ProFrame({navigating,children}:{tab?:string;labels?:Record<string,string>;subtitle?:string;slug?:string|null;navigating:boolean;jobRoute?:boolean;children:ReactNode}){
 const phone=useIsProPhone(),dentro=useContext(EnPanelDeNegocio);
 // Inside the panel of «Mi negocio» (dashboard/pro/layout.tsx) the header, the menu, the notices and <main> are the panel's.
 if(dentro)return <div data-pro-section-content inert={navigating} aria-busy={navigating}>{children}</div>;
 return <div data-independent-pro className="flex min-h-screen flex-col bg-white text-[#162543]">
  {phone?<div style={{paddingTop:"var(--ccr-safe-top, env(safe-area-inset-top))"}} className="bg-white"><div className="px-4 py-1 empty:hidden"><RunningTimerIndicator/></div><ProBlockedNavigationNotice/></div>:<><Navbar mobileSearch={false}/><div className="mx-auto w-full max-w-7xl px-4 empty:hidden sm:px-6 lg:px-8"><RunningTimerIndicator/></div><ProBlockedNavigationNotice/></>}
  <main className="mx-auto w-full max-w-7xl flex-1 space-y-5 px-4 py-5 sm:px-6 max-lg:pt-0 lg:px-8"><ProWorkspaceBanner/><ProAppSupport/><ProStackTables/><div data-pro-section-content inert={navigating} aria-busy={navigating}>{children}</div></main>
 </div>;
}
