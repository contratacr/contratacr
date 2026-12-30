'use client';
import {createContext,useCallback,useContext,useEffect,useMemo,useState} from 'react';
import {PRO_UI_GATED} from '@/lib/pro/enabled-client';
type Scope={userId:string|undefined;attempt:number};
type Result={scope:Scope;status:'checked';enabled:boolean}|{scope:Scope;status:'error'};
const memoryKey=(userId:string)=>'ccr:pro-access:'+userId;
function remember(userId:string|undefined,enabled:boolean){try{if(userId)localStorage.setItem(memoryKey(userId),enabled?'1':'0');}catch{}}
/** The last answer for this account on this device: Mi panel draws its «Mi negocio» row from it while the
 * probe runs, so the list does not change once it answers (owner 2026-12-12). Grants nothing: sections still wait. */
export function rememberedProAccess(userId:string|undefined):boolean{try{return !!userId&&PRO_UI_GATED&&localStorage.getItem(memoryKey(userId))==='1';}catch{return false;}}
/** Asked while signing in, so Mi panel opens already knowing whether it has the «Mi negocio» row (warm-panel.ts). Grants nothing. */
export async function warmProAccess(userId:string):Promise<void>{
 if(!PRO_UI_GATED)return;
 const response=await fetch('/api/pro/access',{cache:'no-store'});
 if([403,404].includes(response.status))return remember(userId,false);
 if(response.ok)remember(userId,((await response.json()) as {enabled?:unknown}|null)?.enabled===true);
}
/** The account the server let into this page (requirePro in dashboard/pro/page.tsx): its business opens without waiting for
 * the probe, which still runs and wins if it says no. Only that same account: any other one waits for its own answer. */
export const ProAccessConfirmed=createContext<string|undefined>(undefined);
/** Development-only access probe. Network failure is not an authorization denial. */
export function useLocalProAccess(userId:string|undefined){
 const local=PRO_UI_GATED,confirmed=useContext(ProAccessConfirmed);
 const [attempt,setAttempt]=useState(0),[result,setResult]=useState<Result|null>(null);
 const scope=useMemo<Scope>(()=>({userId,attempt}),[userId,attempt]);
 const retry=useCallback(()=>setAttempt(value=>value+1),[]);
 useEffect(()=>{
  if(!local||!scope.userId)return;
  let active=true,settled=false,retried=false;const controller=new AbortController();
  const finish=(next:Result)=>{if(!active||settled)return;settled=true;clearTimeout(timer);setResult(next);};
  const timer=setTimeout(()=>{finish({scope,status:'error'});controller.abort();},8000);
  // A single 401 or failed probe under load (the server auth lookup times out) is not an authorization denial: try once more before deciding.
  const probe=():void=>{void Promise.resolve().then(()=>fetch('/api/pro/access',{cache:'no-store',signal:controller.signal})).then(async response=>{
   if(response.status===401&&!retried){retried=true;await new Promise(resolve=>setTimeout(resolve,800));if(active&&!settled)probe();return;}
   if([401,403,404].includes(response.status)){remember(scope.userId,false);finish({scope,status:'checked',enabled:false});return;}
   if(!response.ok)throw Error('Access probe failed');
   const body:unknown=await response.json();
   if(!body||typeof body!=='object'||!('enabled'in body)||body.enabled!==true)throw Error('Invalid access response');
   remember(scope.userId,true);finish({scope,status:'checked',enabled:true});
  }).catch(()=>finish({scope,status:'error'}));};
  probe();
  return()=>{active=false;clearTimeout(timer);controller.abort();};
 },[local,scope]);
 const answer=result?.scope===scope?result:null,known=!!userId&&confirmed===userId;
 const current=known&&answer?.status!=='checked'?{status:'checked' as const,enabled:true}:answer;
 return {ready:!local||current?.status==='checked',enabled:local&&current?.status==='checked'&&current.enabled,error:local&&current?.status==='error',retry};
}
