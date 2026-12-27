'use client';
import {Input} from '@/components/ui/input';
import {Desplegable} from '@/components/ui/desplegable';
import {PanelEmptyState,PanelListSkeleton} from '@/components/ui/content-loading';
import {StatusFilterTabs} from '@/components/dashboard/status-filter-tabs';
import {ProRecordCard} from './record-card';
import {useIsSmallPhone} from './pro-phone-kit';
import {BarraDeLista} from '@/components/ui/barra-de-lista';
import {ChevronDown,ClipboardList,Search} from 'lucide-react';
import {ProPhoneFilters} from './pro-phone-filters';

import {useCallback,useEffect,useRef,useState} from 'react';
import {useLocale} from 'next-intl';
import {useAuth} from '@/hooks/use-auth';
import {Button} from '@/components/ui/button';
import {currentProPath,navigatePro,pushProParams} from '@/lib/pro/navigation';
import {useProSearchParams} from './use-pro-search-params';
import {ProjectCreateDialog} from './project-create';
import {projectStatuses,type Project,type ProjectStatus} from '@/lib/pro/projects';
import {hubPageSchema,type HubPage,type HubRow,type HubSortKey} from '@/lib/pro/projects-hub';
import {ManagersDialog,StatusManager,hubSend} from './projects-hub-parts';
import {projectColorHex,projectColorNames,projectTypeLabel,type ProjectHubRow} from '@/lib/pro/project-details';

const api='/api/pro/projects-hub';
function copy(en:boolean){
 return en?{
  search:'Search projects',searchHint:'Project or customer name',status:'Status',
  applyFilter:'Apply',clearFilter:'Clear',allStatuses:'All statuses',managersFilter:'Manager',anyManager:'All managers',location:'Location',managers:'Managers',created:'Created',viewed:'Viewed',never:'Never',noValue:'—',pin:'Pin project',unpin:'Unpin project',pinned:'Pinned first',pinnedOne:'Pinned',select:'Select project',unselect:'Unselect project',changeManagers:'Change managers',more_:'More options',selected:(n:number)=>`${n} selected`,pinSelected:'Pin selected',unpinSelected:'Unpin selected',clearSelection:'Clear selection',sortBy:'Sort by',customize:'Customize',noStatus:'No status',moveTo:'Move to',statusOf:'Status of the project',actionError:'Could not save the change. Try again.',
  states:{open:'Open',in_progress:'In progress',completed:'Completed',cancelled:'Cancelled'} as Record<ProjectStatus,string>,
  typeTags:'Type and tags',noTypeTags:'—',typeFilter:'Project type',tagFilter:'Tag',anyType:'All types',anyTag:'All tags',code:'Code',
  project:'Project',customer:'Customer',dates:'Dates',view:'Customer view',open:'Open project',noDates:'Not scheduled',
  linked:'Customer has access',notLinked:'No linked customer',custom:'Customized',quote:'Quote',
  empty:'There are no projects with this filter.',emptyTitle:'You have no projects yet.',emptyAll:'Create the first one with "Create project". Jobs from Appointments also appear here.',
  listView:'List view',boardView:'Board view',viewMode:'Project view',noneInColumn:'No projects.',
  newJob:'Create project',updating:'Updating projects…',error:'Could not load projects.',moreError:'Could not load more projects.',retry:'Retry',more:'Show more projects',total:(n:number)=>`${n} project${n===1?'':'s'} in total`,totalSearch:(n:number)=>`${n} project${n===1?'':'s'} in total · the search only filters the list`,
 }:{
  search:'Buscar proyectos',searchHint:'Nombre del proyecto o del cliente',status:'Estado',
  applyFilter:'Aplicar',clearFilter:'Limpiar',allStatuses:'Todos los estados',managersFilter:'Responsable',anyManager:'Todos los responsables',location:'Ubicación',managers:'Responsables',created:'Creado',viewed:'Visto',never:'Nunca',noValue:'—',pin:'Anclar proyecto',unpin:'Quitar ancla',pinned:'Anclados primero',pinnedOne:'Anclado',select:'Seleccionar proyecto',unselect:'Quitar de la selección',changeManagers:'Cambiar responsables',more_:'Más opciones',selected:(n:number)=>`${n} seleccionado${n===1?'':'s'}`,pinSelected:'Anclar seleccionados',unpinSelected:'Quitar ancla',clearSelection:'Quitar selección',sortBy:'Ordenar por',customize:'Personalizar',noStatus:'Sin estado',moveTo:'Mover a',statusOf:'Estado del proyecto',actionError:'No se pudo guardar el cambio. Intente de nuevo.',
  states:{open:'Abierto',in_progress:'En curso',completed:'Terminado',cancelled:'Cancelado'} as Record<ProjectStatus,string>,
  typeTags:'Tipo y etiquetas',noTypeTags:'—',typeFilter:'Tipo de proyecto',tagFilter:'Etiqueta',anyType:'Todos los tipos',anyTag:'Todas las etiquetas',code:'Código',
  project:'Proyecto',customer:'Cliente',dates:'Fechas',view:'Vista del cliente',open:'Abrir proyecto',noDates:'Sin programar',
  linked:'Cliente con acceso',notLinked:'Sin cliente vinculado',custom:'Personalizada',quote:'Cotización',
  empty:'No hay proyectos con este filtro.',emptyTitle:'Todavía no tiene proyectos.',emptyAll:'Cree el primero con "Crear proyecto". Los trabajos de Citas también aparecen aquí.',
  listView:'Vista de lista',boardView:'Vista de tablero',viewMode:'Vista de proyectos',noneInColumn:'Sin proyectos.',
  newJob:'Crear proyecto',updating:'Actualizando proyectos…',error:'No se pudieron cargar los proyectos.',moreError:'No se pudieron cargar más proyectos.',retry:'Reintentar',more:'Ver más proyectos',total:(n:number)=>`${n} proyecto${n===1?'':'s'} en total`,totalSearch:(n:number)=>`${n} proyecto${n===1?'':'s'} en total · la búsqueda solo filtra la lista`,
 };
}
const badge:Record<ProjectStatus,string>={open:'bg-[#eaf7fb] text-[#006f93]',in_progress:'bg-[#fff6e0] text-[#7a5400]',completed:'bg-[#eef8f4] text-[#18573a]',cancelled:'bg-[#f1f3f6] text-[#52627a]'};
const day=(value:string,en:boolean)=>{const date=new Date(value);return Number.isNaN(date.getTime())?value:new Intl.DateTimeFormat(en?'en-US':'es-CR',{dateStyle:'medium',timeZone:'America/Costa_Rica'}).format(date);};

function ProjectSwatch({project,en}:{project:ProjectHubRow;en:boolean}){
 if(!project.color)return null;const name=projectColorNames[en?'en':'es'][project.color];
 return <><span aria-hidden title={name} className="mr-2 inline-block h-3 w-3 shrink-0 rounded-full align-middle" style={{background:projectColorHex[project.color]}}/><span className="sr-only">{name}. </span></>;
}
export function ProjectsWorkspace({disabled=false}:{disabled?:boolean}){const {user,loading}=useAuth();if(loading||!user)return null;return <ProjectsSession key={user.id} accountId={user.id} disabled={disabled}/>;}

const defaultStatuses:ProjectStatus[]=['open','in_progress'];
const sortable:{key:HubSortKey;label:'project'|'customer'|'status'|'location'|'created'|'viewed'}[]=[{key:'name',label:'project'},{key:'client',label:'customer'},{key:'status',label:'status'},{key:'location',label:'location'},{key:'created',label:'created'},{key:'viewed',label:'viewed'}];

function ProjectsSession({accountId,disabled}:{accountId:string;disabled:boolean}){
 const en=useLocale()==='en',c=copy(en);
 const [statuses,setStatuses]=useState<ProjectStatus[]>(defaultStatuses),[draftStatuses,setDraftStatuses]=useState<ProjectStatus[]>(defaultStatuses),[statusOpen,setStatusOpen]=useState(false);
 const [typeFilter,setTypeFilter]=useState(''),[tagFilter,setTagFilter]=useState(''),[managerFilter,setManagerFilter]=useState(''),[sort,setSort]=useState<HubSortKey>('default'),[dir,setDir]=useState<'asc'|'desc'>('desc'),[search,setSearch]=useState(''),[query,setQuery]=useState('');
 const [mode,setMode]=useState<'list'|'board'>('list'),[page,setPage]=useState<HubPage|null>(null),[loading,setLoading]=useState<false|'page'|'more'>('page'),[error,setError]=useState<false|{after?:number}>(false),active=useRef(true),sequence=useRef(0);
 const small=useIsSmallPhone(),[managersOf,setManagersOf]=useState<string|null>(null);
 const [selected,setSelected]=useState<string[]>([]),[managing,setManaging]=useState(false),[actionError,setActionError]=useState(false);
 const invalidate=useCallback(()=>{sequence.current++;},[]);
 const load=useCallback(async(after?:number)=>{
  const id=++sequence.current;setLoading(after?'more':'page');setError(false);
  try{
   const params=new URLSearchParams({statuses:statuses.join(','),q:query,...after?{after:String(after)}:{},...typeFilter?{type:typeFilter}:{},...tagFilter?{tag:tagFilter}:{},...managerFilter?{manager:managerFilter}:{},...sort!=='default'?{sort,dir}:{}});
   const response=await fetch(api+'?'+params,{cache:'no-store',headers:{'X-Pro-Expected-Actor':accountId}});if(!response.ok)throw Error();
   const body=hubPageSchema.parse(await response.json());
   if(active.current&&id===sequence.current)setPage(old=>after&&old?{...body,items:[...old.items,...body.items.filter(item=>!old.items.some(prior=>prior.id===item.id))]}:body);
  }catch{if(active.current&&id===sequence.current)setError({after});}
  finally{if(active.current&&id===sequence.current)setLoading(false);}
 },[accountId,statuses,query,typeFilter,tagFilter,managerFilter,sort,dir]);
 useEffect(()=>{active.current=true;const timer=setTimeout(()=>void load(),0);return()=>{active.current=false;invalidate();clearTimeout(timer);};},[load,invalidate]);
 useEffect(()=>{const timer=setTimeout(()=>setQuery(search.trim()),300);return()=>clearTimeout(timer);},[search]);
 const open=(project:Project)=>{void fetch(api,{method:'POST',keepalive:true,headers:{'Content-Type':'application/json','X-Pro-Expected-Actor':accountId},body:JSON.stringify({action:'viewed',workId:project.id})}).catch(()=>{});navigatePro('pro_agenda',{cita:project.id,volverProyectos:currentProPath()});};
 const params=useProSearchParams(),creating=params.get('crearProyecto')==='1';
 const counts=page?.counts,customStatuses=page?.filters.statuses??[];
 const period=(project:Project)=>project.start?`${day(project.start,en)}${project.end&&day(project.end,en)!==day(project.start,en)?' – '+day(project.end,en):''}`:c.noDates;
 const reload=()=>void load();
 async function act(body:object){setActionError(false);try{await hubSend(accountId,body);reload();return true;}catch{setActionError(true);return false;}}
 async function bulkPin(pinned:boolean){const ids=selected;setSelected([]);for(const workId of ids)if(!await act({action:'pin',workId,pinned}))break;}
 const statusSummary=statuses.length===0||statuses.length===4?c.allStatuses:statuses.map(state=>c.states[state]).join(', ');
 const retryBox=(message:string,after:number|undefined)=><div role="alert" data-projects-error className="space-y-2"><p className="text-sm">{message}</p><Button type="button" variant="secondary" data-projects-retry disabled={!!loading} onClick={()=>void load(after)}>{c.retry}</Button></div>;
 const toggleSelected=(id:string)=>setSelected(old=>old.includes(id)?old.filter(value=>value!==id):[...old,id]);
 // What the row says in grey: dates, code, type and tags, place; the date it is sorted by only when sorting by it.
 const details=(project:HubRow)=>[project.code&&`${c.code}: ${project.code}`,projectTypeLabel(project.type,en),...project.tags.map(tag=>tag.name),project.location&&`${c.location}: ${project.location}`,project.managers.length>0&&`${c.managers}: ${project.managers.map(person=>person.name||'—').join(', ')}`,sort==='created'&&`${c.created}: ${stamp(project.created,c.noValue)}`,sort==='viewed'&&`${c.viewed}: ${stamp(project.viewed,c.never)}`].filter((value):value is string=>!!value).join(' · ');
 const stamp=(value:string|null,empty:string)=>value?day(value,en):empty;
 const boardColumns=customStatuses.length?[{key:'none',label:c.noStatus,badgeClass:'bg-[#f1f3f6] text-[#52627a]',match:(project:HubRow)=>!project.customStatusId||!customStatuses.some(status=>status.id===project.customStatusId),color:null as string|null},...customStatuses.map(status=>({key:status.id,label:status.name,badgeClass:'bg-[#eaf7fb] text-[#162543]',match:(project:HubRow)=>project.customStatusId===status.id,color:projectColorHex[status.color]}))]
  :projectStatuses.map(state=>({key:state,label:c.states[state],badgeClass:badge[state],match:(project:HubRow)=>project.status===state,color:null as string|null}));
 const searchField=<label className="block text-sm font-medium text-[#374151]"><span className="max-sm:sr-only">{c.search}</span><span className="mt-1 block font-normal"><Input type="search" leftIcon={<Search aria-hidden className="h-5 w-5"/>} data-projects-search disabled={disabled} placeholder={small?c.search:c.searchHint} value={search} onChange={event=>setSearch(event.target.value)}/></span></label>;
 const statusField=<div className="relative text-sm font-semibold"><span id="projects-status-label">{c.status}</span>
    <button type="button" data-projects-status-toggle aria-labelledby="projects-status-label" aria-expanded={statusOpen} disabled={disabled} onClick={()=>{setDraftStatuses(statuses);setStatusOpen(value=>!value);}} className="mt-1 flex min-h-11 w-full min-w-0 items-center justify-between gap-2 rounded-lg border border-[#cbd8e3] bg-white py-2 pl-3 text-left text-base font-normal"><span className="min-w-0 break-words">{statusSummary}</span><ChevronDown aria-hidden className="mr-3 h-4 w-4 shrink-0 text-[#68778d]"/></button>
    {statusOpen&&<fieldset data-projects-status-panel className="absolute left-0 right-0 z-20 mt-1 min-w-0 space-y-1 rounded-xl border border-[#d7e1ea] bg-white p-3 shadow-lg sm:min-w-[16rem]"><legend className="sr-only">{c.status}</legend>
     {projectStatuses.map(state=><label key={state} className="flex min-h-11 items-center gap-2 font-normal"><input type="checkbox" data-projects-status-option={state} className="h-5 w-5" checked={draftStatuses.includes(state)} onChange={event=>setDraftStatuses(old=>event.target.checked?[...old,state]:old.filter(value=>value!==state))}/><span className="min-w-0 flex-1">{c.states[state]}</span>{counts&&<span className="text-xs text-[#52627a]">{counts[state]}</span>}</label>)}
     <div className="flex gap-2 pt-1"><Button type="button" data-projects-status-apply onClick={()=>{const next=projectStatuses.filter(state=>draftStatuses.includes(state));setStatuses(next);setSelected([]);setStatusOpen(false);}}>{c.applyFilter}</Button><Button type="button" variant="secondary" data-projects-status-clear onClick={()=>setDraftStatuses([])}>{c.clearFilter}</Button></div>
    </fieldset>}
   </div>;
 // The ONE main action, in the list bar of the visual contract: wide on a phone, on the right on a computer.
 const addProject=<BarraDeLista accion={{etiqueta:c.newJob,onClick:()=>pushProParams({crearProyecto:'1'}),disabled,atributos:{'data-project-create-open':''}}}/>;
 const managed=managersOf?page?.items.find(project=>project.id===managersOf):undefined;
 return <section data-projects-workspace className="space-y-4">
  {managed&&<ManagersDialog key={managed.id} accountId={accountId} en={en} workId={managed.id} name={managed.name||c.project} current={managed.managers} pool={page?.filters.managers??[]} disabled={disabled} onSaved={reload} onClose={()=>setManagersOf(null)}/>}
  {creating&&!disabled&&<ProjectCreateDialog accountId={accountId}/>}
  {addProject}
  {!small&&<div className="grid gap-3 sm:grid-cols-[minmax(0,1fr)_minmax(0,16rem)] sm:items-end">
   {searchField}
   {statusField}
  </div>}
  <ProPhoneFilters active={[typeFilter,tagFilter,managerFilter].filter(Boolean).length} leading={small?searchField:undefined}>
  {small&&statusField}
  {page&&(page.filters.types.length>0||page.filters.managers.length>0)&&<div data-projects-extra-filters className="grid gap-3 sm:grid-cols-3">
   {page.filters.types.length>0&&<label className="block text-sm font-medium text-[#374151]">{c.typeFilter}<span className="mt-1 block font-normal"><Desplegable data-projects-type disabled={disabled} value={typeFilter} onChange={event=>setTypeFilter(event.target.value)}><option value="">{c.anyType}</option>{page.filters.types.filter(type=>!type.archived||type.id===typeFilter).map(type=><option key={type.id} value={type.id}>{projectTypeLabel(type,en)}</option>)}</Desplegable></span></label>}
   {(page.filters.tags.length>0||tagFilter)&&<label className="block text-sm font-medium text-[#374151]">{c.tagFilter}<span className="mt-1 block font-normal"><Desplegable data-projects-tag disabled={disabled} value={tagFilter} onChange={event=>setTagFilter(event.target.value)}><option value="">{c.anyTag}</option>{page.filters.tags.map(tag=><option key={tag.id} value={tag.id}>{tag.name}</option>)}</Desplegable></span></label>}
   {(page.filters.managers.length>0||managerFilter)&&<label className="block text-sm font-medium text-[#374151]">{c.managersFilter}<span className="mt-1 block font-normal"><Desplegable data-projects-manager disabled={disabled} value={managerFilter} onChange={event=>setManagerFilter(event.target.value)}><option value="">{c.anyManager}</option>{page.filters.managers.map(person=><option key={person.id} value={person.id}>{person.name||'—'}</option>)}</Desplegable></span></label>}
  </div>}
  <div className="flex flex-wrap items-center gap-2">
   <div role="group" aria-label={c.viewMode} data-projects-view-toggle className="w-full sm:w-72"><StatusFilterTabs tabs={[{id:'list'},{id:'board'}]} value={mode} onChange={value=>setMode(value==='board'?'board':'list')} labelFor={value=>value==='board'?c.boardView:c.listView} variant="pills" limpiable={false}/></div>
   {mode==='board'&&<Button type="button" variant="secondary" data-projects-customize disabled={disabled} onClick={()=>setManaging(value=>!value)}>{c.customize}</Button>}
   {mode==='list'&&<label className="flex w-full items-center gap-2 text-sm font-medium text-[#374151] sm:ml-auto sm:w-auto"><span className="shrink-0">{c.sortBy}</span><span className="block min-w-0 flex-1 font-normal sm:w-56"><Desplegable data-projects-sort-select value={sort} onChange={event=>{setSort(event.target.value as HubSortKey);setDir(event.target.value==='created'||event.target.value==='viewed'?'desc':'asc');}}><option value="default">{c.pinned}</option>{sortable.map(item=><option key={item.key} value={item.key}>{c[item.label]}</option>)}</Desplegable></span></label>}
  </div>
  </ProPhoneFilters>
  {mode==='board'&&managing&&<StatusManager accountId={accountId} en={en} statuses={customStatuses} onChanged={reload} onClose={()=>setManaging(false)}/>}
  {selected.length>0&&mode==='list'&&<div data-projects-bulk role="group" className="flex flex-wrap items-center gap-2 rounded-xl bg-[#eaf7fb] p-3 text-sm"><span data-projects-selected className="font-semibold">{c.selected(selected.length)}</span><Button type="button" variant="secondary" data-projects-bulk-pin disabled={disabled} onClick={()=>void bulkPin(true)}>{c.pinSelected}</Button><Button type="button" variant="secondary" data-projects-bulk-unpin disabled={disabled} onClick={()=>void bulkPin(false)}>{c.unpinSelected}</Button><Button type="button" variant="secondary" onClick={()=>setSelected([])}>{c.clearSelection}</Button></div>}
  {actionError&&<p role="alert" data-projects-action-error className="rounded-xl bg-red-50 p-3 text-sm text-red-700">{c.actionError}</p>}
  {counts&&<p data-projects-total className="text-sm text-[#52627a]">{query?c.totalSearch(counts.all):c.total(counts.all)}</p>}
  {error&&!error.after&&retryBox(c.error,undefined)}
  {/* A filter or search change keeps the previous rows (dimmed) and says it is updating. */}
  {/* First load: the list's skeleton (the same rows that follow), not a line of text (owner 2026-12-12). */}
  {loading==='page'&&(page?<p role="status" data-projects-loading className="text-sm text-[#52627a]">{c.updating}</p>:<div data-projects-loading><PanelListSkeleton compacto rows={3}/></div>)}
  {page&&!page.items.length&&<div data-projects-empty><PanelEmptyState icon={ClipboardList} tamano="compacto" title={counts?.all?c.empty:c.emptyTitle} description={counts?.all?undefined:c.emptyAll}/></div>}
  {page&&page.items.length>0&&<div aria-busy={loading==='page'} className={loading==='page'?'opacity-60 transition-opacity':'transition-opacity'}>
   {mode==='board'&&<div data-projects-board className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">{boardColumns.map(column=>{const cards=page.items.filter(column.match);
    return <section key={column.key} data-projects-column={column.key} aria-label={column.label} className="min-w-0 space-y-2 rounded-2xl border border-[#e5e7eb] bg-[#f7f9fc] p-3"><h2 className="flex items-center justify-between gap-2 text-sm font-bold"><span className={`min-w-0 break-words rounded-full px-2 py-1 text-xs font-semibold ${column.badgeClass}`}>{column.color&&<span aria-hidden className="mr-1.5 inline-block h-2.5 w-2.5 rounded-full align-middle" style={{background:column.color}}/>}{column.label}</span><span data-projects-column-count>{cards.length}</span></h2>
     {cards.length===0?<p className="text-sm text-[#52627a]">{c.noneInColumn}</p>:<ul className="space-y-2">{cards.map(project=><li key={project.id} data-project-board-card={project.id} className="rounded-xl border border-[#e5e7eb] bg-white p-3"><button type="button" disabled={disabled} onClick={()=>open(project)} className="block w-full min-w-0 text-left"><span className="sr-only">{c.open}: </span><span className="block break-words font-semibold">{project.pinned&&<span aria-hidden className="mr-1 text-[#006f93]">★</span>}<ProjectSwatch project={project} en={en}/>{project.name||c.project}</span><span className="mt-1 block break-words text-sm">{project.client}</span>{project.code&&<span className="block break-words text-xs text-[#52627a]">{c.code}: {project.code}</span>}<span className="mt-1 block text-xs text-[#52627a]">{period(project)}</span></button>
      {customStatuses.length>0&&<label className="mt-2 block text-sm font-medium text-[#374151]">{c.moveTo}<span className="mt-1 block font-normal"><Desplegable data-project-move={project.id} disabled={disabled} value={project.customStatusId&&customStatuses.some(status=>status.id===project.customStatusId)?project.customStatusId:''} onChange={event=>void act({action:'status_set',workId:project.id,statusId:event.target.value||null})}><option value="">{c.noStatus}</option>{customStatuses.map(status=><option key={status.id} value={status.id}>{status.name}</option>)}</Desplegable></span></label>}
     </li>)}</ul>}
    </section>;})}</div>}
   {mode==='list'&&<ul className="space-y-2">{page.items.map(project=>{const name=project.name||c.project,picked=selected.includes(project.id);return <li key={project.id} data-project-card={project.id} data-project-pinned={project.pinned?'on':'off'} className="flex min-w-0 items-center gap-1">
    {selected.length>0&&<label className="grid h-11 w-11 shrink-0 place-items-center"><input type="checkbox" data-project-select={project.id} className="h-5 w-5 accent-[#009fd9]" checked={picked} onChange={()=>toggleSelected(project.id)}/><span className="sr-only">{c.select}: {name}</span></label>}
    <div className="min-w-0 flex-1"><ProRecordCard keyboardNavigation icon={ClipboardList} title={name} disabled={disabled} onOpen={()=>open(project)} openLabel={c.open} subtitle={project.client}
     meta={<><span className="flex flex-wrap items-center gap-x-2 gap-y-1"><span className="max-sm:hidden"><ProjectSwatch project={project} en={en}/></span><span className={`rounded-full px-2 py-0.5 text-xs font-semibold ${badge[project.status]}`}>{c.states[project.status]}</span>{project.pinned&&<span className="font-semibold text-[#006f93]">{c.pinnedOne}</span>}<span>{period(project)}</span></span>{details(project)&&<span data-project-card-meta className="mt-0.5 block max-sm:hidden">{details(project)}</span>}</>}
     actionsLabel={`${c.more_}: ${name}`} actions={[{label:project.pinned?c.unpin:c.pin,onClick:()=>void act({action:'pin',workId:project.id,pinned:!project.pinned})},{label:c.changeManagers,onClick:()=>setManagersOf(project.id)},{label:picked?c.unselect:c.select,onClick:()=>toggleSelected(project.id)}]}/></div>
   </li>;})}</ul>}
   {error&&error.after&&<div className="mt-3">{retryBox(c.moreError,error.after)}</div>}
   {page.nextCursor!==null&&!(error&&error.after)&&<Button type="button" variant="secondary" className="mt-3" disabled={disabled||!!loading} onClick={()=>void load(page.nextCursor!)}>{c.more}</Button>}
  </div>}
 </section>;
}

