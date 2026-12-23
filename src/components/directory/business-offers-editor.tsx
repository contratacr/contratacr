'use client';
import {useCallback,useEffect,useRef,useState,type FormEvent} from 'react';

/**
 * Yelp parity Y39 (migration 603): «Mi negocio › Ofertas». The owner or a manager publishes an offer (title, terms,
 * dates, optional "al hacer check-in") and ends it. At most 5 active. Offers show on the public page and in the
 * "Ofertas" filter of the sections; they never change the order of any list. Idempotent create (offerId kept while the
 * same form is retried).
 */
const ring='focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#009FD9]';
const field=`min-h-11 w-full rounded-xl border border-slate-300 bg-white px-3 text-base text-[#162543] ${ring}`;
const primary=`inline-flex min-h-11 items-center rounded-full bg-[#162543] px-5 text-sm font-semibold text-white hover:bg-[#22355c] disabled:opacity-60 ${ring}`;
const secondary=`inline-flex min-h-11 items-center rounded-full border border-slate-300 bg-white px-4 text-sm font-semibold text-[#162543] hover:border-[#009FD9] disabled:opacity-60 ${ring}`;
type Offer={id:string;title:string;terms:string;startsOn:string;endsOn:string;onCheckin:boolean;status:'active'|'scheduled'|'expired'|'ended'};
const crToday=()=>new Date().toLocaleDateString('en-CA',{timeZone:'America/Costa_Rica'});
const plusDays=(d:string,n:number)=>{const x=new Date(d+'T12:00:00Z');x.setUTCDate(x.getUTCDate()+n);return x.toISOString().slice(0,10);};
export function BusinessOffersEditor({locale,expectedActor,placeId}:{locale:string;expectedActor:string;placeId:string}){
 const en=locale==='en',t=(es:string,english:string)=>en?english:es;
 const day=(d:string)=>new Date(d+'T12:00:00Z').toLocaleDateString(en?'en-US':'es-CR',{day:'numeric',month:'long',year:'numeric',timeZone:'UTC'});
 const [offers,setOffers]=useState<Offer[]|null>(null),[form,setForm]=useState(()=>({title:'',terms:'',startsOn:crToday(),endsOn:plusDays(crToday(),14),onCheckin:false}));
 const [busy,setBusy]=useState(false),[msg,setMsg]=useState<{ok:boolean;text:string}|null>(null);
 const action=useRef<{id:string;key:string}|null>(null);
 const headers=useCallback((json=false)=>({...(json?{'content-type':'application/json'}:{}),'x-pro-expected-actor':expectedActor}),[expectedActor]);
 const load=useCallback(()=>fetch(`/api/negocio/ofertas?placeId=${placeId}`,{cache:'no-store',headers:headers()}).then(r=>r.ok?r.json():Promise.reject())
  .then((j:{offers:Offer[]})=>setOffers(j.offers)).catch(()=>setMsg({ok:false,text:en?'Could not load the promotions. Please reload.':'No se pudieron cargar las promociones. Recargue la página.'})),[placeId,headers,en]);
 useEffect(()=>{void load();},[load]);
 const status=(s:Offer['status'])=>s==='active'?t('Activa','Active'):s==='scheduled'?t('Programada','Scheduled'):s==='expired'?t('Vencida','Expired'):t('Terminada','Ended');
 const create=async(e:FormEvent)=>{
  e.preventDefault();const key=JSON.stringify(form);if(!action.current||action.current.key!==key)action.current={id:crypto.randomUUID(),key};
  setBusy(true);setMsg(null);
  try{
   const r=await fetch('/api/negocio/ofertas',{method:'POST',headers:headers(true),body:JSON.stringify({op:'create',offerId:action.current.id,placeId,...form})});
   const j=await r.json().catch(()=>null) as {reason?:string}|null;
   if(r.ok){action.current=null;setForm(f=>({...f,title:'',terms:''}));setMsg({ok:true,text:t('Promoción publicada. Ya se ve en su ficha.','Promotion published. It already shows on your page.')});await load();return;}
   setMsg({ok:false,text:j?.reason==='offer_cap'?t('Ya tiene 5 promociones activas. Termine una para publicar otra.','You already have 5 active promotions. End one to publish another.')
    :j?.reason==='offer_dates'?t('Revise las fechas: el fin no puede ser antes del inicio ni de hoy, y dura como máximo un año.','Check the dates: the end cannot be before the start or today, and it lasts at most a year.')
    :t('Revise la promoción: título de 3 a 80 caracteres, condiciones de hasta 500, sin enlaces.','Check the promotion: title of 3 to 80 characters, terms up to 500, no links.')});
  }catch{setMsg({ok:false,text:t('No se pudo comprobar. Reintente: no se duplicará.','Could not confirm. Retry: it will not be duplicated.')});}finally{setBusy(false);}
 };
 const end=async(id:string)=>{
  setBusy(true);setMsg(null);
  try{const r=await fetch('/api/negocio/ofertas',{method:'POST',headers:headers(true),body:JSON.stringify({op:'end',offerId:id,placeId})});
   if(r.ok){setMsg({ok:true,text:t('Promoción terminada.','Promotion ended.')});await load();}else setMsg({ok:false,text:t('No se pudo terminar la promoción. Reintente.','Could not end the promotion. Please retry.')});}
  catch{setMsg({ok:false,text:t('No se pudo terminar la promoción. Reintente.','Could not end the promotion. Please retry.')});}finally{setBusy(false);}
 };
 return <div className="space-y-5" data-business-offers data-ready={offers?'':undefined}>
  <form onSubmit={create} className="space-y-3 rounded-2xl border border-slate-200 bg-white p-5" data-business-offer-form>
   <h2 className="text-lg font-bold">{t('Nueva promoción','New promotion')}</h2>
   <label className="block space-y-1 text-sm font-semibold">{t('Título','Title')}<input value={form.title} onChange={e=>setForm({...form,title:e.target.value})} maxLength={80} required className={field}/></label>
   <label className="block space-y-1 text-sm font-semibold">{t('Condiciones','Terms')}<textarea value={form.terms} onChange={e=>setForm({...form,terms:e.target.value})} maxLength={500} rows={3} required className={`${field} py-2`}/></label>
   <div className="grid gap-3 sm:grid-cols-2">
    <label className="block space-y-1 text-sm font-semibold">{t('Desde','From')}<input type="date" value={form.startsOn} onChange={e=>setForm({...form,startsOn:e.target.value})} required className={field}/></label>
    <label className="block space-y-1 text-sm font-semibold">{t('Hasta','Until')}<input type="date" value={form.endsOn} onChange={e=>setForm({...form,endsOn:e.target.value})} required className={field}/></label>
   </div>
   <label className="flex items-start gap-2.5 text-sm text-[#334155]"><input type="checkbox" checked={form.onCheckin} onChange={e=>setForm({...form,onCheckin:e.target.checked})} className="mt-0.5 h-5 w-5 shrink-0 accent-[#009FD9]" data-business-offer-checkin/>
    <span>{t('Solo al hacer check-in (se muestra a quien hace check-in en su negocio)','Only when checking in (shown to people who check in at your business)')}</span></label>
   <p className="text-xs text-[#52627a]">{t('Las promociones no cambian el orden en que aparece su negocio.','Promotions do not change the order in which your business appears.')}</p>
   {msg&&<p role={msg.ok?'status':'alert'} data-business-offer-msg={msg.ok?'ok':'error'} className={`text-sm font-semibold ${msg.ok?'text-emerald-700':'text-red-700'}`}>{msg.text}</p>}
   <button type="submit" disabled={busy} className={primary}>{t('Publicar promoción','Publish promotion')}</button>
  </form>
  <section className="space-y-2" aria-labelledby="business-offers-list">
   <h2 id="business-offers-list" className="text-lg font-bold">{t('Sus promociones','Your promotions')}</h2>
   {offers?.length===0&&<p data-business-offers-empty className="text-sm text-[#52627a]">{t('Todavía no publicó promociones.','You have not published promotions yet.')}</p>}
   <ul className="space-y-2">{(offers??[]).map(o=><li key={o.id} data-business-offer={o.id} data-status={o.status} className="space-y-1 rounded-2xl border border-slate-200 bg-white p-4">
    <p className="flex flex-wrap items-baseline justify-between gap-x-3"><span className="font-semibold [overflow-wrap:anywhere]">{o.title}</span><span className="text-xs font-semibold text-[#52627a]">{status(o.status)}</span></p>
    <p className="whitespace-pre-line text-sm text-[#334155] [overflow-wrap:anywhere]">{o.terms}</p>
    <p className="text-xs text-[#68778d]">{day(o.startsOn)} – {day(o.endsOn)}{o.onCheckin?t(' · al hacer check-in',' · when checking in'):''}</p>
    {(o.status==='active'||o.status==='scheduled')&&<button type="button" className={secondary} disabled={busy} onClick={()=>void end(o.id)} data-business-offer-end>{t('Terminar promoción','End promotion')}</button>}
   </li>)}</ul>
  </section>
 </div>;
}
