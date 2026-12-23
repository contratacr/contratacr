'use client';
import {useLayoutEffect,useState} from 'react';
import {SectionHeaderTitle} from '@/components/mobile/section-header-title';
import {rutaAnterior} from '@/lib/volver-por-historial';
import {ABIERTO_POR_EL_ASISTENTE,sinIdioma} from '@/lib/desde-el-asistente';

/** Mark of THIS history entry: the same business opened later from a search is another entry, without it. */
const MARCA='ccrDesdeAsistente';

/** Phones' bar of a business: «Volver a resultados», or «Volver al asistente» when the assistant opened it, as in the
 *  professionals' profile. Decided before the first paint of the screen, so the label never changes in view. */
export function BusinessBackTitle({title,assistantTitle,fallbackHref}:{title:string;assistantTitle:string;fallbackHref:string}){
 const [fromAssistant,setFromAssistant]=useState(false);
 useLayoutEffect(()=>{
  let yes=(window.history.state as Record<string,unknown>|null)?.[MARCA]===true;
  try{
   const opened=sessionStorage.getItem(ABIERTO_POR_EL_ASISTENTE);
   sessionStorage.removeItem(ABIERTO_POR_EL_ASISTENTE);
   if(!yes&&opened&&sinIdioma(opened)===sinIdioma(location.pathname)){
    yes=true;
    window.history.replaceState({...window.history.state,[MARCA]:true},'');
   }
  }catch{/* No storage: the regular label. */}
  // The assistant's own page is simply the previous screen.
  if(!yes)yes=sinIdioma(rutaAnterior()??'')==='/asistente';
  // eslint-disable-next-line react-hooks/set-state-in-effect -- read from the history entry, before the first paint
  setFromAssistant(yes);
 },[]);
 return <SectionHeaderTitle title={fromAssistant?assistantTitle:title} fallbackHref={fallbackHref} tambienEnLaWeb centrado menu/>;
}
