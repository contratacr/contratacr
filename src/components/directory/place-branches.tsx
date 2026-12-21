import {MapPin} from 'lucide-react';
import { DirectionsIcon } from '@/components/icons/directions-icon';
import type {BrandBranch,PlaceBrand} from '@/lib/directory/place-features';
import {directionsLinks} from '@/lib/maps/maplibre';
import {BIZ,RatingLine} from './biz-ui';
import {BusinessAvatar} from './business-avatar';
import {formatDistance} from './place-card';
import {RESULT_CARD,ResultPhotoStrip,ResultThumb} from '@/components/search/result-card-parts';
import {placePhotoSrc} from '@/lib/directory/place-photos';
import {placeSectionById} from '@/lib/directory/place-verticals';
import type {CardExtra} from '@/lib/directory/card-extras';

/**
 * Branch cards (2026-11-19, Yelp model) shared by «Otras sucursales» on a branch page and the list of /marca/<slug>:
 * the logo or monogram (else the first photo) as square thumbnail (same slot as PlaceCard), numbered name, stars + count, area, distance when known,
 * «Cómo llegar». Same visual family as PlaceCard. The whole card opens the branch (stretched link, one tab stop).
 */
const km=(a:{lat:number;lng:number},b:{lat:number;lng:number})=>{const r=Math.PI/180,dLat=(b.lat-a.lat)*r,dLng=(b.lng-a.lng)*r;
 const h=Math.sin(dLat/2)**2+Math.cos(a.lat*r)*Math.cos(b.lat*r)*Math.sin(dLng/2)**2;return 12742*Math.asin(Math.sqrt(h));};
export type BranchWithDistance=BrandBranch&{distanceKm:number|null};
/** Nearest other branches of the same brand (by straight-line distance; without a location, the first ones by province). */
export function nearestBranches(branches:BrandBranch[],slug:string,here:{lat:number;lng:number}|null,n:number):BranchWithDistance[]{
 const others=branches.filter(b=>b.slug!==slug).map(b=>({...b,distanceKm:here&&b.lat!=null&&b.lng!=null?km(here,{lat:b.lat,lng:b.lng}):null}));
 return (here?others.sort((a,b)=>(a.distanceKm??1e9)-(b.distanceKm??1e9)):others).slice(0,n);
}
export function BranchCard({branch,locale,rank,distanceKm,extra}:{branch:BrandBranch;locale:string;rank?:number;distanceKm?:number|null;extra?:CardExtra|null}){
 const en=locale==='en',href=`${en?'/en':''}/negocios/${branch.slug}`;
 const directions=branch.lat!=null&&branch.lng!=null?directionsLinks(branch.lat,branch.lng):null;
 const distance=formatDistance(distanceKm??null,en);
 const section=placeSectionById(branch.vertical),tag=section?(en?section.nameEn:section.nameEs):null;
 // Same anatomy and spacing as PlaceCard / ProfessionalCard: shell, round thumb (first photo or tile), info, photo strip, action column.
 return <article data-brand-branch={branch.slug} className={`${RESULT_CARD} flex flex-col gap-3 text-[#162543] lg:flex-row lg:gap-0`}>
  <div className="flex min-w-0 flex-1 items-start gap-2.5 lg:gap-3">
   {extra?.photo&&!extra.logo
    ?<span aria-hidden="true" className="shrink-0" data-place-thumb="photo">
     <ResultThumb src={placePhotoSrc(extra.photo,320)} rank={rank} fallback={null}/>
    </span>
    :<span aria-hidden="true" className="relative mt-0.5 shrink-0" data-place-thumb="badge">
     <BusinessAvatar name={branch.name} verticalId={branch.vertical} logo={extra?.logo} className="h-10 w-10 lg:h-11 lg:w-11"/>
     {rank!=null&&<span className="absolute -left-1.5 -top-1.5 z-10 hidden h-[20px] w-[20px] items-center justify-center rounded-full bg-[#162543] text-[10px] font-bold text-white ring-2 ring-white lg:flex">{rank}</span>}
    </span>}
   <div className="flex min-w-0 flex-1 flex-col gap-1">
    <h3 className="min-w-0 text-[15px] font-bold leading-[1.15] text-[#111827]">
     <a href={href} className="relative z-10 break-words transition-colors hover:text-[#009FD9] focus-visible:underline">{branch.name}</a></h3>
    {tag&&<p className="break-words text-[12px] font-semibold leading-snug text-[#6b7280]">{tag}</p>}
    {branch.ratingCount>0&&branch.rating!=null&&<div className="mt-0.5"><RatingLine average={branch.rating} count={branch.ratingCount} en={en} compact/></div>}
    {(branch.area||distance)&&<p data-brand-branch-area className="flex min-w-0 items-center gap-1 text-[12.5px] font-medium text-[#68778d]"><MapPin aria-hidden="true" className="h-3.5 w-3.5 shrink-0"/><span className="break-words">{branch.area}{branch.area&&distance?' · ':''}{distance&&<span data-branch-distance>{distance}</span>}</span></p>}
    <ResultPhotoStrip className="mt-1" photos={(extra?.photos??[]).slice(1,4).map(u=>placePhotoSrc(u,320))}/>
   </div>
  </div>
  {directions&&<div className="flex min-w-0 flex-col gap-2 lg:ml-5 lg:w-[240px] lg:shrink-0 lg:justify-center lg:border-l lg:border-[#eef2f6] lg:pl-5">
   <a className="relative z-10 inline-flex h-11 w-full min-w-0 items-center justify-center gap-1.5 whitespace-nowrap rounded-full bg-[#009FD9] px-4 text-[13px] font-bold text-white transition-colors hover:bg-[#0089bb] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#009FD9]" href={directions.google} rel="noopener noreferrer" target="_blank"><DirectionsIcon aria-hidden="true" className="h-4 w-4 shrink-0"/>{en?'Directions':'Cómo llegar'}</a></div>}
  <a href={href} className="absolute inset-0 z-0" tabIndex={-1} aria-hidden="true"/>
 </article>;
}
/** Name without accents, case or punctuation, to tell «Banco Promerica» from «Banco Promérica Escazú». */
const norm=(v:string)=>v.normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().replace(/[^a-z0-9]+/g,' ').trim();
/**
 * One row of «Otras sucursales» (2026-12-21): hairline-divided list inside ONE container, like the «Mi panel» rows.
 * Primary line = where the branch is (area, else its name); the name only shows when it differs from the brand; distance and
 * rating below. The whole row opens the branch; «Cómo llegar» is a small secondary link on the right.
 */
function BranchRow({branch,brandName,locale,distanceKm,extra}:{branch:BrandBranch;brandName:string;locale:string;distanceKm:number|null;extra?:CardExtra|null}){
 const en=locale==='en',href=`${en?'/en':''}/negocios/${branch.slug}`;
 const directions=branch.lat!=null&&branch.lng!=null?directionsLinks(branch.lat,branch.lng):null;
 const distance=formatDistance(distanceKm,en);
 const differs=norm(branch.name)!==norm(brandName);
 const primary=branch.area||branch.name;
 const showName=differs&&primary!==branch.name;
 return <div data-brand-branch={branch.slug} className="relative flex items-center gap-3 px-4 py-3">
  {extra?.logo
   ?<BusinessAvatar name={branch.name} verticalId={branch.vertical} logo={extra.logo} className="h-10 w-10"/>
   :extra?.photo
    // eslint-disable-next-line @next/next/no-img-element -- small stored place photo
    ?<img src={placePhotoSrc(extra.photo,320)} alt="" loading="lazy" decoding="async" data-place-thumb="photo" className="h-10 w-10 shrink-0 rounded-[22%] border border-[#e5e9ee] object-cover"/>
    :<span aria-hidden="true" data-place-thumb="icon" className="ccr-caja-icono grid h-10 w-10 shrink-0 place-items-center rounded-full !shadow-none"><MapPin className="h-[18px] w-[18px] text-[#162543]"/></span>}
  <div className="flex min-w-0 flex-1 flex-col gap-0.5">
   <a href={href} data-brand-branch-area className="break-words text-[15px] font-bold leading-snug text-[#111827] transition-colors after:absolute after:inset-0 after:content-[''] hover:text-[#009FD9] focus-visible:underline">{primary}</a>
   {showName&&<p className="break-words text-[12.5px] font-medium text-[#68778d]">{branch.name}</p>}
   {(distance||(branch.ratingCount>0&&branch.rating!=null))&&<div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[12.5px] font-medium text-[#68778d]">
    {distance&&<span data-branch-distance className="tabular-nums">{distance}</span>}
    {branch.ratingCount>0&&branch.rating!=null&&<RatingLine average={branch.rating} count={branch.ratingCount} en={en} compact/>}
   </div>}
  </div>
  {directions&&<a className="relative z-10 inline-flex min-h-11 shrink-0 items-center gap-1.5 rounded-full px-2 text-[13px] font-semibold text-[#007fae] transition-colors hover:bg-[#f1f7fb] focus-visible:outline focus-visible:outline-2 focus-visible:outline-[#009FD9]" href={directions.google} rel="noopener noreferrer" target="_blank"><DirectionsIcon aria-hidden="true" className="h-4 w-4 shrink-0"/>{en?'Directions':'Cómo llegar'}</a>}
 </div>;
}
export function PlaceBranches({brand,branches,locale,extras}:{brand:PlaceBrand;branches:BranchWithDistance[];locale:string;extras?:Record<string,CardExtra>}){
 const en=locale==='en',t=(es:string,english:string)=>en?english:es;
 return <section id="sucursales" aria-labelledby="place-branches" data-place-branches={branches.length} className="scroll-mt-24 space-y-3">
  <div className="flex flex-wrap items-end justify-between gap-x-3 gap-y-1">
   <h2 id="place-branches" className={BIZ.h2}>{t('Otras sucursales','Other branches')}</h2>
   <a className={`text-sm ${BIZ.link}`} href={`${en?'/en':''}/marca/${brand.slug}`}>{t(`Ver las ${brand.branches} sucursales de ${brand.name}`,`See all ${brand.branches} ${brand.name} branches`)}</a>
  </div>
  <ul className="divide-y divide-[#eef2f6] overflow-hidden rounded-2xl border border-[#e5e7eb] bg-white">{branches.slice(0,5).map(b=><li key={b.slug} className="min-w-0"><BranchRow branch={b} brandName={brand.name} locale={locale} distanceKm={b.distanceKm} extra={extras?.[b.slug]}/></li>)}</ul>
 </section>;
}
