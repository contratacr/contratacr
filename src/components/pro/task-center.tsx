'use client';
import {Input} from '@/components/ui/input';
import {Desplegable} from '@/components/ui/desplegable';
import {useHasRoute} from './use-has-route';
import {ProPhoneFilters} from './pro-phone-filters';
import {ProModal} from './modal';
import {ProRecordCard} from './record-card';
import {CardActionsMenu} from '@/components/dashboard/card-actions-menu';
import {StatusFilterTabs} from '@/components/dashboard/status-filter-tabs';
import {BarraDeLista} from '@/components/ui/barra-de-lista';
import {ClipboardList,ListChecks,Search} from 'lucide-react';

import {TaskCenterViews} from './task-center-views';
import {TaskDetailPanel} from './task-center-detail';
import {taskRowsCsv,taskRowsMatrix} from '@/lib/pro/task-center-detail';
import {useCallback,useEffect,useRef,useState} from 'react';
import {useLocale} from 'next-intl';
import {useAuth} from '@/hooks/use-auth';
import {useAppDialog} from '@/hooks/use-app-dialog';
import {Button} from '@/components/ui/button';
import {CheckSavedButton} from './check-saved-button';
import {navigatePro,replaceProParams,PRO_BEFORE_PATH_CHANGE,pushProParams,closeProStep} from '@/lib/pro/navigation';
import {crTodayISO} from '@/lib/time-cr';
import {taskCenterPlanningPageSchema,taskCenterPlanningContextSchema,taskCenterJobsPageSchema,taskCenterItemSchema,type TaskCenterPlanningContext,type TaskCenterPage,type TaskCenterItem,taskCenterOptionsSchema,type TaskCenterOptions,type TaskCenterJobsPage} from '@/lib/pro/task-center';
import {MultiJobSchedule} from './round10-jobsite';
import {TaskTemplates,type TaskTemplatesState} from './task-templates';
import {useProSearchParams} from './use-pro-search-params';
import {useProChildGuard,useProServiceRefresh} from './use-pro-child-guard';
import {createTaskCenterWrite,readTaskCenterWrite,clearTaskCenterWrite,continueTaskCenterWrite,taskCenterWriteKey,TaskCenterBusyError,TaskCenterOriginalPendingError} from '@/lib/pro/task-center-write';
import {mergeWorkTaskWrite,type WorkTaskWrite} from '@/lib/pro/work-task-recovery';
import {createTaskCenterBatch,readTaskCenterBatch,mergeTaskCenterBatch,continueTaskCenterBatch,clearTaskCenterBatch,canClearTaskCenterBatch,taskCenterBatchKey,TaskCenterBatchFailure,type TaskCenterBatch} from '@/lib/pro/task-center-batch';
import {PanelEmptyState,PanelListSkeleton} from '@/components/ui/content-loading';

const api='/api/pro/task-center';
type Status='open'|'done'|'all';
type Timing='all'|'overdue'|'today'|'upcoming';
function date(value:string,en:boolean){return new Intl.DateTimeFormat(en?'en-US':'es-CR',{dateStyle:'medium',timeZone:'UTC'}).format(new Date(value+'T12:00:00Z'));}
function workDate(value:string,en:boolean){const parsed=new Date(value);return Number.isFinite(parsed.getTime())?new Intl.DateTimeFormat(en?'en-US':'es-CR',{dateStyle:'medium',timeZone:'America/Costa_Rica'}).format(parsed):(en?'No date':'Sin fecha');}
function jobStage(stage:string,cancelled:boolean,en:boolean){if(cancelled)return en?'Cancelled':'Cancelado';return (en?{new:'New',quoting:'Preparing quote',scheduled:'Scheduled',completed:'Completed'}:{new:'Nuevo',quoting:'En cotización',scheduled:'Agendado',completed:'Finalizado'})[stage]??'';}
function matchesFilter(item:TaskCenterItem,status:Status,timing:Timing,today:string){const task=item.task;if(status!=='all'&&task.status!==status)return false;if(timing==='overdue')return task.status==='open'&&task.dueDate!==null&&task.dueDate<today;if(timing==='today')return task.dueDate===today;if(timing==='upcoming')return task.dueDate!==null&&task.dueDate>today;return true;}

// Carga inmediata (2026-11-29, docs/qa/carga-inmediata-2026-11-29.md): session, task list and job picker used plain «Cargando…» text; they now render
// the panel list skeleton (same look as business-panel.tsx).
export function TaskCenter(){const {user,loading}=useAuth(),en=useLocale()==='en';if(loading)return <PanelListSkeleton compacto rows={3}/>;if(!user)return <p role="alert">{en?'Sign in to view your tasks.':'Inicie sesión para ver sus tareas.'}</p>;return <TaskCenterSession key={user.id} accountId={user.id}/>;}
function useTaskCenterPage(accountId:string,status:Status,timing:Timing,q:string,job='',assignee=''){
 const scope=JSON.stringify({accountId,status,timing,q,job,assignee});
 const [result,setResult]=useState<{scope:string;page:TaskCenterPage|null;context:Record<string,TaskCenterPlanningContext>;loading:boolean;error:boolean}|null>(null),sequence=useRef(0),active=useRef(true),controller=useRef<AbortController|null>(null),loaded=useRef(false);
 const invalidate=useCallback(()=>{sequence.current++;loaded.current=false;controller.current?.abort();},[]);
 const load=useCallback(async(after?:string)=>{
  if(!active.current)return false;const id=++sequence.current;controller.current?.abort();const next=new AbortController();controller.current=next;setResult(old=>({scope,page:old?.scope===scope?old.page:null,context:old?.scope===scope?old.context:{},loading:true,error:false}));
  try{const response=await fetch(api+'?'+new URLSearchParams({view:'planning',status,timing,q,...job?{workId:job}:{},...assignee?{assignee}:{},...after?{after}:{}}),{cache:'no-store',headers:{'X-Pro-Expected-Actor':accountId},signal:next.signal});if(!response.ok)throw Error();const envelope=taskCenterPlanningPageSchema.parse(await response.json()),body=envelope.page,context=Object.fromEntries(envelope.context.map(item=>[item.taskId,item])),today=crTodayISO();if(body.items.some(item=>!matchesFilter(item,status,timing,today)))throw Error();if(active.current&&id===sequence.current)setResult(old=>({scope,page:after&&old?.scope===scope&&old.page?{...body,items:[...old.page.items,...body.items.filter(item=>!old.page!.items.some(prior=>prior.task.id===item.task.id))]}:body,context:after&&old?.scope===scope?{...old.context,...context}:context,loading:false,error:false}));return true;}
  catch{if(active.current&&id===sequence.current)setResult(old=>({scope,page:after&&old?.scope===scope?old.page:null,context:after&&old?.scope===scope?old.context:{},loading:false,error:true}));return false;}
  finally{if(controller.current===next){controller.current=null;if(active.current&&id===sequence.current)loaded.current=true;}}
 },[accountId,status,timing,q,job,assignee,scope]);
 useEffect(()=>{active.current=true;const timer=setTimeout(()=>void load(),0);return()=>{active.current=false;invalidate();clearTimeout(timer);};},[load,invalidate]);
 useProServiceRefresh(load);
 useEffect(()=>{const refresh=()=>{if(document.visibilityState==='visible'&&active.current&&loaded.current&&!controller.current)void load();};window.addEventListener('focus',refresh);document.addEventListener('visibilitychange',refresh);return()=>{window.removeEventListener('focus',refresh);document.removeEventListener('visibilitychange',refresh);};},[load]);
 return{...(result?.scope===scope?result:{page:null,context:{} as Record<string,TaskCenterPlanningContext>,loading:true,error:false}),load};
}
function TaskCenterSession({accountId}:{accountId:string}){
 const has=useHasRoute(),en=useLocale()==='en',params=useProSearchParams();
 const rawStatus=params.get('taskStatus'),status:Status=rawStatus==='done'||rawStatus==='all'?rawStatus:'open';
 const rawTiming=params.get('taskTiming'),requestedTiming:Timing=rawTiming==='overdue'||rawTiming==='today'||rawTiming==='upcoming'?rawTiming:'all',timing:Timing=status==='done'&&requestedTiming==='overdue'?'all':requestedTiming;
 const q=(params.get('taskSearch')??'').trim().slice(0,100),job=(params.get('taskJob')??'').slice(0,160),assignee=(params.get('taskAssignee')??'').slice(0,161),scope=JSON.stringify({accountId,status,timing,q,job,assignee});
 // Round 9: job and responsible filters (options from the server), bulk reassign.
 const [options,setOptions]=useState<TaskCenterOptions|null>(null),[optionsFailed,setOptionsFailed]=useState(0),[optionsTry,setOptionsTry]=useState(0),[reassign,setReassign]=useState<{target:string;done:number;total:number;error:string}|null>(null);

 const [templateState,setTemplateState]=useState<TaskTemplatesState>({dirty:false,busy:has('task-templates')});
 const [multiOpen,setMultiOpen]=useState(false);
 const [search,setSearch]=useState({source:q,value:q}),[picking,setPicking]=useState(false);
 const [selection,setSelection]=useState<{scope:string;items:TaskCenterItem[];context:Record<string,TaskCenterPlanningContext>}>({scope,items:[],context:{}});
 if(selection.scope!==scope)setSelection({scope,items:[],context:{}});
 const [pending,setPending]=useState<WorkTaskWrite|null>(null),[ready,setReady]=useState(false),[saving,setSaving]=useState(false),[journalError,setJournalError]=useState(false),[error,setError]=useState(''),[notice,setNotice]=useState(''),[blockedWork,setBlockedWork]=useState<string|null>(null),[originalBlockedWork,setOriginalBlockedWork]=useState<string|null>(null),[openOriginal,setOpenOriginal]=useState<string|null>(null),[exporting,setExporting]=useState(false);
 const [batch,setBatch]=useState<TaskCenterBatch|null>(null),[preparingBatch,setPreparingBatch]=useState(false);
 const current=useRef({active:true,accountId}),attempt=useRef<WorkTaskWrite|null>(null),batchAttempt=useRef<TaskCenterBatch|null>(null),lock=useRef(false),{confirm,dialogNode}=useAppDialog();
 const input=search.source===q?search.value:q,searchPending=input.trim()!==q,remote=useTaskCenterPage(accountId,status,timing,q,job,assignee),today=crTodayISO();
 // The open task lives in the address, so «Atrás» of the phone returns to the list with its search and filters.
 const openTask=params.get('tareaAbierta'),[opened,setOpened]=useState<TaskCenterItem|null>(null);
 const detail=openTask?(opened?.task.id===openTask?opened:remote.page?.items.find(item=>item.task.id===openTask)??null):null;
 const setDetail=(item:TaskCenterItem|null)=>{if(item){setOpened(item);pushProParams({tareaAbierta:item.task.id});}else closeProStep('tareaAbierta');};
 // Options load after the first list read (the list keeps priority and its own error/retry).
 const pageReady=!!remote.page;useEffect(()=>{if(!pageReady||options)return;let alive=true;fetch(api+'?view=options',{cache:'no-store',headers:{'X-Pro-Expected-Actor':accountId}}).then(r=>r.ok?r.json():null).then(body=>{const parsed=taskCenterOptionsSchema.safeParse(body);if(!alive)return;if(parsed.success)setOptions(parsed.data);else setOptionsFailed(optionsTry+1);}).catch(()=>{if(alive)setOptionsFailed(optionsTry+1);});return()=>{alive=false;};},[accountId,pageReady,options,optionsTry]);
 const selected=selection.scope===scope&&!searchPending?selection.items:[],templateExternalBlocked=!ready||saving||!!pending||!!batch||journalError||exporting||preparingBatch,guarded=templateExternalBlocked||templateState.dirty||templateState.busy;
 const leaveNotice=useCallback(()=>setError(en?'Check the pending task change before leaving.':'Compruebe el cambio pendiente de la tarea antes de salir.'),[en]);
 useProChildGuard(guarded&&!openOriginal,leaveNotice);
 useEffect(()=>{if(!openOriginal)return;const target=window.location.pathname+'?'+new URLSearchParams({tab:'pro_agenda',cita:openOriginal,vistaTrabajo:'tasks'});const protect=(event:Event)=>{if((event as CustomEvent<{path:string}>).detail?.path!==target){event.preventDefault();leaveNotice();}};window.addEventListener(PRO_BEFORE_PATH_CHANGE,protect);navigatePro('pro_agenda',{cita:openOriginal,vistaTrabajo:'tasks'});if(window.location.pathname+window.location.search!==target)queueMicrotask(()=>{if(current.current.active){setOpenOriginal(null);leaveNotice();}});return()=>window.removeEventListener(PRO_BEFORE_PATH_CHANGE,protect);},[openOriginal,leaveNotice]);
 useEffect(()=>{current.current={active:true,accountId};return()=>{current.current.active=false;};},[accountId]);
 const restore=useCallback((diskOnly=false)=>{try{const stored=readTaskCenterWrite(localStorage,accountId),storedBatch=readTaskCenterBatch(localStorage,accountId),record=diskOnly?stored:attempt.current?mergeWorkTaskWrite(attempt.current,stored):stored,queue=diskOnly?storedBatch:batchAttempt.current?mergeTaskCenterBatch(batchAttempt.current,storedBatch):storedBatch;if(record&&queue)throw Error('Conflicting task-center operations');attempt.current=record;batchAttempt.current=queue;setPending(record);setBatch(queue);setJournalError(false);setReady(true);}catch{setJournalError(true);setError(en?'Could not read the saved task change. Retry recovery before making changes.':'No se pudo leer el cambio guardado. Reintente la recuperación antes de hacer cambios.');}},[accountId,en]);
 useEffect(()=>{const timer=setTimeout(()=>restore(),0),storage=(event:StorageEvent)=>{if(event.key===null||event.key===taskCenterWriteKey(accountId)||event.key===taskCenterBatchKey(accountId))restore();};window.addEventListener('storage',storage);return()=>{clearTimeout(timer);window.removeEventListener('storage',storage);};},[accountId,restore]);
 useEffect(()=>{if(!searchPending||guarded)return;const timer=setTimeout(()=>replaceProParams({taskSearch:input.trim()||null}),250);return()=>clearTimeout(timer);},[input,searchPending,guarded]);
 function resetSelection(){setSelection({scope,items:[],context:{}});}
 function filters(nextStatus:Status,nextTiming:Timing){if(guarded||lock.current)return;resetSelection();replaceProParams({taskStatus:nextStatus==='open'?null:nextStatus,taskTiming:nextStatus==='done'&&nextTiming==='overdue'||nextTiming==='all'?null:nextTiming,taskSearch:input.trim()||null});}
 function clear(){if(guarded||lock.current)return;resetSelection();setSearch({source:q,value:''});replaceProParams({taskTiming:null,taskSearch:null,taskJob:null,taskAssignee:null});}
 function filterBy(name:'taskJob'|'taskAssignee',value:string){if(guarded||lock.current)return;resetSelection();replaceProParams({[name]:value||null});}
 // Round 9: reassign the selected tasks one by one through the single task writer (history, revision
 // check). A conflict stops the run: nothing is overwritten; the list reloads to show the current state.
 async function runReassign(target:string){
  if(guarded||lock.current||!selected.length||reassign&&!reassign.error)return;const tasks=selected.map(item=>taskCenterItemSchema.parse(item).task);let done=0;setReassign({target,done,total:tasks.length,error:''});
  for(const task of tasks){
   if(task.assignee.trim()===target.trim()){done++;setReassign({target,done,total:tasks.length,error:''});continue;}
   try{const response=await fetch('/api/pro/work-tasks',{method:'POST',headers:{'Content-Type':'application/json','X-Pro-Expected-Actor':accountId},body:JSON.stringify({action:'update',actionId:crypto.randomUUID(),workId:task.workId,taskId:task.id,revision:task.revision,title:task.title,details:task.details,dueDate:task.dueDate,assignee:target})});
    if(!response.ok){setReassign({target,done,total:tasks.length,error:response.status===409?(en?'A task changed elsewhere. The others were not changed; review the list and retry.':'Una tarea cambió en otro lugar. Las demás no se cambiaron; revise la lista y reintente.'):(en?'Could not reassign.':'No se pudo reasignar.')});await remote.load();return;}}
   catch{setReassign({target,done,total:tasks.length,error:en?'Could not reassign.':'No se pudo reasignar.'});return;}
   done++;setReassign({target,done,total:tasks.length,error:''});
  }
  resetSelection();await remote.load();setReassign(null);setNotice(en?`${done} ${done===1?'task reassigned':'tasks reassigned'}.`:`${done} ${done===1?'tarea reasignada':'tareas reasignadas'}.`);
 }
 function chooseJob(){if(guarded||lock.current)return;if(searchPending)replaceProParams({taskSearch:input.trim()||null});setPicking(true);}
 // «Crear → Tarea» arrives with ?nuevaTarea=1: go straight to choosing the project, as the «+» button does.
 const wantsNew=params.get('nuevaTarea')==='1';
 useEffect(()=>{if(!wantsNew||guarded)return;const timer=setTimeout(()=>{replaceProParams({nuevaTarea:null});setPicking(true);},0);return()=>clearTimeout(timer);},[wantsNew,guarded]);
 function toggle(item:TaskCenterItem){if(guarded||lock.current)return;const found=selected.some(row=>row.task.id===item.task.id);if(!found&&selected.length>=100){setError(en?'Select up to 100 tasks at a time.':'Seleccione hasta 100 tareas a la vez.');return;}const metadata=remote.context[item.task.id];if(!found&&!metadata){setError(en?'Refresh the tasks before selecting.':'Actualice las tareas antes de seleccionar.');return;}const captured=metadata?taskCenterPlanningContextSchema.parse(metadata):null;setSelection(old=>{const rows=old.scope===scope?old.items:[],context=old.scope===scope?old.context:{};if(rows.some(row=>row.task.id===item.task.id))return{scope,items:rows.filter(row=>row.task.id!==item.task.id),context:Object.fromEntries(Object.entries(context).filter(([id])=>id!==item.task.id))};if(rows.length>=100||!captured)return old;return{scope,items:[...rows,taskCenterItemSchema.parse(item)],context:{...context,[item.task.id]:captured}};});setError('');}
 async function exportPdf(){
  if(guarded||lock.current||!selected.length)return;
  const captured=selected.map(item=>taskCenterItemSchema.parse(item)),capturedPath=window.location.pathname+window.location.search,capturedAccount=accountId;
  lock.current=true;setExporting(true);setError('');setNotice('');
  const valid=()=>current.current.active&&current.current.accountId===capturedAccount&&window.location.pathname+window.location.search===capturedPath&&!attempt.current&&!batchAttempt.current;
  try{const capturedPlanning=captured.map(item=>taskCenterPlanningContextSchema.parse(selection.context[item.task.id]));const {createTaskCenterPdf}=await import('@/lib/pro/task-center-export');if(!valid())return;const blob=await createTaskCenterPdf(captured,{english:en,currentAccount:()=>current.current.active?current.current.accountId:undefined,accountId:capturedAccount,planning:capturedPlanning});if(!valid())return;const {saveFile}=await import('@/lib/file-download');if(!valid())return;await saveFile(blob,(en?'contratacr-tasks-':'contratacr-tareas-')+crTodayISO()+'.pdf');if(valid())setNotice(en?'PDF prepared.':'PDF preparado.');}catch{if(current.current.active)setError(en?'Could not prepare the PDF. Try again.':'No se pudo preparar el PDF. Reintente.');}finally{lock.current=false;if(current.current.active)setExporting(false);}
 }
 async function exportCsv(){
  if(guarded||!selected.length)return;
  const rows=selected.map(item=>{const c=selection.context[item.task.id],a=c?.assignment;return{title:item.task.title,job:item.work.service,customer:item.work.client,dueDate:item.task.dueDate,status:item.task.status,assignee:a?.name||item.task.assignee,phase:c?.plan?.phaseName??null,plannedStart:c?.plan?.plannedStart??null,plannedEnd:c?.plan?.plannedEnd??null};});
  try{const {saveFile}=await import('@/lib/file-download');await saveFile(new Blob([taskRowsCsv(rows,en)],{type:'text/csv;charset=utf-8'}),(en?'contratacr-tasks-':'contratacr-tareas-')+crTodayISO()+'.csv');setNotice(en?'CSV prepared.':'CSV preparado.');}
  catch{setError(en?'Could not prepare the CSV. Try again.':'No se pudo preparar el CSV. Reintente.');}
 }
 async function exportXlsx(){
  if(guarded||!selected.length)return;
  const rows=selected.map(item=>{const c=selection.context[item.task.id],a=c?.assignment;return{title:item.task.title,job:item.work.service,customer:item.work.client,dueDate:item.task.dueDate,status:item.task.status,assignee:a?.name||item.task.assignee,phase:c?.plan?.phaseName??null,plannedStart:c?.plan?.plannedStart??null,plannedEnd:c?.plan?.plannedEnd??null};});
  try{const {xlsxFromRows,XLSX_MIME}=await import('@/lib/pro/xlsx-lite');const {saveFile}=await import('@/lib/file-download');await saveFile(new Blob([xlsxFromRows(taskRowsMatrix(rows,en),en?'Tasks':'Tareas') as BlobPart],{type:XLSX_MIME}),(en?'contratacr-tasks-':'contratacr-tareas-')+crTodayISO()+'.xlsx');setNotice(en?'Excel file prepared.':'Archivo de Excel preparado.');}
  catch{setError(en?'Could not prepare the Excel file. Try again.':'No se pudo preparar el archivo de Excel. Reintente.');}
 }
 async function changeTask(item?:TaskCenterItem){
  if(lock.current||!current.current.active||!ready||journalError||exporting||batchAttempt.current||item&&(saving||pending))return;
  lock.current=true;setSaving(true);setError('');setNotice('');setBlockedWork(null);setOriginalBlockedWork(null);resetSelection();let checkpointed=false;
  try{
   const stored=readTaskCenterWrite(localStorage,accountId);let record=attempt.current?mergeWorkTaskWrite(attempt.current,stored):stored;
   if(item){record=createTaskCenterWrite({accountId,task:item.task,action:item.task.status==='open'?'complete':'reopen',localStore:localStorage,sessionStore:sessionStorage});}
   if(!record)throw Error('No pending task');
   const captured=record;
   const result=await continueTaskCenterWrite({store:localStorage,attempt:captured,request:fetch,currentAccount:()=>current.current.active?current.current.accountId:undefined,currentWork:()=>current.current.active?captured.workId:undefined,onCheckpoint:value=>{checkpointed=true;attempt.current=value;if(current.current.active)setPending(value);}});
   if(!current.current.active)return;
   await clearTaskCenterWrite(localStorage,result.attempt);
   if(!current.current.active)return;attempt.current=null;setPending(null);setJournalError(false);
   if(result.status==='rejected'){setError(result.reason==='photo_required'?(en?'This item requires a photo. Add it in the project, under Punch list, before completing it.':'Este pendiente exige una foto. Agréguela dentro del proyecto, en Detalles por terminar, antes de completarlo.'):result.code===409?(en?'The task changed. Refresh the list before trying again.':'La tarea cambió. Actualice la lista antes de volver a intentar.'):(en?'The task was not changed. Review it in the project.':'La tarea no cambió. Revísela dentro del proyecto.'));setBlockedWork(captured.workId);}
   else setNotice(result.task.revision>(result.attempt.task?.revision??0)?(en?'Save confirmed. The task has more recent changes.':'Guardado comprobado. La tarea tiene cambios más recientes.'):JSON.parse(captured.body).action==='complete'?(en?'Task completed.':'Tarea completada.'):(en?'Task reopened.':'Tarea reabierta.'));
   await remote.load();
  }catch(cause){
   if(!current.current.active)return;
   if(cause instanceof TaskCenterOriginalPendingError){setBlockedWork(cause.workId);setOriginalBlockedWork(cause.workId);setError(en?'This project has a pending change or draft. Open the project to finish it first.':'Este proyecto tiene un cambio o borrador pendiente. Ábralo para terminarlo primero.');}
   else if(cause instanceof TaskCenterBusyError){restore(!checkpointed&&!attempt.current);setError(en?'Another task change may be in progress. Check the saved change, or open the project if none is pending.':'Puede haber otro cambio de tarea en curso. Compruebe el cambio guardado o abra el proyecto si no hay ninguno pendiente.');if(item)setBlockedWork(item.work.id);}
   else if(attempt.current){setPending(attempt.current);setError(en?'Check the saved result before continuing.':'Compruebe el guardado antes de continuar.');}
   else{setJournalError(true);setError(en?'Could not verify the saved task state. Retry recovery before continuing.':'No se pudo comprobar el estado guardado. Reintente la recuperación antes de continuar.');}
  }finally{lock.current=false;if(current.current.active)setSaving(false);}
 }
 async function startBatch(action:'complete'|'reopen'){
  if(guarded||lock.current||!selected.length||!selected.every(item=>item.task.status===(action==='complete'?'open':'done')))return;
  const tasks=selected.map(item=>taskCenterItemSchema.parse(item).task),capturedPath=window.location.pathname+window.location.search;
  lock.current=true;setPreparingBatch(true);let approved=false;
  try{const answer=await confirm({title:action==='complete'?(en?'Complete selected tasks?':'¿Completar las tareas seleccionadas?'):(en?'Reopen selected tasks?':'¿Reabrir las tareas seleccionadas?'),description:en?`${tasks.length===1?'1 task will':tasks.length+' tasks will'} be updated. If interrupted, you can continue without repeating confirmed changes.`:`${tasks.length===1?'Se actualizará 1 tarea':'Se actualizarán '+tasks.length+' tareas'}. Si la lista se interrumpe, podrá continuar sin repetir los cambios comprobados.`,confirmLabel:action==='complete'?(en?'Complete selected':'Completar seleccionadas'):(en?'Reopen selected':'Reabrir seleccionadas'),cancelLabel:en?'Cancel':'Cancelar'});approved=answer.confirmed&&current.current.active&&current.current.accountId===accountId&&window.location.pathname+window.location.search===capturedPath;}
  finally{lock.current=false;if(current.current.active)setPreparingBatch(false);}
  if(approved)await runBatch({tasks,action});
 }
 async function runBatch(fresh?:{tasks:TaskCenterItem['task'][];action:'complete'|'reopen'}){
  if(lock.current||!current.current.active||!ready||journalError||exporting||attempt.current||fresh&&batchAttempt.current)return;
  lock.current=true;setSaving(true);setError('');setNotice('');setBlockedWork(null);setOriginalBlockedWork(null);let checkpointed=false;
  try{
   const disk=readTaskCenterBatch(localStorage,accountId);let queue=batchAttempt.current?mergeTaskCenterBatch(batchAttempt.current,disk):disk;
   if(fresh)queue=createTaskCenterBatch({accountId,tasks:fresh.tasks,action:fresh.action,localStore:localStorage,sessionStore:sessionStorage});
   if(!queue)throw Error('No pending task list');
   const result=await continueTaskCenterBatch({store:localStorage,sessionStore:sessionStorage,batch:queue,request:fetch,currentAccount:()=>current.current.active?current.current.accountId:undefined,onCheckpoint:value=>{checkpointed=true;batchAttempt.current=value;if(current.current.active){setBatch(value);resetSelection();}}});
   if(!current.current.active)return;batchAttempt.current=result;setBatch(result);resetSelection();
   if(result.status==='conflict')setError(en?'A task changed. The list stopped; earlier confirmed changes are preserved.':'Una tarea cambió. La lista se detuvo.');

   await remote.load();
  }catch(cause){
   if(!current.current.active)return;
   if(cause instanceof TaskCenterOriginalPendingError){setBlockedWork(cause.workId);setOriginalBlockedWork(cause.workId);setError(en?'This project has a pending change or draft. Open the project to finish it first.':'Este proyecto tiene un cambio o borrador pendiente. Ábralo para terminarlo primero.');}
   else if(cause instanceof TaskCenterBusyError){restore(!checkpointed&&!batchAttempt.current);setError(en?'Another task change may be in progress. Check the saved list before continuing.':'Puede haber otro cambio de tarea en curso. Compruebe la lista guardada antes de continuar.');}
   else if(cause instanceof TaskCenterBatchFailure){batchAttempt.current=cause.batch;setBatch(cause.batch);if(cause.kind==='job'){setOriginalBlockedWork(cause.workId??null);setBlockedWork(cause.workId??null);setError(en?'This project has a pending change or draft. Open the original project to finish it first.':'Este proyecto tiene un cambio o borrador pendiente. Abra el proyecto original para terminarlo primero.');}else{if(cause.kind==='storage')setJournalError(true);setError(en?'Check the task list before continuing.':'Compruebe la lista antes de continuar.');}}
   else if(batchAttempt.current){setBatch(batchAttempt.current);setError(en?'Check the task list before continuing.':'Compruebe la lista antes de continuar.');}
   else{setJournalError(true);setError(en?'Could not verify the task list. Retry recovery before continuing.':'No se pudo comprobar la lista de tareas. Reintente la recuperación antes de continuar.');}
  }finally{lock.current=false;if(current.current.active)setSaving(false);}
 }
 async function closeBatch(){
  const queue=batchAttempt.current;if(!queue||lock.current||saving||!canClearTaskCenterBatch(queue))return;
  if(queue.status==='pending'){lock.current=true;let approved=false;try{const answer=await confirm({tone:'danger',title:en?'Stop this task list?':'¿Detener esta lista de tareas?',description:en?'Tasks not yet processed will not be changed.':'Las tareas que faltan no se cambiarán.',confirmLabel:en?'Cancel batch':'Cancelar lista',cancelLabel:en?'Keep list':'Conservar lista'});approved=answer.confirmed&&current.current.active;}finally{lock.current=false;}if(!approved)return;}
  lock.current=true;setSaving(true);setError('');
  try{let retained=queue;if(queue.status!=='pending'){retained=await continueTaskCenterBatch({store:localStorage,sessionStore:sessionStorage,batch:queue,request:fetch,currentAccount:()=>current.current.active?current.current.accountId:undefined,onCheckpoint:value=>{batchAttempt.current=value;if(current.current.active)setBatch(value);}});if(!current.current.active)return;}await clearTaskCenterBatch(localStorage,retained);if(!current.current.active)return;batchAttempt.current=null;setBatch(null);setOriginalBlockedWork(null);setBlockedWork(null);setJournalError(false);resetSelection();setNotice(queue.status==='pending'?(en?'Task list stopped.':'Lista detenida.'):(en?'Summary closed.':'Resumen cerrado.'));await remote.load();}
  catch{if(current.current.active)setError(en?'Could not close the saved list. Retry without changing it.':'No se pudo cerrar la lista guardada. Reintente sin cambiarla.');}
  finally{lock.current=false;if(current.current.active)setSaving(false);}
 }

 const hasFilters=timing!=='all'||input.trim()!==''||!!job||!!assignee;
 const emptyText=status==='done'?(en?'No completed tasks yet.':'Todavía no hay tareas completadas.'):status==='all'?(en?'No tasks yet.':'Todavía no hay tareas.'):(en?'No pending tasks yet.':'Todavía no hay tareas pendientes.');
 const stage=(item:TaskCenterItem)=>jobStage(item.work.stage,item.work.cancelled,en),title=(item:TaskCenterItem)=>item.work.service||(en?'Untitled project':'Proyecto sin título'),customer=(item:TaskCenterItem)=>item.work.client||(en?'No customer':'Sin cliente');
 const openWork=(id:string,taskStatus?:'open'|'done')=>{if(!lock.current&&originalBlockedWork===id&&(pending?.workId===id||batch?.items[batch.index]?.attempt.workId===id)&&!journalError){setOpenOriginal(id);return;}if(!guarded&&!lock.current)navigatePro('pro_agenda',{cita:id,vistaTrabajo:'tasks',...taskStatus?{workTaskStatus:taskStatus}:{}});};
 const overdue=(item:TaskCenterItem)=>item.task.status==='open'&&!!item.task.dueDate&&item.task.dueDate<today;
 const taskDate=(item:TaskCenterItem)=>item.task.dueDate?<><time dateTime={item.task.dueDate}>{date(item.task.dueDate,en)}</time>{overdue(item)&&<span className="font-semibold text-[#a34919]"> · {en?'Overdue':'Atrasada'}</span>}</>:<span className="text-[#68778d]">{en?'No date':'Sin fecha'}</span>;
 const checkbox=(item:TaskCenterItem)=><input type="checkbox" aria-label={(en?'Select task: ':'Seleccionar tarea: ')+item.task.title} checked={selected.some(row=>row.task.id===item.task.id)} disabled={guarded} onChange={()=>toggle(item)} className="mt-0.5 h-5 w-5 shrink-0 accent-[#009fd9]"/>;
 const banner=<>{notice&&<p role="status" className="text-sm text-[#175b42]">{notice}</p>}{error&&<div role="alert" className="space-y-2 text-sm text-red-700"><p>{error}</p>{blockedWork&&!guarded&&<Button type="button" variant="secondary" onClick={()=>openWork(blockedWork)}>{en?'Open project':'Abrir proyecto'}</Button>}</div>}{(pending||journalError)&&!batch&&<div data-task-center-recovery className="space-y-3 rounded-xl border border-[#d7e1ea] bg-[#f3f8fb] p-4">{pending&&<><p className="font-semibold">{pending.baseline?.title||(en?'Pending task change':'Cambio de tarea pendiente')}</p><p className="text-sm">{en?'Check this task change before continuing.':'Compruebe este cambio de tarea antes de continuar.'}</p><CheckSavedButton type="button" disabled={saving||journalError} onClick={()=>void changeTask()}>{en?'Check saved result':'Comprobar guardado'}</CheckSavedButton>{originalBlockedWork===pending.workId&&!journalError&&<Button type="button" variant="secondary" disabled={saving} onClick={()=>openWork(pending.workId)}>{en?'Open original project':'Abrir proyecto original'}</Button>}</>}{journalError&&<Button type="button" variant="secondary" disabled={saving} onClick={()=>restore()}>{en?'Retry recovery':'Reintentar recuperación'}</Button>}</div>}</>;
 const batchProgress=batch?.items.filter(item=>item.result?.status==='confirmed').length??0;
 const batchBanner=batch&&<div data-task-center-batch className="space-y-3 rounded-2xl border border-[#d7e1ea] bg-[#f3f8fb] p-4"><h2 className="font-semibold">{batch.action==='complete'?(en?'Complete selected tasks':'Completar tareas seleccionadas'):(en?'Reopen selected tasks':'Reabrir tareas seleccionadas')}</h2><p role="status" className="text-sm font-semibold">{batchProgress}/{batch.items.length} {en?'tasks updated':(batch.items.length===1?'tarea actualizada':'tareas actualizadas')}</p>{(batch.status==='pending'||batch.status==='conflict')&&batch.items[batch.index]&&<p className="break-words text-sm text-[#52627a]">{batch.status==='conflict'&&(en?'Review task: ':'Revisar tarea: ')}{batch.items[batch.index].attempt.baseline?.title}</p>}{batch.status==='conflict'&&<p className="text-sm">{en?'The remaining tasks were not processed. Review the changed task before starting another list.':'Las tareas restantes no se procesaron. Revise la tarea que cambió antes de iniciar otra lista.'}</p>}{batch.status==='completed'&&<p className="text-sm">{en?'All changes in this list were checked.':'Se comprobaron todos los cambios de esta lista.'}</p>}<div className="flex flex-wrap gap-2">{batch.status==='pending'&&<Button type="button" disabled={saving||journalError} onClick={()=>void runBatch()}>{en?'Continue batch':'Continuar lista'}</Button>}{canClearTaskCenterBatch(batch)&&<Button type="button" variant="secondary" disabled={saving||journalError} onClick={()=>void closeBatch()}>{batch.status==='pending'?(en?'Cancel batch':'Cancelar lista'):(en?'Close summary':'Cerrar resumen')}</Button>}{batch.status==='pending'&&originalBlockedWork===batch.items[batch.index]?.attempt.workId&&!journalError&&<Button type="button" variant="secondary" disabled={saving} onClick={()=>openWork(originalBlockedWork)}>{en?'Open original project':'Abrir proyecto original'}</Button>}{journalError&&<Button type="button" variant="secondary" disabled={saving} onClick={()=>restore()}>{en?'Retry recovery':'Reintentar recuperación'}</Button>}</div></div>;
 const allSelectedOpen=selected.length>0&&selected.every(item=>item.task.status==='open'),allSelectedDone=selected.length>0&&selected.every(item=>item.task.status==='done');

 if(picking)return <section data-task-center className="min-w-0 space-y-4">{banner}{batchBanner}<JobPicker accountId={accountId} disabled={guarded} onCancel={()=>{if(!guarded)setPicking(false);}}/>{dialogNode}</section>;
 const loading=searchPending||remote.loading,page=searchPending?null:remote.page;
 // The ONE main action, in the list bar of the visual contract: wide on a phone, on the right on a computer.
 const addTask=<BarraDeLista accion={{etiqueta:en?'New task':'Nueva tarea',onClick:chooseJob,disabled:guarded}}/>;
 const taskTools=has('task-templates')&&<TaskTemplates selected={selected} externalBlocked={templateExternalBlocked} onStateChange={setTemplateState} onApplied={()=>{resetSelection();void remote.load();}}/>;
 const scheduleToggle=has('schedule-links')&&<Button type="button" variant="secondary" className="w-full sm:w-auto" data-multi-schedule-toggle aria-expanded={multiOpen} onClick={()=>setMultiOpen(v=>!v)}>{en?'Schedule of all projects':'Cronograma de todos los proyectos'}</Button>;
 const statusTabs=<fieldset disabled={guarded} aria-label={en?'Task status':'Estado de tareas'} className="min-w-0 border-0 p-0"><StatusFilterTabs tabs={[{id:'open'},{id:'done'},{id:'all'}]} value={status} onChange={value=>filters(value as Status,timing)} labelFor={value=>value==='open'?(en?'Pending':'Pendientes'):value==='done'?(en?'Completed':'Completadas'):(en?'All':'Todas')} variant="pills" limpiable={false}/></fieldset>;
 const searchInput=<Input type="search" leftIcon={<Search aria-hidden className="h-5 w-5"/>} aria-label={en?'Search tasks':'Buscar tareas'} placeholder={en?'Search tasks':'Buscar tareas'} disabled={guarded} maxLength={100} value={input} onChange={event=>{if(lock.current||guarded)return;resetSelection();setSearch({source:q,value:event.target.value});}} onKeyDown={event=>{if(event.key==='Enter'&&!event.nativeEvent.isComposing&&!guarded&&!lock.current){event.preventDefault();replaceProParams({taskSearch:input.trim()||null});}}}/>;
 const taskFilters=<>
  <TaskCenterViews accountId={accountId} current={{status,timing,q,job,assignee}} disabled={guarded||searchPending} onApply={view=>{if(guarded||lock.current)return;resetSelection();setSearch({source:view.q,value:view.q});replaceProParams({taskStatus:view.status==='open'?null:view.status,taskTiming:view.timing==='all'?null:view.timing,taskSearch:view.q||null,taskJob:view.job||null,taskAssignee:view.assignee||null});}}/>
  {optionsFailed>0&&!options&&<div role="alert" data-task-options-error className="flex flex-wrap items-center gap-2 text-sm text-red-700"><p>{en?'The project and assignee filters could not be loaded.':'No se pudieron cargar los filtros de proyecto y responsable.'}</p><Button type="button" variant="secondary" onClick={()=>{setOptionsFailed(0);setOptionsTry(optionsTry+1);}}>{en?'Retry':'Reintentar'}</Button></div>}
  <div className="flex flex-wrap items-end gap-3"><label className="block min-w-0 flex-1 basis-[11rem] text-sm font-medium sm:max-w-xs text-[#374151]">{en?'Date':'Fecha'}<span className="mt-1 block font-normal"><Desplegable aria-label={en?'Date':'Fecha'} disabled={guarded} value={timing} onChange={event=>filters(status,event.target.value as Timing)}><option value="all">{en?'All dates':'Todas las fechas'}</option><option value="overdue" disabled={status==='done'}>{en?'Overdue':'Atrasadas'}</option><option value="today">{en?'Today':'Hoy'}</option><option value="upcoming">{en?'Upcoming':'Próximas'}</option></Desplegable></span></label><label className="block min-w-0 flex-1 basis-[11rem] text-sm font-medium sm:max-w-xs text-[#374151]">{en?'Project':'Proyecto'}<span className="mt-1 block font-normal"><Desplegable aria-label={en?'Project':'Proyecto'} disabled={guarded} value={job} onChange={event=>filterBy('taskJob',event.target.value)}><option value="">{en?'All projects':'Todos los proyectos'}</option>{job&&!options?.jobs.some(row=>row.id===job)&&<option value={job}>{en?'Selected project':'Proyecto seleccionado'}</option>}{options?.jobs.map(row=><option key={row.id} value={row.id}>{row.service}{row.client?' · '+row.client:''}</option>)}</Desplegable></span></label><label className="block min-w-0 flex-1 basis-[11rem] text-sm font-medium sm:max-w-xs text-[#374151]">{en?'Assignee':'Responsable'}<span className="mt-1 block font-normal"><Desplegable aria-label={en?'Assignee':'Responsable'} disabled={guarded} value={assignee} onChange={event=>filterBy('taskAssignee',event.target.value)}><option value="">{en?'Anyone':'Cualquiera'}</option><option value="~none">{en?'Unassigned':'Sin responsable'}</option>{assignee&&assignee!=='~none'&&!options?.assignees.includes(assignee)&&<option value={assignee}>{assignee}</option>}{options?.assignees.map(name=><option key={name} value={name}>{name}</option>)}</Desplegable></span></label></div>
 </>;
 return <section data-task-center aria-label={en?'Business tasks':'Tareas del negocio'} className="min-w-0 space-y-4">
  {multiOpen&&has('schedule-links')&&<MultiJobSchedule actor={accountId}/>}
  {!!selected.length&&<div data-task-center-selection className="space-y-3 rounded-2xl border border-[#bfe3f5] bg-[#f3fafd] p-4 text-sm"><div className="flex items-center justify-between gap-2"><p className="font-semibold">{selected.length} {en?(selected.length===1?'task selected':'tasks selected'):(selected.length===1?'tarea seleccionada':'tareas seleccionadas')}</p><CardActionsMenu key={String(guarded)} keyboardNavigation label={en?'Selection options':'Opciones de la selección'} actions={guarded?[]:[{label:en?'Export PDF':'Exportar PDF',onClick:()=>void exportPdf()},{label:en?'Export CSV':'Exportar CSV',onClick:()=>void exportCsv()},{label:en?'Export Excel':'Exportar Excel',onClick:()=>void exportXlsx()}]}/></div>
   {exporting&&<p role="status">{en?'Preparing PDF…':'Preparando PDF…'}</p>}
   <label className="flex min-w-0 items-center gap-2"><span className="sr-only">{en?'Reassign selected to':'Reasignar seleccionadas a'}</span><span className="mt-1 block font-normal"><Desplegable data-task-center-reassign aria-label={en?'Reassign selected to':'Reasignar seleccionadas a'} disabled={guarded||!!reassign&&!reassign.error} value="" onChange={event=>{const value=event.target.value;if(value)void runReassign(value==='~none'?'':value);}}><option value="">{en?'Reassign to…':'Reasignar a…'}</option><option value="~none">{en?'No assignee':'Sin responsable'}</option>{options?.assignees.map(name=><option key={name} value={name}>{name}</option>)}</Desplegable></span></label>
   <div className="flex flex-wrap gap-2"><Button type="button" variant="secondary" disabled={guarded} onClick={resetSelection}>{en?'Clear selection':'Quitar selección'}</Button>{allSelectedOpen&&<Button type="button" disabled={guarded} onClick={()=>void startBatch('complete')}>{en?'Complete selected':'Completar seleccionadas'}</Button>}{allSelectedDone&&<Button type="button" disabled={guarded} onClick={()=>void startBatch('reopen')}>{en?'Reopen selected':'Reabrir seleccionadas'}</Button>}</div>
   {!allSelectedOpen&&!allSelectedDone&&<p className="text-xs text-[#52627a]">{en?'Select pending and completed tasks separately to change their status.':'Seleccione pendientes o completadas por separado para cambiar su estado.'}</p>}</div>}
  {reassign&&<div data-task-center-reassign-progress role={reassign.error?'alert':'status'} className="space-y-2 rounded-2xl border border-[#d7e1ea] bg-[#f3f8fb] p-4 text-sm"><p className="font-semibold">{en?`Reassigning to ${reassign.target||'no assignee'}: ${reassign.done} of ${reassign.total}`:`Reasignando a ${reassign.target||'sin responsable'}: ${reassign.done} de ${reassign.total}`}</p><progress className="block h-2 w-full" max={reassign.total} value={reassign.done}/>{reassign.error&&<><p className="text-red-700">{reassign.error}</p><Button type="button" variant="secondary" onClick={()=>setReassign(null)}>{en?'Close':'Cerrar'}</Button></>}</div>}
  {detail&&<ProModal open mobilePresentation="fullscreen" title={en?'Task':'Tarea'} closeLabel={en?'Back to tasks':'Volver a Tareas'} onClose={()=>setDetail(null)} footer={<><Button type="button" variant="secondary" disabled={guarded} onClick={()=>{openWork(detail.work.id,detail.task.status);}}>{en?'Open project':'Abrir proyecto'}</Button><Button type="button" data-pro-task-primary className="min-w-0 flex-1" disabled={guarded||remote.loading} onClick={()=>{const item=detail;setDetail(null);void changeTask(item);}}>{detail.task.status==='open'?(en?'Complete task':'Completar tarea'):(en?'Reopen task':'Reabrir tarea')}</Button></>}>
   <div data-pro-detail-head className="mb-4 space-y-2 border-b border-[#e8edf3] pb-4"><span className="inline-block rounded-full bg-[#eaf7fb] px-3 py-1 text-xs font-bold text-[#00719a]">{detail.task.status==='done'?(en?'Completed':'Completada'):overdue(detail)?(en?'Overdue':'Atrasada'):(en?'Pending':'Pendiente')}</span><h3 className="break-words text-xl font-bold">{detail.task.title}</h3><p className="break-words text-[15px] font-semibold">{title(detail)}</p><p className="break-words text-sm text-[#52627a]">{customer(detail)}</p><p className="text-sm">{taskDate(detail)}</p><TaskAssignment context={remote.context[detail.task.id]} legacy={detail.task.assignee} en={en}/><TaskPlanning context={remote.context[detail.task.id]} en={en}/></div>
   <TaskDetailPanel key={detail.task.id} accountId={accountId} workId={detail.work.id} taskId={detail.task.id}/>
  </ProModal>}
  {banner}{batchBanner}
  {addTask}
  {statusTabs}
  <ProPhoneFilters onClear={clear} active={[timing!=='all',job,assignee].filter(Boolean).length} leading={searchInput}>
  {taskFilters}
  </ProPhoneFilters>
  {/* Visible with the sheet closed: one tap back to the whole list. */}
  {hasFilters&&<Button type="button" variant="ghost" disabled={guarded} onClick={clear}>{en?'Clear filters':'Limpiar filtros'}</Button>}
  {/* Actions, not filters: outside the sheet, so their windows open over the page. */}
  {(taskTools||scheduleToggle)&&<div className="flex flex-col gap-2 sm:flex-row sm:flex-wrap">{taskTools}{scheduleToggle}</div>}
  {!searchPending&&remote.error?<div role="alert" className="space-y-3 rounded-xl border border-[#d7e1ea] bg-white p-4"><p>{en?'Could not load tasks. Retry to refresh the list.':'No se pudieron cargar las tareas. Reintente para actualizar la lista.'}</p><Button type="button" variant="secondary" disabled={remote.loading||guarded} onClick={()=>void remote.load()}>{en?'Retry':'Reintentar'}</Button></div>:loading&&!page?<PanelListSkeleton compacto rows={3}/>:page&&!page.items.length?<PanelEmptyState icon={ListChecks} tamano="compacto" title={hasFilters?(en?'No tasks match these filters.':'No hay tareas con estos filtros.'):emptyText}/>:null}
  {!remote.error&&page&&!!page.items.length&&<>
   <ul data-task-center-cards className="space-y-2">{page.items.map(item=>{const picked=selected.some(row=>row.task.id===item.task.id);return <li key={item.task.id} data-task-center-item={item.task.id} data-task-center-overdue={overdue(item)?'':undefined} className="flex min-w-0 items-center gap-2">{selected.length>0&&<span className="grid h-11 w-8 shrink-0 place-items-center">{checkbox(item)}</span>}
    <div className="min-w-0 flex-1"><ProRecordCard keyboardNavigation icon={ListChecks} title={item.task.title} subtitle={title(item)+' · '+customer(item)+(item.work.cancelled?' · '+stage(item):'')} disabled={guarded} onOpen={()=>setDetail(item)} openLabel={en?'View task':'Ver tarea'}
     meta={<><span className="block">{taskDate(item)}{status==='all'&&<> · {item.task.status==='done'?(en?'Completed':'Completada'):(en?'Pending':'Pendiente')}</>}</span><TaskAssignment context={remote.context[item.task.id]} legacy={item.task.assignee} en={en}/><span className="block max-sm:hidden"><TaskPlanning context={remote.context[item.task.id]} en={en}/></span></>}
     actionsLabel={(en?'More for ':'Más de ')+item.task.title} actions={[{label:item.task.status==='open'?(en?'Complete':'Completar'):(en?'Reopen':'Reabrir'),onClick:()=>{if(!remote.loading)void changeTask(item);}},{label:en?'Open project':'Abrir proyecto',onClick:()=>openWork(item.work.id,item.task.status)},{label:picked?(en?'Unselect':'Quitar de la selección'):(en?'Select':'Seleccionar'),onClick:()=>toggle(item)}]}/></div></li>;})}</ul>
   {page.nextCursor&&<Button type="button" variant="secondary" disabled={loading||guarded} onClick={()=>void remote.load(page.nextCursor!)}>{en?'Show more tasks':'Ver más tareas'}</Button>}
  </>}{dialogNode}
 </section>;
}

function TaskAssignment({context,legacy,en}:{context:TaskCenterPlanningContext|undefined;legacy:string;en:boolean}){const assignment=context?.assignment,reference=legacy.trim(),different=assignment&&reference&&reference.toLocaleLowerCase()!==assignment.name.trim().toLocaleLowerCase();return <span data-task-center-assignment className="block min-w-0 break-words text-[#52627a]">{assignment?<span className="block">{assignment.name||(en?'Team member':'Integrante')}{!assignment.active&&<span className="ml-1 text-xs font-semibold text-[#a34919]">· {en?'Unavailable':'No disponible'}</span>}</span>:reference?<span className="block">{reference}<span className="ml-1 text-xs">· Manual</span></span>:<span className="block">{en?'Unassigned':'Sin asignar'}</span>}{different&&<span className="block text-xs">{en?'Previous reference: ':'Referencia anterior: '}{reference}</span>}</span>;}
function TaskPlanning({context,en}:{context:TaskCenterPlanningContext|undefined;en:boolean}){const plan=context?.plan;if(!plan||!plan.phaseId&&!plan.plannedStart)return null;return <span data-task-center-planning className="mt-0.5 block min-w-0 break-words text-xs font-normal text-[#52627a]">{plan.plannedStart&&plan.plannedEnd&&<span className="block">{en?'Planned: ':'Previsto: '}{date(plan.plannedStart,en)}{plan.plannedEnd!==plan.plannedStart?' – '+date(plan.plannedEnd,en):''}</span>}{plan.phaseId&&<span className="block">{en?'Phase: ':'Fase: '}{plan.phaseName??(en?'Unavailable':'No disponible')}{plan.phaseArchived?(en?' (archived)':' (archivada)'):''}</span>}</span>;}
/** The task form of a project, already open (work-tasks reads `tareaNueva`). */
function openNewTask(workId:string){navigatePro('pro_agenda',{cita:workId,vistaTrabajo:'tasks',tareaNueva:'1'});}
function JobPicker({accountId,onCancel,disabled=false}:{accountId:string;onCancel:()=>void;disabled?:boolean}){
 const en=useLocale()==='en',[search,setSearch]=useState(''),[query,setQuery]=useState(''),scope=JSON.stringify({accountId,query});
 const [result,setResult]=useState<{scope:string;page:TaskCenterJobsPage|null;loading:boolean;error:boolean}|null>(null),active=useRef(true),sequence=useRef(0),controller=useRef<AbortController|null>(null);
 useEffect(()=>{const timer=setTimeout(()=>setQuery(search.trim()),250);return()=>clearTimeout(timer);},[search]);
 const invalidate=useCallback(()=>{sequence.current++;controller.current?.abort();},[]);
 const load=useCallback(async(after?:string)=>{if(!active.current)return;const id=++sequence.current;controller.current?.abort();const next=new AbortController();controller.current=next;setResult(old=>({scope,page:old?.scope===scope?old.page:null,loading:true,error:false}));try{const response=await fetch(api+'?'+new URLSearchParams({view:'jobs',q:query,...after?{after}:{}}),{cache:'no-store',headers:{'X-Pro-Expected-Actor':accountId},signal:next.signal});if(!response.ok)throw Error();const body=taskCenterJobsPageSchema.parse(await response.json());if(active.current&&id===sequence.current)setResult(old=>({scope,page:after&&old?.scope===scope&&old.page?{...body,items:[...old.page.items,...body.items.filter(job=>!old.page!.items.some(prior=>prior.id===job.id))]}:body,loading:false,error:false}));}catch{if(active.current&&id===sequence.current)setResult(old=>({scope,page:after&&old?.scope===scope?old.page:null,loading:false,error:true}));}},[accountId,query,scope]);
 useEffect(()=>{active.current=true;const timer=setTimeout(()=>void load(),0);return()=>{active.current=false;invalidate();clearTimeout(timer);};},[load,invalidate]);
 const current=result?.scope===scope&&search.trim()===query?result:null,page=current?.page??null,loading=current?.loading??true;
 // One project only: nothing to choose, go straight to its new task.
 const only=!disabled&&!query&&page?.items.length===1&&!page.nextCursor?page.items[0].id:null;
 useEffect(()=>{if(only)openNewTask(only);},[only]);
 return <section data-task-center-picker className="space-y-4"><div className="flex flex-wrap items-center justify-between gap-3"><h2 className="text-[17px] font-extrabold text-[#162543]">{en?'Choose project':'Elegir proyecto'}</h2><Button type="button" variant="secondary" disabled={disabled} onClick={onCancel}>{en?'Cancel':'Cancelar'}</Button></div><p className="text-sm text-[#52627a]">{en?'Which project is the task for?':'¿Para cuál proyecto es la tarea?'}</p><Input type="search" leftIcon={<Search aria-hidden className="h-5 w-5"/>} aria-label={en?'Search projects or customers':'Buscar proyecto o cliente'} placeholder={en?'Search projects or customers':'Buscar proyecto o cliente'} disabled={disabled} maxLength={100} value={search} onChange={event=>setSearch(event.target.value)} onKeyDown={event=>{if(event.key==='Enter'&&!event.nativeEvent.isComposing){event.preventDefault();setQuery(search.trim());}}}/>
  {current?.error?<div role="alert" className="space-y-2"><p className="text-sm">{en?'Could not load projects. Retry to refresh the list.':'No se pudieron cargar los proyectos. Reintente para actualizar la lista.'}</p><Button type="button" variant="secondary" disabled={loading||disabled} onClick={()=>void load()}>{en?'Retry':'Reintentar'}</Button></div>:loading&&!page?<PanelListSkeleton compacto rows={3}/>:page&&!page.items.length?<div className="space-y-3 text-sm text-[#52627a]"><p>{query?(en?'No projects match this search.':'No hay proyectos con esta búsqueda.'):(en?'Add an appointment or project before creating its tasks.':'Cree un proyecto antes de agregar sus tareas.')}</p>{!query&&<Button type="button" variant="secondary" disabled={disabled} onClick={()=>navigatePro('pro_agenda')}>{en?'Open appointments':'Abrir citas'}</Button>}</div>:null}
  {!current?.error&&!!page?.items.length&&<ul className="space-y-2">{page.items.map(job=><li key={job.id} data-task-center-job={job.id}><ProRecordCard icon={ClipboardList} title={job.service||(en?'Untitled project':'Proyecto sin título')} subtitle={job.client||(en?'No customer':'Sin cliente')} meta={jobStage(job.stage,job.cancelled,en)+' · '+workDate(job.start,en)} disabled={disabled} onOpen={()=>openNewTask(job.id)} openLabel={en?'Use this project':'Usar este proyecto'}/></li>)}</ul>}
  {!current?.error&&page?.nextCursor&&<Button type="button" variant="secondary" disabled={loading||disabled} onClick={()=>void load(page.nextCursor!)}>{en?'Show more projects':'Ver más proyectos'}</Button>}
 </section>;
}
