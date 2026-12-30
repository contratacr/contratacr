'use client';
import {useLocale} from 'next-intl';
import {CalendarDays,FileSignature,Inbox} from 'lucide-react';
import {Button} from '@/components/ui/button';
import {PRO_START,startInPro} from './pro-start';

const LOOK={lead:{icon:Inbox,permission:'lead.write',es:'Nueva solicitud',en:'New lead'},quote:{icon:FileSignature,permission:'sales.write',es:'Cotizar',en:'Quote'},appointment:{icon:CalendarDays,permission:'work.write',es:'Agendar cita',en:'Book appointment'}} as const;
/** The three things done every day, as large buttons at the top of «Mi negocio» (owner 2026-12-28). */
export function ProStartButtons(){
 const en=useLocale()==='en';
 return <div data-pro-start className="grid grid-cols-3 gap-2">{PRO_START.map(start=>{const {icon:Icon,permission,es,en:english}=LOOK[start];
  return <Button key={start} type="button" data-pro-start-button={start} data-pro-write={permission} onClick={()=>startInPro(start)} className="h-auto min-h-[88px] w-full flex-col gap-2 whitespace-normal rounded-2xl px-2 py-3 text-center font-bold leading-5"><Icon aria-hidden className="h-6 w-6 shrink-0"/><span className="min-w-0 break-words">{en?english:es}</span></Button>;})}
 </div>;
}
