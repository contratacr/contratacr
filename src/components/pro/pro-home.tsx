'use client';
import {useLocale} from 'next-intl';
import {ProCreate} from './pro-create';

/** «Crear» on Inicio: what can be added, before the list of sections (owner 2026-12-11: Inicio is ordered like «Mi panel»;
 * projects and tasks are rows of that list, not blocks of their own). */
export function ProHomeCreate(){
 const en=useLocale()==='en';
 return <section data-pro-home-create className="space-y-3 lg:max-w-xl"><h2 className="text-[17px] font-extrabold text-[#162543]">{en?'Create':'Crear'}</h2><ProCreate/></section>;
}
