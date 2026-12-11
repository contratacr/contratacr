'use client';
import {useState} from 'react';
import {useRouter} from 'next/navigation';
import {Check} from 'lucide-react';

/** «Mi negocio › Fotos» (2026-12-10): the owner picks the cover among their own photos (/api/lugar/<slug>/fotos 'cover'). */
const ring='focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#009FD9]';
export function BusinessCoverButton({slug,mediaId,current,locale}:{slug:string;mediaId:string;current:boolean;locale:string}){
 const en=locale==='en',t=(es:string,english:string)=>en?english:es;
 const [busy,setBusy]=useState(false),[error,setError]=useState(false);const router=useRouter();
 if(current)return <p data-business-photo-cover="current" className="inline-flex min-h-11 items-center gap-1.5 rounded-full bg-[#EBF5FB] px-4 text-sm font-semibold text-[#162543]"><Check aria-hidden className="h-4 w-4 shrink-0"/>{t('Portada actual','Current cover')}</p>;
 const choose=async()=>{
  setBusy(true);setError(false);
  try{const r=await fetch(`/api/lugar/${encodeURIComponent(slug)}/fotos`,{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({action:'cover',mediaId})});
   if(r.ok)router.refresh();else setError(true);}
  catch{setError(true);}
  setBusy(false);
 };
 return <div className="space-y-2">
  <button type="button" data-business-photo-cover="choose" disabled={busy} onClick={()=>void choose()} className={`inline-flex min-h-11 items-center rounded-full border border-[#162543] bg-white px-4 text-sm font-semibold text-[#162543] hover:bg-[#F7FAFC] disabled:opacity-60 ${ring}`}>{busy?t('Guardando…','Saving…'):t('Usar como portada','Use as cover')}</button>
  {error&&<p role="alert" className="text-sm font-semibold text-red-700">{t('No se pudo cambiar la portada. Reintente.','Could not change the cover. Please retry.')}</p>}
 </div>;
}
