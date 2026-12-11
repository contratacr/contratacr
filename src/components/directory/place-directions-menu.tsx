'use client';
import {useCallback,useState,type ReactNode} from 'react';
import {DirectionsSheet} from './card-directions';

/**
 * «Cómo llegar» on the business page: the SAME sheet as the result cards (owner 2026-12-09), with the place's name,
 * Waze and Google Maps and their icons (Apple Maps removed 2026-11-27). `variant` is kept for the callers; both open the
 * sheet. Plain links, no tracking; closes on the X, the backdrop, Escape and after choosing.
 */
export function PlaceDirectionsMenu({maps,locale,name,className,children}:{maps:{google:string;waze:string;apple:string};locale:string;label:string;name?:string;className:string;variant?:'pill'|'bar';children:ReactNode}){
 const en=locale==='en',[anchor,setAnchor]=useState<HTMLElement|null>(null);
 const close=useCallback(()=>setAnchor(null),[]);
 // Phones: the sheet; computers: a small menu under the button (DirectionsSheet decides from the anchor, owner 2026-12-11).
 return <>
  <button type="button" aria-expanded={!!anchor} aria-haspopup="dialog" data-place-directions-cta className={className} onClick={e=>{const el=e.currentTarget;setAnchor(a=>a?null:el);}}>{children}</button>
  {anchor&&<DirectionsSheet name={name??(en?'Directions':'Cómo llegar')} maps={maps} en={en} withMap={false} onClose={close} optionsAttr anchor={anchor}/>}
 </>;
}
