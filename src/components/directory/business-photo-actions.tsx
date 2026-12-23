'use client';
import {useRef,useState} from 'react';
import {useRouter} from 'next/navigation';
import {PHOTO_FLAG_REASONS,PHOTO_REMOVED} from '@/lib/directory/place-photos';

/**
 * Yelp parity Y36: actions under one photo in «Mi negocio › Fotos». The business removes its OWN photos (final,
 * /api/lugar/<slug>/fotos action 'remove'); a customer's photo cannot be removed by the business, only reported to the
 * ContrataCR team (/api/fotos-lugar/<id>), like on the public page.
 */
const ring='focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#009FD9]';
const btn=`inline-flex min-h-11 items-center rounded-full border border-slate-300 bg-white px-4 text-sm font-semibold text-[#162543] hover:border-[#009FD9] disabled:opacity-60 ${ring}`;
const REASON:Record<string,[string,string]>={not_this_place:['No es de este lugar','Not this place'],offensive:['Ofensiva','Offensive'],private_info:['Muestra datos privados o personas','Shows private data or people'],
 copyright:['Derechos de autor','Copyright'],spam:['Publicidad o spam','Advertising or spam'],other:['Otro motivo','Other reason']};
export function BusinessPhotoActions({slug,mediaId,own,locale}:{slug:string;mediaId:string;own:boolean;locale:string}){
 const en=locale==='en',t=(es:string,english:string)=>en?english:es;
 const [state,setState]=useState<'idle'|'confirm'|'busy'|'removed'|'reporting'|'reported'>('idle'),[error,setError]=useState<string|null>(null),[reason,setReason]=useState<string>('not_this_place');
 const action=useRef(''),router=useRouter();
 if(state==='removed')return <p role="status" data-business-photo-removed className="text-sm font-semibold text-emerald-700">{t('Foto quitada de su ficha.','Photo removed from your page.')}</p>;
 if(state==='reported')return <p role="status" data-business-photo-reported className="text-sm font-semibold text-emerald-700">{t('Gracias. El equipo revisará la foto.','Thank you. The team will review the photo.')}</p>;
 const remove=async()=>{
  if(!action.current)action.current=crypto.randomUUID();setState('busy');setError(null);
  try{const r=await fetch(`/api/lugar/${encodeURIComponent(slug)}/fotos`,{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({action:'remove',actionId:action.current,mediaId})});
   if(r.ok){setState('removed');window.dispatchEvent(new Event(PHOTO_REMOVED));/* Once the answer has been read, the photo leaves the list and the count goes down. */window.setTimeout(()=>router.refresh(),1500);return;}setState('confirm');setError(t('No se pudo quitar la foto. Reintente.','Could not remove the photo. Please retry.'));}
  catch{setState('confirm');setError(t('No se pudo comprobar. Reintente: no se duplicará.','Could not confirm. Retry: it will not be duplicated.'));}
 };
 const report=async()=>{
  if(!action.current)action.current=crypto.randomUUID();setState('busy');setError(null);
  try{const r=await fetch(`/api/fotos-lugar/${mediaId}`,{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({flagId:action.current,reason,...(reason==='other'?{message:t('Reportada por el negocio.','Reported by the business.')}:{})})});
   if(r.ok){setState('reported');return;}setState('reporting');setError(t('No se pudo enviar el reporte. Reintente.','Could not send the report. Please retry.'));}
  catch{setState('reporting');setError(t('No se pudo comprobar. Reintente: no se duplicará.','Could not confirm. Retry: it will not be duplicated.'));}
 };
 return <div className="space-y-2" data-business-photo-actions={own?'own':'customer'}>
  {own?(state==='idle'?<button type="button" className={btn} onClick={()=>setState('confirm')}>{t('Quitar foto','Remove photo')}</button>
   :<div className="flex flex-wrap items-center gap-2"><span className="text-sm">{t('¿Quitar esta foto? No se puede deshacer.','Remove this photo? This cannot be undone.')}</span>
    <button type="button" className={btn} disabled={state==='busy'} onClick={()=>void remove()} data-business-photo-remove-confirm>{t('Sí, quitar','Yes, remove')}</button>
    <button type="button" className={btn} onClick={()=>{setState('idle');setError(null);}}>{t('Cancelar','Cancel')}</button></div>)
  :(state==='idle'?<button type="button" className={btn} onClick={()=>setState('reporting')}>{t('Reportar foto','Report photo')}</button>
   :<div className="flex flex-wrap items-end gap-2"><label className="flex flex-col gap-1 text-sm">{t('Motivo','Reason')}
     <select value={reason} onChange={e=>setReason(e.target.value)} className={`min-h-11 rounded-xl border border-slate-300 bg-white px-3 text-base ${ring}`}>{PHOTO_FLAG_REASONS.map(r=><option key={r} value={r}>{REASON[r]?.[en?1:0]??r}</option>)}</select></label>
    <button type="button" className={btn} disabled={state==='busy'} onClick={()=>void report()} data-business-photo-report-send>{t('Enviar reporte','Send report')}</button></div>)}
  {error&&<p role="alert" className="text-sm font-semibold text-red-700">{error}</p>}
 </div>;
}
