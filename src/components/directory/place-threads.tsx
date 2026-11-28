'use client';
import {useCallback,useEffect,useRef,useState,type FormEvent} from 'react';
import type {PlaceThread,PlaceThreadSummary} from '@/lib/directory/place-messages';

/**
 * Yelp parity Y20/Y21/Y33 (migration 581): conversations between a person and claimed businesses, for both sides.
 * Customer: /mis-mensajes (list from /api/mis-mensajes). Business: «Mi negocio › Mensajes» (list from
 * /api/negocio/mensajes?placeId=…). Opening and replying always go through /api/mis-mensajes; the SQL decides the side.
 * ?conversacion=<id> opens one conversation (the in-app notice links there). In-app only: no e-mail, SMS or push.
 * Texts wrap; nothing is cut.
 */
const ring='focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#009FD9]';
const primary=`inline-flex min-h-11 items-center rounded-full bg-[#162543] px-5 text-sm font-semibold text-white hover:bg-[#22355c] disabled:opacity-60 ${ring}`;
const secondary=`inline-flex min-h-11 items-center rounded-full border border-slate-300 bg-white px-4 text-sm font-semibold text-[#162543] hover:border-[#009FD9] ${ring}`;
const fmt=(iso:string,en:boolean)=>new Date(iso).toLocaleString(en?'en-US':'es-CR',{timeZone:'America/Costa_Rica',day:'numeric',month:'short',hour:'2-digit',minute:'2-digit'});

export function PlaceThreads({locale,side,listUrl,expectedActor,initialThread}:{locale:string;side:'customer'|'business';listUrl:string;expectedActor?:string;initialThread?:string|null}){
 const en=locale==='en',t=(es:string,english:string)=>en?english:es,prefix=en?'/en':'';
 const [threads,setThreads]=useState<PlaceThreadSummary[]|null>(null),[open,setOpen]=useState<PlaceThread|null>(null),[openId,setOpenId]=useState<string|null>(initialThread??null);
 const [error,setError]=useState<string|null>(null),[sending,setSending]=useState(false),[draft,setDraft]=useState('');
 const action=useRef<{id:string;text:string}|null>(null);
 const headers=useCallback((json=false)=>({...(json?{'content-type':'application/json'}:{}),...(expectedActor?{'x-pro-expected-actor':expectedActor}:{})}),[expectedActor]);
 // Fetchers return the data; state is set in the promise callbacks (never synchronously inside an effect).
 const fetchList=useCallback(async():Promise<PlaceThreadSummary[]|null>=>{
  const r=await fetch(listUrl,{cache:'no-store',headers:headers()}).catch(()=>null);
  return r?.ok?((await r.json()) as {threads:PlaceThreadSummary[]}).threads:null;
 },[listUrl,headers]);
 const fetchThread=useCallback(async(id:string):Promise<PlaceThread|null>=>{
  const r=await fetch(`/api/mis-mensajes?conversacion=${id}`,{cache:'no-store',headers:headers()}).catch(()=>null);
  return r?.ok?await r.json() as PlaceThread:null;
 },[headers]);
 const listFailed=t('No se pudieron cargar los mensajes. Recargue la página.','Could not load the messages. Please reload.'),threadFailed=t('No se pudo abrir la conversación.','Could not open the conversation.');
 const refreshList=useCallback(()=>fetchList().then(l=>{if(l)setThreads(l);else setError(listFailed);}),[fetchList,listFailed]);
 const refreshThread=useCallback((id:string)=>fetchThread(id).then(th=>{if(th)setOpen(th);else setError(threadFailed);}),[fetchThread,threadFailed]);
 useEffect(()=>{void refreshList();},[refreshList]);
 useEffect(()=>{if(openId)void refreshThread(openId);},[openId,refreshThread]);
 const choose=(id:string|null)=>{
  setOpenId(id);setError(null);setDraft('');action.current=null;
  const u=new URL(window.location.href);if(id)u.searchParams.set('conversacion',id);else u.searchParams.delete('conversacion');
  window.history.pushState(null,'',u.toString());
 };
 useEffect(()=>{const onPop=()=>setOpenId(new URL(window.location.href).searchParams.get('conversacion'));window.addEventListener('popstate',onPop);return ()=>window.removeEventListener('popstate',onPop);},[]);
 const reply=async(e:FormEvent)=>{
  e.preventDefault();if(!open||!draft.trim())return;
  if(!action.current||action.current.text!==draft)action.current={id:crypto.randomUUID(),text:draft};
  setSending(true);setError(null);
  try{
   const r=await fetch('/api/mis-mensajes',{method:'POST',headers:headers(true),body:JSON.stringify({actionId:action.current.id,threadId:open.threadId,body:draft})});
   if(r.ok){action.current=null;setDraft('');await Promise.all([refreshThread(open.threadId),refreshList()]);return;}
   const j=await r.json().catch(()=>null) as {errorEn?:string;error?:string}|null;
   setError(r.status===422?(en?j?.errorEn:j?.error)??t('Revise el mensaje.','Check the message.')
    :r.status===400?t('Revise el mensaje: de 1 a 2000 caracteres y sin enlaces.','Check the message: 1 to 2000 characters and no links.')
    :r.status===429?t('Llegó al límite de mensajes de hoy. Intente mañana.','You reached today\'s message limit. Try again tomorrow.')
    :t('No se pudo enviar. Reintente: no se duplicará.','Could not send. Retry: it will not be duplicated.'));
  }catch{setError(t('No se pudo comprobar el envío. Reintente: no se duplicará.','Could not confirm the message was sent. Retry: it will not be duplicated.'));}finally{setSending(false);}
 };
 const kindLabel=(k:PlaceThreadSummary['kind'])=>k==='quote'?t('Solicitud de cotización','Quote request'):k==='review'?t('Sobre una reseña','About a review'):t('Mensaje','Message');
 const who=(s:PlaceThreadSummary|PlaceThread)=>side==='business'?(s.customerName??t('Cliente','Customer')):s.placeName;
 const mine=(sender:'customer'|'business')=>sender===side;

 if(open&&openId===open.threadId)return <section data-place-thread={open.threadId} data-place-thread-side={open.side} className="space-y-4">
  <button type="button" className={secondary} onClick={()=>choose(null)} data-place-thread-back>{t('← Todas las conversaciones','← All conversations')}</button>
  <header className="space-y-1">
   <h2 className="text-xl font-bold">{who(open)}</h2>
   <p className="text-sm text-[#52627a]">{kindLabel(open.kind)}{open.subject?`: ${open.subject}`:''}</p>
   {side==='customer'&&<p className="text-sm"><a className={`font-semibold text-[#0083b0] underline ${ring}`} href={`${prefix}/negocios/${open.placeSlug}`}>{t('Ver la ficha del negocio','Open the business page')}</a></p>}
   {open.review&&<p className="rounded-xl bg-[#F7FAFC] p-3 text-sm text-[#334155]" data-place-thread-review>{t('Reseña','Review')} ({open.review.rating} ★): {open.review.comment}</p>}
  </header>
  <ol className="space-y-3" data-place-thread-messages={open.messages.length}>
   {open.messages.map(m=><li key={m.id} data-place-message={m.sender} className={`max-w-[85%] rounded-2xl px-4 py-3 text-[15px] leading-6 [overflow-wrap:anywhere] ${mine(m.sender)?'ml-auto bg-[#162543] text-white':'border border-slate-200 bg-white text-[#162543]'}`}>
    <p className="whitespace-pre-wrap">{m.body}</p>
    <p className={`mt-1 text-xs ${mine(m.sender)?'text-slate-200':'text-[#68778d]'}`}>{mine(m.sender)?t('Usted','You'):m.sender==='business'?open.placeName:(open.customerName??t('Cliente','Customer'))} · {fmt(m.at,en)}</p></li>)}
  </ol>
  <form onSubmit={reply} className="space-y-2" data-place-thread-reply>
   <label className="block text-sm font-semibold" htmlFor="place-thread-reply">{t('Su respuesta','Your reply')}</label>
   <textarea id="place-thread-reply" value={draft} onChange={e=>setDraft(e.target.value)} maxLength={2000} rows={4}
    className={`w-full rounded-xl border border-slate-300 bg-white p-3 text-base text-[#162543] ${ring}`}/>
   <p className="text-xs text-[#52627a]">{t('Sin enlaces. La otra parte lo verá en ContrataCR.','No links. The other side will see it in ContrataCR.')}</p>
   {error&&<p role="alert" className="text-sm font-semibold text-red-700">{error}</p>}
   <button type="submit" disabled={sending||!draft.trim()} className={primary}>{sending?t('Enviando...','Sending...'):t('Enviar','Send')}</button>
  </form>
 </section>;

 return <section className="space-y-3" data-place-threads={threads?threads.length:'loading'}>
  {error&&<p role="alert" className="text-sm font-semibold text-red-700">{error}</p>}
  {threads===null&&!error&&<p className="text-sm text-[#52627a]">{t('Cargando...','Loading...')}</p>}
  {threads?.length===0&&<p data-place-threads-empty className="rounded-2xl border border-slate-200 bg-white p-5 text-[#334155]">{side==='business'
   ?t('Todavía no tiene mensajes. Cuando un cliente le escriba o le pida una cotización desde su ficha, aparecerá aquí.','No messages yet. When a customer writes to you or asks for a quote from your page, it will show here.')
   :t('Todavía no tiene conversaciones con negocios. Escriba a un negocio desde su ficha.','You have no conversations with businesses yet. Write to a business from its page.')}</p>}
  {threads&&threads.length>0&&<ul className="space-y-2">{threads.map(s=><li key={s.threadId}>
   <button type="button" onClick={()=>choose(s.threadId)} data-place-thread-row={s.threadId} data-unread={s.unread||undefined}
    className={`flex w-full flex-col gap-1 rounded-2xl border bg-white px-4 py-3 text-left hover:bg-[#f7fafc] ${s.unread?'border-[#009FD9]':'border-[#e5e9ee]'} ${ring}`}>
    <span className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1">
     <span className="text-[15px] font-semibold text-[#162543]">{who(s)}{s.unread&&<span className="ml-2 rounded-full bg-[#eaf7fd] px-2 py-0.5 text-[11px] font-bold text-[#0083b0]">{t('Nuevo','New')}</span>}</span>
     <span className="text-xs text-[#68778d]">{fmt(s.lastMessageAt,en)}</span></span>
    <span className="text-sm text-[#52627a]">{kindLabel(s.kind)}{s.subject?`: ${s.subject}`:''}</span>
    {s.last&&<span className="whitespace-pre-wrap text-sm text-[#334155] [overflow-wrap:anywhere]">{s.last.sender===side?t('Usted: ','You: '):''}{s.last.body}</span>}
   </button></li>)}</ul>}
 </section>;
}
