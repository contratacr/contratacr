'use client';
import {useRef,useState,type FormEvent,type ReactNode} from 'react';
import {MessageSquare,FileText} from 'lucide-react';
import type {QuoteCandidate} from '@/lib/directory/place-messages';

/**
 * Yelp parity Y20/Y21 (migration 581), «Información» tab of a claimed place: «Enviar un mensaje» and «Pedir una
 * cotización». A quote may also go to up to 4 more businesses of the same section that the PERSON ticks (none ticked by
 * default, nearest first, never ordered by payment). Signed-in only; replies arrive in «Mis mensajes» (in-app only).
 */
const ring='focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#009FD9]';
const ROW=`flex min-h-[58px] w-full items-center gap-3 rounded-2xl border border-[#e5e9ee] bg-white px-4 py-2.5 text-left transition-colors hover:bg-[#f7fafc] max-lg:rounded-none max-lg:border-0 max-lg:bg-transparent max-lg:px-0 max-lg:py-3.5 ${ring}`;
const primary=`inline-flex min-h-11 items-center rounded-full bg-[#162543] px-5 text-sm font-semibold text-white hover:bg-[#22355c] disabled:opacity-60 ${ring}`;
const field=`w-full rounded-xl border border-slate-300 bg-white px-3 py-2.5 text-base text-[#162543] ${ring}`;

export function PlaceMessageBox({slug,placeName,locale,signedIn,loginHref}:{slug:string;placeName:string;locale:string;signedIn:boolean;loginHref:string|null}){
 const en=locale==='en',t=(es:string,english:string)=>en?english:es,prefix=en?'/en':'';
 const [mode,setMode]=useState<'message'|'quote'|null>(null),[subject,setSubject]=useState(''),[body,setBody]=useState('');
 const [candidates,setCandidates]=useState<QuoteCandidate[]|null>(null),[picked,setPicked]=useState<string[]>([]);
 const [state,setState]=useState<'idle'|'sending'|'sent'>('idle'),[error,setError]=useState<string|null>(null),[sentTo,setSentTo]=useState<string[]>([]);
 const action=useRef<{id:string;key:string}|null>(null);
 const start=async(m:'message'|'quote')=>{
  setMode(m);setError(null);setState('idle');
  if(m==='quote'&&candidates===null){
   const r=await fetch(`/api/lugar/${encodeURIComponent(slug)}/mensajes`,{cache:'no-store'}).catch(()=>null);
   setCandidates(r?.ok?((await r.json()) as {candidates:QuoteCandidate[]}).candidates:[]);
  }
 };
 const toggle=(s:string)=>setPicked(p=>p.includes(s)?p.filter(x=>x!==s):p.length>=4?p:[...p,s]);
 const submit=async(e:FormEvent)=>{
  e.preventDefault();if(!mode)return;
  const payload={kind:mode,body,...(mode==='quote'?{subject,alsoSlugs:picked}:subject.trim()?{subject}:{})};
  const key=JSON.stringify(payload);if(!action.current||action.current.key!==key)action.current={id:crypto.randomUUID(),key};
  setState('sending');setError(null);
  try{
   const r=await fetch(`/api/lugar/${encodeURIComponent(slug)}/mensajes`,{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({actionId:action.current.id,...payload})});
   if(r.ok){const j=await r.json() as {threads:{name:string}[]};setSentTo(j.threads.map(x=>x.name));setState('sent');action.current=null;setBody('');setSubject('');setPicked([]);return;}
   const j=await r.json().catch(()=>null) as {error?:string;errorEn?:string}|null;
   setState('idle');
   setError(r.status===422?(en?j?.errorEn:j?.error)??t('Revise el mensaje.','Check the message.')
    :r.status===400?t('Revise el mensaje: de 1 a 2000 caracteres, sin enlaces; la cotización necesita un asunto.','Check the message: 1 to 2000 characters, no links; a quote needs a subject.')
    :r.status===429?t('Llegó al límite de mensajes de hoy. Intente mañana.','You reached today\'s message limit. Try again tomorrow.')
    :r.status===404?t('Este negocio no recibe mensajes por ahora.','This business does not take messages right now.')
    :t('No se pudo enviar. Reintente: no se duplicará.','Could not send. Retry: it will not be duplicated.'));
  }catch{setState('idle');setError(t('No se pudo comprobar el envío. Reintente: no se duplicará.','Could not confirm the message was sent. Retry: it will not be duplicated.'));}
 };
 const rowBody=(icon:ReactNode,label:string,hint:string)=><>
  <span aria-hidden="true" className="grid h-6 w-6 shrink-0 place-items-center text-[#52627a]">{icon}</span>
  <span className="flex min-w-0 flex-1 flex-col"><span className="text-[15px] font-semibold leading-snug text-[#162543]">{label}</span><span className="text-[13px] text-[#526277]">{hint}</span></span></>;
 return <section id="escribir-negocio" aria-labelledby="place-message-title" data-place-message-box className="scroll-mt-32 space-y-3">
  <h2 id="place-message-title" className="text-xl font-extrabold text-[#162543]">{t('Escribir al negocio','Write to the business')}</h2>
  {!signedIn?<ul><li><a className={ROW} href={loginHref??`${prefix}/login`} data-place-message-login>{rowBody(<MessageSquare className="h-5 w-5"/>,t('Inicie sesión para escribir al negocio','Sign in to write to the business'),t('Mensajes y cotizaciones dentro de ContrataCR.','Messages and quotes inside ContrataCR.'))}</a></li></ul>
  :state==='sent'?<div role="status" data-place-message-sent={sentTo.length} className="space-y-2 rounded-2xl border border-emerald-200 bg-emerald-50 p-4 text-[#065f46]">
   <p className="font-semibold">{sentTo.length>1?t(`Enviamos su solicitud a ${sentTo.length} negocios: ${sentTo.join(', ')}.`,`We sent your request to ${sentTo.length} businesses: ${sentTo.join(', ')}.`):t(`Enviamos su mensaje a "${placeName}".`,`We sent your message to "${placeName}".`)}</p>
   <p className="text-sm">{t('Las respuestas llegarán a "Mis mensajes" y a sus notificaciones.','Replies will arrive in "My messages" and in your notifications.')} <a className={`font-semibold underline ${ring}`} href={`${prefix}/mis-mensajes`}>{t('Abrir Mis mensajes','Open My messages')}</a></p>
  </div>
  :<>
   <ul className="space-y-2 max-lg:space-y-0 max-lg:divide-y max-lg:divide-[#eef2f6]">
    <li><button type="button" className={ROW} aria-expanded={mode==='message'} onClick={()=>void start('message')} data-place-message-start="message">{rowBody(<MessageSquare className="h-5 w-5"/>,t('Enviar un mensaje','Send a message'),t('Una pregunta sobre horarios, disponibilidad o servicios.','A question about hours, availability or services.'))}</button></li>
    <li><button type="button" className={ROW} aria-expanded={mode==='quote'} onClick={()=>void start('quote')} data-place-message-start="quote">{rowBody(<FileText className="h-5 w-5"/>,t('Pedir una cotización','Request a quote'),t('Puede enviarla también a otros negocios que usted elija.','You can also send it to other businesses you choose.'))}</button></li>
   </ul>
   {mode&&<form onSubmit={submit} className="space-y-3 rounded-2xl border border-[#e5e9ee] bg-white p-4" data-place-message-form={mode}>
    <div className="space-y-1"><label htmlFor="place-message-subject" className="block text-sm font-semibold">{mode==='quote'?t('¿Qué necesita?','What do you need?'):t('Asunto (opcional)','Subject (optional)')}</label>
     <input id="place-message-subject" value={subject} onChange={e=>setSubject(e.target.value)} maxLength={120} required={mode==='quote'} className={`min-h-11 ${field}`}/></div>
    <div className="space-y-1"><label htmlFor="place-message-body" className="block text-sm font-semibold">{mode==='quote'?t('Detalles (cantidad, fecha, lugar)','Details (quantity, date, place)'):t('Mensaje','Message')}</label>
     <textarea id="place-message-body" value={body} onChange={e=>setBody(e.target.value)} maxLength={2000} rows={4} required className={field}/>
     <p className="text-xs text-[#52627a]">{t('Sin enlaces ni datos de tarjetas. El negocio le responderá dentro de ContrataCR.','No links or card details. The business will reply inside ContrataCR.')}</p></div>
    {mode==='quote'&&<fieldset className="space-y-2" data-place-quote-candidates={candidates?.length??'loading'}>
     <legend className="text-sm font-semibold">{t('Enviar también a (opcional, hasta 4)','Also send to (optional, up to 4)')}</legend>
     {candidates===null?<p className="text-sm text-[#52627a]">{t('Buscando negocios similares...','Looking for similar businesses...')}</p>
     :candidates.length===0?<p className="text-sm text-[#52627a]">{t('No hay otros negocios cercanos de esta sección que reciban mensajes.','There are no other nearby businesses in this section that take messages.')}</p>
     :<><p className="text-xs text-[#52627a]">{t('Ordenados por cercanía. Ninguno paga por aparecer aquí.','Ordered by distance. None of them pays to appear here.')}</p>
      <ul className="space-y-1">{candidates.map(c=><li key={c.slug}><label className="flex min-h-11 items-center gap-3 rounded-xl px-2 hover:bg-[#f7fafc]">
       <input type="checkbox" className="h-5 w-5 accent-[#162543]" checked={picked.includes(c.slug)} onChange={()=>toggle(c.slug)} disabled={!picked.includes(c.slug)&&picked.length>=4} data-place-quote-candidate={c.slug}/>
       <span className="text-[15px] text-[#162543]">{c.name}{(c.area||c.distanceKm!=null)&&<span className="block text-xs text-[#68778d]">{[c.area,c.distanceKm!=null?`${c.distanceKm} km`:null].filter(Boolean).join(' · ')}</span>}</span></label></li>)}</ul></>}
    </fieldset>}
    {error&&<p role="alert" className="text-sm font-semibold text-red-700">{error}</p>}
    <button type="submit" disabled={state==='sending'} className={primary}>{state==='sending'?t('Enviando...','Sending...'):mode==='quote'?(picked.length?t(`Enviar a ${picked.length+1} negocios`,`Send to ${picked.length+1} businesses`):t('Enviar solicitud','Send request')):t('Enviar mensaje','Send message')}</button>
   </form>}
  </>}
 </section>;
}
