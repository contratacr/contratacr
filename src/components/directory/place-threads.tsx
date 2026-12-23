'use client';
import {useCallback,useEffect,useRef,useState,type FormEvent} from 'react';
import {PanelListSkeleton,Skeleton} from '@/components/ui/content-loading';
import type {PlaceThread,PlaceThreadSummary} from '@/lib/directory/place-messages';

/**
 * Yelp parity Y20/Y21/Y33 (migration 581): conversations between a person and claimed businesses, for both sides.
 * Customer: the single inbox /mensajes (owner 2026-12-11; /mis-mensajes redirects there). Business: «Mi negocio › Mensajes» (list from
 * /api/negocio/mensajes?placeId=…). Opening and replying always go through /api/mis-mensajes; the SQL decides the side.
 * ?conversacion=<id> opens one conversation (the in-app notice links there). In-app only: no e-mail, SMS or push.
 * Texts wrap; nothing is cut.
 */
const ring='focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#009FD9]';
const primary=`inline-flex min-h-11 items-center rounded-full bg-[#162543] px-5 text-sm font-semibold text-white hover:bg-[#22355c] disabled:opacity-60 ${ring}`;
const secondary=`inline-flex min-h-11 items-center rounded-full border border-slate-300 bg-white px-4 text-sm font-semibold text-[#162543] hover:border-[#009FD9] ${ring}`;
const fmt=(iso:string,en:boolean)=>new Date(iso).toLocaleString(en?'en-US':'es-CR',{timeZone:'America/Costa_Rica',day:'numeric',month:'short',hour:'2-digit',minute:'2-digit'});

const kindLabelOf=(k:PlaceThreadSummary['kind'],t:(es:string,en:string)=>string)=>k==='quote'?t('Solicitud de cotización','Quote request'):k==='review'?t('Sobre una reseña','About a review'):t('Mensaje','Message');
const replyError=(status:number,j:{errorEn?:string;error?:string}|null,en:boolean,t:(es:string,en:string)=>string)=>status===422?(en?j?.errorEn:j?.error)??t('Revise el mensaje.','Check the message.')
 :status===400?t('Revise el mensaje: de 1 a 2000 caracteres y sin enlaces.','Check the message: 1 to 2000 characters and no links.')
 :status===429?t('Llegó al límite de mensajes de hoy. Intente mañana.','You reached today\'s message limit. Try again tomorrow.')
 :t('No se pudo enviar. Reintente: no se duplicará.','Could not send. Retry: it will not be duplicated.');

/**
 * One conversation with a business, opened and answered through /api/mis-mensajes (the SQL decides the reader's side).
 * Used by the lists below and by the single inbox /mensajes (owner 2026-12-11). `onRead` runs once the server marked it
 * read; `onReplied` after a reply was saved.
 */
export function PlaceThreadView({locale,threadId,expectedActor,onBack,backLabel,onRead,onReplied,className}:{locale:string;threadId:string;expectedActor?:string;onBack:()=>void;backLabel?:string;onRead?:()=>void;onReplied?:()=>void;className?:string}){
 const en=locale==='en',t=(es:string,english:string)=>en?english:es,prefix=en?'/en':'';
 const [open,setOpen]=useState<PlaceThread|null>(null),[error,setError]=useState<string|null>(null),[sending,setSending]=useState(false),[draft,setDraft]=useState('');
 const action=useRef<{id:string;text:string}|null>(null);
 const headers=useCallback((json=false)=>({...(json?{'content-type':'application/json'}:{}),...(expectedActor?{'x-pro-expected-actor':expectedActor}:{})}),[expectedActor]);
 const threadFailed=t('No se pudo abrir la conversación.','Could not open the conversation.');
 const onReadRef=useRef(onRead);useEffect(()=>{onReadRef.current=onRead;},[onRead]);
 const refresh=useCallback(()=>fetch(`/api/mis-mensajes?conversacion=${threadId}`,{cache:'no-store',headers:headers()}).catch(()=>null)
  .then(async r=>r?.ok?await r.json() as PlaceThread:null).then(th=>{if(th){setOpen(th);onReadRef.current?.();}else setError(threadFailed);}),[threadId,headers,threadFailed]);
 useEffect(()=>{void refresh();},[refresh]);
 const reply=async(e:FormEvent)=>{
  e.preventDefault();if(!open||!draft.trim())return;
  if(!action.current||action.current.text!==draft)action.current={id:crypto.randomUUID(),text:draft};
  setSending(true);setError(null);
  try{
   const r=await fetch('/api/mis-mensajes',{method:'POST',headers:headers(true),body:JSON.stringify({actionId:action.current.id,threadId:open.threadId,body:draft})});
   if(r.ok){action.current=null;setDraft('');await refresh();onReplied?.();return;}
   setError(replyError(r.status,await r.json().catch(()=>null) as {errorEn?:string;error?:string}|null,en,t));
  }catch{setError(t('No se pudo comprobar el envío. Reintente: no se duplicará.','Could not confirm the message was sent. Retry: it will not be duplicated.'));}finally{setSending(false);}
 };
 const back=<button type="button" className={secondary} onClick={onBack} data-place-thread-back>{backLabel??t('← Todas las conversaciones','← All conversations')}</button>;
 if(!open||open.threadId!==threadId)return <section className={`space-y-4 ${className??''}`} data-place-thread-loading>{back}
  {error?<p role="alert" className="text-sm font-semibold text-red-700">{error}</p>:<div role="status" aria-busy="true" className="space-y-4"><span className="sr-only">{t('Cargando','Loading')}</span>
   <Skeleton className="h-6 w-1/2 rounded-full"/><Skeleton className="h-4 w-2/3 rounded-full"/><Skeleton className="h-16 w-[70%] rounded-2xl"/><Skeleton className="ml-auto h-16 w-[70%] rounded-2xl"/></div>}</section>;
 const side=open.side,mine=(sender:'customer'|'business')=>sender===side;
 const who=side==='business'?(open.customerName??t('Cliente','Customer')):open.placeName;
 return <section data-place-thread={open.threadId} data-place-thread-side={open.side} className={`space-y-4 ${className??''}`}>
  {back}
  <header className="space-y-1">
   <h2 className="text-xl font-bold break-words">{who}</h2>
   <p className="text-sm text-[#52627a]">{side==='business'?`${open.placeName} · `:''}{kindLabelOf(open.kind,t)}{open.subject?`: ${open.subject}`:''}</p>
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
}

export function PlaceThreads({locale,side,listUrl,expectedActor,initialThread}:{locale:string;side:'customer'|'business';listUrl:string;expectedActor?:string;initialThread?:string|null}){
 const en=locale==='en',t=(es:string,english:string)=>en?english:es;
 const [threads,setThreads]=useState<PlaceThreadSummary[]|null>(null),[openId,setOpenId]=useState<string|null>(initialThread??null),[error,setError]=useState<string|null>(null);
 const headers=useCallback(()=>({...(expectedActor?{'x-pro-expected-actor':expectedActor}:{})}),[expectedActor]);
 const listFailed=t('No se pudieron cargar los mensajes. Recargue la página.','Could not load the messages. Please reload.');
 // State is set in the promise callbacks (never synchronously inside an effect).
 const refreshList=useCallback(()=>fetch(listUrl,{cache:'no-store',headers:headers()}).catch(()=>null)
  .then(async r=>r?.ok?((await r.json()) as {threads:PlaceThreadSummary[]}).threads:null).then(l=>{if(l)setThreads(l);else setError(listFailed);}),[listUrl,headers,listFailed]);
 useEffect(()=>{void refreshList();},[refreshList]);
 const choose=(id:string|null)=>{
  setOpenId(id);setError(null);
  const u=new URL(window.location.href);if(id)u.searchParams.set('conversacion',id);else u.searchParams.delete('conversacion');
  window.history.pushState(null,'',u.toString());
 };
 useEffect(()=>{const onPop=()=>setOpenId(new URL(window.location.href).searchParams.get('conversacion'));window.addEventListener('popstate',onPop);return ()=>window.removeEventListener('popstate',onPop);},[]);
 const who=(s:PlaceThreadSummary)=>side==='business'?(s.customerName??t('Cliente','Customer')):s.placeName;

 if(openId)return <PlaceThreadView key={openId} locale={locale} threadId={openId} expectedActor={expectedActor} onBack={()=>choose(null)} onReplied={()=>void refreshList()}/>;

 return <section className="space-y-3" data-place-threads={threads?threads.length:'loading'}>
  {error&&<p role="alert" className="text-sm font-semibold text-red-700">{error}</p>}
  {threads===null&&!error&&<PanelListSkeleton compacto/>}
  {threads?.length===0&&<p data-place-threads-empty className="rounded-2xl border border-slate-200 bg-white p-5 text-[#334155]">{side==='business'
   ?t('Todavía no tiene mensajes. Cuando un cliente le escriba o le pida una cotización desde su ficha, aparecerá aquí.','No messages yet. When a customer writes to you or asks for a quote from your page, it will show here.')
   :t('Todavía no tiene conversaciones con negocios. Escriba a un negocio desde su ficha.','You have no conversations with businesses yet. Write to a business from its page.')}</p>}
  {threads&&threads.length>0&&<ul className="space-y-2">{threads.map(s=><li key={s.threadId}>
   <button type="button" onClick={()=>choose(s.threadId)} data-place-thread-row={s.threadId} data-unread={s.unread||undefined}
    className={`flex w-full flex-col gap-1 rounded-2xl border bg-white px-4 py-3 text-left hover:bg-[#f7fafc] ${s.unread?'border-[#009FD9]':'border-[#e5e9ee]'} ${ring}`}>
    <span className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1">
     <span className="text-[15px] font-semibold text-[#162543]">{who(s)}{s.unread&&<span className="ml-2 rounded-full bg-[#eaf7fd] px-2 py-0.5 text-[11px] font-bold text-[#0083b0]">{t('Nuevo','New')}</span>}</span>
     <span className="text-xs text-[#68778d]">{fmt(s.lastMessageAt,en)}</span></span>
    <span className="text-sm text-[#52627a]">{kindLabelOf(s.kind,t)}{s.subject?`: ${s.subject}`:''}</span>
    {s.last&&<span className="whitespace-pre-wrap text-sm text-[#334155] [overflow-wrap:anywhere]">{s.last.sender===side?t('Usted: ','You: '):''}{s.last.body}</span>}
   </button></li>)}</ul>}
 </section>;
}
