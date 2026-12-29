'use client';

import {useEffect,useId,useRef,useState,type ReactNode} from 'react';
import {useLocale} from 'next-intl';
import {Activity,BadgeDollarSign,CalendarRange,Camera,CheckSquare,ChevronRight,Clock,Eye,FileCheck2,FileSignature,FileText,FolderOpen,Hammer,HandCoins,LayoutDashboard,ListChecks,MessageSquare,NotebookPen,PiggyBank,Receipt,Ruler,Settings2,Shapes,ShoppingCart,Tags,TrendingUp,Wallet,type LucideIcon} from 'lucide-react';
import {TOOLS_ROW} from '@/lib/pro/tools-catalog';
import {rowIconTono} from '@/lib/visuals/row-icon';
import {pushProParams} from '@/lib/pro/navigation';
import {useWorkMessagesUnread} from './work-messages';
import {useProSearchParams} from './use-pro-search-params';
import {JobChecklistSummary} from './job-checklist-summary';
import {WorkTasksSummary} from './work-tasks';
import {WorkUpcoming} from './work-upcoming';
import {WorkUpdatesSummary} from './work-updates';
import {WorkActivity,WorkActivitySummary} from './work-activity';

type View='summary'|'overview'|'activity'|'contracts'|'estimates'|'allowances'|'selections'|'moodboards'|'takeoffs'|'bids'|'schedule'|'tasks'|'updates'|'files'|'subs'|'messages'|'costs'|'budget'|'time'|'orders'|'invoices'|'credits'|'changes'|'delivery'|'client'|'notes'|'details';
const views:View[]=['summary','overview','activity','contracts','estimates','allowances','selections','moodboards','takeoffs','bids','schedule','tasks','updates','files','subs','messages','costs','budget','time','orders','invoices','credits','changes','delivery','client','notes','details'];

const LABELS:{es:Record<View,string>;en:Record<View,string>}={
 en:{summary:'Project',overview:'Overview',activity:'Activity',contracts:'Contracts',estimates:'Quotes',allowances:'Allowances',selections:'Selections',moodboards:'Idea boards',takeoffs:'Measurements',bids:'Bid requests',schedule:'Schedule',tasks:'Tasks',updates:'Daily log',files:'Files',subs:'Subcontractors',messages:'Messages',costs:'Costs & payments',budget:'Budget & forecast',time:'Time',orders:'Purchase orders',invoices:'Invoices',credits:'Credits & retainers',changes:'Changes',delivery:'Completion report',client:'Customer view',notes:'Notes and calls',details:'Project details'},
 es:{summary:'Proyecto',overview:'Resumen',activity:'Actividad',contracts:'Contratos',estimates:'Cotizaciones',allowances:'Montos previstos',selections:'Selecciones',moodboards:'Tableros de ideas',takeoffs:'Mediciones',bids:'Solicitudes de precio',schedule:'Cronograma',tasks:'Tareas',updates:'Bitácora',files:'Archivos',subs:'Subcontratistas',messages:'Mensajes',costs:'Costos y pagos',budget:'Presupuesto y previsión',time:'Horas',orders:'Órdenes de compra',invoices:'Cobros',credits:'Créditos y anticipos',changes:'Extras y cambios',delivery:'Constancia',client:'Vista del cliente',notes:'Notas y llamadas',details:'Detalles del proyecto'},
};
const ICONS:Record<View,LucideIcon>={summary:LayoutDashboard,overview:LayoutDashboard,activity:Activity,contracts:FileSignature,estimates:FileText,allowances:PiggyBank,selections:Tags,moodboards:Shapes,takeoffs:Ruler,bids:HandCoins,schedule:CalendarRange,tasks:CheckSquare,updates:Camera,files:FolderOpen,subs:Hammer,messages:MessageSquare,costs:Wallet,budget:TrendingUp,time:Clock,orders:ShoppingCart,invoices:Receipt,credits:BadgeDollarSign,changes:ListChecks,delivery:FileCheck2,client:Eye,notes:NotebookPen,details:Settings2};
/** The name of the open section of a project, or null on the project itself: the header shows it and its arrow goes back to the project. */
export function jobSectionLabel(view:string|null,en:boolean):string|null{return view&&view!=='summary'&&(views as string[]).includes(view)?LABELS[en?'en':'es'][view as View]:null;}
/** «Modo sencillo»: its summary already has these rows. */
const SIMPLE_LISTED:readonly View[]=['summary','overview','estimates','tasks','files','costs','invoices','notes','client','contracts','changes','delivery','activity','details'];

/**
 * One column (owner 2026-12-29): the project shows its next step and its sections as rows; a section opens alone and the
 * arrow of the header goes back to the project. Visited panels stay mounted, so navigation never drops an edit.
 */
export function JobWorkspace({aside,files,subs,overview,summary,contracts,estimates,allowances,selections,moodboards,takeoffs,bids,schedule,tasks,updates,messages,badges,costs,budget,time,orders,invoices,credits,changes,delivery,client,notes,details,blocked=false,workId,hiddenViews,simple=false}:{/** «Modo sencillo»: the project screen already lists its sections, so only the ones it lacks are listed here. */simple?:boolean;hiddenViews?:readonly string[];aside?:ReactNode;files?:ReactNode;subs?:ReactNode;overview?:ReactNode;summary:ReactNode;contracts?:ReactNode;estimates?:ReactNode;allowances?:ReactNode;selections?:ReactNode;moodboards?:ReactNode;takeoffs?:ReactNode;bids?:ReactNode;schedule?:ReactNode;tasks?:ReactNode;updates?:ReactNode;messages?:ReactNode;badges?:Partial<Record<View,number>>;costs:ReactNode;budget?:ReactNode;time?:ReactNode;orders?:ReactNode;invoices?:ReactNode;credits?:ReactNode;changes:ReactNode;delivery:ReactNode;client?:ReactNode;notes?:ReactNode;details?:ReactNode;blocked?:boolean;workId?:string}){
 const en=useLocale()==='en',params=useProSearchParams(),id=useId(),unreadMessages=useWorkMessagesUnread(messages!=null?workId:undefined),shownBadges:Partial<Record<View,number>>={...badges,...(messages!=null?{messages:unreadMessages}:{})};
 const requested=params.get('vistaTrabajo');
 // Activity history: read-only, owned here (needs only the job id). Offered with the job overview (the
 // independent Pro space), like the other project sections.
 const activity=workId&&overview!=null?<WorkActivity workId={workId} blocked={blocked}/>:null;
 // «Resumen» gathers what the project screen used to pile up: customer, money, dates, tasks, latest changes and pending items.
 const resumen=overview!=null?<div className="space-y-4">{aside}{overview}{workId&&schedule!=null&&<WorkUpcoming workId={workId} blocked={blocked}/>}
{workId&&tasks!=null&&<WorkTasksSummary workId={workId} blocked={blocked}/>}
{workId&&updates!=null&&<WorkUpdatesSummary workId={workId} blocked={blocked}/>}
{workId&&<WorkActivitySummary workId={workId} blocked={blocked}/>}
{workId&&delivery!=null&&<JobChecklistSummary workId={workId} blocked={blocked} hideEmpty={tasks!=null}/>}</div>:null;
 // «Modo sencillo» (2026-12-16): the business can hide the construction sections; nothing is unmounted from data.
 // A section the mode hides leaves the menu only: its address (an old link, a notice) still opens it.
 const present=views.filter(view=>({summary,overview:resumen,activity,contracts,estimates,allowances,selections,moodboards,takeoffs,bids,schedule,tasks,updates,files,subs,messages,costs,budget,time,orders,invoices,credits,changes,delivery,client,notes,details})[view]!=null),available=present.filter(view=>!hiddenViews?.includes(view));
 const active:View=present.includes(requested as View)?requested as View:'summary';
 const [visited,setVisited]=useState<Set<View>>(()=>new Set([active]));
 if(!visited.has(active))setVisited(new Set([...visited,active]));
 // Round 7B (bug 9): the dialog body kept the previous section's scroll, so a
 // shorter section opened below the fold and looked blank. On a section change
 // bring the top of the workspace back into view (never on first render).
 const root=useRef<HTMLDivElement>(null),shown=useRef(active);
 useEffect(()=>{
  if(shown.current===active)return;shown.current=active;
  const section=root.current;if(!section)return;
  let parent=section.parentElement;
  while(parent&&!(parent.scrollHeight>parent.clientHeight&&/(auto|scroll)/.test(getComputedStyle(parent).overflowY)))parent=parent.parentElement;
  const scroller=parent??document.scrollingElement;if(!scroller)return;
  const top=section.getBoundingClientRect().top-(parent?parent.getBoundingClientRect().top:0);
  if(top<0)scroller.scrollTop=Math.max(0,scroller.scrollTop+top-8);
 },[active]);
 const labels=LABELS[en?'en':'es'];
 const panels={summary,overview:resumen,activity,contracts,estimates,allowances,selections,moodboards,takeoffs,bids,schedule,tasks,updates,files,subs,messages,costs,budget,time,orders,invoices,credits,changes,delivery,client,notes,details};
 const groupDefs:Array<{label:string|null;views:View[]}>=[
  {label:null,views:['overview','activity']},
  {label:en?'Planning':'Planificación',views:['contracts','estimates','allowances','selections','moodboards','takeoffs','bids']},
  {label:en?'Management':'Gestión',views:['schedule','tasks','updates','files','messages','subs','client','delivery']},
  {label:en?'Finance':'Finanzas',views:['costs','budget','time','orders','invoices','credits','changes']},
  {label:en?'Notes and details':'Notas y datos',views:['notes','details']},
 ];
 const groups=groupDefs.map(group=>({...group,views:group.views.filter(view=>available.includes(view)&&!(simple&&SIMPLE_LISTED.includes(view)))})).filter(group=>group.views.length>0);
 return <section data-job-workspace className="min-w-0 space-y-5">
  <div ref={root} data-job-workspace-content className="min-w-0 space-y-5">
  {views.map(view=>(visited.has(view)||view===active)&&<div key={view} id={`${id}-${view}`} hidden={view!==active} role="region" aria-label={labels[view]} className="min-w-0 space-y-5">{panels[view]}</div>)}
  </div>
  {groups.length>0&&<nav data-job-workspace-nav hidden={active!=='summary'} aria-label={en?'Job workspace':'Gestión del proyecto'} className="min-w-0 space-y-5">
   {groups.map(group=><div key={group.label??'top'} data-job-workspace-group={group.label??'overview'} className="min-w-0 space-y-2">
    {group.label&&<h3 data-job-workspace-group-label className="text-[15px] font-extrabold text-[#162543]">{group.label}</h3>}
    {group.views.map(view=>{const Icon=ICONS[view];return <button key={view} type="button" data-job-main={['tasks','schedule','estimates','invoices','costs','files','updates'].includes(view)?'':undefined} aria-current={view===active?'page':undefined} aria-controls={`${id}-${view}`} disabled={blocked} onClick={()=>pushProParams({vistaTrabajo:view})} className={TOOLS_ROW+' disabled:opacity-50'}>
     <span aria-hidden className={rowIconTono('hielo')}><Icon/></span><span className="min-w-0 flex-1 break-words">{labels[view]}</span>
     {(shownBadges[view]??0)>0&&<span data-job-badge={view} className="inline-block rounded-full bg-[#d14343] px-2 text-xs font-bold text-white">{shownBadges[view]}</span>}<ChevronRight aria-hidden className="h-4 w-4 shrink-0 text-[#b6c4d4]"/></button>;})}
   </div>)}
  </nav>}
 </section>;
}
