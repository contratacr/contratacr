import {navigatePro} from '@/lib/pro/navigation';

/** The three things a business starts with: the big buttons of «Mi negocio» and the last first-time question. */
export const PRO_START=['lead','quote','appointment'] as const;
export type ProStart=typeof PRO_START[number];
export function startInPro(start:ProStart){
 if(start==='lead')navigatePro('pro_leads',{nuevaSolicitud:crypto.randomUUID()});
 else if(start==='quote')navigatePro('quotes',{nueva:'1'});
 else navigatePro('pro_agenda',{nueva:'1'});
}
