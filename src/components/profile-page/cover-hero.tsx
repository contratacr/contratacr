import type {ReactNode} from 'react';
import {preload} from 'react-dom';
import {Star} from 'lucide-react';

/**
 * Phone cover of a profile page (place /negocios/<slug> and professional /profesionales/<slug>, directory on;
 * 2026-12-09, Yelp pattern): a full-width photo under the app bar with a dark gradient, the name, the rating and
 * «Ver las N fotos», plus round translucent buttons (Guardar, Compartir) floating over the photo. The app bar keeps
 * back and «…»; once the cover scrolls away it shows the name (CoverTitleSwap).
 * Only with a REAL photo of the place or the professional's work (owner rule: no stock, street view or placeholder);
 * without one the page keeps its identity card as before.
 * Carga inmediata: the photo is same-origin (or the profile's own media), preloaded from the head with the same
 * srcset/sizes and only for phones (media query); from lg a 1×1 source stops the hidden image from downloading.
 */
const BLANK='data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7';
/** Identity-card pieces repeated by the cover (name, rating): kept for screen readers, hidden on phones. */
export const CARD_HIDDEN_WITH_COVER='max-lg:sr-only';
export const COVER_BUTTON='grid h-10 w-10 shrink-0 place-items-center rounded-full bg-black/45 text-white backdrop-blur-sm transition-colors hover:bg-black/60 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white';
export function CoverHero({src,srcSet,alt,name,rating,photos,photosHref='#fotos',onPhotos,actions,en}:{
 src:string;srcSet?:string;alt:string;
 /** Visual title only (aria-hidden): the page's h1 and rating line stay in the identity card, which hides them on
  *  phones with sr-only while the cover shows (CARD_HIDDEN_WITH_COVER), so readers hear them once. */
 name:ReactNode;
 rating:{average:number;label:string}|null;
 /** Number of photos; the pill shows only when there are photos to see. */photos:number;photosHref?:string;
 /** Client pages whose photos live in a tab (professional «Casos»): a button instead of the anchor. */onPhotos?:()=>void;
 actions?:ReactNode;en:boolean;
}){
 const sizes='100vw';
 preload(src,{as:'image',fetchPriority:'high',media:'(max-width: 1023px)',...(srcSet?{imageSrcSet:srcSet,imageSizes:sizes}:{})});
 return <div data-cover-hero className="relative -mx-4 -mt-4 mb-0 h-[300px] overflow-hidden bg-[#162543] sm:-mx-6 lg:hidden">
  <picture>
   <source media="(min-width: 1024px)" srcSet={BLANK}/>
   <img src={src} srcSet={srcSet} sizes={srcSet?sizes:undefined} alt={alt} loading="eager" fetchPriority="high" decoding="async" className="absolute inset-0 h-full w-full object-cover"/>
  </picture>
  <div aria-hidden="true" className="absolute inset-0 bg-gradient-to-b from-black/45 via-black/10 to-black/80"/>
  {actions&&<div className="absolute right-3 top-3 flex items-center gap-2" data-cover-actions>{actions}</div>}
  <div className="absolute inset-x-0 bottom-0 space-y-2 px-4 pb-4 text-white sm:px-6">
   <div aria-hidden="true" className="text-[26px] font-extrabold leading-tight tracking-tight [overflow-wrap:anywhere] [text-shadow:0_1px_8px_rgba(0,0,0,0.35)]">{name}</div>
   {rating&&<p aria-hidden="true" className="flex flex-wrap items-center gap-x-1.5 text-[14px] font-semibold" data-cover-rating>
    <span aria-hidden="true" className="flex items-center gap-0.5">{[1,2,3,4,5].map(i=><Star key={i} className={`h-4 w-4 ${rating.average>=i-0.25?'fill-[#ff9b32] text-[#ff9b32]':rating.average>=i-0.75?'fill-[#ff9b32]/60 text-[#ff9b32]':'fill-white/30 text-white/60'}`}/>)}</span>
    <span aria-hidden="true">{rating.average.toFixed(1)}</span><span aria-hidden="true">({rating.label})</span></p>}
   {photos>0&&(()=>{const cls='flex h-10 w-full items-center justify-center rounded-full bg-white/20 text-[14px] font-bold text-white backdrop-blur-sm transition-colors hover:bg-white/30 focus-visible:outline focus-visible:outline-2 focus-visible:outline-white';
    const label=photos===1?(en?'See the photo':'Ver la foto'):(en?`See all ${photos} photos`:`Ver las ${photos} fotos`);
    return onPhotos?<button type="button" onClick={onPhotos} data-cover-photos className={cls}>{label}</button>:<a href={photosHref} data-cover-photos className={cls}>{label}</a>;})()}
  </div>
 </div>;
}
