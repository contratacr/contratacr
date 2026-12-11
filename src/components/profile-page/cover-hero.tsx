import type {ReactNode} from 'react';
import {preload} from 'react-dom';
import {Star} from 'lucide-react';
import {CoverPhotoViewer} from './cover-photo-viewer';

/**
 * Phone cover of a profile page (place /negocios/<slug> and professional /profesionales/<slug>, directory on;
 * 2026-12-09, Yelp pattern): a full-width photo under the app bar with a dark gradient, the name and the rating.
 * Tapping the photo opens it large. Nothing else floats over the photo: Guardar and Compartir live only in the app bar's «…»
 * (owner 2026-12-10). The app bar keeps back and «…»; once the cover scrolls away it shows the name (CoverTitleSwap).
 * Only with a REAL photo of the place or the professional's work (owner rule: no stock, street view or placeholder);
 * without one the page keeps its identity card as before.
 * Carga inmediata: the photo is same-origin (or the profile's own media), preloaded from the head with the same
 * srcset/sizes and only for phones (media query); from lg a 1×1 source stops the hidden image from downloading.
 */
const BLANK='data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7';
/** Identity-card pieces repeated by the cover (name, rating): kept for screen readers, hidden on phones. */
export const CARD_HIDDEN_WITH_COVER='max-lg:sr-only';
export function CoverHero({src,srcSet,alt,name,rating,meta,photos,en}:{
 /** «Electricidad y 5 servicios más · Alajuela», on the photo under the rating (owner 2026-12-10). */
 meta?:ReactNode;
 src:string;srcSet?:string;alt:string;
 /** Visual title only (aria-hidden): the page's h1 and rating line stay in the identity card, which hides them on
  *  phones with sr-only while the cover shows (CARD_HIDDEN_WITH_COVER), so readers hear them once. */
 name:ReactNode;
 rating:{average:number;label:string}|null;
 /** Large versions of the photos the cover opens when tapped. */photos:string[];
 en:boolean;
}){
 const sizes='100vw';
 preload(src,{as:'image',fetchPriority:'high',media:'(max-width: 1023px)',...(srcSet?{imageSrcSet:srcSet,imageSizes:sizes}:{})});
 return <div data-cover-hero className="relative -mx-4 -mt-4 mb-0 h-[360px] overflow-hidden bg-[#162543] sm:-mx-6 lg:hidden">
  <picture>
   <source media="(min-width: 1024px)" srcSet={BLANK}/>
   <img src={src} srcSet={srcSet} sizes={srcSet?sizes:undefined} alt={alt} loading="eager" fetchPriority="high" decoding="async" className="absolute inset-0 h-full w-full object-cover"/>
  </picture>
  <div aria-hidden="true" className="absolute inset-0 bg-gradient-to-b from-black/45 via-black/10 to-black/80"/>
  <div className="absolute inset-x-0 bottom-0 space-y-2 px-4 pb-4 text-white sm:px-6">
   <div aria-hidden="true" className="text-[26px] font-extrabold leading-tight tracking-tight [overflow-wrap:anywhere] [text-shadow:0_1px_8px_rgba(0,0,0,0.35)]">{name}</div>
   {rating&&<p aria-hidden="true" className="flex flex-wrap items-center gap-x-1.5 text-[14px] font-semibold" data-cover-rating>
    <span aria-hidden="true" className="flex items-center gap-0.5">{[1,2,3,4,5].map(i=><Star key={i} className={`h-4 w-4 ${rating.average>=i-0.25?'fill-[#ff9b32] text-[#ff9b32]':rating.average>=i-0.75?'fill-[#ff9b32]/60 text-[#ff9b32]':'fill-white/30 text-white/60'}`}/>)}</span>
    <span aria-hidden="true">{rating.average.toFixed(1)}</span><span aria-hidden="true">({rating.label})</span></p>}
   {!rating&&<p aria-hidden="true" className="text-[14px] font-semibold text-white/85">{en?'No reviews yet':'Sin reseñas todavía'}</p>}
   {meta&&<p aria-hidden="true" data-cover-meta className="text-[14px] font-medium leading-snug text-white/90 [text-shadow:0_1px_6px_rgba(0,0,0,0.5)]">{meta}</p>}
  </div>
  <CoverPhotoViewer photos={photos} alt={alt} en={en}/>
 </div>;
}
