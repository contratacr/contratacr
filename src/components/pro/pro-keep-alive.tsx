'use client';

import {Activity,useEffect,useState,type ReactNode} from 'react';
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
export function ProKeepAlive({current,urlTab,owner,retener=false,render}:{current:string|null;urlTab:string|null;owner:string;/** The section on screen stays until `current`, drawn out of sight, is ready (lib/pro/cambio-de-una-vez.ts). */retener?:boolean;render:(tab:string)=>ReactNode}){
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
 const [pintada,setPintada]=useState(current);
 if(!retener&&pintada!==current)setPintada(current);
 const enPantalla=retener&&pintada&&next.list.some(item=>item.tab===pintada)?pintada:current;
 useEffect(()=>{if(!current)return;const discard=()=>setState(value=>({...value,discarded:current}));window.addEventListener(UNSAVED_DISCARDED,discard);return()=>window.removeEventListener(UNSAVED_DISCARDED,discard);},[current]);
 return <>{next.list.map(item=><Activity key={`${owner}:${item.tab}`} mode={item.tab===current||item.tab===enPantalla?'visible':'hidden'}>
  <ProSectionTabContext.Provider value={item.urlTab}><div data-pro-kept={item.tab} {...(item.tab===enPantalla?{className:'contents'}:item.tab===current?{'data-pro-entrando':'',inert:true,className:'invisible absolute inset-x-0 top-0 h-0 overflow-hidden'}:{className:'contents'})}>{render(item.tab)}</div></ProSectionTabContext.Provider>
 </Activity>)}</>;
}
