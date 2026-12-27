'use client';
import {useEffect,useRef,useState,type FormEvent} from 'react';
import {Flag,PenLine} from 'lucide-react';
import {REPORT_KINDS,type ReportKind} from '@/lib/directory/types';

/**
 * LOCAL PRO ONLY (multivertical F1/F2): «Reportar o pedir el retiro» form of a place page. Posts to
 * /api/lugar/<slug>/reporte (draft route, not wired yet). The reportId is kept across retries so a double submit
 * or a network retry creates a single report (the database answers the same for the same reportId).
 */
const LABELS:Record<ReportKind,[string,string]>={
 wrong_info:['La información es incorrecta','The information is wrong'],
 closed:['El lugar cerró','The place has closed'],
 duplicate:['Es un duplicado','It is a duplicate'],
 removal_request:['Solicito retirar esta ficha','I request removal of this listing'],
 abuse:['Contenido abusivo','Abusive content'],
 other:['Otro','Other'],
};
const SUGGEST_KINDS:readonly ReportKind[]=['wrong_info','closed','duplicate','other'];
/** `bare` (2026-11-27): no visible link while closed; «Sugerir un cambio» and the «…» menu open it through #reportar. */
export function PlaceReportForm({slug,locale,bare=false}:{slug:string;locale:string;bare?:boolean}){
 const en=locale==='en',t=(es:string,english:string)=>en?english:es;
 const reportId=useRef<string|null>(null),[state,setState]=useState<'idle'|'sending'|'sent'|'error'|'limit'>('idle');
 const box=useRef<HTMLDetailsElement>(null);
 // Two entries, one form (owner 2026-11-27): #sugerir-cambio is a data correction («Sugerir un cambio», only the data
 // reasons); #reportar is «Reportar un problema o pedir el retiro» (every reason, incl. removal under Ley 10.946).
 const [mode,setMode]=useState<'suggest'|'report'>('report');
 useEffect(()=>{const open=()=>{const h=window.location.hash;if((h!=='#reportar'&&h!=='#sugerir-cambio')||!box.current)return;setMode(h==='#sugerir-cambio'?'suggest':'report');reportId.current=null;box.current.open=true;box.current.querySelector('summary')?.focus({preventScroll:true});
  // Brought into view here: «sugerir-cambio» is no element of the page, so nothing scrolled to it and on a phone it looked as if nothing had opened
  // (2026-12-27). Two frames: the tab that holds the form is painted first (place-tabs.tsx).
  requestAnimationFrame(()=>requestAnimationFrame(()=>box.current?.scrollIntoView({block:'start'})));};
  open();window.addEventListener('hashchange',open);return()=>window.removeEventListener('hashchange',open);},[]);
 async function submit(event:FormEvent<HTMLFormElement>){
  event.preventDefault();if(state==='sending')return;
  const form=new FormData(event.currentTarget);reportId.current??=crypto.randomUUID();setState('sending');
  try{
   const response=await fetch(`/api/lugar/${encodeURIComponent(slug)}/reporte`,{method:'POST',headers:{'content-type':'application/json'},
    body:JSON.stringify({reportId:reportId.current,kind:form.get('kind'),message:form.get('message'),email:form.get('email')??''})});
   setState(response.ok?'sent':response.status===429?'limit':'error');
  }catch{setState('error');}
 }
 if(state==='sent')return <section id="reportar" aria-live="polite" data-place-report="sent" className="rounded-2xl bg-emerald-50 p-5 text-emerald-900">
  {mode==='suggest'?t('Gracias. Revisaremos su sugerencia y actualizaremos la ficha si corresponde.','Thank you. We will review your suggestion and update the listing if appropriate.'):t('Gracias. Revisaremos su reporte. Si pidió el retiro, le escribiremos al correo indicado.','Thank you. We will review your report. If you requested removal, we will write to the email you provided.')}</section>;
 return <details ref={box} id="reportar" className={`${bare?'[&:not([open])]:hidden ':''}group scroll-mt-24 px-1 text-[#162543] open:rounded-2xl open:border open:border-[#e5e9ee] open:bg-white open:px-4 open:py-2`} data-place-report={state}>
  {/* A small grey link until it is opened (2026-11-26): the form is rarely needed and the card weighed on the page. */}
  <summary className="flex min-h-11 w-fit cursor-pointer list-none items-center gap-2 text-[13.5px] font-semibold text-[#52627a] hover:text-[#162543] hover:underline group-open:text-[#162543] group-open:no-underline focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#009FD9] [&::-webkit-details-marker]:hidden">{mode==='suggest'?<PenLine aria-hidden="true" className="h-4 w-4 shrink-0"/>:<Flag aria-hidden="true" className="h-4 w-4 shrink-0"/>}{mode==='suggest'?t('Sugerir un cambio','Suggest an edit'):t('Reportar un problema o pedir el retiro','Report a problem or request removal')}</summary>
  <form onSubmit={submit} className="mt-2 space-y-3 pb-2">
   <label className="block text-sm font-medium" htmlFor="place-report-kind">{mode==='suggest'?t('¿Qué hay que cambiar?','What needs to change?'):t('Motivo','Reason')}</label>
   <select id="place-report-kind" name="kind" required className="min-h-11 w-full rounded-lg border border-slate-300 px-3" onChange={()=>{reportId.current=null;}}>
    {(mode==='suggest'?SUGGEST_KINDS:REPORT_KINDS).map(k=><option key={k} value={k}>{LABELS[k][en?1:0]}</option>)}
   </select>
   <label className="block text-sm font-medium" htmlFor="place-report-message">{t('Detalle','Details')}</label>
   <textarea id="place-report-message" name="message" required minLength={5} maxLength={2000} rows={4} className="w-full rounded-lg border border-slate-300 p-3" onChange={()=>{reportId.current=null;}}/>
   <label className="block text-sm font-medium" htmlFor="place-report-email">{t('Correo para responderle (opcional)','Email for our reply (optional)')}</label>
   <input id="place-report-email" name="email" type="email" maxLength={254} autoComplete="email" className="min-h-11 w-full rounded-lg border border-slate-300 px-3" onChange={()=>{reportId.current=null;}}/>
   <p className="text-xs text-slate-600">{t('Usaremos su correo solo para atender este reporte.','We will use your email only to handle this report.')}</p>
   {state==='error'&&<p role="alert" className="text-sm text-red-700">{t('No pudimos enviar el reporte. Revise los datos e intente de nuevo.','We could not send the report. Please check the details and try again.')}</p>}
   {state==='limit'&&<p role="alert" className="text-sm text-red-700">{t('Se recibieron demasiados reportes. Intente más tarde.','Too many reports were received. Please try again later.')}</p>}
   <button type="submit" disabled={state==='sending'} className="inline-flex min-h-11 items-center rounded-full bg-[#162543] px-5 font-semibold text-white focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 disabled:opacity-60">
    {state==='sending'?t('Enviando…','Sending…'):mode==='suggest'?t('Enviar sugerencia','Send suggestion'):t('Enviar reporte','Send report')}</button>
  </form>
 </details>;
}
