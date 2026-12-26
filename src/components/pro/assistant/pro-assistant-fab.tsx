'use client';
import {useEffect,useState} from 'react';
import dynamic from 'next/dynamic';
import {useLocale} from 'next-intl';
import {PanelListSkeleton} from '@/components/ui/content-loading';
import {PRO_ASSISTANT_OPEN_EVENT,PRO_ASSISTANT_SEEN_KEY} from '@/lib/pro/assistant/section-context';
import {AssistantMark} from './assistant-mark';

const loadSheet=()=>import('./pro-assistant-sheet');
// The panel is its own chunk, fetched when the button is touched or opened; the skeleton is the app's, once.
const Sheet=dynamic(loadSheet,{ssr:false,loading:()=><div role="status" className="fixed inset-x-0 bottom-0 z-[120] rounded-t-3xl bg-white p-4 shadow-2xl sm:inset-y-0 sm:left-auto sm:right-0 sm:w-[440px] sm:rounded-none"><PanelListSkeleton compacto rows={3} inmediato/></div>});

/**
 * Floating «Asistente» button of every Pro section in Mi panel (owner 2026-12-14). Bottom right, above the phone bottom bar and
 * the safe area. First visit: label «Asistente» and a soft pulse for a few seconds (remembered in localStorage, never
 * blocks); afterwards only the icon. It moves up when a form footer («Guardar») or the public assistant is on screen, and
 * fades out while a dialog (including its own panel) or the chat thread is open.
 */
export function ProAssistantFab({tab}:{tab:string}){
 const en=useLocale()==='en',label=en?'Assistant':'Asistente';
 const [open,setOpen]=useState(false),[hint,setHint]=useState(false);
 useEffect(()=>{
  let seen=true;try{seen=!!localStorage.getItem(PRO_ASSISTANT_SEEN_KEY);}catch{/* private mode: no hint */}
  if(seen)return;
  try{localStorage.setItem(PRO_ASSISTANT_SEEN_KEY,'1');}catch{/* optional */}
  const show=setTimeout(()=>setHint(true),0),hide=setTimeout(()=>setHint(false),9000);
  return()=>{clearTimeout(show);clearTimeout(hide);};
 },[]);
 useEffect(()=>{const openIt=(event:Event)=>{event.preventDefault();setOpen(true);};window.addEventListener(PRO_ASSISTANT_OPEN_EVENT,openIt);return()=>window.removeEventListener(PRO_ASSISTANT_OPEN_EVENT,openIt);},[]);
 return <>
  <button type="button" data-pro-assistant-fab aria-label={en?'Open the assistant':'Abrir el asistente'} aria-haspopup="dialog" onClick={()=>{setHint(false);setOpen(true);}} onPointerEnter={()=>void loadSheet()} onFocus={()=>void loadSheet()}
   style={{bottom:'calc(max(var(--ccr-native-live-bottom-nav-height, 0px), max(env(safe-area-inset-bottom), 1rem)) + 16px)'}}
   className="fixed right-3 z-[85] inline-flex h-12 max-w-[calc(100vw-1.5rem)] items-center gap-2 rounded-full bg-[#0089bb] px-3.5 text-[15px] font-bold text-white shadow-[0_10px_28px_-10px_rgba(0,80,120,0.7)] outline-none transition-transform focus-visible:ring-2 focus-visible:ring-[#162543] focus-visible:ring-offset-2 sm:right-5 [body:has([aria-modal=true])_&]:pointer-events-none [body:has([aria-modal=true])_&]:opacity-0 [body:has([data-pro-form-footer],[data-pro-form-footer-fallback])_&]:-translate-y-16 [body:has([data-ai-concierge-button])_&]:-translate-x-20 [body:has([data-ai-concierge-dialog])_&]:hidden [.contratacr-chat-thread-open_&]:hidden">
   {hint&&<span aria-hidden="true" className="pointer-events-none absolute inset-0 rounded-full bg-[#0089bb] motion-safe:animate-ping"/>}
   <AssistantMark className="relative h-6 w-6 shrink-0"/>
   {hint&&<span data-pro-assistant-hint className="relative whitespace-nowrap">{label}</span>}
  </button>
  {open&&<Sheet tab={tab} onClose={()=>setOpen(false)}/>}
 </>;
}
