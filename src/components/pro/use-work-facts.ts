'use client';
import {useCallback,useEffect,useSyncExternalStore} from 'react';
import {NO_FACTS,workFactsStore} from '@/lib/pro/work-facts';
import {useProSearchParams} from './use-pro-search-params';

let store:ReturnType<typeof workFactsStore>|null=null;
const facts=()=>store??=workFactsStore(async workId=>{const response=await fetch('/api/pro/work-header?'+new URLSearchParams({workId}),{cache:'no-store'});if(!response.ok)throw Error();return response.json();},window);
/** The header of a job, shared by its blocks (src/lib/pro/work-facts.ts). Read again when the section of the job changes, with `also` (what the caller has just saved), and on the store's events. */
export function useWorkFacts(workId:string,also=''){
 const view=useProSearchParams().get('vistaTrabajo')??'';
 const state=useSyncExternalStore(useCallback((tell:()=>void)=>facts().show(workId,tell),[workId]),()=>facts().state(workId),()=>NO_FACTS);
 useEffect(()=>{facts().ask(workId);},[workId,view,also]);
 return{...state,retry:()=>facts().retry(workId)};
}
