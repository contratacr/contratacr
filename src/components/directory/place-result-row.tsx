import {placeTypeName} from '@/lib/directory/group-tree';
import {MapPin} from 'lucide-react';
import type {ReactNode} from 'react';
import type {PlaceSearchItem} from '@/lib/directory/search-schemas';
import type {CardExtra} from '@/lib/directory/card-extras';
import {reviewsOn} from '@/lib/directory/place-verticals';
import {placeAmenities,placeCuisines,placePriceLevel} from '@/lib/directory/place-amenities';
import {cuisineLabels} from '@/lib/directory/section-filters';
import {placePhotoSrc} from '@/lib/directory/place-photos';
import {openStatus,openStatusText} from '@/lib/directory/open-status';
import {BusinessAvatar} from './business-avatar';
import {RatingLine} from './biz-ui';
import {DAYS_EN,DAYS_ES,PlaceStatusLine,formatDistance} from './place-card';
import {PlaceCardButtons} from './place-card-buttons';
import {InfoBadge,ReadMoreText} from './result-row-parts';
import {RowPhotos} from './row-photos';
import {PlaceLink} from './place-link';

/**
 * Result row of a place in the phone results sheet. Same anatomy and rhythm as production's professional card (owner
 * 2026-12-09), so places and providers read as one list: px-4 py-3, "1. Name" at 15 px bold (section icon beside it when
 * the place has no photo), tags line, the swipeable photo strip, rating («4.8 12 reseñas», amber star), open status,
 * pin + area, local-business badge, review snippet with "Leer más", and the buttons row (WhatsApp or Llamar + Cómo
 * llegar, side by side, place-card-buttons.tsx). Server component. Only data the search returns is shown.
 */
export function abbreviateCount(n:number,en:boolean){
 if(n<1000)return String(n);
 const v=Math.round(n/100)/10;
 const s=new Intl.NumberFormat(en?'en-US':'es-CR',{maximumFractionDigits:1}).format(v);
 return en?`${s}K`:`${s} mil`;
}
const FOOD=new Set(['restaurant','cafe_bar']);

export function PlaceResultRow({item,extra,rank,locale,chain,branch}:{item:PlaceSearchItem;extra:CardExtra|null;rank:number;locale:string;/** Its «N sucursales» line (chain-line.tsx). */chain?:ReactNode;/** One of several of the same name in this list: its address too. */branch?:boolean}){
 const en=locale==='en',t=(es:string,english:string)=>en?english:es;
 const href=`${en?'/en':''}/negocios/${item.slug}`;
 const photos=extra?.photos??[];
 const rated=reviewsOn(item.vertical.id,item.attributes.kind)&&item.rating.count>0&&item.rating.average!=null;
 const price=placePriceLevel(item.attributes);
 const area=[branch?item.address.line:null,item.address.adminArea3??item.address.adminArea2??item.address.adminArea1].filter(Boolean).join(', ')||null;
 const distance=formatDistance(item.distanceKm,en);
 const food=FOOD.has(item.vertical.id);
 const independent=!item.attributes.brand&&!item.attributes.chain&&(item.verificationLevel==='claimed'||item.verificationLevel==='verified'||item.verificationLevel==='license_verified');
 const type=placeTypeName(item.vertical.id,item.attributes.kind,en,item.vertical.nameEs,item.name);
 const tags=[...(food?cuisineLabels(placeCuisines(item.attributes),en).slice(0,2):[]),type].filter((x,i,a):x is string=>!!x&&a.indexOf(x)===i).slice(0,3);
 const amenities=placeAmenities(item.attributes,{verticalId:item.vertical.id}).filter(a=>a.key==='takeaway'||a.key==='delivery').map(a=>en?a.en:a.es);
 const status=extra?.hours?.length?openStatus(extra.hours):null;
 const statusText=status?openStatusText(status,en,en?DAYS_EN:DAYS_ES):item.open24h?{label:t('Abierto 24 horas','Open 24 hours'),detail:null,open:true}
  :item.openNow===true?{label:t('Abierto','Open'),detail:null,open:true}:item.openNow===false?{label:t('Cerrado','Closed'),detail:null,open:false}:null;
 const showAvatar=!!extra?.logo||photos.length===0;
 return <article data-search-item={item.key} data-place-row className="relative flex min-w-0 flex-col gap-1 bg-white px-4 py-3 text-[#162543]">
  <div className="flex min-w-0 items-start gap-2.5">
   {showAvatar&&<BusinessAvatar name={item.name} verticalId={item.vertical.id} logo={extra?.logo} className="mt-0.5 h-11 w-11"/>}
   <div className="min-w-0 flex-1 space-y-1">
    <h3 className="min-w-0 text-[15px] font-bold leading-[1.2] text-[#111827]">
     <PlaceLink href={href} rowName className="break-words after:absolute after:inset-0 after:z-0 after:content-[''] hover:text-[#009FD9]">{rank}. {item.name}</PlaceLink>
     {price&&<span className="ml-1.5 text-[13px] font-bold text-[#009FD9]" aria-label={t(`Nivel de precio ${price.length} de 4`,`Price level ${price.length} of 4`)}>{price}</span>}
    </h3>
    {tags.length>0&&<p className="break-words text-[12.5px] font-semibold leading-snug text-[#6b7280]" data-row-chips>{tags.join(' · ')}</p>}
   </div>
  </div>
  {photos.length>0&&<RowPhotos photos={photos.map(p=>placePhotoSrc(p,320))} href={href} eagerFirst={rank<=2} label={t('Fotos','Photos')} allLabel={t('Ver todas','See all')} fallback={showAvatar?undefined:<BusinessAvatar name={item.name} verticalId={item.vertical.id} logo={extra?.logo} className="h-11 w-11"/>}/>}
  {rated&&<div data-row-rating><RatingLine average={Number(item.rating.average)} count={item.rating.count} en={en} compact/></div>}
  <div data-row-meta className="space-y-1">
   {statusText&&<PlaceStatusLine status={statusText} className="text-[12.5px]"/>}
   {(area||distance)&&<p data-row-area className="flex min-w-0 items-center gap-1 text-[12.5px] font-medium text-[#68778d]"><MapPin className="h-3.5 w-3.5 shrink-0" aria-hidden="true"/>
    <span className="min-w-0 break-words">{area}{area&&distance?' · ':''}{distance}</span></p>}
   {!statusText&&!area&&!distance&&<p className="text-[12.5px] font-medium text-[#68778d]">{type}</p>}
  </div>
  {(independent||amenities.length>0)&&<div className="mt-0.5 flex flex-wrap items-start gap-1.5">
   {independent&&<InfoBadge label={t('Negocio local','Locally owned')} tip={t('Negocio reclamado por su dueño en ContrataCR, sin marca o cadena registrada.','Business claimed by its owner on ContrataCR, with no brand or chain on record.')}/>}
   {amenities.map(a=><span key={a} className="inline-flex min-h-6 items-center rounded-full bg-[#f4f7fa] px-2.5 text-[12px] font-semibold text-[#334155]">{a}</span>)}
  </div>}
  {extra?.snippet&&<div className="mt-0.5"><ReadMoreText text={extra.snippet} more={t('Leer más','Read more')} less={t('Leer menos','Read less')}/></div>}
  {/* No contact and no location on record: the place page is the way on (never a dead button). */}
  <PlaceCardButtons item={item} extra={extra} locale={locale} className="mt-2"
   fallback={<a href={href} data-place-action="contact" className="relative z-10 mt-2 inline-flex min-h-11 w-full items-center justify-center rounded-full border border-[#d7e1ea] bg-white px-2 text-center text-[13px] font-bold leading-tight text-[#162543]">{t('Ver el negocio','See the business')}</a>}/>
  {chain}
 </article>;
}
