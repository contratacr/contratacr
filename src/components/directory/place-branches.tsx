import {MapPin} from 'lucide-react';
import { DirectionsIcon } from '@/components/icons/directions-icon';
import {branchArea,type BrandBranch,type PlaceBrand} from '@/lib/directory/place-features';
import {directionsLinks} from '@/lib/maps/maplibre';
import {BIZ,RatingLine} from './biz-ui';
import {BusinessAvatar} from './business-avatar';
import {formatDistance} from './place-card';
import type {PlaceSearchItem} from '@/lib/directory/search-schemas';
import {placePhotoSrc} from '@/lib/directory/place-photos';
import {placeSectionById} from '@/lib/directory/place-verticals';
import type {CardExtra} from '@/lib/directory/card-extras';

/**
 * Branches of a brand: «Otras sucursales» on a branch page (BranchRow) and the list of /marca/<slug> (branchAsSearchItem,
 * rendered with the search results row).
 */
const km=(a:{lat:number;lng:number},b:{lat:number;lng:number})=>{const r=Math.PI/180,dLat=(b.lat-a.lat)*r,dLng=(b.lng-a.lng)*r;
 const h=Math.sin(dLat/2)**2+Math.cos(a.lat*r)*Math.cos(b.lat*r)*Math.sin(dLng/2)**2;return 12742*Math.asin(Math.sqrt(h));};
export type BranchWithDistance=BrandBranch&{distanceKm:number|null};
/** Nearest other branches of the same brand (by straight-line distance; without a location, the first ones by province). */
export function nearestBranches(branches:BrandBranch[],slug:string,here:{lat:number;lng:number}|null,n:number):BranchWithDistance[]{
 const others=branches.filter(b=>b.slug!==slug).map(b=>({...b,distanceKm:here&&b.lat!=null&&b.lng!=null?km(here,{lat:b.lat,lng:b.lng}):null}));
 return (here?others.sort((a,b)=>(a.distanceKm??1e9)-(b.distanceKm??1e9)):others).slice(0,n);
}
/**
 * A branch as a search result (owner 2026-12-21): the brand page lists its branches with the SAME row as the search
 * results (PlaceResultRow), so the numbers, photos, rating, area and the white «Cómo llegar» pill read exactly as there.
 * Only what the brand read carries is filled; `brand` keeps the «Negocio local» badge off (a branch is part of a chain).
 */
export function branchAsSearchItem(branch:BrandBranch):PlaceSearchItem{
 const section=placeSectionById(branch.vertical);
 return {kind:'place',key:branch.slug,slug:branch.slug,name:branch.name,status:'published',phone:null,
  vertical:{id:branch.vertical as PlaceSearchItem['vertical']['id'],nameEs:section?.nameEs??'',nameEn:section?.nameEn??'',pathEs:section?.section??'',pathEn:section?.pathEn??''},
  address:{adminArea1:branch.province,adminArea2:null,adminArea3:branchArea(branch.area)||null,locality:null},
  location:branch.lat!=null&&branch.lng!=null?{lat:branch.lat,lng:branch.lng,precision:'exact'}:null,
  rating:{average:branch.rating,count:branch.ratingCount},verificationLevel:'unverified',openNow:null,open24h:false,
  attributes:{brand:branch.name},keywords:[],distanceKm:null,
  signals:{textScore:0,localityRank:0,ratingAvg:branch.rating,reviewCount:branch.ratingCount,verificationStatus:null,completeness:0,freshness:0,createdAt:null,updatedAt:null,priceCrcNorm:null},
  ranking_reason:[]};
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
 const primary=branchArea(branch.area)||branch.name;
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
