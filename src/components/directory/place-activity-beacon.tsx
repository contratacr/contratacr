'use client';
import {useEffect} from 'react';
import {activityOfElement,type PlaceActivityMetric} from '@/lib/directory/place-activity';

/**
 * Yelp parity Y30: counts the visit to this place page and the contact buttons used on it (Llamar, WhatsApp, sitio web,
 * cómo llegar, menú, Pedir, Reservar) for the owner's «Estadísticas». Renders nothing (no layout change). Count only:
 * POST /api/lugar/<slug>/actividad with keepalive; the navigation never waits for it. No browser storage.
 */
export function PlaceActivityBeacon({slug}:{slug:string}){
 useEffect(()=>{
  const send=(metric:PlaceActivityMetric)=>{try{void fetch(`/api/lugar/${encodeURIComponent(slug)}/actividad`,{method:'POST',keepalive:true,headers:{'content-type':'application/json'},body:JSON.stringify({metric})}).catch(()=>{});}catch{/* ignore */}};
  send('view');
  const onClick=(e:MouseEvent)=>{const m=activityOfElement(e.target instanceof Element?e.target:null);if(m)send(m);};
  document.addEventListener('click',onClick,true);
  return ()=>document.removeEventListener('click',onClick,true);
 },[slug]);
 return null;
}
