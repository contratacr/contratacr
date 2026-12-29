import {placeTypeName} from '@/lib/directory/group-tree';
import {VERIFICATION_LABELS,type VerificationLevel} from '@/lib/directory/types';
import type {PlaceSearchItem,PlaceSearchPrice,RankingReason} from '@/lib/directory/search-schemas';
import {crDay,money,sourceLine} from '@/lib/directory/price-compare';
import {reviewsOn} from '@/lib/directory/place-verticals';
import {MapPin} from 'lucide-react';
import type {ReactNode} from 'react';
import {openStatus,openStatusText} from '@/lib/directory/open-status';
import {PlaceCardButtons} from './place-card-buttons';
import {PlaceSaveBookmark} from './place-save-bookmark';
import {BusinessAvatar} from './business-avatar';
import {monogramInitials} from '@/lib/directory/monogram';
import {horaJunta} from '@/lib/clock-time';
import {SEAL_BESIDE_NAME,VerifiedSeal} from '@/components/ui/verified-seal';
import {BIZ,RatingLine,Stars,reviewsLabel} from './biz-ui';
import {snippetCut} from '@/lib/text/snippet-cut';
import {RESULT_MEDIA_SLOT} from '@/components/search/result-media-slot';
import {ResultSquarePhoto} from '@/components/search/result-square-photo';
import {RESULT_CARD,ResultPhotoStrip,resultChip} from '@/components/search/result-card-parts';
import {placePriceLevel} from '@/lib/directory/place-amenities';
import {placePhotoSrc} from '@/lib/directory/place-photos';
import type {CardExtra} from '@/lib/directory/card-extras';
import {StreetViewThumb} from './place-street-view';
import {PlaceLink} from './place-link';
import { formatBusinessName } from "@/lib/display-name";

/**
 * LOCAL PRO ONLY (multivertical F6): result card of a place (restaurant, fuel station, pharmacy, supermarket,
 * agency). Server component. Status is given in text, never by colour alone; one tab stop per card (the name);
 * works at 390 px. REASON_LABELS stay for the assistant and any machine-readable use; they are not shown on cards.
 */
export const REASON_LABELS:Record<RankingReason,{es:string;en:string}>={
 text_exact:{es:'El nombre coincide con su búsqueda',en:'Name matches your search'},
 text_prefix:{es:'El nombre empieza con su búsqueda',en:'Name starts with your search'},
 text_word:{es:'El nombre contiene la palabra buscada',en:'Name contains the word you searched'},
 text_partial:{es:'El nombre contiene parte de su búsqueda',en:'Name contains part of your search'},
 text_keyword:{es:'Coincide con el tipo de negocio, marca o zona',en:'Matches the type of business, brand or area'},
 locality_district:{es:'Está en el distrito elegido',en:'In the chosen district'},
 locality_canton:{es:'Está en el cantón elegido',en:'In the chosen canton'},
 locality_province:{es:'Está en la provincia elegida',en:'In the chosen province'},
 rating_credible:{es:'Tiene calificaciones de varios clientes',en:'Rated by several customers'},
 verified:{es:'Verificado por ContrataCR',en:'Verified by ContrataCR'},
 owner_managed:{es:'Lo administra su dueño',en:'Managed by its owner'},
 team_added:{es:'Agregado por el equipo de ContrataCR',en:'Added by the ContrataCR team'},
 profile_complete:{es:'Ficha completa',en:'Complete listing'},
 fresh_listing:{es:'Publicado recientemente',en:'Recently published'},
 distance:{es:'Ordenado por cercanía',en:'Sorted by distance'},
 price_asc:{es:'Ordenado por precio, de menor a mayor',en:'Sorted by price, low to high'},
 price_desc:{es:'Ordenado por precio, de mayor a menor',en:'Sorted by price, high to low'},
 price_missing:{es:'Sin precio publicado',en:'No published price'},
 newest:{es:'Ordenado por fecha de publicación',en:'Sorted by date published'},
 sort_rating:{es:'Ordenado por calificación',en:'Sorted by rating'},
 id_tiebreak:{es:'Empate resuelto de forma fija',en:'Tie resolved in a fixed order'},
};

export function formatDistance(km:number|null,en:boolean){
 if(km==null)return null;
 const n=new Intl.NumberFormat(en?'en-US':'es-CR',{maximumFractionDigits:km<10?1:0}).format(km);
 return en?`${n} km away`:`a ${n} km`;
}

/** Price line of a card: amount + what it is + source and date (Ley 7472: source and date always visible). */
export function PlacePriceLine({price,en}:{price:PlaceSearchPrice;en:boolean}){
 const t=(es:string,english:string)=>en?english:es;
 if(price.kind==='menu')return <p className="text-[12px] leading-snug text-[#6b7280]" data-place-price="menu" data-price-amount={price.amount}>
  <span className="text-[13px] font-bold text-[#009FD9]">{t('Precio típico','Typical price')} {money(price.amount,price.currency,en)}</span>
  {' · '}{t(`${price.dishes} ${price.dishes===1?'plato':'platos'} del menú, con IVA y servicio`,`${price.dishes} ${price.dishes===1?'dish':'dishes'} on the menu, VAT and service included`)} · {t('actualizado el ','updated on ')}{crDay(price.updatedAt,en)}</p>;
 const o=price.observation;
 return <p className="text-[12px] leading-snug text-[#6b7280]" data-place-price="product" data-price-amount={o.price}>
  <span className="text-[13px] font-bold text-[#009FD9]">{price.item.name}{price.item.presentation?` (${price.item.presentation})`:''}: {money(o.price,o.currency,en)}</span>
  {' · '}{sourceLine(o,en)}</p>;
}

const VERIFIED=new Set(['verified','license_verified']);
// Quick action chip on result cards (Google Maps style): outline, icon + one word, 32px.
export const CHIP='inline-flex h-8 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-full bg-[#eaf7fd] px-3 text-[12.5px] font-bold text-[#0083b0] transition-colors hover:bg-[#d9f0fb] focus-visible:outline focus-visible:outline-2 focus-visible:outline-[#009FD9]';
/** Maps-like status line shared by the card and the place page: «Abierto · cierra a las 21:00», «Cerrado · abre…». */
export function PlaceStatusLine({status,className='',children,...rest}:{status:{label:string;detail:string|null;open:boolean};className?:string;children?:ReactNode}&Record<`data-${string}`,string|undefined>){
 return <p className={`font-semibold leading-snug ${className}`} data-open={status.open?'open':'closed'} {...rest}>
  <span className={status.open?'text-[#047857]':'text-[#b91c1c]'}>{status.label.replace(/ ahora$/,'').replace(/ now$/,'')}</span>
  {status.detail&&<span className="text-[#526277]"> · {horaJunta(status.detail)}</span>}{children}</p>;
}
export const DAYS_ES=['Domingo','Lunes','Martes','Miércoles','Jueves','Viernes','Sábado'] as const;
export const DAYS_EN=['Sunday','Monday','Tuesday','Wednesday','Thursday','Friday','Saturday'] as const;

/**
 * Result card of a place, same anatomy as ProfessionalCard (one visual system, owner decision 2026-11-21): round photo (first approved one) or
 * section tile on the left, 52/64 px, photos 2-4 as a strip under the info, carrying the navy rank badge that mirrors its map pin, name + verified seal with the price
 * level on the right of the name line, tags, rating («5.0 7 reseñas»), location, status chips, and in the right column
 * (below the info on phones) the action pills: «Llamar» takes the place WhatsApp has for professionals, «Cómo llegar»
 * the place of «Contactar por llamada». The whole card opens the place page (stretched low-z link); the name link is the
 * one tab stop. Ranking reasons stay machine-readable in `data-ranking-reasons` (/como-ordenamos and the Terms).
 */
export function PlaceCard({item,locale,headingLevel=3,rank,extra,chain,branch}:{item:PlaceSearchItem;locale:string;headingLevel?:2|3;rank?:number;extra?:CardExtra|null;/** Its «N sucursales» line (chain-line.tsx). */chain?:ReactNode;/** One of several of the same name in this list: its address too. */branch?:boolean}){
 const en=locale==='en',t=(es:string,english:string)=>en?english:es;
 const H=headingLevel===2?'h2':'h3';
 const href=`${en?'/en':''}/negocios/${item.slug}`;
 const area=[branch?item.address.line:null,item.address.adminArea3,item.address.adminArea2,item.address.adminArea1].filter(Boolean).join(', ');
 const distance=formatDistance(item.distanceKm,en);
 const level=item.verificationLevel as VerificationLevel;
 const brand=typeof item.attributes.brand==='string'?item.attributes.brand:typeof item.attributes.chain==='string'?item.attributes.chain:null;
 const verified=VERIFIED.has(level);
 const priceLevel=placePriceLevel(item.attributes);
 // No reviews at all for public offices, malls, schools and terminals (owner 2026-11-26): no rating, no «Reseñar».
 const reviews=reviewsOn(item.vertical.id,item.attributes.kind);
 const rated=reviews&&item.rating.count>0&&item.rating.average!=null;
 // One name: what the place is («Bar»), never the section that mixes it with others (owner 2026-12-26).
 const tags=[placeTypeName(item.vertical.id,item.attributes.kind,en,item.vertical.nameEs,item.name),brand].filter(Boolean) as string[];
 // Maps-like status line (owner 2026-11-26): «Abierto · cierra a las 21:00», «Abierto 24 horas», «Cerrado · abre mañana…».
 const status=extra?.hours?.length?openStatus(extra.hours):null;
 const statusText=status?openStatusText(status,en,en?DAYS_EN:DAYS_ES):item.open24h?{label:t('Abierto 24 horas','Open 24 hours'),detail:null,open:true}
  :item.openNow===true?{label:t('Abierto ahora','Open now'),detail:null,open:true}:item.openNow===false?{label:t('Cerrado','Closed'),detail:null,open:false}:null;
 const photos=(extra?.photos??[]).map(u=>placePhotoSrc(u,320));
 // Beside the name: the logo whenever there is one; the monogram when the place has no photo of its own.
 const showAvatar=!!extra?.logo||(photos.length===0&&!extra?.streetView);
 // Computers (owner 2026-12-12): without photos of its own (the street view is not one), the logo or monogram takes the
 // photo's place at the left of the card at the photo's own size, so every card lines up (owner 2026-12-22).
 const avatarLeft=photos.length===0;
 const snippet=extra?.snippet?snippetCut(extra.snippet,62):null;
 /* Computers (lg+, owner 2026-12-12, Yelp's result card): ONE square photo on the left with «›» through the others,
    and one column on its right — name, stars «(N reseñas)», status and area, a short review snippet with «más» and ONE
    bottom row: section pills left, the actions right at their own size (owner 2026-12-22: lower cards, so more fit on the
    screen; the other photos are behind «›», not in a row of small ones). Phones keep the single column as before: the wrappers are `contents` there and every computer-only node
    is `hidden`. */
 return <article data-search-item={item.key} data-ranking-reasons={item.ranking_reason.join(' ')}
  className={`${RESULT_CARD} relative flex flex-col gap-1 text-[#162543] lg:flex-row lg:items-start lg:gap-4`}>
  {/* Save, top right (out of the name row so it adds no height). */}
  <PlaceSaveBookmark slug={item.slug} name={item.name} locale={locale} className="!absolute right-2 top-2"/>
  {photos.length>0&&<div className="hidden shrink-0 lg:block"><ResultSquarePhoto photos={photos} href={href} alt={item.name} en={en} priority={rank!=null&&rank<=2} className={RESULT_MEDIA_SLOT} fallback={monogramInitials(item.name)}/></div>}
  {avatarLeft&&<div className="hidden shrink-0 lg:block"><BusinessAvatar name={item.name} verticalId={item.vertical.id} logo={extra?.logo} className={`!rounded-xl ${RESULT_MEDIA_SLOT}`}/></div>}
  <div className="contents lg:flex lg:min-w-0 lg:flex-1 lg:flex-col lg:gap-1">
  {/* Logo, or the monogram of a place without photos (owner 2026-12-10), beside the name, same size on every card. */}
  <div className={showAvatar?'flex min-w-0 items-start gap-3':'contents'}>
   {showAvatar&&<BusinessAvatar name={item.name} verticalId={item.vertical.id} logo={extra?.logo} className={"mt-0.5 h-11 w-11 lg:hidden"}/>}
   <div className={showAvatar?'min-w-0 flex-1 space-y-1':'contents'}>
  <H className="min-w-0 pr-9 text-[15px] font-bold leading-[1.2] text-[#111827] lg:text-[18px]">
   {/* No space or break between the name and its check (owner 2026-12-11). */}
   <PlaceLink className="relative z-10 break-words transition-colors hover:text-[#009FD9] focus-visible:underline" href={href}>{rank!=null?`${rank}. `:''}{verified?formatBusinessName(item.name).trim().replace(/\S+$/,''):formatBusinessName(item.name)}{verified&&<span className="whitespace-nowrap">{formatBusinessName(item.name).trim().match(/\S+$/)?.[0]}<VerifiedSeal className={`ml-[0.3em] ${SEAL_BESIDE_NAME} relative -top-[0.07em] inline-block align-middle`} label={VERIFICATION_LABELS[level][en?'en':'es']}/></span>}</PlaceLink>
   {priceLevel&&<span className="ml-1.5 text-[13px] font-bold text-[#009FD9]" aria-label={t(`Nivel de precio ${priceLevel.length} de 4`,`Price level ${priceLevel.length} of 4`)}>{priceLevel}</span>}
  </H>
  <p className="break-words text-[12.5px] font-semibold leading-snug text-[#6b7280] lg:hidden" data-place-tags>{tags.map((x,i)=>i===0&&typeof item.attributes.kind==='string'?<span key={x} data-place-kind={String(item.attributes.kind)}>{i?' · ':''}{x}</span>:<span key={x}>{i?' · ':''}{x}</span>)}</p>
   </div>
  </div>
  {/* Photos the owner or the reviewers added go right under the name (owner 2026-11-26). */}
  {photos.length>0&&<ResultPhotoStrip className="mt-1 lg:hidden" photos={photos} href={href}/>}
  {/* No photo of its own: the Mapillary «Vista de la calle», labelled and credited (never as the business's photo). */}
  {photos.length===0&&extra?.streetView&&<StreetViewThumb view={extra.streetView} en={en} className="mt-1 w-full max-w-[360px] lg:hidden"/>}
  {rated&&<div data-place-rating><div className="lg:hidden"><RatingLine average={Number(item.rating.average)} count={item.rating.count} en={en} compact/></div>
   <p className="hidden items-center gap-1.5 text-[13px] lg:flex" aria-label={t(`${Number(item.rating.average).toFixed(1)} de 5, ${reviewsLabel(item.rating.count,en)}`,`${Number(item.rating.average).toFixed(1)} out of 5, ${reviewsLabel(item.rating.count,en)}`)}>
    <Stars value={Number(item.rating.average)} size="sm"/><span className="font-bold text-[#162543]" aria-hidden="true">{Number(item.rating.average).toFixed(1)}</span>
    <span className="text-[#5f6f86]" aria-hidden="true">({reviewsLabel(item.rating.count,en)})</span></p></div>}
  {statusText&&<PlaceStatusLine status={statusText} className="text-[12.5px]"/>}
  {(area||distance)&&<p className="flex min-w-0 items-center gap-1 text-[12.5px] font-medium text-[#68778d]"><MapPin className="h-3.5 w-3.5 shrink-0" aria-hidden="true"/>
   <span className="min-w-0 break-words">{area}{area&&distance?' · ':''}{distance}</span></p>}
  {/* No permit chip on result cards (owner 2026-11-27): the pharmacy licence and health permit live only on the place page, in Información. */}
  {(item.attributes.publicService===true||level==='claimed')&&<ul className="mt-0.5 flex flex-wrap items-center gap-1.5" aria-label={t('Datos del lugar','Place details')}>
   {item.attributes.publicService===true&&<li className={`${resultChip('neutral')}`} data-public-service>{t('Servicio público','Public service')}</li>}
   {level==='claimed'&&<li className={`${resultChip('brand')}`} data-place-claimed>{VERIFICATION_LABELS.claimed[en?'en':'es']}</li>}
  </ul>}
  {item.price&&<PlacePriceLine price={item.price} en={en}/>}
  {snippet&&<p className="hidden break-words text-[13px] leading-snug text-[#374151] lg:block" data-place-snippet>&quot;{snippet.text}&quot;
   {snippet.cut&&<>{' '}<a href={`${href}#resenas`} className="relative z-10 font-semibold text-[#007fae] hover:underline">{t('más','more')}</a></>}</p>}
  {/* Same buttons row as the professional cards in production (owner 2026-12-09): the way to contact (WhatsApp in its
      green, else Llamar in ContrataCR blue) and Reservar or Cómo llegar in white, side by side. Computers: the section
      pills on the left and the buttons on the right at their own width. `flex-auto`, not `flex-1`: the pills keep their
      own width as basis, so buttons that do not fit go to the next line instead of covering them (2026-12-22). */}
  <div className="contents lg:mt-1 lg:flex lg:flex-wrap lg:items-center lg:gap-2">
   {tags.length>0&&<ul className="hidden min-w-0 flex-auto flex-wrap items-center gap-1.5 lg:flex" aria-label={t('Servicios','Services')}>
    {tags.map((x,i)=><li key={`${i}-${x}`} className={BIZ.chip} {...(i===0&&typeof item.attributes.kind==='string'?{'data-place-kind':String(item.attributes.kind)}:{})}>{x}</li>)}</ul>}
   <PlaceCardButtons item={item} extra={extra} locale={locale} withReserve className="mt-2 lg:ml-auto lg:mt-0 lg:flex lg:justify-end lg:[&>*]:min-h-9 lg:[&>*]:w-auto lg:[&>*]:px-4"/>
  </div>
  {chain}
  </div>
  {/* Whole card → the place page (stretched low-z overlay); the name link is the focusable one. */}
  <PlaceLink href={href} className="absolute inset-0 z-0" tabIndex={-1} ariaHidden/>
 </article>;
}
