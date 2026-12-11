import {cn} from '@/lib/utils';
import {monogramInitials,monogramTint} from '@/lib/directory/monogram';

/**
 * The ONE avatar of a business (owner 2026-12-10): its real logo, contained on white and never cropped; without one, a
 * monogram (initials on the category's tint) with the same shape and size. Used by the place header, result cards, branch
 * cards, the similar rail, «Mejor calificados» and the map's pin card; map pins keep the category icon.
 * No hooks: usable from server and client components. Decorative: the business name is always beside it.
 */
export function BusinessAvatar({name,verticalId,logo,className,eager=false}:{name:string;verticalId:string;logo?:string|null;className?:string;eager?:boolean}){
 const base='relative grid aspect-square shrink-0 place-items-center overflow-hidden rounded-[22%]';
 if(logo)return <span aria-hidden="true" data-business-avatar="logo" className={cn(base,'border border-[#e5e9ee] bg-white',className)}>
  {/* eslint-disable-next-line @next/next/no-img-element -- small stored logo (256 px PNG) */}
  <img src={logo} alt="" loading={eager?'eager':'lazy'} decoding="async" className="absolute inset-0 h-full w-full object-contain p-[4%]"/>
 </span>;
 const tint=monogramTint(verticalId),initials=monogramInitials(name);
 return <span aria-hidden="true" data-business-avatar="monogram" className={cn(base,className)} style={{background:tint.bg}}>
  <svg viewBox="0 0 100 100" className="h-full w-full" focusable="false">
   <text x="50" y="51" textAnchor="middle" dominantBaseline="central" fill={tint.fg} fontSize={initials.length>1?40:48} fontWeight={800}>{initials}</text>
  </svg>
 </span>;
}
