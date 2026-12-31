'use client';
import {useCallback,useEffect,useState} from 'react';
import {z} from 'zod';
import {Button} from '@/components/ui/button';
import {ProSearchField} from './search-field';
import {ProPhoneFilters} from './pro-phone-filters';
import {Desplegable} from '@/components/ui/desplegable';
import {assigneeNames,boardSorts,UNASSIGNED_FILTER,type BoardSort} from '@/lib/pro/selection-boards';

/**
 * Area E row 12: boards toolbar (search, sort, multi-select assignee filter) and the team member list used to assign a room.
 * Members come from the job's team (same API as Equipo); the room keeps the member's name as its assignee.
 */
const membersSchema=z.object({items:z.array(z.object({displayName:z.string(),active:z.boolean()}).passthrough()),nextCursor:z.string().nullable()});

export function useTeamAssignees(accountId:string,workId:string){
 const [names,setNames]=useState<string[]>([]),[ready,setReady]=useState(false);
 const load=useCallback(async()=>{
  try{
   const all:{displayName:string;active:boolean}[]=[];let after:string|null=null;
   for(let page=0;page<5;page++){
    const r:Response=await fetch('/api/pro/team?'+new URLSearchParams({view:'owner',workId,kind:'members',...(after?{after}:{})}),{cache:'no-store',headers:{'X-Pro-Expected-Actor':accountId}});
    if(!r.ok)break;const body=membersSchema.parse(await r.json());all.push(...body.items);after=body.nextCursor;if(!after)break;
   }
   setNames(assigneeNames(all));
  }catch{/* the picker keeps only "Unassigned" and the saved value */}finally{setReady(true);}
 },[accountId,workId]);
 useEffect(()=>{const timer=setTimeout(()=>void load(),0);return()=>clearTimeout(timer);},[load]);
 return {names,ready};
}

/** Select that lists the job's team members plus the value already saved (so an old name is never lost). */
export function AssigneeSelect({en,value,names,onChange,inputProps}:{en:boolean;value:string;names:string[];onChange:(v:string)=>void;inputProps?:Record<string,string>}){
 const options=value&&!names.includes(value)?[value,...names]:names;
 return <Desplegable className="mt-1" {...inputProps} value={value} onChange={e=>onChange(e.target.value)}>
  <option value="">{en?'Unassigned':'Sin asignar'}</option>{options.map(n=><option key={n} value={n}>{n}</option>)}</Desplegable>;
}

export type BoardsFilter={query:string;sort:BoardSort;assignees:ReadonlySet<string>};
export function BoardsToolbar({en,filter,onChange,names,extraAssignees}:{en:boolean;filter:BoardsFilter;onChange:(f:BoardsFilter)=>void;names:string[];extraAssignees:string[]}){
 const t=(es:string,english:string)=>en?english:es;
 const choices=[...new Set([...names,...extraAssignees])].sort((a,b)=>a.localeCompare(b,'es',{sensitivity:'base'}));
 const sortLabel:Record<BoardSort,string>={custom:t('Personalizado','Custom'),name:t('Nombre','Name')};
 const toggle=(v:string)=>{const next=new Set(filter.assignees);if(next.has(v))next.delete(v);else next.add(v);onChange({...filter,assignees:next});};
 return <div data-boards-toolbar><ProPhoneFilters onClear={()=>onChange({...filter,sort:'custom',assignees:new Set()})} active={(filter.sort==='custom'?0:1)+(filter.assignees.size?1:0)} leading={<ProSearchField label={t('Buscar tableros','Search boards')} placeholder={t('Buscar área','Search area')} maxLength={80} atributos={{'data-boards-search':''}} value={filter.query} onChange={query=>onChange({...filter,query})}/>}>
  <label className="block text-sm font-medium text-[#374151] sm:max-w-xs">{t('Ordenar por','Sort by')}<Desplegable className="mt-1" data-boards-sort value={filter.sort} onChange={e=>onChange({...filter,sort:e.target.value as BoardSort})}>{boardSorts.map(s=><option key={s} value={s}>{sortLabel[s]}</option>)}</Desplegable></label>
  <fieldset data-boards-assignees-panel aria-label={t('Filtrar por responsable','Filter by assignee')} className="mx-0 mt-0 min-w-0 border-0 p-0 text-sm text-[#374151]"><legend className="font-medium">{t('Responsables','Assignees')}</legend>
   <div className="flex flex-wrap gap-x-5"><label className="flex min-h-11 items-center gap-2"><input type="checkbox" data-boards-assignee-option={UNASSIGNED_FILTER} checked={filter.assignees.has(UNASSIGNED_FILTER)} onChange={()=>toggle(UNASSIGNED_FILTER)} className="h-5 w-5 accent-[#0089bb]"/>{t('Sin asignar','Unassigned')}</label>
   {choices.map(n=><label key={n} className="flex min-h-11 items-center gap-2"><input type="checkbox" data-boards-assignee-option={n} checked={filter.assignees.has(n)} onChange={()=>toggle(n)} className="h-5 w-5 accent-[#0089bb]"/><span className="min-w-0 break-words">{n}</span></label>)}</div>
   {filter.assignees.size>0&&<Button type="button" variant="ghost" size="sm" className="min-h-11" data-boards-assignees-clear onClick={()=>onChange({...filter,assignees:new Set()})}>{t('Quitar todos','Clear all')}</Button>}</fieldset>
 </ProPhoneFilters></div>;
}
