'use client';
import {useEffect,useRef,useState,type FormEvent} from 'react';
import {useRouter} from '@/i18n/navigation';
import {PROVINCES} from '@/lib/data/cr-geography';
import {ASK_QUESTION_MAX,ASK_QUESTION_MIN,ASK_RUBROS,askCanton,isAskRubro,type AskPlace,type AskReach,type AskRubro} from '@/lib/directory/ask-businesses';
import {SELECT_CLASS,SELECT_STYLE} from './select-style';

const ring='focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#009FD9]';
const field=`w-full rounded-xl border border-slate-300 bg-white px-3 py-2.5 text-base text-[#162543] ${ring}`;
const primary=`inline-flex min-h-11 w-full items-center justify-center rounded-full bg-[#162543] px-5 text-sm font-semibold text-white hover:bg-[#22355c] disabled:opacity-60 sm:w-auto ${ring}`;

export function AskBusinessesForm({locale,signedIn,start}:{locale:'es'|'en';signedIn:boolean;start:{rubro:AskRubro|'';canton:string;question:string;reach:AskReach|null}}){
 const en=locale==='en',t=(es:string,english:string)=>en?english:es,prefix=en?'/en':'';
 const router=useRouter();
 const [rubro,setRubro]=useState<AskRubro|''>(start.rubro),[canton,setCanton]=useState(start.canton),[question,setQuestion]=useState(start.question);
 const key=rubro&&canton?`${rubro}:${canton}`:'';
 const [known,setKnown]=useState<{key:string;reach:AskReach|null}>({key:start.reach?`${start.rubro}:${start.canton}`:'',reach:start.reach});
 const [state,setState]=useState<'idle'|'sending'>('idle'),[sent,setSent]=useState<AskPlace[]|null>(null),[error,setError]=useState<string|null>(null);
 const action=useRef<{id:string;key:string}|null>(null);
 const reach=known.key===key?known.reach:null,failed=!!key&&known.key===key&&!known.reach;
 useEffect(()=>{
  if(!key||known.key===key)return;
  let live=true;
  void fetch(`/api/preguntar-a-negocios?rubro=${rubro}&canton=${canton}`,{cache:'no-store'})
   .then(async r=>r.ok?await r.json() as AskReach:null).catch(()=>null).then(found=>{if(live)setKnown({key,reach:found});});
  return ()=>{live=false;};
 },[key,known.key,rubro,canton]);

 const submit=async(e:FormEvent)=>{
  e.preventDefault();if(!rubro||!reach?.reach||state==='sending')return;
  if(!signedIn){
   const back=`${prefix}/preguntar-a-negocios?${new URLSearchParams({rubro,canton,que:question})}`;
   router.push(`/login?redirect=${encodeURIComponent(back)}`);return;
  }
  const payload={rubro,canton,question},same=JSON.stringify(payload);
  if(!action.current||action.current.key!==same)action.current={id:crypto.randomUUID(),key:same};
  setState('sending');setError(null);
  const r=await fetch('/api/preguntar-a-negocios',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({actionId:action.current.id,...payload})}).catch(()=>null);
  const answer=r?await r.json().catch(()=>null) as {sent?:AskPlace[];error?:string;errorEn?:string}|null:null;
  setState('idle');
  if(r?.ok&&answer?.sent){
   action.current=null;
   // Nobody left to get it: the count is asked again and the screen says who to contact.
   if(answer.sent.length)setSent(answer.sent);else setKnown({key:'',reach:null});
   return;
  }
  setError(r?.status===422||r?.status===403?(en?answer?.errorEn:answer?.error)??t('Revise la pregunta.','Check the question.')
   :r?.status===400?t('Revise la pregunta: sin enlaces.','Check the question: no links.')
   :r?.status===429?t('Llegó al límite de mensajes. Intente más tarde.','You reached the message limit. Try again later.')
   :t('No se pudo enviar. Reintente: no se duplicará.','Could not send. Retry: it will not be duplicated.'));
 };

 if(sent)return <div role="status" data-ask-sent={sent.length} className="space-y-2 rounded-2xl border border-emerald-200 bg-emerald-50 p-4 text-[#065f46]">
  <p className="font-semibold">{sent.length===1?t('Enviamos su pregunta a 1 negocio.','We sent your question to 1 business.'):t(`Enviamos su pregunta a ${sent.length} negocios.`,`We sent your question to ${sent.length} businesses.`)}</p>
  <ul className="text-sm">{sent.map(p=><li key={p.slug} className="break-words">{p.name}</li>)}</ul>
  <p className="text-sm">{t('Quien lo tenga le responde en "Mensajes". No todos contestan.','Whoever has it replies in "Messages". Not everyone answers.')} <a className={`font-semibold underline ${ring}`} href={`${prefix}/mensajes`}>{t('Abrir Mensajes','Open Messages')}</a></p>
 </div>;

 const place=askCanton(canton),list=rubro&&place?`${prefix}${ASK_RUBROS[rubro].path}?${new URLSearchParams({kind:ASK_RUBROS[rubro].kinds.join(','),province:place.province.name,canton:place.canton.name})}`:'';
 return <form onSubmit={submit} className="space-y-5" data-ask-form>
  <p className="text-[15px] text-[#526277]">{t('Escriba qué busca. Le llega a los negocios del cantón que tienen cuenta en ContrataCR y responde quien lo tenga hoy. No prometemos existencias ni precios.','Write what you are looking for. It reaches the businesses of the canton with a ContrataCR account, and whoever has it today replies. We do not promise stock or prices.')}</p>
  <div className="space-y-1"><label htmlFor="ask-question" className="block text-sm font-semibold">{t('Qué busca','What you are looking for')}</label>
   <textarea id="ask-question" rows={2} required minLength={ASK_QUESTION_MIN} maxLength={ASK_QUESTION_MAX} value={question} onChange={e=>setQuestion(e.target.value)} placeholder={t('Ejemplo: aceite Liqui Moly','Example: Liqui Moly oil')} className={field}/></div>
  <div className="space-y-1"><label htmlFor="ask-rubro" className="block text-sm font-semibold">{t('Tipo de negocio','Kind of business')}</label>
   <select id="ask-rubro" required value={rubro} onChange={e=>{const v=e.target.value;setRubro(isAskRubro(v)?v:'');setError(null);}} className={`min-h-11 ${field} ${SELECT_CLASS}`} style={SELECT_STYLE}>
    <option value="">{t('Elija una opción','Choose one')}</option>
    {Object.entries(ASK_RUBROS).map(([id,r])=><option key={id} value={id}>{en?r.en:r.es}</option>)}
   </select></div>
  <div className="space-y-1"><label htmlFor="ask-canton" className="block text-sm font-semibold">{t('Cantón','Canton')}</label>
   <select id="ask-canton" required value={canton} onChange={e=>{setCanton(e.target.value);setError(null);}} className={`min-h-11 ${field} ${SELECT_CLASS}`} style={SELECT_STYLE}>
    <option value="">{t('Elija el cantón','Choose the canton')}</option>
    {PROVINCES.map(p=><optgroup key={p.id} label={p.name}>{p.cantons.map(c=><option key={c.id} value={c.id}>{c.name}</option>)}</optgroup>)}
   </select></div>
  {/* Its height is kept while the count is on its way: nothing below moves for one line. */}
  <div className="min-h-6 text-sm" aria-live="polite" data-ask-reach={reach?reach.reach:''}>
   {reach&&reach.total>0&&<p className="font-semibold">{reach.reach<reach.total?t(`La recibirán ${reach.reach} de los ${reach.total} negocios con cuenta.`,`${reach.reach} of the ${reach.total} businesses with an account will get it.`)
    :reach.reach===1?t('La recibirá 1 negocio.','1 business will get it.'):t(`La recibirán ${reach.reach} negocios.`,`${reach.reach} businesses will get it.`)}</p>}
   {reach&&!reach.total&&<div className="space-y-2" data-ask-none>
    <p className="font-semibold">{t('La recibirán 0 negocios: ninguno de ese tipo puede recibirla en ese cantón.','0 businesses will get it: none of that kind in that canton can receive it.')}</p>
    {reach.places.length?<>
     <p className="text-[#526277]">{t('Puede llamarlos o escribirles usted:','You can call or write to them yourself:')}</p>
     <ul className="divide-y divide-[#eef2f6]">{reach.places.map(p=><li key={p.slug}><a data-ask-place={p.slug} className={`flex min-h-11 items-center break-words py-2 text-[15px] font-semibold ${ring}`} href={`${prefix}${p.path}`}>{p.name}</a></li>)}</ul>
     <a className={`inline-flex min-h-11 items-center font-semibold underline ${ring}`} href={list}>{t('Ver la lista completa','See the full list')}</a>
    </>:<p className="text-[#526277]">{t('Todavía no tenemos negocios de ese tipo en ese cantón.','We do not have businesses of that kind in that canton yet.')}</p>}
   </div>}
   {failed&&<p role="alert" className="text-red-700">{t('No se pudo comprobar cuántos la reciben.','We could not check how many get it.')} <button type="button" className={`font-semibold underline ${ring}`} onClick={()=>setKnown({key:'',reach:null})}>{t('Reintentar','Retry')}</button></p>}
  </div>
  {error&&<p role="alert" className="text-sm font-semibold text-red-700">{error}</p>}
  {(!reach||reach.total>0)&&<button type="submit" disabled={!reach?.reach||state==='sending'} className={primary}>{signedIn?t('Enviar pregunta','Send question'):t('Iniciar sesión y preguntar','Sign in to ask')}</button>}
 </form>;
}
