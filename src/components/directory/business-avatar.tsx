import {cn} from '@/lib/utils';
import {monogramInitials} from '@/lib/directory/monogram';
import {placePhotoSrc} from '@/lib/directory/place-photos';

/**
 * The ONE avatar of a business (owner 2026-12-10): its real logo, contained on white and never cropped; without one, a
 * monogram (initials in the style of the app's icons) at the same size. Used by the place header, result cards, branch
 * cards, the similar rail, «Mejor calificados» and the map's pin card; map pins keep the category icon.
 * No hooks: usable from server and client components. Decorative: the business name is always beside it.
 */
export function BusinessAvatar({name,verticalId,logo,className,eager=false}:{name:string;verticalId:string;logo?:string|null;className?:string;eager?:boolean}){
 const base='relative grid aspect-square shrink-0 place-items-center overflow-hidden';
 if(logo)return <span aria-hidden="true" data-business-avatar="logo" className={cn(base,'rounded-[22%] border border-[#e5e9ee] bg-white',className)}>
  {/* eslint-disable-next-line @next/next/no-img-element -- small stored logo (imported PNG, or the owner's upload served same-origin) */}
  <img src={placePhotoSrc(logo,320)} alt="" loading={eager?'eager':'lazy'} decoding="async" className="absolute inset-0 h-full w-full object-contain p-[4%]"/>
 </span>;
 const initials=monogramInitials(name);
 // Same look as the app's icons (owner 2026-12-10): the soft light-blue circle with navy.
 return <span aria-hidden="true" data-business-avatar="monogram" data-vertical={verticalId} className={cn(base,'ccr-caja-icono rounded-full !shadow-none',className)}>
  <svg viewBox="0 0 100 100" className="h-full w-full" focusable="false">
   <text x="50" y="51" textAnchor="middle" dominantBaseline="central" fill="#162543" fontSize={initials.length>1?36:44} fontWeight={700}>{initials}</text>
  </svg>
 </span>;
}
