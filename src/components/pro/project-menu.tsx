'use client';
import {useCallback,useEffect,useState} from 'react';
import {useLocale} from 'next-intl';
import {z} from 'zod';
import {Clock,FilePlus2,Files,Flag,Pin,PinOff} from 'lucide-react';
import {Button} from '@/components/ui/button';
import {Input} from '@/components/ui/input';
import {Desplegable} from '@/components/ui/desplegable';
import {MenuFicha,type OpcionFicha} from '@/components/ui/menu-ficha';
import {ProModal} from './modal';
import {WorkTimerControl} from './work-timer';
import {projectColors} from '@/lib/pro/project-details';
import {templatesExtrasSchema} from '@/lib/pro/project-extras';
import {ExtrasConflict,readExtras,saveExtras} from './use-project-extras';
import {PanelListSkeleton} from '@/components/ui/content-loading';

/**
 * Area C (Houzz project menu): pin, custom status with "Manage status", save the open tasks as a project
 * template and apply a template to this project (creates its tasks). Pin and status are stored by the projects hub.
 * One «…» in the header of the project (2026-12-29): what is not the next step lives there; each option opens its window.
 */
const stateSchema=z.object({pinned:z.boolean(),statusId:z.string().uuid().nullable(),statuses:z.array(z.object({id:z.string().uuid(),name:z.string(),color:z.string()})).max(20)});
type State=z.infer<typeof stateSchema>;
type Template=z.infer<typeof templatesExtrasSchema>['items'][number];
const COLORS:Record<string,string>={blue:'#2f6fd0',teal:'#0e9aa7',green:'#1d8a52',olive:'#7a8a1d',amber:'#d49b00',orange:'#e0701a',red:'#b42318',magenta:'#b4287a',purple:'#6d3fc0',gray:'#68778d'};
const COLOR_ES:Record<string,string>={blue:'Azul',teal:'Turquesa',green:'Verde',olive:'Oliva',amber:'Ámbar',orange:'Naranja',red:'Rojo',magenta:'Magenta',purple:'Morado',gray:'Gris'};
async function hub(body:Record<string,unknown>){const r=await fetch('/api/pro/projects-hub',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)});if(!r.ok)throw Error('hub');}
export function ProjectMenu({workId,disabled,opciones=[]}:{workId:string;disabled?:boolean;/** The options of the page itself (edit, customer, invoice…), first. */opciones?:OpcionFicha[]}){
 const en=useLocale()==='en',t=(es:string,english:string)=>en?english:es;
 const [state,setState]=useState<State|null>(null),[failed,setFailed]=useState(false),[busy,setBusy]=useState(false),[notice,setNotice]=useState(''),[error,setError]=useState('');
 const [panel,setPanel]=useState<''|'status'|'template'|'apply'|'timer'>(''),[statusName,setStatusName]=useState(''),[statusColor,setStatusColor]=useState('blue'),[templateName,setTemplateName]=useState('');
 const [templates,setTemplates]=useState<{revision:number;items:Template[]}|null>(null),[pick,setPick]=useState('');
 const load=useCallback(async()=>{try{const r=await fetch('/api/pro/project-menu?'+new URLSearchParams({workId}),{cache:'no-store'});if(!r.ok)throw Error();setState(stateSchema.parse(await r.json()));setFailed(false);}catch{setFailed(true);}},[workId]);
 useEffect(()=>{const timer=setTimeout(()=>void load(),0);return()=>clearTimeout(timer);},[load]);
 const loadTemplates=useCallback(async()=>{try{const r=await readExtras({scope:'owner',kind:'templates'}),row=r.items[''],parsed=templatesExtrasSchema.safeParse(row?.data??{items:[]});setTemplates({revision:row?.revision??0,items:parsed.success?parsed.data.items:[]});}catch{setError(t('No se pudieron cargar las plantillas.','Could not load the templates.'));}},[]);// eslint-disable-line react-hooks/exhaustive-deps
 async function act(fn:()=>Promise<string|void>){setBusy(true);setError('');setNotice('');try{const message=await fn();if(message)setNotice(message);}catch(failure){setError(failure instanceof ExtrasConflict?t('Los datos cambiaron. Intente de nuevo.','The data changed. Try again.'):t('No se pudo guardar. Reintente.','Could not save. Try again.'));}finally{setBusy(false);}}
 const pin=()=>act(async()=>{if(!state)return;await hub({action:'pin',workId,pinned:!state.pinned});await load();return state.pinned?t('Proyecto desfijado.','Project unpinned.'):t('Proyecto fijado arriba de la lista.','Project pinned to the top of the list.');});
 const setStatus=(id:string)=>act(async()=>{await hub({action:'status_set',workId,statusId:id||null});await load();return t('Estado actualizado.','Status updated.');});
 const createStatus=()=>act(async()=>{const name=statusName.trim();if(!name){setError(t('Escriba el nombre del estado.','Enter the status name.'));return;}await hub({action:'status_create',id:crypto.randomUUID(),name,color:statusColor});setStatusName('');await load();return t('Estado creado.','Status created.');});
 const deleteStatus=(id:string)=>act(async()=>{await hub({action:'status_delete',id});await load();return t('Estado eliminado.','Status deleted.');});
 const saveTemplate=()=>act(async()=>{
  const name=templateName.trim();if(!name){setError(t('Escriba el nombre de la plantilla.','Enter the template name.'));return;}
  const r=await fetch('/api/pro/work-tasks?'+new URLSearchParams({workId,status:'open'}),{cache:'no-store'});if(!r.ok)throw Error();
  const tasks=z.object({items:z.array(z.object({title:z.string()})).max(20)}).parse(await r.json()).items.map(x=>x.title).slice(0,20);
  const base=templates??{revision:0,items:[]};if(base.items.length>=20){setError(t('Hay un máximo de 20 plantillas.','There is a maximum of 20 templates.'));return;}
  const item:Template={id:crypto.randomUUID(),name:name.slice(0,80),type:'',tags:[],tasks,savedAt:new Date().toISOString().slice(0,10)};
  const row=await saveExtras({scope:'owner',kind:'templates',key:'',revision:base.revision,data:{items:[...base.items,item]}});
  const parsed=templatesExtrasSchema.safeParse(row.data);setTemplates({revision:row.revision,items:parsed.success?parsed.data.items:[]});setTemplateName('');setPanel('');
  return t(`Plantilla guardada con ${tasks.length} tareas.`,`Template saved with ${tasks.length} tasks.`);
 });
 const applyTemplate=()=>act(async()=>{
  const tpl=templates?.items.find(x=>x.id===pick);if(!tpl)return;let created=0;
  for(const title of tpl.tasks){
   const r=await fetch('/api/pro/work-tasks',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({action:'create',workId,taskId:crypto.randomUUID(),actionId:crypto.randomUUID(),revision:0,title,details:'',dueDate:null,assignee:''})});
   if(!r.ok)throw Error();created++;
  }
  setPanel('');window.dispatchEvent(new Event('focus'));return t(`Se crearon ${created} tareas desde la plantilla.`,`${created} tasks were created from the template.`);
 });
 const deleteTemplate=(id:string)=>act(async()=>{const base=templates;if(!base)return;const row=await saveExtras({scope:'owner',kind:'templates',key:'',revision:base.revision,data:{items:base.items.filter(x=>x.id!==id)}});const parsed=templatesExtrasSchema.safeParse(row.data);setTemplates({revision:row.revision,items:parsed.success?parsed.data.items:[]});setPick('');return t('Plantilla eliminada.','Template deleted.');});
 const open=(next:typeof panel)=>{setPanel(next);setError('');setNotice('');if(next==='template'||next==='apply')void loadTemplates();if(failed)void load();};
 const off=disabled||busy,close=()=>{if(!busy)setPanel('');};
 const says=<>{notice&&<p role="status" className="text-sm text-[#0b6b3a]">{notice}</p>}{error&&<p role="alert" className="text-sm text-red-700">{error}</p>}</>;
 const menu:OpcionFicha[]=[...opciones,
  {id:'timer',icono:<Clock className="h-5 w-5"/>,texto:t('Cronómetro','Timer'),onSelect:()=>open('timer')},
  ...(state?[{id:'pin',icono:state.pinned?<PinOff className="h-5 w-5"/>:<Pin className="h-5 w-5"/>,texto:state.pinned?t('Desfijar proyecto','Unpin project'):t('Fijar proyecto','Pin project'),onSelect:()=>{if(!off)void pin();}}]:[]),
  {id:'status',icono:<Flag className="h-5 w-5"/>,texto:t('Estado personalizado','Custom status'),onSelect:()=>open('status')},
  {id:'template',icono:<Files className="h-5 w-5"/>,texto:t('Guardar como plantilla','Save as template'),onSelect:()=>open('template')},
  {id:'apply',icono:<FilePlus2 className="h-5 w-5"/>,texto:t('Usar plantilla','Use template'),onSelect:()=>open('apply')},
 ];
 return <div data-project-menu className="relative">
  <MenuFicha grande opciones={menu}/>
  {/* What an option did without a window (pin): said once, and read aloud. */}
  {!panel&&(notice||error)&&<div data-project-menu-notice className="absolute right-0 top-full z-10 w-64 rounded-xl border border-[#d7e1ea] bg-white p-3 text-left shadow-lg">{says}</div>}
  {panel==='timer'&&<ProModal title={t('Cronómetro','Timer')} onClose={close} mobilePresentation="sheet"><WorkTimerControl workId={workId} disabled={disabled}/></ProModal>}
  {panel==='status'&&<ProModal title={t('Estado personalizado','Custom status')} onClose={close} mobilePresentation="fullscreen">
   {!state?(failed?<div role="alert" className="space-y-2 text-sm"><p>{t('No se pudieron cargar los estados.','Could not load the statuses.')}</p><Button type="button" variant="secondary" onClick={()=>void load()}>{t('Reintentar','Retry')}</Button></div>:<PanelListSkeleton compacto rows={3}/>):<div data-project-status-panel className="space-y-5">
    <label className="block text-sm font-medium text-[#374151]">{t('Estado de este proyecto','Status of this project')}<span className="mt-1 block font-normal"><Desplegable data-project-status value={state.statusId??''} disabled={off} onChange={e=>void setStatus(e.target.value)}><option value="">{t('Sin estado personalizado','No custom status')}</option>{state.statuses.map(s=><option key={s.id} value={s.id}>{s.name}</option>)}</Desplegable></span></label>
    {says}
    <section className="space-y-3 border-t border-[#e8edf3] pt-4"><h3 className="text-[15px] font-extrabold text-[#162543]">{t('Sus estados','Your statuses')}</h3>
     {state.statuses.length?<ul className="space-y-1 text-sm">{state.statuses.map(s=><li key={s.id} className="flex items-center justify-between gap-2"><span className="flex min-w-0 items-center gap-2"><span aria-hidden className="inline-block h-2.5 w-2.5 shrink-0 rounded-full" style={{background:COLORS[s.color]??'#68778d'}}/><span className="min-w-0 break-words">{s.name}</span></span><Button type="button" variant="ghost" className="min-h-11" disabled={off} onClick={()=>void deleteStatus(s.id)}>{t('Eliminar','Delete')}</Button></li>)}</ul>:<p data-project-status-empty className="text-sm text-[#52627a]">{t('Todavía no ha creado estados. Agregue el primero aquí.','You have not created statuses yet. Add the first one here.')}</p>}
     <label className="block text-sm font-medium text-[#374151]">{t('Nombre del estado','Status name')}<span className="mt-1 block font-normal"><Input data-project-status-name maxLength={40} value={statusName} onChange={e=>setStatusName(e.target.value)}/></span></label>
     <label className="block text-sm font-medium text-[#374151]">{t('Color','Color')}<span className="mt-1 block font-normal"><Desplegable value={statusColor} onChange={e=>setStatusColor(e.target.value)}>{projectColors.map(c=><option key={c} value={c}>{en?c[0].toUpperCase()+c.slice(1):COLOR_ES[c]}</option>)}</Desplegable></span></label>
     <Button type="button" variant="secondary" data-project-status-create disabled={off} onClick={()=>void createStatus()}>{t('Crear estado','Create status')}</Button></section></div>}
  </ProModal>}
  {panel==='template'&&<ProModal title={t('Guardar como plantilla','Save as template')} onClose={close} mobilePresentation="sheet" footer={<Button type="button" data-project-template-confirm disabled={off||!templates} onClick={()=>void saveTemplate()}>{t('Guardar plantilla','Save template')}</Button>}>
   <div data-project-template-panel className="space-y-3"><p className="text-sm text-[#52627a]">{t('Se guardan los títulos de las tareas abiertas de este proyecto (hasta 20) para reutilizarlos.','The titles of this project\'s open tasks (up to 20) are saved for reuse.')}</p>
   <label className="block text-sm font-medium text-[#374151]">{t('Nombre de la plantilla','Template name')}<span className="mt-1 block font-normal"><Input data-project-template-name maxLength={80} value={templateName} onChange={e=>setTemplateName(e.target.value)}/></span></label>{says}</div></ProModal>}
  {panel==='apply'&&<ProModal title={t('Usar plantilla','Use template')} onClose={close} mobilePresentation="sheet" footer={templates?.items.length?<Button type="button" data-project-template-use disabled={off||!pick} onClick={()=>void applyTemplate()}>{t('Crear tareas de la plantilla','Create template tasks')}</Button>:undefined}>
   <div data-project-apply-panel className="space-y-3">{!templates?(error?null:<PanelListSkeleton compacto rows={3}/>):!templates.items.length?<p className="text-sm text-[#52627a]">{t('Todavía no hay plantillas de proyecto.','No project templates yet.')}</p>:<>
    <label className="block text-sm font-medium text-[#374151]">{t('Plantilla','Template')}<span className="mt-1 block font-normal"><Desplegable data-project-template-pick value={pick} onChange={e=>setPick(e.target.value)}><option value="">{t('Elija una plantilla','Choose a template')}</option>{templates.items.map(x=><option key={x.id} value={x.id}>{x.name} ({x.tasks.length})</option>)}</Desplegable></span></label>
    {pick&&<Button type="button" variant="ghost" disabled={off} onClick={()=>void deleteTemplate(pick)}>{t('Eliminar plantilla','Delete template')}</Button>}</>}{says}</div></ProModal>}
 </div>;
}
