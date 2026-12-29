'use client';
import {useEffect,useState} from 'react';
import {createPortal} from 'react-dom';
import {MenuFicha,type OpcionFicha} from '@/components/ui/menu-ficha';
import {useProSearchParams} from './use-pro-search-params';

/**
 * The «…» of an open section of a project, in the header next to its name. The section stays mounted while another one is
 * open, so it only fills the slot while it is the one in sight.
 */
export function JobSectionMenu({view,opciones}:{view:string;opciones:OpcionFicha[]}){
 const active=useProSearchParams().get('vistaTrabajo')===view,[slot,setSlot]=useState<Element|null>(null);
 useEffect(()=>{const timer=setTimeout(()=>setSlot(document.querySelector('[data-job-section-menu]')),0);return()=>clearTimeout(timer);},[active]);
 return active&&slot?createPortal(<MenuFicha grande opciones={opciones}/>,slot):null;
}
