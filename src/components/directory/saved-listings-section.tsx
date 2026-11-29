'use client';
import {useEffect,useState} from 'react';
import Link from 'next/link';
import {formatMoney,listingPath} from '@/lib/directory/listing-public';

/**
 * Multivertical V7 (migration 599): vehicles and properties the person saved with "Guardar" (Mi panel › Guardados).
 * Only listings that are still public; renders nothing when listings are off (404) or there are none.
 */
type Saved={code:string;title:string;vertical:'vehiculos'|'inmuebles';priceMinor:number;currency:'CRC'|'USD';status:'published'|'reserved'};
export function SavedListingsSection({locale}:{locale:string}){
 const en=locale==='en',t=(es:string,english:string)=>en?english:es;
 const [items,setItems]=useState<Saved[]|null>(null);
 useEffect(()=>{let alive=true;fetch('/api/anuncios/guardados',{cache:'no-store'}).then(r=>r.ok?r.json():null).then(j=>{if(alive&&Array.isArray(j?.items))setItems(j.items as Saved[]);}).catch(()=>{});return()=>{alive=false;};},[]);
 if(!items?.length)return null;
 return <section aria-labelledby="saved-listings-title" className="mt-6 space-y-3" data-saved-listings={items.length}>
  <h2 id="saved-listings-title" className="text-lg font-bold">{t('Vehículos e inmuebles guardados','Saved vehicles and properties')}</h2>
  <ul className="divide-y divide-[#e5e7eb] rounded-2xl border border-[#e5e7eb] bg-white">
   {items.map(i=><li key={i.code}><Link href={listingPath(i,locale)} className="flex min-h-14 flex-col justify-center gap-0.5 px-4 py-3 focus-visible:outline focus-visible:outline-2 focus-visible:outline-[#009FD9]" data-saved-listing={i.code}>
    <span className="break-words font-semibold">{i.title}</span>
    <span className="text-sm text-slate-700">{formatMoney(i.priceMinor,i.currency,locale)}{i.status==='reserved'?` · ${t('Reservado','Reserved')}`:''}</span>
   </Link></li>)}
  </ul>
 </section>;
}
