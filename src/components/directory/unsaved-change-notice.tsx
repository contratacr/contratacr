'use client';
import {useState} from 'react';

/** One notice of UnsavedChanges. Closed only once the server has it: if that fails it is still here, and can be tried again. */
export function UnsavedChangeNotice({locale,expectedActor,part,placeId,at,text}:{locale:string;expectedActor:string;part:string;placeId:string;at:number;text:string}){
 const en=locale==='en',[state,setState]=useState<'open'|'busy'|'failed'|'closed'>('open');
 if(state==='closed')return null;
 const close=async()=>{
  setState('busy');
  const ok=await fetch('/api/negocio/sin-guardar',{method:'POST',headers:{'content-type':'application/json','x-pro-expected-actor':expectedActor},body:JSON.stringify({part,placeId,at})}).then(r=>r.ok,()=>false);
  setState(ok?'closed':'failed');
 };
 return <div role="alert" data-unsaved-change={part} className="space-y-3 rounded-2xl border border-amber-200 bg-amber-50 p-4 text-[15px] text-amber-950">
  <p className="[overflow-wrap:anywhere]">{text}</p>
  {state==='failed'&&<p className="text-sm font-semibold">{en?'Could not close this notice. Please retry.':'No se pudo cerrar el aviso. Reintente.'}</p>}
  <button type="button" onClick={close} disabled={state==='busy'} className="inline-flex min-h-11 items-center rounded-full border border-amber-300 bg-white px-5 text-sm font-semibold text-[#162543] hover:border-[#009FD9] disabled:opacity-60 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#009FD9]">{en?'Got it':'Entendido'}</button>
 </div>;
}
