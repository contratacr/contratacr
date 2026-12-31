'use client';

import {Activity,Suspense,useEffect,useLayoutEffect,useState,type ReactNode} from 'react';
import {alEstarLista} from '@/lib/pro/cambio-de-una-vez';
import {ProSectionLoading} from './pro-section-loading';
import {ProSectionTabContext} from './use-pro-search-params';

/** A confirmed «discard» (unsaved-changes guard) means that section must start clean the next time. */
export const UNSAVED_DISCARDED='ccr:unsaved-discarded';
const MAX_KEPT=16;
/** A project is not a section: it leaves when it is closed (it always says its latest data) and never pushes a section out. */
export const JOB_ITEM='job:';

type Kept={owner:string;list:{tab:string;urlTab:string|null}[];discarded:string|null};

/**
 * The sections of «Administrar mi negocio» already visited stay mounted, hidden (React Activity): coming back shows
 * what was loaded, with no skeleton, and each section refreshes quietly because its effects run again when shown.
 * `current` is the section on screen (null = something else of Mi panel); `urlTab` is the address' `tab` while it is.
 */
export function ProKeepAlive({current,urlTab,owner,render}:{current:string|null;urlTab:string|null;owner:string;render:(tab:string)=>ReactNode}){
 const [state,setState]=useState<Kept>({owner,list:[],discarded:null});
 let next=state.owner===owner?state:{owner,list:[],discarded:null};
 if(current){
  const found=next.list.find(item=>item.tab===current);
  if(!found)next={...next,list:[...next.list,{tab:current,urlTab}].slice(-MAX_KEPT)};
  else if(found.urlTab!==urlTab)next={...next,list:next.list.map(item=>item===found?{tab:current,urlTab}:item)};
 }
 if(next.list.some(item=>item.tab.startsWith(JOB_ITEM)&&item.tab!==current))next={...next,list:next.list.filter(item=>!item.tab.startsWith(JOB_ITEM)||item.tab===current)};
 if(next.discarded&&next.discarded!==current)next={...next,list:next.list.filter(item=>item.tab!==next.discarded),discarded:null};
 if(next!==state)setState(next);
 // A section seen for the first time is drawn out of sight until it has its data: what is on screen is the one that was asked for, in one
 // shape (its skeleton) and then itself. One already visited shows at once. The first of the document is the server's own picture.
 const [listas,setListas]=useState<{owner:string;tabs:ReadonlySet<string>}>(()=>({owner,tabs:new Set(current?[current]:[])}));
 const espera=!!current&&(listas.owner!==owner||!listas.tabs.has(current));
 useLayoutEffect(()=>{
  if(!espera||!current)return;
  const raiz=document.documentElement;raiz.dataset.proCambiando='';
  const parar=alEstarLista(()=>setListas(antes=>({owner,tabs:new Set([...(antes.owner===owner?antes.tabs:[]),current])})));
  return()=>{parar();delete raiz.dataset.proCambiando;};
 },[espera,current,owner]);
 useEffect(()=>{if(!current)return;const discard=()=>setState(value=>({...value,discarded:current}));window.addEventListener(UNSAVED_DISCARDED,discard);return()=>window.removeEventListener(UNSAVED_DISCARDED,discard);},[current]);
 return <>{espera&&<ProSectionLoading/>}{next.list.map(item=>{
  const fuera=espera&&item.tab===current;
  return <Activity key={`${owner}:${item.tab}`} mode={item.tab===current?'visible':'hidden'}>
   <ProSectionTabContext.Provider value={item.urlTab}><div data-pro-kept={item.tab} {...(fuera?{'data-pro-entrando':'',inert:true,className:'invisible absolute inset-x-0 top-0 h-0 overflow-hidden'}:{className:'contents'})}><Suspense fallback={<ProSectionLoading/>}>{render(item.tab)}</Suspense></div></ProSectionTabContext.Provider>
  </Activity>;})}</>;
}
