'use client';
import {useEffect,useState} from 'react';
import {UnsavedChangesGuard} from '@/components/dashboard/unsaved-changes-guard';

// «Contacto, horario y descripción» has several editors on one screen (2026-12-23). They share two things:
// 1. ONE «cambios sin guardar» notice for the whole screen: each editor says whether it has edits, the guard asks once.
// 2. The place's revision: contact, hours and amenities are saved against the same number, so a save in one of them is told
//    to the others. Without it, saving the phone and then the amenities answered «La ficha cambió mientras editaba» and
//    threw away what the person had just marked.
const DIRTY='ccr:business-dirty',REVISION='ccr:business-revision';
type RevisionChange={placeId:string;from:number;to:number};

export function useBusinessDirty(editor:string,dirty:boolean){
 useEffect(()=>{
  const tell=(value:boolean)=>window.dispatchEvent(new CustomEvent(DIRTY,{detail:{editor,dirty:value}}));
  if(!dirty)return;tell(true);return ()=>{tell(false);};
 },[editor,dirty]);
}
export const tellPlaceRevision=(change:RevisionChange)=>window.dispatchEvent(new CustomEvent(REVISION,{detail:change}));
/** `apply` runs when another editor of this screen saved. A change made elsewhere is never hidden: only from → to is followed. */
export function usePlaceRevision(placeId:string,apply:(from:number,to:number)=>void){
 useEffect(()=>{
  const on=(e:Event)=>{const d=(e as CustomEvent<RevisionChange>).detail;if(d.placeId===placeId)apply(d.from,d.to);};
  window.addEventListener(REVISION,on);return ()=>window.removeEventListener(REVISION,on);
 },[placeId,apply]);
}
export function BusinessUnsavedGuard(){
 const [editors,setEditors]=useState<readonly string[]>([]);
 useEffect(()=>{
  const on=(e:Event)=>{const {editor,dirty}=(e as CustomEvent<{editor:string;dirty:boolean}>).detail;
   setEditors(list=>dirty?(list.includes(editor)?list:[...list,editor]):list.filter(x=>x!==editor));};
  window.addEventListener(DIRTY,on);return ()=>window.removeEventListener(DIRTY,on);
 },[]);
 return <UnsavedChangesGuard dirty={editors.length>0}/>;
}
