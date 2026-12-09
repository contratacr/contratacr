'use client';
import {useEffect,useState,type ReactNode} from 'react';

/**
 * Sticky bottom CTA of a profile page (2026-12-09, Yelp pattern): the fixed strip with the primary action appears only
 * once the page's own contact card ([data-contact-card]) has scrolled up out of view, and hides again when it comes
 * back. The page opens at the top, so the first paint is already the final state (hidden). Visibility/opacity only:
 * a transform on this wrapper would break the strip's position:fixed. Without a contact card on screen (computers, or
 * no card) the strip shows as before.
 */
export function ShowAfterContactCard({children}:{children:ReactNode}){
 const [hidden,setHidden]=useState(true);
 useEffect(()=>{
  const card=document.querySelector('[data-contact-card]');
  // No card on this page: the strip shows as before (next frame, never synchronously in the effect).
  if(!card){const id=requestAnimationFrame(()=>setHidden(false));return()=>cancelAnimationFrame(id);}
  // A card that is not displayed (computers) reports «not intersecting» at top 0, so the strip shows there too.
  const io=new IntersectionObserver(([e])=>{if(e)setHidden(e.isIntersecting||e.boundingClientRect.top>0);},{rootMargin:'-64px 0px 0px 0px'});
  io.observe(card);return()=>io.disconnect();
 },[]);
 return <div data-cta-after-card={hidden?'hidden':'shown'} className={hidden?'max-sm:invisible max-sm:opacity-0 transition-opacity duration-200':'opacity-100 transition-opacity duration-200'}>{children}</div>;
}
