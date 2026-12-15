'use client';

import dynamic from 'next/dynamic';
import {reconnectingImport} from '@/lib/reconnecting-import';
import {ProSectionLoading} from './pro-section-loading';
import {ProWorkspaceBanner} from './company-team';
import {ProAppSupport} from './pro-app-support';
import {ProStackTables} from './pro-stack-tables';
import {ProBlockedNavigationNotice} from './pro-blocked-navigation-notice';
import {RunningTimerIndicator} from './work-timer';
import './pro-mobile.css';

/**
 * ContrataCR Pro inside Mi panel (owner 2026-12-12: one panel, one header, one menu). The Pro sections Mi panel did not
 * render yet, with the same components and props as the former Pro space (pro-space.tsx), so they behave the same.
 * Mi panel draws the header, the title and the side menu; this is only the content of the section.
 */
// The shape of the section being opened (pro-section-loading.tsx), not one list for all.
const SectionLoading=ProSectionLoading;
const SalesWorkspace=dynamic(()=>reconnectingImport(()=>import('./sales-workspace')).then(module=>module.SalesWorkspace),{loading:SectionLoading});
const CompanyFiles=dynamic(()=>reconnectingImport(()=>import('./company-files')).then(module=>module.CompanyFiles),{loading:SectionLoading});
const TimeReportView=dynamic(()=>reconnectingImport(()=>import('./time-report')).then(module=>module.TimeReportView),{loading:SectionLoading});
const NotificationCenter=dynamic(()=>reconnectingImport(()=>import('./notification-center')).then(module=>module.NotificationCenter),{loading:SectionLoading});
const TaskCenter=dynamic(()=>reconnectingImport(()=>import('./task-center')).then(module=>module.TaskCenter),{loading:SectionLoading});
const ProjectsWorkspace=dynamic(()=>reconnectingImport(()=>import('./projects-workspace')).then(module=>module.ProjectsWorkspace),{loading:SectionLoading});
const LeadsWorkspace=dynamic(()=>reconnectingImport(()=>import('./leads-workspace')).then(module=>module.LeadsWorkspace),{loading:SectionLoading});
const CompanyHub=dynamic(()=>reconnectingImport(()=>import('./company-hub')).then(module=>module.CompanyHub),{loading:SectionLoading});
const ProTeamSection=dynamic(()=>reconnectingImport(()=>import('./pro-team-section')).then(module=>module.ProTeamSection),{loading:SectionLoading});
const EditionSettings=dynamic(()=>reconnectingImport(()=>import('./edition-settings')).then(module=>module.EditionSettings),{loading:SectionLoading});
const ProReports=dynamic(()=>reconnectingImport(()=>import('./pro-reports')).then(module=>module.ProReports),{loading:SectionLoading});
const LeadOriginMetrics=dynamic(()=>reconnectingImport(()=>import('./lead-origin-metrics')).then(module=>module.LeadOriginMetrics),{loading:SectionLoading});

/** Mi panel tabs rendered here (pro_estimates = the Pro quotes; «quotes» in Mi panel is the classic section). */
export const PANEL_PRO_SECTION_TABS=['pro_company','pro_projects','pro_files','pro_tasks','pro_hours','pro_notifications','pro_leads','pro_team','pro_editions','pro_estimates'] as const;
/** Ids of the header slots some sections fill with their own «+» or «…» (Mi panel renders the slot once). */
export function panelProHeaderSlot(tab:string){return tab==='pro_files'?'pro-company-file-actions':tab==='pro_leads'?'pro-lead-actions':tab==='pro_estimates'?'pro-estimate-actions':null;}

export function PanelProSections({tab,accountId,proName,proSlug,professional}:{tab:string;accountId:string;proName:string;proSlug:string|null;professional:boolean}){
 // data-pro-panel turns on the phone layout of pro-mobile.css (stacked tables, flat rows) inside Mi panel.
 return <div data-pro-panel className="contents">
  {tab==='pro_estimates'&&<SalesWorkspace proName={proName} proSlug={proSlug} puedeCrear={professional} privateEstimates/>}
  {tab==='pro_projects'&&<ProjectsWorkspace key={accountId}/>}
  {tab==='pro_tasks'&&<TaskCenter key={accountId}/>}
  {tab==='pro_hours'&&<TimeReportView key={accountId}/>}
  {tab==='pro_notifications'&&<NotificationCenter key={accountId}/>}
  {tab==='pro_leads'&&<LeadsWorkspace key={accountId} headerActionsId="pro-lead-actions" profileSlug={proSlug}/>}
  {tab==='pro_company'&&<CompanyHub key={accountId} profileSlug={proSlug}/>}
  {tab==='pro_files'&&<CompanyFiles key={accountId} headerActionsId="pro-company-file-actions"/>}
  {tab==='pro_team'&&<ProTeamSection key={accountId} accountId={accountId}/>}
  {tab==='pro_editions'&&<EditionSettings key={accountId}/>}
 </div>;
}

/** What the former Pro space showed above every section: the team workspace banner, the running timer, the
 * installable-app support, phone tables as stacked rows and the «unsaved changes» notice. */
export function PanelProExtras(){
 return <>
  <div className="space-y-4 empty:hidden [&>*:not(:empty)]:mb-4"><ProWorkspaceBanner/><ProAppSupport/></div>
  <div className="empty:hidden [&>div:not(:empty)]:mb-4"><RunningTimerIndicator/></div>
  <ProStackTables/><ProBlockedNavigationNotice/>
 </>;
}

/** Negocio › Estadísticas in Mi panel: the Pro reports and the lead channel metrics the former Pro space showed above
 * the profile statistics (lost when Pro moved into Mi panel, 2026-12-12; restored 2026-12-14). */
export function PanelProStatistics(){
 return <div data-pro-panel className="mb-6 space-y-6"><ProReports/><LeadOriginMetrics/></div>;
}
