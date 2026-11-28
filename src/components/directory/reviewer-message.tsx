'use client';
import {useRef,useState,type FormEvent} from 'react';

/**
 * Yelp parity Y33 (migration 581): «Escribir en privado» under a review in «Mi negocio › Reseñas». The business sends
 * ONE private message to the author (reviews written with an account only) and waits for an answer before writing
 * again. The conversation continues in «Mi negocio › Mensajes». In-app only.
 */
const ring='focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#009FD9]';
export function ReviewerMessage({reviewId,locale,messagesHref}:{reviewId:string;locale:string;messagesHref:string}){
 const en=locale==='en',t=(es:string,english:string)=>en?english:es;
 const [open,setOpen]=useState(false),[text,setText]=useState(''),[state,setState]=useState<'idle'|'sending'|'sent'>('idle'),[error,setError]=useState<string|null>(null),[thread,setThread]=useState<string|null>(null);
 const action=useRef<{id:string;text:string}|null>(null);
 const submit=async(e:FormEvent)=>{
  e.preventDefault();if(!action.current||action.current.text!==text)action.current={id:crypto.randomUUID(),text};
  setState('sending');setError(null);
  try{
   const r=await fetch('/api/negocio/mensajes',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({actionId:action.current.id,reviewId,body:text})});
   const j=await r.json().catch(()=>null) as {threadId?:string;reason?:string;error?:string;errorEn?:string}|null;
   if(r.ok){setThread(j?.threadId??null);setState('sent');action.current=null;return;}
   setState('idle');
   setError(r.status===422?(en?j?.errorEn:j?.error)??t('Revise el mensaje.','Check the message.')
    :j?.reason==='message_wait'?t('Ya le escribió a esta persona. Espere su respuesta en Mensajes.','You already wrote to this person. Wait for their answer in Messages.')
    :j?.reason==='message_no_author'?t('Esta reseña no permite mensajes privados.','This review does not allow private messages.')
    :r.status===400?t('Revise el mensaje: de 1 a 2000 caracteres y sin enlaces.','Check the message: 1 to 2000 characters and no links.')
    :t('No se pudo enviar. Reintente: no se duplicará.','Could not send. Retry: it will not be duplicated.'));
  }catch{setState('idle');setError(t('No se pudo comprobar el envío. Reintente: no se duplicará.','Could not confirm the message was sent. Retry: it will not be duplicated.'));}
 };
 if(state==='sent')return <p role="status" data-reviewer-message-sent className="mt-2 rounded-xl bg-emerald-50 p-2 text-sm text-emerald-900">{t('Mensaje privado enviado. ','Private message sent. ')}
  <a className={`font-semibold underline ${ring}`} href={thread?`${messagesHref}&conversacion=${thread}`:messagesHref}>{t('Ver en Mensajes','View in Messages')}</a></p>;
 return <div className="mt-2 space-y-2" data-reviewer-message={reviewId}>
  {!open?<button type="button" onClick={()=>setOpen(true)} className={`inline-flex min-h-11 items-center rounded-full border border-slate-300 bg-white px-4 text-sm font-semibold text-[#162543] hover:border-[#009FD9] ${ring}`}>{t('Escribir en privado','Write privately')}</button>
  :<form onSubmit={submit} className="space-y-2">
   <label className="flex flex-col gap-1 text-sm font-medium">{t('Mensaje privado a quien escribió la reseña (no se publica)','Private message to the reviewer (not published)')}
    <textarea value={text} onChange={e=>setText(e.target.value)} rows={3} maxLength={2000} required className={`w-full rounded-xl border border-slate-300 bg-white p-3 text-base text-[#162543] ${ring}`}/></label>
   <p className="text-xs text-[#52627a]">{t('Un solo mensaje hasta que la persona responda. No pida que cambie o borre su reseña.','One message until the person answers. Do not ask them to change or delete their review.')}</p>
   {error&&<p role="alert" className="text-sm font-semibold text-red-700">{error}</p>}
   <div className="flex flex-wrap gap-2"><button type="submit" disabled={state==='sending'||!text.trim()} className={`inline-flex min-h-11 items-center rounded-full bg-[#162543] px-5 text-sm font-semibold text-white disabled:opacity-60 ${ring}`}>{t('Enviar mensaje privado','Send private message')}</button>
    <button type="button" onClick={()=>setOpen(false)} className={`inline-flex min-h-11 items-center rounded-full border border-slate-300 px-4 text-sm font-semibold ${ring}`}>{t('Cancelar','Cancel')}</button></div>
  </form>}
 </div>;
}
