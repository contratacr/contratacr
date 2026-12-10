import type {ReactNode} from 'react';
import {CalendarCheck,Phone} from 'lucide-react';
import type {PlaceSearchItem} from '@/lib/directory/search-schemas';
import type {CardExtra} from '@/lib/directory/card-extras';
import {mapLinks,resolvePlaceAction} from '@/lib/directory/place-actions';
import {WhatsAppLogo} from '@/components/ui/whatsapp-logo';
import {ActionButton} from './place-action-buttons';
import {CardDirections} from './card-directions';

/**
 * Buttons row of a place result card (owner 2026-12-09), the row of production's professional card: the way to contact
 * first (WhatsApp in its green when the owner set it, else «Llamar» in ContrataCR blue), then «Cómo llegar» (or
 * «Reservar» on cards that offer it) as the white pill, side by side, 44 px, equal height. Labels wrap inside their half,
 * never clipped or cut with an ellipsis, from 320 px. Contact goes through ActionButton → PlaceContactLink, which records
 * the contact; «Cómo llegar» is CardDirections (data-place-action="directions" and data-directions-app for the activity
 * beacon). Without either, `fallback` (null by default).
 */
const BASE='relative z-10 inline-flex min-h-11 w-full min-w-0 items-center justify-center gap-1.5 rounded-full px-2 py-1.5 text-center text-[13px] font-bold leading-tight transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#009FD9]';
const SECONDARY=`${BASE} border border-[#d7e1ea] bg-white text-[#162543] hover:border-[#b9c8d6] hover:bg-[#f6f9fb]`;
// Alone on the card (no WhatsApp or phone), «Cómo llegar» is the card's action: light ContrataCR blue (owner 2026-12-10).
const SOFT=`${BASE} bg-[#eaf7fd] text-[#0083b0] hover:bg-[#d9f0fb]`;
const CLAIMED=new Set(['claimed','verified','license_verified']);

export function PlaceCardButtons({item,extra,locale,withReserve=false,className='',fallback=null}:{item:PlaceSearchItem;extra:CardExtra|null|undefined;locale:string;withReserve?:boolean;className?:string;fallback?:ReactNode}){
 const en=locale==='en',t=(es:string,english:string)=>en?english:es;
 const href=`${en?'/en':''}/negocios/${item.slug}`;
 // Owner tools (WhatsApp order link, reservations) only count on claimed places, like the place page.
 const claimed=CLAIMED.has(item.verificationLevel);
 const input={slug:item.slug,name:item.name,verticalId:item.vertical.id,locale,phone:item.phone,location:item.location,
  order:claimed&&extra?.whatsapp?{channel:'whatsapp' as const,value:extra.whatsapp}:null};
 const primary=resolvePlaceAction('whatsapp',input)??resolvePlaceAction('call',input);
 const maps=item.location?mapLinks(item.location.lat,item.location.lng):null;
 const reserve=withReserve&&claimed&&extra?.reservation;
 const count=(primary?1:0)+(reserve||maps?1:0);
 if(!count)return fallback;
 return <div className={`relative z-10 grid gap-2 ${count===2?'grid-cols-2':'grid-cols-1'} ${className}`} data-place-quick-actions={[primary?.id,reserve?'reserve':maps?'directions':null].filter(Boolean).join(' ')}>
  {primary&&<ActionButton action={primary} slug={item.slug} locale={locale}
   className={`${BASE} ${primary.id==='whatsapp'?'ccr-boton-whatsapp text-white':'bg-[#009FD9] text-white hover:bg-[#0089bb]'}`}>
   {primary.id==='whatsapp'?<WhatsAppLogo className="h-4 w-4 shrink-0"/>:<Phone className="h-4 w-4 shrink-0" aria-hidden="true"/>}
   <span className="min-w-0 break-words">{primary.id==='whatsapp'?'WhatsApp':t('Llamar','Call')}</span>
  </ActionButton>}
  {reserve
   ?<a href={`${href}#place-reservations`} data-place-action="reserve" className={SECONDARY}><CalendarCheck className="h-4 w-4 shrink-0" aria-hidden="true"/><span className="min-w-0 break-words">{t('Reservar','Reserve')}</span></a>
   :maps&&<CardDirections id={item.slug} name={item.name} maps={maps} en={en} className={primary?SECONDARY:SOFT}/>}
 </div>;
}
