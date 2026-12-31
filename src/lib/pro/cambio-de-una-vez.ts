'use client';
/**
 * «Mi negocio» changes screens in one go (owner 2026-12-31). The section asked for paints its title and its skeleton at once, whatever it
 * is reached from, and is drawn out of sight until it has its data (pro-keep-alive.tsx).
 */
/** A slow answer does not keep the skeleton longer than this: from there the section shows as it is. */
export const ESPERA_MAXIMA=2500;
const OCUPADO='[data-panel-loading],[data-pro-section-loading],.ccr-skeleton-shimmer,[aria-busy="true"]';
/** Calls `listo` once the screen that is being drawn (and its windows) has no skeleton and stopped changing. */
export function alEstarLista(listo:()=>void){
 const inicio=performance.now();let ultimo=inicio,hecho=false,reloj=0;
 const mira=new MutationObserver(()=>{ultimo=performance.now();});
 mira.observe(document.body,{subtree:true,childList:true,attributes:true,characterData:true});
 const fin=()=>{if(hecho)return;hecho=true;mira.disconnect();window.clearInterval(reloj);listo();};
 reloj=window.setInterval(()=>{
  const ahora=performance.now();
  if(ahora-inicio>=ESPERA_MAXIMA)return fin();
  const entra=document.querySelector('[data-pro-entrando]');
  const zonas=[...(entra?[entra]:[]),...document.querySelectorAll('body > .fixed [role="dialog"]')];
  if(!entra||!entra.firstElementChild?.childElementCount)return;
  if(zonas.some(zona=>[...zona.querySelectorAll(OCUPADO)].some(nodo=>nodo.getClientRects().length>0)))return;
  if(ahora-ultimo>=180)fin();
 },40);
 return ()=>{hecho=true;mira.disconnect();window.clearInterval(reloj);};
}
