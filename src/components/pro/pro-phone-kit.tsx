'use client';
import {useState,useSyncExternalStore,type ReactNode} from 'react';
import {useLocale} from 'next-intl';
import {ChevronDown,Mail,MessageCircle,MoreHorizontal,Phone,Plus} from 'lucide-react';

const QUERY='(max-width: 639px)';
const subscribe=(change:()=>void)=>{const media=window.matchMedia(QUERY);media.addEventListener('change',change);return()=>media.removeEventListener('change',change);};
/** Phone widths (below `sm`), the same cut as pro-mobile.css and the full-screen dialogs. */
export function useIsSmallPhone(){return useSyncExternalStore(subscribe,()=>window.matchMedia(QUERY).matches,()=>false);}

/** The «Nuevo…» button of a list: on phones a square «+» beside the search; its name stays for screen readers. */
export const PRO_ADD_BUTTON='max-sm:h-11 max-sm:min-h-11 max-sm:w-11 max-sm:shrink-0 max-sm:p-0';
export function ProAddLabel({children}:{children:ReactNode}){return <><Plus aria-hidden className="h-6 w-6 sm:hidden"/><span className="max-sm:sr-only">{children}</span></>;}

/**
 * Forms on phones (2026-12-10): only what is required stays in sight; the rest waits behind «Más opciones».
 * Fields stay mounted, so nothing typed is lost and the form sends the same data. From `sm` up it is not there, unless
 * `siempre`: then a computer keeps it closed too, as «Más datos».
 */
export function ProMoreOptions({children,label,defaultOpen=false,className='space-y-4',siempre=false}:{children:ReactNode;label?:string;siempre?:boolean;defaultOpen?:boolean;className?:string}){
 const en=useLocale()==='en',[open,setOpen]=useState(defaultOpen);
 return <div data-pro-more className="min-w-0" onInvalidCapture={()=>setOpen(true)}>
  <button type="button" data-pro-more-toggle aria-expanded={open} onClick={()=>setOpen(value=>!value)} className={'flex w-full items-center justify-between gap-2 border-[#e8edf3] text-left text-[15px] font-bold '+(siempre?'':'sm:hidden ')+(label?'min-h-[52px] border-b text-[#162543]':'min-h-11 border-y text-[#008bb5]')}>
   <span className="min-w-0">{label??(siempre?(en?'More details':'Más datos'):(en?'More options':'Más opciones'))}</span><ChevronDown aria-hidden className={'h-5 w-5 shrink-0 '+(open?'rotate-180':'')}/>
  </button>
  <div data-pro-more-body className={className+(open?(siempre?' mt-4':' max-sm:mt-4'):(siempre?' hidden':' max-sm:hidden'))}>{children}</div>
 </div>;
}

/** Phones: the «…» of a compact row. It shows the row's own controls (`data-pro-row-extra`) under it. */
export function ProRowMore({open,onToggle,label}:{open:boolean;onToggle:()=>void;label:string}){
 return <button type="button" data-pro-row-more aria-expanded={open} aria-label={label} onClick={onToggle} className="grid h-11 w-11 shrink-0 place-items-center rounded-xl text-[#52627a] sm:hidden"><MoreHorizontal aria-hidden className="h-5 w-5"/></button>;
}

/** Detail screens on phones: call, WhatsApp and e-mail as three equal buttons. Nothing without data. */
export function ProQuickContact({phone,email}:{phone?:string|null;email?:string|null}){
 const en=useLocale()==='en',digits=(phone??'').replace(/\D/g,''),number=digits.length>=8?(digits.length===8?'506'+digits:digits):'';
 const items=[
  number&&{key:'call',href:'tel:+'+number,label:en?'Call':'Llamar',Icon:Phone},
  number&&{key:'whatsapp',href:'https://wa.me/'+number,label:'WhatsApp',Icon:MessageCircle},
  email&&{key:'email',href:'mailto:'+email,label:en?'E-mail':'Correo',Icon:Mail},
 ].filter(item=>!!item);
 if(!items.length)return null;
 return <div data-pro-quick-contact className="flex gap-2 sm:hidden">{items.map(item=><a key={item.key} data-pro-quick={item.key} href={item.href} target={item.key==='whatsapp'?'_blank':undefined} rel={item.key==='whatsapp'?'noopener noreferrer':undefined} className="flex min-h-14 min-w-0 flex-1 flex-col items-center justify-center gap-1 rounded-xl border border-[#d7e1ea] px-1 text-center text-xs font-bold text-[#162543]"><item.Icon aria-hidden className="h-5 w-5 text-[#008bb5]"/>{item.label}</a>)}</div>;
}
