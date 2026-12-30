'use client';

import {useEffect,useState} from 'react';
import {useLocale} from 'next-intl';

/**
 * Row 73 (web/PWA only): registers the offline-fallback service worker, points the page at the Pro manifest and tells the
 * person when the connection drops. Nothing is queued offline: writes need the network. It never offers to install the site
 * (owner 2026-12-30: there are store apps), so the browser's own offer is held back too.
 */
export function ProAppSupport(){
 const en=useLocale()==='en';
 const [online,setOnline]=useState(true);
 useEffect(()=>{
  const sync=()=>setOnline(navigator.onLine!==false);
  const timer=setTimeout(sync,0);
  const link=document.querySelector<HTMLLinkElement>('link[rel="manifest"]'),previous=link?.getAttribute('href')??null,previousCors=link?.getAttribute('crossorigin')??null;
  if(link){link.setAttribute('href','/api/pro/app-manifest?lang='+(en?'en':'es'));link.setAttribute('crossorigin','use-credentials');}
  if('serviceWorker' in navigator&&(location.protocol==='https:'||location.hostname==='localhost'||location.hostname==='127.0.0.1'))void navigator.serviceWorker.register('/pro-sw.js',{scope:'/'}).catch(()=>undefined);
  const before=(event:Event)=>event.preventDefault();
  window.addEventListener('online',sync);window.addEventListener('offline',sync);window.addEventListener('beforeinstallprompt',before);
  return()=>{clearTimeout(timer);window.removeEventListener('online',sync);window.removeEventListener('offline',sync);window.removeEventListener('beforeinstallprompt',before);
   if(link){if(previous!==null)link.setAttribute('href',previous);if(previousCors===null)link.removeAttribute('crossorigin');else link.setAttribute('crossorigin',previousCors);}};
 },[en]);
 return online?null:<p role="status" data-pro-offline className="rounded-xl border border-[#f2d9a0] bg-[#fff8e8] p-3 text-sm font-semibold text-[#7a4b00]">{en?'You are offline. You can keep reading what is open, but changes cannot be saved until the connection returns.':'Sin conexión. Puede seguir leyendo lo que tiene abierto, pero los cambios no se pueden guardar hasta que regrese la señal.'}</p>;
}
