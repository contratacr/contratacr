'use client';
import {useEffect,useState,type ReactNode} from 'react';
import {useLocale} from 'next-intl';
import {ChevronRight,Plus} from 'lucide-react';
import {useAuth} from '@/hooks/use-auth';
import {navigatePro} from '@/lib/pro/navigation';
import {hubPageSchema} from '@/lib/pro/projects-hub';
import {taskCenterPlanningPageSchema} from '@/lib/pro/task-center';
import {crTodayISO} from '@/lib/time-cr';
import {ProCreate} from './pro-create';

type Row={key:string;title:string;detail:string;late?:string;open:()=>void};
/** null while loading (the block keeps its height so what is below does not jump); false when it could not load. */
type Block={total:number;rows:Row[]}|null|false;

/** One block of Inicio on phones: a tappable title with its total, «+», and at most three rows. */
function HomeList({id,title,block,onAll,onAdd,addLabel,empty}:{id:string;title:string;block:Block;onAll:()=>void;onAdd:()=>void;addLabel:string;empty:ReactNode}){
 if(block===false)return null;
 const total=block?.total??0,rows=block?.rows;
 return <section data-pro-home-list={id} className="sm:hidden">
  <div className="flex items-center gap-2">
   <h2 className="min-w-0 flex-1"><button type="button" onClick={onAll} className="flex min-h-11 items-center gap-1 text-left text-[17px] font-extrabold text-[#162543]"><span>{title}{total>0?` (${total})`:''}</span><ChevronRight aria-hidden className="h-5 w-5 shrink-0 text-[#94a3b8]"/></button></h2>
   <button type="button" onClick={onAdd} aria-label={addLabel} data-pro-write="work.write" className="grid h-11 w-11 shrink-0 place-items-center rounded-full text-[#008bb5]"><Plus aria-hidden className="h-6 w-6"/></button>
  </div>
  {!rows?<div aria-hidden className="divide-y divide-[#e8edf3]">{[0,1,2].map(n=><div key={n} className="flex h-[62px] flex-col justify-center gap-2"><span className="h-3.5 w-3/4 rounded bg-[#eef1f5]"/><span className="h-3 w-2/5 rounded bg-[#eef1f5]"/></div>)}</div>:rows.length?<ul className="divide-y divide-[#e8edf3]">{rows.map(row=><li key={row.key}><button type="button" onClick={row.open} className="block min-h-14 w-full py-2.5 text-left"><span className="block break-words text-[15px] font-semibold text-[#162543]">{row.title}</span><span className="block break-words text-[13px] text-[#52627a]">{row.detail}{row.late&&<span className="ml-2 font-semibold text-[#a34919]">{row.late}</span>}</span></button></li>)}</ul>:<p className="py-1 text-sm text-[#52627a]">{empty}</p>}
 </section>;
}

/** Projects and pending tasks on Inicio (phones). A block that cannot load is simply not shown: both have their own screen. */
function HomeWork({accountId}:{accountId:string}){
 const en=useLocale()==='en',t=(es:string,english:string)=>en?english:es;
 const [projects,setProjects]=useState<Block>(null),[tasks,setTasks]=useState<Block>(null);
 useEffect(()=>{
  // Phones only: desktop does not show these blocks, so it does not ask for them.
  if(!window.matchMedia('(max-width: 639px)').matches)return;
  const controller=new AbortController(),init={cache:'no-store' as const,headers:{'X-Pro-Expected-Actor':accountId},signal:controller.signal},english=en,today=crTodayISO();
  void fetch('/api/pro/projects-hub?statuses=&q=',init).then(async response=>{if(!response.ok)throw Error();const page=hubPageSchema.parse(await response.json());
   setProjects({total:page.counts?.all??page.items.length,rows:page.items.slice(0,3).map(item=>({key:item.id,title:item.name||(english?'Project':'Proyecto'),detail:item.client,open:()=>navigatePro('pro_agenda',{cita:item.id})}))});}).catch(()=>{if(!controller.signal.aborted)setProjects(false);});
  void fetch('/api/pro/task-center?'+new URLSearchParams({view:'planning',status:'open',timing:'all',q:''}),init).then(async response=>{if(!response.ok)throw Error();const {page}=taskCenterPlanningPageSchema.parse(await response.json());
   setTasks({total:page.counts.open,rows:page.items.slice(0,3).map(item=>({key:item.task.id,title:item.task.title,detail:item.work.service||item.work.client,late:item.task.dueDate&&item.task.dueDate<today?(english?'Overdue':'Atrasada'):undefined,open:()=>navigatePro('pro_agenda',{cita:item.work.id,vistaTrabajo:'tasks'})}))});}).catch(()=>{if(!controller.signal.aborted)setTasks(false);});
  return()=>controller.abort();
 },[accountId,en]);
 return <>
  <HomeList id="projects" title={t('Proyectos','Projects')} block={projects} onAll={()=>navigatePro('pro_projects')} onAdd={()=>navigatePro('pro_projects',{crearProyecto:'1'})} addLabel={t('Crear proyecto','Create project')} empty={t('Aquí verá sus proyectos.','Your projects show up here.')}/>
  <HomeList id="tasks" title={t('Tareas pendientes','Pending tasks')} block={tasks} onAll={()=>navigatePro('pro_tasks')} onAdd={()=>navigatePro('pro_tasks')} addLabel={t('Crear tarea','Create task')} empty={t('No tiene tareas pendientes.','No pending tasks.')}/>
 </>;
}

export function ProHomeCreate(){
 const en=useLocale()==='en';
 return <section data-pro-home-create className="space-y-3 sm:hidden"><h2 className="text-[17px] font-extrabold text-[#162543]">{en?'Create':'Crear'}</h2><ProCreate/></section>;
}
export function ProHomeWork(){
 const {user}=useAuth();
 return user?<HomeWork key={user.id} accountId={user.id}/>:null;
}
