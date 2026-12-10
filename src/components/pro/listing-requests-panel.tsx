'use client';
import {useCallback,useEffect,useState} from 'react';
import {Inbox,Mail,Phone} from 'lucide-react';
import {formatDate} from '@/lib/directory/listing-public';
import {listingRequestKindLabel,listingRequestPageSchema,listingRequestSlotLabel,type ListingRequest,type ListingRequestPage} from '@/lib/directory/listing-requests';
import {PanelListSkeleton} from '@/components/ui/content-loading';

/**
 * Multivertical V5 (2026-11-28): requests on the seller's listings ("Me interesa", test drive, visit) inside the Pro
 * inventory. Reads /api/pro/dir-listing-requests; the seller marks each one seen or closes it. Contact data of the
 * person (name, e-mail, optional phone) is shown only here, to the seller of the listing.
 */
const ring='focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#009FD9]';
const btn=`inline-flex min-h-11 items-center justify-center gap-2 rounded-full border border-[#d7e1ea] bg-white px-4 text-sm font-semibold text-[#162543] disabled:opacity-50 ${ring}`;

export function ListingRequestsPanel({vertical,locale,actor}:{vertical:'vehiculos'|'inmuebles';locale:string;actor:string}){
 const en=locale==='en',t=useCallback((es:string,english:string)=>en?english:es,[en]);
 const [page,setPage]=useState<ListingRequestPage|null>(null),[error,setError]=useState(''),[busy,setBusy]=useState<string|null>(null),[showClosed,setShowClosed]=useState(false);
 const load=useCallback(async()=>{
  setError('');
  try{
   const r=await fetch('/api/pro/dir-listing-requests?'+new URLSearchParams({vertical}),{cache:'no-store',headers:{'X-Pro-Expected-Actor':actor}});
   if(!r.ok){setError(t('No se pudieron cargar las solicitudes.','The requests could not be loaded.'));return;}
   setPage(listingRequestPageSchema.parse(await r.json()));
  }catch{setError(t('No se pudieron cargar las solicitudes.','The requests could not be loaded.'));}
 },[vertical,actor,t]);
 useEffect(()=>{const timer=setTimeout(()=>void load(),0);return()=>clearTimeout(timer);},[load]);

 async function setStatus(item:ListingRequest,status:'seen'|'closed'){
  setBusy(item.requestId);setError('');
  try{
   const r=await fetch('/api/pro/dir-listing-requests',{method:'POST',headers:{'Content-Type':'application/json','X-Pro-Expected-Actor':actor},body:JSON.stringify({requestId:item.requestId,status})});
   if(!r.ok){setError(t('No se pudo actualizar la solicitud. Intente de nuevo.','The request could not be updated. Please try again.'));return;}
   await load();
  }catch{setError(t('No se pudo actualizar la solicitud. Intente de nuevo.','The request could not be updated. Please try again.'));}
  finally{setBusy(null);}
 }

 const items=(page?.items??[]).filter(i=>showClosed?i.status==='closed':i.status!=='closed');
 return <section aria-labelledby="listing-requests-title" className="space-y-3 rounded-2xl border border-[#d7e1ea] p-4 text-[#162543]" data-listing-requests={page?.open??0}>
  <header className="flex flex-wrap items-center justify-between gap-2">
   <h3 id="listing-requests-title" className="flex items-center gap-2 text-lg font-bold"><Inbox aria-hidden className="size-5"/>{t('Solicitudes','Requests')}
    {!!page?.open&&<span className="rounded-full bg-[#009FD9] px-2 py-0.5 text-xs font-semibold text-white">{t(`${page.open} nuevas`,`${page.open} new`)}</span>}</h3>
   <button type="button" className={btn} aria-pressed={showClosed} onClick={()=>setShowClosed(v=>!v)}>{showClosed?t('Ver abiertas','Show open'):t('Ver cerradas','Show closed')}</button>
  </header>
  {error&&<p role="alert" className="text-sm text-red-700">{error}</p>}
  {/* Carga inmediata (2026-11-29, docs/qa/carga-inmediata-2026-11-29.md): the requests list used plain «Cargando…» text; it now shows the panel list skeleton. */}
  {!page&&!error?<PanelListSkeleton compacto rows={3}/>
   :!items.length?<p className="text-sm text-slate-700" data-listing-requests-empty>{showClosed?t('No hay solicitudes cerradas.','No closed requests.'):t('Todavía no tiene solicitudes. Aparecen aquí cuando alguien pulsa "Me interesa" o pide una cita en uno de sus anuncios.','No requests yet. They appear here when someone presses "I am interested" or asks for an appointment on one of your listings.')}</p>
   :<ul className="space-y-3">{items.map(item=><li key={item.requestId} data-listing-request={item.requestId} data-status={item.status} className="space-y-2 rounded-xl bg-[#f6f9fc] p-3">
    <div className="flex flex-wrap items-center gap-2">
     <span className="rounded-full bg-white px-2 py-0.5 text-xs font-semibold">{listingRequestKindLabel(item.kind,locale)}</span>
     {item.status==='new'&&<span className="rounded-full bg-emerald-50 px-2 py-0.5 text-xs font-semibold text-emerald-900">{t('Nueva','New')}</span>}
     <span className="text-xs text-slate-700">{formatDate(item.createdAt,locale)}</span>
    </div>
    {item.listing&&<p className="break-words text-sm font-semibold">{item.listing.title} <span className="font-mono text-xs font-normal">{item.listing.code.toUpperCase()}</span></p>}
    <p className="break-words text-sm">{item.name}</p>
    <div className="flex flex-wrap gap-x-4 gap-y-1 text-sm">
     <a className={`inline-flex min-h-11 items-center gap-1 break-all underline ${ring}`} href={`mailto:${item.email}`}><Mail aria-hidden className="size-4 shrink-0"/>{item.email}</a>
     {item.phone&&<a className={`inline-flex min-h-11 items-center gap-1 underline ${ring}`} href={`tel:${item.phone.replace(/[^0-9+]/g,'')}`}><Phone aria-hidden className="size-4 shrink-0"/>{item.phone}</a>}
    </div>
    {(item.preferredDate||item.preferredSlot)&&<p className="text-sm">{t('Prefiere','Prefers')}: {item.preferredDate?formatDate(item.preferredDate,locale):t('cualquier día','any day')}{item.preferredSlot?` · ${listingRequestSlotLabel(item.preferredSlot,locale)}`:''}</p>}
    {item.message&&<p className="whitespace-pre-line break-words text-sm">{item.message}</p>}
    {item.status!=='closed'&&<div className="flex flex-wrap gap-2">
     {item.status==='new'&&<button type="button" className={btn} disabled={busy===item.requestId} onClick={()=>void setStatus(item,'seen')} data-listing-request-seen>{t('Marcar como vista','Mark as seen')}</button>}
     <button type="button" className={btn} disabled={busy===item.requestId} onClick={()=>void setStatus(item,'closed')} data-listing-request-close>{t('Cerrar','Close')}</button>
    </div>}
   </li>)}</ul>}
 </section>;
}
