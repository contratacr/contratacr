'use client';
import {useEffect} from 'react';

type SectionGlobals={__ccrSectionHeader?:string|null;__ccrSectionActive?:boolean;__ccrSectionRoot?:boolean;__ccrSectionShare?:boolean;
 __ccrSectionMenu?:boolean;__ccrSectionPaso?:boolean;__ccrSectionVolver?:boolean;__ccrSectionCentrado?:boolean};

/**
 * Condensed top bar of a profile page with a phone cover (cover-hero.tsx, 2026-12-09): while the cover is on screen the
 * app bar keeps the screen's own title («← Restaurantes ···»); once the cover has scrolled under the bar, the same bar
 * shows the name instead. Only the title changes (same «ccr:section-header» event and the flags the screen already
 * published), so back, «…» and the bar's height logic stay the shared navbar's. Nothing changes on first paint.
 */
export function CoverTitleSwap({name}:{name:string}){
 useEffect(()=>{
  const cover=document.querySelector('[data-cover-hero]');
  if(!cover||getComputedStyle(cover).display==='none')return;
  const g=window as unknown as SectionGlobals;
  let original:string|null=null,swapped=false;
  const publish=(title:string)=>{
   g.__ccrSectionHeader=title;
   window.dispatchEvent(new CustomEvent('ccr:section-header',{detail:{title,root:!!g.__ccrSectionRoot,share:!!g.__ccrSectionShare,menu:!!g.__ccrSectionMenu,
    paso:!!g.__ccrSectionPaso,volver:!!g.__ccrSectionVolver,centrado:!!g.__ccrSectionCentrado}}));
  };
  const io=new IntersectionObserver(([e])=>{
   if(!e||!g.__ccrSectionActive)return;
   const past=!e.isIntersecting&&e.boundingClientRect.top<0;
   if(past&&!swapped){original=g.__ccrSectionHeader??null;swapped=true;publish(name);}
   else if(!past&&swapped){swapped=false;if(original)publish(original);}
  },{rootMargin:'-64px 0px 0px 0px'});
  io.observe(cover);
  // Restore only while the bar still shows this name: after a navigation the next screen owns the bar.
  return()=>{io.disconnect();if(swapped&&original&&g.__ccrSectionActive&&g.__ccrSectionHeader===name)publish(original);};
 },[name]);
 return null;
}
