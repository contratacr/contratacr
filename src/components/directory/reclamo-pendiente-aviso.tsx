'use client';
import {useSyncExternalStore} from 'react';
import {Store} from 'lucide-react';
import {rutaConIdioma} from '@/lib/prefijo-de-idioma';
import {leerReclamoPendiente} from '@/lib/directory/reclamo-pendiente';
import {ROW_ICON_SM} from '@/lib/visuals/row-icon';

/**
 * «Reclamo pendiente de completar» (owner test 2026-12-21): a claim opened in this browser and not sent yet. Says
 * plainly that the account does NOT manage the business yet, and links back to the claim. Read after mount
 * (localStorage), so the server paint has nothing and there is no flicker of a wrong state; renders nothing otherwise.
 */
const noSubscribe=()=>()=>{};
export function ReclamoPendienteAviso({locale,className=''}:{locale:string;className?:string}){
 const en=locale==='en',t=(es:string,english:string)=>en?english:es;
 // The slug is the snapshot (a string, stable between renders); the server and the first paint have none.
 const slug=useSyncExternalStore(noSubscribe,()=>leerReclamoPendiente()?.slug??null,()=>null);
 const r=slug?leerReclamoPendiente():null;
 if(!r)return null;
 const nombre=r.name?`"${r.name}"`:t('su negocio','your business');
 return <div role="status" data-claim-pending-reminder={r.slug} className={`flex w-full flex-col gap-3 rounded-2xl border border-[#cfe3ee] bg-[#F7FAFC] p-4 text-[#162543] sm:flex-row sm:items-center sm:justify-between ${className}`}>
  <div className="flex min-w-0 items-start gap-3">
   <span aria-hidden="true" className={ROW_ICON_SM}><Store/></span>
   <div className="min-w-0">
    <p className="font-bold">{t('Reclamo pendiente de completar','Claim not finished')}</p>
    <p className="break-words text-sm text-[#52627a]">{t(`Su reclamo de ${nombre} está pendiente: aún no administra este negocio. Complételo para que el equipo de ContrataCR lo revise.`,`Your claim for ${nombre} is not finished: you do not manage this business yet. Complete it so the ContrataCR team can review it.`)}</p>
   </div>
  </div>
  <a href={rutaConIdioma(locale,`/negocios/${r.slug}/reclamar`)} data-claim-pending-link className="inline-flex min-h-11 shrink-0 items-center justify-center rounded-full bg-[#162543] px-5 text-sm font-semibold text-white hover:bg-[#22355c] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#009FD9]">{t('Completar reclamo','Complete claim')}</a>
 </div>;
}
