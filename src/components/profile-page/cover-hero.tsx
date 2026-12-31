import type {ReactNode} from 'react';
import {preload} from 'react-dom';
import {Star} from 'lucide-react';
import {CoverPhotoViewer} from './cover-photo-viewer';
import {CoverPhotos} from './cover-photos';
import {InlineIdentityName} from '@/components/ui/inline-identity-name';
import {FotoDeAvatar} from '@/components/ui/foto-de-avatar';

/**
 * Phone cover of a profile page (place /negocios/<slug> and professional /profesionales/<slug>, directory on;
 * 2026-12-09, Yelp pattern): a full-width photo under the app bar with a dark gradient, the name and the rating.
 * Its photos pass by themselves (CoverPhotos). Tapping the photo opens it large. Nothing else floats over the photo: Guardar and Compartir live only in the app bar's «…»
 * (owner 2026-12-10). The app bar keeps back and «…»; once the cover scrolls away it shows the name (CoverTitleSwap).
 * Only with a REAL photo of the place or the professional's work (owner rule: no stock, street view or placeholder);
 * without one a business keeps its identity card, and a professional gets the same cover on the brand colours.
 * Carga inmediata: the photo is same-origin (or the profile's own media), preloaded from the head with the same
 * srcset/sizes and only for phones (media query); from lg a 1×1 source stops the hidden image from downloading.
 */
const BLANK='data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7';
/** Identity-card pieces repeated by the cover (name, rating, meta): kept for screen readers, hidden on every width (the
 *  computer cover, DesktopCover, shows them too). */
export const CARD_HIDDEN_WITH_COVER='sr-only';
/** The whole cover is the button that opens the photos (z-10): a seal that can be tapped goes over it. */
const COVER_BADGE='[&_[data-verification-badge]]:!z-20';
/**
 * The profile photo over the cover (owner 2026-12-21): a round, never stretched picture (fixed square box,
 * object-cover) with a white ring, above the name. Decorative: the name next to it says who it is.
 */
export function CoverAvatar({src,initials,className}:{src?:string|null;initials:string;className?:string}){
 const letras=<span className="text-[22px] font-extrabold text-[#009FD9]">{initials}</span>;
 return <span aria-hidden="true" data-cover-avatar className={`relative grid aspect-square shrink-0 place-items-center overflow-hidden rounded-full bg-white ring-[3px] ring-white ${className??''}`}>
  {src?<FotoDeAvatar src={src} iniciales={letras}/>:letras}
 </span>;
}
/** No work photos (owner 2026-12-23: same design as the profiles with photos): the same cover on the brand colours, dark
 *  under the text for contrast. It grows with a long name instead of cutting it. */
const SIN_FOTO='flex flex-col justify-end bg-gradient-to-b from-[#009FD9] via-[#0b6a98] to-[#162543]';
export function CoverHero({src,srcSet,sizes='100vw',alt,name,short,badge,rating,meta,photos,en,avatar}:{
 /** Used when `name` does not fit one line. */short?:string;
 /** The profile photo, overlapping the cover above the name (CoverAvatar). */avatar?:ReactNode;
 /** «Electricidad y 5 servicios más · Alajuela», on the photo under the rating (owner 2026-12-10). */
 meta?:ReactNode;
 /** Without it: SIN_FOTO. */src?:string|null;srcSet?:string;
 /** Slot width told to the browser; the preload uses the same value. */sizes?:string;alt:string;
 /** Visual title only (aria-hidden): the page's h1 and rating line stay in the identity card, which hides them on
  *  phones with sr-only while the cover shows (CARD_HIDDEN_WITH_COVER), so readers hear them once. */
 name:string;
 /** Verified seal (VerifiedSeal, no label: the cover title is aria-hidden), glued to the last word of the name. A seal
  *  that explains itself (VerificationInfo soloToque) sits above the photo button (COVER_BADGE). */badge?:ReactNode;
 rating:{average:number;label:string}|null;
 /** Large versions of the photos the cover opens when tapped. */photos:string[];
 en:boolean;
}){
 if(src)preload(src,{as:'image',fetchPriority:'high',media:'(max-width: 1023px)',...(srcSet?{imageSrcSet:srcSet,imageSizes:sizes}:{})});
 return <div data-cover-hero data-sin-foto={src?undefined:''} className={`relative -mx-4 -mt-4 mb-0 overflow-hidden sm:-mx-6 lg:hidden ${src?'h-[360px] bg-[#162543]':`min-h-[240px] ${SIN_FOTO}`}`}>
  {src&&<><CoverPhotos photos={photos} media="(max-width: 1023px)"><picture>
   <source media="(min-width: 1024px)" srcSet={BLANK}/>
   <img src={src} srcSet={srcSet} sizes={srcSet?sizes:undefined} alt={alt} loading="eager" fetchPriority="high" decoding="async" className="absolute inset-0 h-full w-full object-cover"/>
  </picture></CoverPhotos>
  <div aria-hidden="true" className="absolute inset-0 bg-gradient-to-b from-black/45 via-black/10 to-black/80"/></>}
  <div className={`${src?'absolute inset-x-0 bottom-0':'relative pt-6'} space-y-2 px-4 pb-4 text-white sm:px-6`}>
   {avatar&&<div className="pb-1">{avatar}</div>}
   <div aria-hidden="true" className={`${COVER_BADGE} text-[26px] font-extrabold leading-tight tracking-tight [overflow-wrap:anywhere] [text-shadow:0_1px_8px_rgba(0,0,0,0.35)]`}><InlineIdentityName name={name} short={short} badge={badge}/></div>
   {rating&&<p aria-hidden="true" className="flex flex-wrap items-center gap-x-1.5 text-[14px] font-semibold" data-cover-rating>
    <span aria-hidden="true" className="flex items-center gap-0.5">{[1,2,3,4,5].map(i=><Star key={i} className={`h-4 w-4 ${rating.average>=i-0.25?'fill-[#ff9b32] text-[#ff9b32]':rating.average>=i-0.75?'fill-[#ff9b32]/60 text-[#ff9b32]':'fill-white/30 text-white/60'}`}/>)}</span>
    <span aria-hidden="true">{rating.average.toFixed(1)}</span><span aria-hidden="true">({rating.label})</span></p>}
   {!rating&&<p aria-hidden="true" className="text-[14px] font-semibold text-white/85">{en?'No reviews yet':'Sin reseñas todavía'}</p>}
   {meta&&<p aria-hidden="true" data-cover-meta className="text-[14px] font-medium leading-snug text-white/90 [text-shadow:0_1px_6px_rgba(0,0,0,0.5)]">{meta}</p>}
  </div>
  <CoverPhotoViewer photos={photos} alt={alt} en={en}/>
 </div>;
}

/**
 * Computer cover (owner 2026-12-11, «que sigan lo mismo que móvil pero en grande», Yelp desktop business page): the phone
 * cover, wide, at the top of the page above both columns. Same photo, same dark gradient, name with the verified seal,
 * stars or «Sin reseñas todavía», the meta line and «Ver N fotos»; the whole photo opens the photos large. lg and up only
 * (the phone keeps CoverHero untouched); below lg a 1×1 source stops the hidden image from downloading.
 */
export function DesktopCover({src,srcSet,alt,name,short,badge,rating,meta,photos,en,avatar}:{
 avatar?:ReactNode;
 src?:string|null;srcSet?:string;alt:string;name:string;short?:string;
 /** Verified seal, glued to the last word of the name: the same mark and size as everywhere else, no ring (owner 2026-12-11). */badge?:ReactNode;
 rating:{average:number;label:string}|null;meta?:ReactNode;photos:string[];en:boolean;
}){
 return <div data-desktop-cover data-sin-foto={src?undefined:''} className={`relative mb-6 hidden overflow-hidden rounded-2xl ${src?'h-[340px] bg-[#162543] lg:block xl:h-[400px]':`min-h-[260px] lg:!flex ${SIN_FOTO.replace('flex ','')}`}`}>
  {src&&<><CoverPhotos photos={photos} media="(min-width: 1024px)"><picture>
   <source media="(max-width: 1023px)" srcSet={BLANK}/>
   <img src={src} srcSet={srcSet} sizes={srcSet?'(min-width: 1280px) 1216px, 100vw':undefined} alt={alt} loading="eager" decoding="async" className="absolute inset-0 h-full w-full object-cover"/>
  </picture></CoverPhotos>
  <div aria-hidden="true" className="absolute inset-0 bg-gradient-to-b from-black/30 via-black/5 to-black/80"/></>}
  <div className={`${src?'absolute inset-x-0 bottom-0':'relative pt-8'} space-y-2.5 px-8 pb-7 text-white`}>
   {avatar&&<div className="pb-1">{avatar}</div>}
   <div aria-hidden="true" className={`${COVER_BADGE} max-w-4xl text-[34px] font-extrabold leading-tight tracking-tight [overflow-wrap:anywhere] [text-shadow:0_1px_10px_rgba(0,0,0,0.35)] xl:text-[40px]`}>
    <InlineIdentityName name={name} short={short} badge={badge}/>
   </div>
   {rating?<p aria-hidden="true" className="flex flex-wrap items-center gap-x-2 text-[16px] font-semibold" data-desktop-cover-rating>
    <span className="flex items-center gap-0.5">{[1,2,3,4,5].map(i=><Star key={i} className={`h-5 w-5 ${rating.average>=i-0.25?'fill-[#ff9b32] text-[#ff9b32]':rating.average>=i-0.75?'fill-[#ff9b32]/60 text-[#ff9b32]':'fill-white/30 text-white/60'}`}/>)}</span>
    <span>{rating.average.toFixed(1)}</span><span>({rating.label})</span></p>
    :<p aria-hidden="true" className="text-[16px] font-semibold text-white/85">{en?'No reviews yet':'Sin reseñas todavía'}</p>}
   {meta&&<p aria-hidden="true" className="max-w-4xl text-[16px] font-medium leading-snug text-white/90 [text-shadow:0_1px_6px_rgba(0,0,0,0.5)]">{meta}</p>}
  </div>
  <CoverPhotoViewer photos={photos} alt={alt} en={en}/>
 </div>;
}
