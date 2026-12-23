'use client';
import {useEffect,useRef,useState,type ReactNode} from 'react';
import {Camera} from 'lucide-react';
import {SafeImg} from '@/components/ui/safe-img';
import {originalDeMiniatura} from '@/lib/r2-image-url';

/**
 * Photos of a phone place row (PlaceResultRow): 132 px squares that swipe sideways through every photo, a «Ver todas»
 * tile at the end and dots below (owner 2026-12-09). Above the row's stretched name link (`relative z-10`) so the
 * finger reaches the scroller; a tap on a photo opens the place (each photo is a link out of the tab order). The inline
 * `touch-action` beats the results sheet's `.overflow-x-auto { touch-action: pan-x }`, so a vertical scroll that starts
 * on the photos still scrolls the list; a horizontal swipe is left to the scroller by the sheet (search-results-layout).
 * A photo whose file is gone leaves the row; with none left, `fallback` (the business's no-photo tile) takes the place.
 */
export function RowPhotos({photos:all,href,eagerFirst,label,allLabel,fallback}:{photos:string[];fallback?:ReactNode;href:string;eagerFirst:boolean;label:string;allLabel:string}){
 const ref=useRef<HTMLUListElement|null>(null);
 const [active,setActive]=useState(0);
 const [failed,setFailed]=useState<string[]>([]);
 const photos=all.filter(p=>!failed.includes(p));
 // The small copy failed: SafeImg asks for the original first.
 const drop=(p:string,img:HTMLImageElement)=>{if(!originalDeMiniatura(img.currentSrc||img.src))setFailed(f=>f.includes(p)?f:[...f,p]);};
 useEffect(()=>{
  const el=ref.current;if(!el)return;
  let frame=0;
  const onScroll=()=>{cancelAnimationFrame(frame);frame=requestAnimationFrame(()=>{
   const first=el.firstElementChild as HTMLElement|null;if(!first)return;
   const step=first.getBoundingClientRect().width+(parseFloat(getComputedStyle(el).columnGap||'0')||0);
   if(step>0)setActive(Math.min(photos.length-1,Math.max(0,Math.round(el.scrollLeft/step))));
  });};
  el.addEventListener('scroll',onScroll,{passive:true});
  return()=>{el.removeEventListener('scroll',onScroll);cancelAnimationFrame(frame);};
 },[photos.length]);
 if(!photos.length)return fallback??null;
 return <div className="relative z-10 -mx-4 my-1">
  <ul ref={ref} className="scrollbar-none flex snap-x scroll-pl-4 gap-2 overscroll-x-contain px-4" style={{overflowX:'auto',touchAction:'pan-x pan-y'}} data-row-photos aria-label={label}>
   {photos.map((p,i)=><li key={p} className="shrink-0 snap-start">
    <a href={href} tabIndex={-1} aria-hidden="true" draggable={false} className="block">
     <span className="block h-[132px] w-[132px] overflow-hidden rounded-2xl bg-[#EBF5FB]"><SafeImg src={p} alt="" draggable={false} loading={eagerFirst&&i===0?'eager':'lazy'} onError={e=>drop(p,e.currentTarget)} className="h-full w-full object-cover"/></span>
    </a></li>)}
   <li className="shrink-0 snap-start"><a href={`${href}#fotos`} data-row-all-photos className="flex h-[132px] w-[132px] flex-col items-center justify-center gap-1.5 rounded-2xl bg-[#EBF5FB] text-[13px] font-bold text-[#00688f]"><Camera className="h-5 w-5" aria-hidden="true"/>{allLabel}</a></li>
  </ul>
  {photos.length>1&&<div aria-hidden="true" className="mt-2 flex h-1.5 items-center justify-center gap-1" data-row-photo-dots>
   {photos.map((p,i)=><span key={p} className={`h-1.5 rounded-full transition-[width,background-color] ${i===active?'w-3 bg-[#009FD9]':'w-1.5 bg-[#c5d2de]'}`}/>)}
  </div>}
 </div>;
}
