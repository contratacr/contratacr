'use client';
import {useEffect,useState} from 'react';
import {Bookmark} from 'lucide-react';
import {cn} from '@/lib/utils';
import {PLACE_SAVED_EVENT} from '@/components/directory/save-to-list';
import {QUICK_ACTION} from './profile-layout';

/** «Guardar» tile of the quick actions on a business page: opens the same lists sheet as the «…» menu. */
export function QuickSave({slug,signedIn,loginHref,en}:{slug:string;signedIn:boolean;loginHref:string|null;en:boolean}){
 const [saved,setSaved]=useState(false);
 useEffect(()=>{
  const on=(e:Event)=>{const d=(e as CustomEvent<{slug:string;saved:boolean}>).detail;if(d?.slug===slug)setSaved(d.saved);};
  window.addEventListener(PLACE_SAVED_EVENT,on);return()=>window.removeEventListener(PLACE_SAVED_EVENT,on);
 },[slug]);
 return <button type="button" data-quick-save aria-pressed={signedIn?saved:undefined} className={QUICK_ACTION}
  onClick={()=>signedIn?window.dispatchEvent(new Event('ccr:place-save-open')):window.location.assign(loginHref??'/login')}>
  <Bookmark aria-hidden="true" className={cn(saved&&'fill-current')}/><span>{saved?(en?'Saved':'Guardado'):(en?'Save':'Guardar')}</span></button>;
}
