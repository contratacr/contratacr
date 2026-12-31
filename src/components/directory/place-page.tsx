import { verticalName } from "@/lib/directory/section-name";
import {placeCategoryView,placeTypeName} from '@/lib/directory/group-tree';
import {logoUrl} from '@/lib/files/logos';
import {createElement,type ReactNode} from 'react';
import {mapsSearchUrl} from '@/lib/directory/place-menu-link';
import {cn} from '@/lib/utils';
import './movimiento-negocio.css';
import {RecordRecentVisit} from '@/components/mobile/record-recent-visit';
import {AccionesAlPie} from '@/components/ui/acciones-al-pie';
import {ExternalLink,Accessibility,ArrowLeftRight,Banknote,Bath,CalendarCheck,CalendarClock,Car,Check,ChevronRight,CircleParking,Clock,Coffee,CreditCard,Droplets,FileText,Fuel,Globe,Phone,Landmark,Leaf,PawPrint,PenLine,Percent,Pill,ShieldCheck,ShoppingBag,Siren,Smartphone,Store,Truck,Waves,Wifi,Wind,Wrench,Zap,type LucideIcon} from 'lucide-react';
import {VERIFICATION_LABELS,WEEKDAYS,type PublicPlace} from '@/lib/directory/types';
import {PlaceReportForm} from './place-report-form';
import {hasOvertureData,OVERTURE_CREDIT} from '@/lib/directory/source-credit';
import {DIRECTORY_LISTINGS_ENABLED,placeSectionPath} from '@/lib/directory/feature-flags';
import {kindLabel,placeSectionById,reviewsOn} from '@/lib/directory/place-verticals';
import type {OrderLink,PlaceBrand} from '@/lib/directory/place-features';
import {PlaceMapDialog} from './place-map-dialog';
import {PlacePhotoGallery} from './place-photo-gallery';
import {PlaceMenuFallback,PlaceMenuPhotos,PlacePhotosTab} from './place-photos-tab';
import {menuSectionOf,placeMenuLink} from '@/lib/directory/place-menu-link';
import {ATTR_QUESTION_KEYS,attrIcon,attrValueText,nextAttrQuestion,type AttrState} from '@/lib/directory/place-questions';
import {PlaceAttributeQuestion} from './place-attribute-question';
import {menuPhotosFor,type PhotoCategory} from '@/lib/directory/place-photos';
import {PlaceSectionAvatar} from './place-section-avatar';
import {placePhotoSrc} from '@/lib/directory/place-photos';
import {checkPlacePhone} from '@/lib/directory/phone';
import {openStatus,openStatusText} from '@/lib/directory/open-status';
import {clockTime,horaJunta} from '@/lib/clock-time';
import {monogramInitials} from '@/lib/directory/monogram';
import {placeAmenities,placeCuisines,placePriceLevel} from '@/lib/directory/place-amenities';
import {cuisineLabels} from '@/lib/directory/section-filters';
import {BIZ,ratingNumber,reviewsLabel,ring} from './biz-ui';
import {ProfileIdentityName,profileIdentityAvatarClass} from '@/components/professionals/profile-identity-name';
import {CARD_HIDDEN_WITH_COVER,CoverHero,DesktopCover} from '@/components/profile-page/cover-hero';
import {SpyTabs,type SpyTab} from '@/components/profile-page/spy-tabs';
import {HighlightsGrid,type Highlight} from '@/components/profile-page/highlights-grid';
import {VerifiedSeal} from '@/components/ui/verified-seal';
import {ShareButton} from './share-button';
import {PlaceFichaMenu} from './place-ficha-menu';
import {mapLinks,placeSideActions,resolvePlaceAction,type PlaceAction,type PlaceActionInput} from '@/lib/directory/place-actions';
import {ActionButton,actionIcon} from './place-action-buttons';
import {Carril} from '@/components/ui/carril';
import {ImagePreviewDialog} from '@/components/ui/image-preview-dialog';
import {WhatsAppLogo} from '@/components/ui/whatsapp-logo';
import {placeSocialLinks,socialOfUrl} from '@/lib/directory/place-social';
import {joinPlaceParts} from '@/lib/directory/place-address';
import {SOCIAL_ICONS} from './place-social-links';
import {SIDE_ROW,SideCard,SideCards,SideList,SideRowBody,SideSuggest,SIDE_TITLE} from '@/components/profile-page/side-cards';
import {DirectionsIcon} from '@/components/icons/directions-icon';
import {ContactRows,InfoRowBody,INFO_ROW,MapAppButtons,PROFILE_BLOCKS,PROFILE_H2,PROFILE_HEADER_FLAT,PROFILE_NAME_PHONE,PROFILE_SECTIONS,PROFILE_SIMILAR_BAND,PROFILE_TEXT,ProfileMetaLine,ProfileQuickActions,ProfileRatingLine,ProfileRatingValue,ProfileStatusLine,QUICK_ACTION,profileHeaderSpacing,shortUrl} from '@/components/profile-page/profile-layout';
import {readableText} from '@/lib/readable-text';


/**
 * Canonical page of a place, /negocios/<slug> (owner 2026-11-26: «que se vea como el perfil del profesional de
 * producción y solo agregue lo que un negocio necesita»). It reuses the CLASSIC professional profile
 * (profile-client.tsx with the directory off, i.e. production) piece by piece:
 * - identity card: same container, round avatar (first approved photo, else the section's improved icon, PlaceSectionAvatar; never a stock photo),
 *   ProfileIdentityName with the verified seal, «★ 4.6 125 reseñas · ₡₡», «Restaurante · Escazú» and, new for a
 *   business, today's open status. On phones the card ends with the two contact buttons of the profile (WhatsApp first
 *   when the place has one, else Llamar, then Cómo llegar) and a row of the business extras (Reservar, Reseñar, Pedir,
 *   Sitio web; Guardar, Compartir and Agregar fotos sit in the bar's «…» on phones, inline from lg);
 *   Since 2026-12-10 the phone layout is the one of components/profile-page/profile-layout.tsx, shared with the
 *   professional profile (header, quick actions, «Información» → Ubicación → Horario → Contacto);
 * - the same tab card (Menú/Precios only when the place has them, Reseñas, Fotos with the gallery, Información and Ubicación with
 *   hours, map + Google Maps/Waze, phone, website, amenities, reservations, events, branches and the claim box);
 * - from lg the same right contact column (sticky card with the place's actions, address and claim).
 * Data rules unchanged: only a valid Costa Rican number becomes «Llamar»; pharmacies/health keep the permit line;
 * hours from OSM keep «Horario según OpenStreetMap.»; nothing is shown that the data does not contain. The footer keeps
 * the data credit (© OpenStreetMap, ODbL) and «Reportar un problema o pedir el retiro» (Ley 10.946 notice channel).
 */
const AMENITY_ICONS:Record<string,LucideIcon>={Accessibility,ArrowLeftRight,Banknote,Bath,CalendarCheck,CalendarClock,Car,Clock,Coffee,CreditCard,Droplets,FileText,Fuel,Landmark,Leaf,CircleParking,PawPrint,Percent,Pill,ShoppingBag,Siren,Smartphone,Store,Truck,Waves,Wifi,Wind,Wrench,Zap};
const iconOf=(name:string)=>AMENITY_ICONS[name]??Check;
/** Extras row of the identity card (Reservar, Reseñar, Pedir, Sitio web, Guardar…): slides sideways on phones, wraps from lg. */
const CHIP_ROW='scrollbar-none -mx-4 flex gap-2 overflow-x-auto overscroll-x-contain px-4 py-0.5 [touch-action:pan-x_pan-y] sm:-mx-6 sm:px-6 lg:mx-0 lg:flex-wrap lg:overflow-visible lg:px-0';
/** The professional profile's secondary white pill (professional-schedule.tsx secondaryContactBase), one step smaller. */
/** Secondary chips under the phone cover (Sitio web, Pedir, Compartir, Guardar), 2026-12-09. */
export const PLACE_PHONE_CHIP='inline-flex h-10 shrink-0 items-center justify-center gap-1.5 whitespace-nowrap rounded-full bg-[#f1f4f8] px-4 text-[14px] font-bold text-[#162543] transition-colors hover:bg-[#e6ecf2] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#009FD9]';
export const PAGE_CHIP='inline-flex h-10 shrink-0 items-center justify-center gap-1.5 whitespace-nowrap rounded-full border border-[#d7e1ea] bg-white px-4 text-[13px] font-bold text-[#162543] transition-colors hover:border-[#b9c8d6] hover:bg-[#f6f9fb] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#009FD9]';
/** Contact buttons of the card on phones: the professional profile's bar buttons (48 px, 16 px semibold). */
// Bottom bar buttons: the same as the professional profile's bar (professional-schedule.tsx: green WhatsApp, white
// bordered second button, 48 px, text-base semibold, two equal halves).
const BAR_BTN='inline-flex h-12 min-w-0 flex-1 items-center justify-center gap-1.5 whitespace-nowrap rounded-full px-3 text-base font-semibold transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#009FD9]';
const BAR_WA=`${BAR_BTN} ccr-boton-whatsapp text-white`;
const BAR_PRIMARY=`${BAR_BTN} bg-[#009FD9] text-white hover:bg-[#0089bb]`;
const BAR_SECONDARY=`${BAR_BTN} border border-[#d7e1ea] bg-white text-[#162543] hover:border-[#b9c8d6] hover:bg-[#f6f9fb]`;
const H2=BIZ.h2;


export type PlacePageSlots={
 /** «Vista de la calle» (Mapillary) when the place has no photo. */streetView?:ReactNode;
 /** Owner shortcut, first in the «Información» tab. */top?:ReactNode;
 /** Reservations form, after location, hours and amenities (the «Reservar» chip jumps to it). */reservation?:ReactNode;
 /** Menu link, prices, price report, dealer/agency listings («Menú» / «Precios» tab). */offer?:ReactNode;
 events?:ReactNode;questions?:ReactNode;reviews?:ReactNode;
 /** Owner text «Sobre el negocio» (581), after the summary in «Información». */ownerAbout?:ReactNode;
 /** «Escribir al negocio» (messages and quote requests, 581), after the contact rows. Claimed places only. */message?:ReactNode;
 /** Active offers (603), after «Sobre el negocio»; «Estoy aquí» check-in (603), after the message box. */offers?:ReactNode;checkin?:ReactNode;
 /** «Otras sucursales» of the same brand. */branches?:ReactNode;
 /** «Lugares similares cerca» (same section, nearest first), after the tabs. */similar?:ReactNode;
};
/** Label of the offer tab per section (menu for food, prices for fuel, products and prices for shops, listings for dealers). */
function offerTabLabel(vertical:string,en:boolean):string{
 if(vertical==='restaurant'||vertical==='cafe_bar')return en?'Menu':'Menú';
 if(vertical==='fuel')return en?'Prices':'Precios';
 if(vertical==='pharmacy'||vertical==='grocery'||vertical==='convenience'||vertical==='hardware')return en?'Products and prices':'Productos y precios';
 if(vertical==='vehicle_dealer'||vertical==='real_estate')return en?'Listings':'Anuncios';
 return en?'Prices':'Precios';
}
export function PlacePage({place,locale,hoursSource,orderLink,brand,saveSlot,photoSlot,priceNote,slots={},hasMenu=false,reservation=false,viewer,claimable=false,photoMeta,menuManageHref=null,attrState=null}:{/** «Guardar» chip under the phone cover (2026-12-09: with Sitio web and Compartir, the only secondary tools on phones). */coverSaveSlot?:ReactNode;/** 548: community-confirmed attributes and the keys this viewer already answered. */attrState?:AttrState|null;/** «Suba su menú» for the business (owner/managers) in the «Ver menú» fallback. */menuManageHref?:string|null;/** 547: per photo URL, who added it and what it shows (server-built; no ids). */photoMeta?:Record<string,{by:string|null;owner:boolean;category:PhotoCategory|null}>;/** Unclaimed: «Reclamar este negocio» row at the end of «Información». */claimable?:boolean;viewer?:{signedIn:boolean;loginHref:string|null;isManager:boolean};hasMenu?:boolean;reservation?:boolean;photoSlot?:ReactNode;place:PublicPlace;locale:string;hoursSource?:string|null;orderLink?:OrderLink|null;brand?:PlaceBrand|null;saveSlot?:ReactNode;priceNote?:string|null;slots?:PlacePageSlots}){
 const en=locale==='en',t=(es:string,english:string)=>en?english:es,prefix=en?'/en':'';
 const area=joinPlaceParts([place.address.adminArea3,place.address.adminArea2,place.address.adminArea1]);
 const days=en?WEEKDAYS.en:WEEKDAYS.es,vertical=verticalName(place.vertical.id,en,place.vertical.nameEs);/* one name per section (group-tree.ts SECTION_LABELS); the database labels can lag behind */
 // Section pages use the Spanish segment in both languages (/restaurantes, /en/restaurantes), like the rest of the site.
 // Dealers and agencies share the path of the classified listings, which are OFF (feature-flags.ts): no link then.
 const sectionHref=!DIRECTORY_LISTINGS_ENABLED&&(place.vertical.pathEs==='vehiculos'||place.vertical.pathEs==='inmuebles')?null:(en?'/en/':'/')+placeSectionPath(place);
 const verification=VERIFICATION_LABELS[place.verificationLevel][en?'en':'es'];
 const section=placeSectionById(place.vertical.id),kind=kindLabel(place.vertical.id,place.attributes.kind,en)&&placeTypeName(place.vertical.id,place.attributes.kind,en,'',place.name);
 // The path goes to its own category («Panaderías»), not to the page that mixes it with others (owner 2026-12-26).
 const category=placeCategoryView(place.vertical.id,place.attributes.kind,place.name)
 const trusted=place.verificationLevel==='verified'||place.verificationLevel==='license_verified'||place.verificationLevel==='claimed';
 const directions=place.location?mapLinks(place.location.lat,place.location.lng):null;
 const today=new Date(new Date().toLocaleString('en-US',{timeZone:'America/Costa_Rica'})).getDay();
 const phone=checkPlacePhone(place.phone);
 const status=place.status==='published'?openStatus(place.hours):null,statusText=status?openStatusText(status,en,days):null;
 // 548: «Según clientes» rows (community-confirmed «yes», never over the place's own value) after the place's own amenities.
 const amenities=[...placeAmenities(place.attributes,{open24:status?.state==='open24',verticalId:place.vertical.id}).map(a=>({...a,community:false})),
  ...Object.entries(attrState?.confirmed??{}).filter(([,v])=>v).map(([k])=>({key:'community:'+k,icon:attrIcon(k),es:attrValueText(k,true,false),en:attrValueText(k,true,true),community:true}))];
 // Questions still open for this viewer, in section order (one card shows them one at a time).
 const attrQueue=(()=>{const out:string[]=[];for(let n=0;n<(ATTR_QUESTION_KEYS[place.vertical.id]?.length??0);n++){const k=nextAttrQuestion(place.vertical.id,place.attributes,attrState,out);if(!k)break;out.push(k);}return out;})();
 const cuisines=cuisineLabels(placeCuisines(place.attributes),en),priceLevel=placePriceLevel(place.attributes);
 // 547: menu photos go last, so the hero, the avatar and the cards show the place itself whenever another photo exists.
 const photos=place.media.filter(m=>m.kind==='photo').map(m=>({url:m.url,caption:(en?m.altEn:m.altEs)??null,...photoMeta?.[m.url]}))
  .map((p,i)=>({p,i})).sort((a,b)=>Number(a.p.category==='menu')-Number(b.p.category==='menu')||a.i-b.i).map(x=>x.p);
 // Bakeries, ice-cream shops, coffee shops and delis (food_shop) take menu photos like a café.
 const photoVertical=menuSectionOf(place.vertical.id,place.attributes.kind)??place.vertical.id;
 const menuPhotos=menuPhotosFor(photoVertical)?photos.filter(p=>p.category==='menu'):[];
 const brandAbout=brand?(en?brand.descriptionEn:brand.descriptionEs):null;
 // «Calle 34, Santo Tomás, Santo Domingo, Heredia»: the street line and the areas, each once (the card's grey address line).
 const fullAddress=joinPlaceParts([place.address.line,place.address.locality,place.address.adminArea3,place.address.adminArea2,place.address.adminArea1])||null;
 // The owner's «Pedir» link wins; otherwise the WhatsApp number the team recorded (attributes.whatsapp, 2026-11-26).
 const teamWa=typeof place.attributes?.whatsapp==='string'&&place.attributes.whatsapp?{channel:'whatsapp' as const,value:place.attributes.whatsapp}:null;
 const order=(orderLink??teamWa)&&place.status==='published'?(orderLink??teamWa):null;
 const published=place.status==='published';
 // Social links (owner 2026-11-27): attributes.social plus the «website» when it is really a social page (many OSM places
 // list their Facebook page there). That link then shows as its icon, not as «Sitio web».
 const social=placeSocialLinks(place.attributes,place.website),website=socialOfUrl(place.website)?null:place.website;
 // Owner 2026-11-26: no reviews for public offices, malls, schools and terminals (no rating, no «Reseñar», no Reseñas tab).
 const reviews=reviewsOn(place.vertical.id,place.attributes.kind);
 const actionInput:PlaceActionInput={slug:place.slug,name:place.name,verticalId:place.vertical.id,locale,phone:place.phone,website,location:place.location,
  hasHours:place.hours.length>0,hasMenu,hasPrices:!!slots.offer&&place.vertical.id==='fuel',reservation,order,reviewable:published&&reviews};
 const sideActions=placeSideActions(actionInput);
 // Identity card actions (owner 2026-11-26, «igual que el profesional»): two contact buttons on phones — WhatsApp first
 // when the place has one (its number, else the WhatsApp «Pedir» the team recorded), then Llamar, then Cómo llegar — and
 // a row with what a business adds: Reservar, Reseñar, Pedir (web/phone), Sitio web and the page tools. Only what exists.
 const pick=(id:Parameters<typeof resolvePlaceAction>[0])=>published?resolvePlaceAction(id,actionInput):null;
 const reserve=reservation?pick('reserve'):null;
 const waOrder=order?.channel==='whatsapp'?pick('order'):null;
 const wa=pick('whatsapp')??waOrder;
 const call=pick('call');
 const go=pick('directions');
 const orderAction=order&&order.channel!=='whatsapp'?pick('order'):null;
 // Short description from typed data only (never invented): «<kind> en <zona>. Cocina: …».
 const summary=[kind&&area?t(`${kind} en ${place.address.adminArea2??area}.`,`${kind} in ${place.address.adminArea2??area}.`):null,cuisines.length?t(`Cocina: ${cuisines.slice(0,3).join(', ')}.`,`Cuisine: ${cuisines.slice(0,3).join(', ')}.`):null].filter(Boolean).join(' ')||(brandAbout??'');

 const rated=reviews&&place.rating.count>0&&place.rating.average!=null;
 const priceAria=priceLevel?t(`Nivel de precio ${priceLevel.length} de 4`,`Price level ${priceLevel.length} of 4`):undefined;
 const ratingAria=rated?t(`${ratingNumber(place.rating.average!)} de 5, ${reviewsLabel(place.rating.count,en)}`,`${ratingNumber(place.rating.average!)} out of 5, ${reviewsLabel(place.rating.count,en)}`):'';

 // ── Hours card: Maps-like status on top, the week below with today highlighted ──
 const hoursTable=place.hours.length>0&&<section aria-labelledby="place-hours">
  <div className="mb-2">
   <div className="min-w-0">
    <h3 id="place-hours" className="text-xl font-extrabold tracking-tight text-[#162543] lg:text-[22px]">{t('Horario','Opening hours')}</h3>
    {statusText&&<p className="mt-1 text-sm font-semibold leading-snug"><span className={statusText.open?'text-[#047857]':'text-[#b91c1c]'}>{statusText.label}</span>{statusText.detail&&<span className="text-[#526277]"> · {horaJunta(statusText.detail)}</span>}</p>}
   </div>
  </div>
  <dl className="grid grid-cols-[max-content_1fr] py-2 text-[14.5px] lg:max-w-2xl lg:text-[15px]">
   {days.map((day,i)=>{const slots=place.hours.filter(h=>h.weekday===i),now=i===today;return <div key={day} className="contents" data-place-today={now||undefined}>
    <dt className={`flex min-h-[52px] items-center py-3.5 pr-6 ${i>0?'border-t border-[#eef2f6]':''} ${now?'font-extrabold text-[#162543]':'font-medium text-[#475569]'}`}>{day}{now&&<span className="ml-2 inline-flex rounded-full bg-[#009FD9] px-2 py-0.5 align-[1px] text-[10.5px] font-extrabold uppercase tracking-wide text-white">{t('hoy','today')}</span>}</dt>
    <dd className={`flex min-h-[52px] items-center justify-end py-3.5 text-right tabular-nums ${i>0?'border-t border-[#eef2f6]':''} ${now?'font-bold text-[#162543]':'text-[#334155]'}`}>{slots.length?slots.map(h=>h.opens==='00:00'&&(h.closes==='24:00'||h.closes==='23:59')?t('24 horas','24 hours'):`${clockTime(h.opens)} – ${clockTime(h.closes)}`).join(', '):<span className="text-slate-500">{t('Cerrado','Closed')}</span>}</dd></div>;})}
  </dl>
  {hoursSource==='osm'&&<p data-place-hours-source="osm" className="border-t border-[#eef2f6] py-2.5 text-xs text-slate-600">{t('Horario según OpenStreetMap.','Hours from OpenStreetMap.')}</p>}
 </section>;

 // Under the map: Google Maps and Waze as two equal buttons (owner 2026-11-27: «quita Apple Maps… que Google Maps y Waze
 // salgan del mismo tamaño»).
 const dirLinks=directions&&<MapAppButtons google={directions.google} waze={directions.waze} en={en}/>;


 /** «+506 8888 8888» from the wa.me link, only for a Costa Rican number. */
 const waNumber=(href:string)=>{const m=/(?:wa\.me\/|phone=)\+?506(\d{4})(\d{4})/.exec(href);return m?`+506 ${m[1]} ${m[2]}`:undefined;};

 // Right column from lg only (the professional profile's contact column: same card, sticky): the place's actions and
 // address. The claim box and «Sugerir un cambio» live at the end of «Información» (owner 2026-11-27).
 // Owner 2026-12-14, Yelp pattern: TWO stacked cards (components/profile-page/side-cards.tsx, shared with the
 // professional profile). 1) «Planifique su visita»: status line, price note and the ONE primary action the place offers
 // (Reservar, Pedir, Cotizar, Ver el menú…; call, WhatsApp, directions and website are rows of card 2). 2) the rows:
 // website, phone written out, WhatsApp, social networks, Cómo llegar with the address, and «Sugerir un cambio».
 const primarySide=sideActions.find(x=>!['call','whatsapp','directions','website'].includes(x.id))??null;
 const hasSideInfo=!!(website||call||wa||social.length||go);
 const sideCard=<SideCards data-place-side-card>
  {(primarySide||statusText||priceNote)&&<SideCard data-place-side-visit>
   <p className={SIDE_TITLE}>{t('Planifique su visita','Plan your visit')}</p>
   {statusText&&<ProfileStatusLine className="mt-1.5" open={statusText.open} label={statusText.label} detail={statusText.detail} hoursHref={hoursTable?'#horario':undefined} hoursLabel={t('Ver horario','See hours')} data-place-side-status/>}
   {priceNote&&<p data-place-price-note className="mt-1.5 text-xl font-bold leading-tight text-[#009FD9]">{priceNote}</p>}
   {primarySide&&<div className="mt-4" data-place-side-actions={primarySide.id}>
    <ActionButton action={primarySide} slug={place.slug} locale={locale} className={cn(BIZ.primary,'h-12 w-full text-[15px] font-bold')}>
     {actionIcon(primarySide.id,'h-5 w-5')}{primarySide.label}
     {primarySide.id==='order'&&order&&<span className="text-sm font-normal">{order.channel==='whatsapp'?t('por WhatsApp','on WhatsApp'):order.channel==='web'?t('en su sitio','on its website'):t('por teléfono','by phone')}</span>}</ActionButton>
   </div>}
  </SideCard>}
  {(hasSideInfo||published)&&<SideCard data-place-side-info>
   <SideList>
    {website&&<li data-place-side-row="website"><a data-place-action="website" className={SIDE_ROW} href={website} target="_blank" rel="nofollow ugc noopener noreferrer"><SideRowBody text={shortUrl(website)} icon={<ExternalLink/>}/></a></li>}
    {published&&call&&<li data-place-side-row="phone"><ActionButton action={call} slug={place.slug} locale={locale} className={SIDE_ROW}><SideRowBody big={phone?.kind==='cr'} text={phone?.kind==='cr'?phone.display:t('Llamar','Call')} icon={<Phone/>}/></ActionButton></li>}
    {published&&wa&&<li data-place-side-row="whatsapp"><ActionButton action={wa} slug={place.slug} locale={locale} className={SIDE_ROW}><SideRowBody text={waNumber(wa.href)??'WhatsApp'} sub={waNumber(wa.href)?'WhatsApp':undefined} icon={<WhatsAppLogo className="h-5 w-5"/>}/></ActionButton></li>}
    {social.map(l=>{const Icon=SOCIAL_ICONS[l.network];return <li key={l.network} data-place-side-row={l.network}><a className={SIDE_ROW} href={l.url} target="_blank" rel="noopener noreferrer" aria-label={t(`${l.label} de ${place.name}`,`${l.label} of ${place.name}`)}><SideRowBody text={l.label} icon={<Icon/>}/></a></li>;})}
    {published&&go&&<li data-place-side-row="directions"><ActionButton action={go} slug={place.slug} locale={locale} placeName={place.name} className={SIDE_ROW}><SideRowBody tone="link" text={t('Cómo llegar','Directions')} sub={fullAddress??area??undefined} icon={<DirectionsIcon/>}/></ActionButton></li>}
   </SideList>
   {published&&<SideSuggest data-place-suggest-side href="#sugerir-cambio" label={t('Sugerir un cambio','Suggest an edit')}/>}
  </SideCard>}
 </SideCards>;

 // ── «Contacto» and «Ubicación» tabs ──
 const about=(summary||phone?.kind==='other'||place.vertical.id==='pharmacy'||section?.policy.health||brand)&&<section aria-label={t('Acerca de este lugar','About this place')} data-place-about className="space-y-2">
  <h2 className={cn(PROFILE_H2,'!mb-4')}>{t('Información','Information')}</h2>
  {summary&&<p data-place-summary className={PROFILE_TEXT}>{readableText(summary)}</p>}
  {phone?.kind==='other'&&<p data-place-phone-other={phone.reason} className="text-sm text-slate-700"><span className="font-semibold">{t('Otros datos:','Other details:')}</span>{' '}
   {phone.reason==='foreign'?t('teléfono registrado de otro país (sin verificar)','phone registered in another country (not verified)'):t('teléfono registrado con un formato que no es costarricense válido (sin verificar)','phone on file not in a valid Costa Rican format (not verified)')}: <span className="whitespace-nowrap">{phone.display}</span></p>}
  {place.vertical.id==='pharmacy'&&(place.verificationLevel==='license_verified'
   ?<p data-pharmacy-license="verified" className="flex items-center gap-2 text-sm font-semibold text-[#047857]"><ShieldCheck aria-hidden="true" className="h-4 w-4"/>{t('ContrataCR verificó el permiso de funcionamiento de esta farmacia.','ContrataCR verified this pharmacy\'s operating license.')}</p>
   :<p data-pharmacy-license="unverified" className="text-sm text-slate-700">{t('Permiso sin verificar por ContrataCR.','License not verified by ContrataCR.')}</p>)}
  {section?.policy.health&&(place.verificationLevel==='license_verified'
   ?<p data-health-permit="verified" className="flex items-center gap-2 text-sm font-semibold text-[#047857]"><ShieldCheck aria-hidden="true" className="h-4 w-4"/>{t('ContrataCR verificó la habilitación de este establecimiento.','ContrataCR verified this facility\'s health permit.')}</p>
   :<p data-health-permit="unverified" className="text-sm text-slate-700">{t('Habilitación sin verificar por ContrataCR.','Permit not verified by ContrataCR.')}
    {place.vertical.id==='health'?` ${t('En una emergencia llame al 9-1-1.','In an emergency, call 9-1-1.')}`:''}</p>)}
  {brand&&<p data-place-brand={brand.slug} className="text-[14px] text-[#334155]">{t('Sucursal de','Branch of')}{' '}
   <a className={BIZ.link} href={`${prefix}/marca/${brand.slug}`}>{brand.name}</a>
   {brand.branches>1&&<>{' · '}<a className={BIZ.link} href={`${prefix}/marca/${brand.slug}#sucursales`}>{t(`ver las ${brand.branches} sucursales`,`see all ${brand.branches} branches`)}</a></>}</p>}
 </section>;
 // Owner 2026-11-27: «Información» (below) and «Ubicación».
 // «Ubicación»: the map card with the address and the map apps (the map starts when the tab is first shown and stays mounted).
 const locationTab=<section id="ubicacion" aria-labelledby="place-location" data-place-location className="scroll-mt-32 space-y-4">
  <h2 id="place-location" className={H2}>{t('Ubicación','Location')}</h2>
  <div className="lg:max-w-3xl">
   {place.location&&<PlaceMapDialog locale={locale} zoom={place.location.precision==='exact'?15:13} apps={dirLinks}
    label={t(`Mapa con la ubicación de ${place.name}`,`Map showing where ${place.name} is`)}
    points={[{id:place.slug,lat:place.location.lat,lng:place.location.lng,label:place.name,verticalId:place.vertical.id,visual:placeSectionById(place.vertical.id)?.section??undefined}]}/>}
   <div className="space-y-3 py-4">
    {/* Plain address, each name once (owner 2026-11-27: no pin bubble, never «San José, San José»). */}
    {fullAddress&&<div data-place-address><p className="text-[15px] font-semibold leading-snug text-[#162543]">{fullAddress}</p>
     {place.location&&place.location.precision!=='exact'&&<p className="text-[13px] text-slate-600">{t('Ubicación aproximada.','Approximate location.')}</p>}</div>}
    {dirLinks}
   </div>
  </div>
 </section>;
 // «Información» (like the professional profile's, owner 2026-11-27: contact lives in the card icons and the bottom bar,
 // not in a tab): about, hours (today highlighted), amenities, reservations, brand, events, branches.
 // «Contacto» inside «Información» (owner 2026-11-27): only what exists — phone with its number, WhatsApp, website, social links.
 // One list style for the whole «Información» tab (owner 2026-11-27, the production «Mi panel» rows): separate rounded-2xl
 // bordered rows ~58 px high, brand outline icon, navy label, light chevron; 8 px between rows.
 const ROW=`flex min-h-[58px] w-full items-center gap-3 py-3.5 text-left transition-colors hover:text-[#007fae] ${ring}`;
 // One line per row (owner 2026-11-27, like «Mi panel»): label (+ small badge) on the left, the value on the right; the
 // value only drops below when it truly does not fit, and is never cut.
 const rowBody=(icon:ReactNode,label:string,value?:ReactNode,badge?:string)=><>
  <span aria-hidden="true" className="grid h-6 w-6 shrink-0 place-items-center text-[#52627a]">{icon}</span>
  <span className="flex min-w-0 flex-1 flex-wrap items-center justify-between gap-x-3 gap-y-0.5">
   <span className="flex items-center gap-2 text-[15px] font-semibold leading-snug text-[#162543]">{label}{badge&&<span className="rounded-full bg-[#eaf7fd] px-2 py-0.5 text-[11px] font-bold text-[#0083b0]">{badge}</span>}</span>
   {value&&<span className="text-right text-[14px] leading-snug text-[#526277] [overflow-wrap:anywhere]">{value}</span>}</span>
  <ChevronRight aria-hidden="true" className="h-4 w-4 shrink-0 text-[#c3cdd8]"/></>;
 // «Contacto» inside «Información»: on phones the website and each social network, the same rows as the professional
 // profile, after the phone and WhatsApp with their numbers (owner 2026-12-10). Computers box each row.
 const hasContact=!!(call||wa||website||social.length);
 const rowBox=cn('lg:hover:text-[#007fae]',ring);
 const contactRows=published&&hasContact&&<section id="contacto" aria-labelledby="place-contact" data-place-contact-block className="scroll-mt-32 space-y-2">
  <h2 id="place-contact" className={PROFILE_H2}>{t('Contacto','Contact')}</h2>
  <ContactRows className="lg:max-w-3xl" rowClassName={rowBox}
   lead={<>
    {call&&<li><ActionButton action={call} slug={place.slug} locale={locale} className={cn(INFO_ROW,rowBox)}><InfoRowBody icon={<Phone/>} label={t('Teléfono','Phone')} value={phone?.kind==='cr'?phone.display:undefined} link/></ActionButton></li>}
    {wa&&<li><ActionButton action={wa} slug={place.slug} locale={locale} className={cn(INFO_ROW,rowBox)}><InfoRowBody icon={<WhatsAppLogo className="h-5 w-5"/>} label="WhatsApp" value={waNumber(wa.href)} link/></ActionButton></li>}
   </>}
   rows={[
    ...(website?[{key:'website',label:t('Sitio web','Website'),href:website,value:shortUrl(website),icon:<Globe/>,rel:'noopener noreferrer nofollow',attrs:{'data-place-row':'website'}}]:[]),
    ...social.map(l=>{const Icon=SOCIAL_ICONS[l.network];return {key:l.network,label:l.label,href:l.url,value:shortUrl(l.url),icon:<Icon/>,ariaLabel:t(`${l.label} de ${place.name}`,`${l.label} of ${place.name}`),attrs:{'data-place-row':l.network}};}),
   ]}/>
 </section>;
 // Phones (owner 2026-12-10): every block of «Información» is a section like the others, split by the same grey band, in
 // the order shared with the professional profile: description → Ubicación → Horario → Contacto → the business extras.
 // From lg «Ubicación» still comes first (lg:-order-1).
 // «Destacados»: what the place really has (its own amenities, community-confirmed ones, the verification), as icons.
 const highlights:Highlight[]=[
  ...(trusted?[{key:'verified',icon:<VerifiedSeal/>,label:verification}]:[]),
  ...amenities.map(a=>({key:a.key,icon:createElement(iconOf(a.icon)),label:en?a.en:a.es,...(a.community?{note:t('Según clientes','According to customers')}:{})})),
 ];
 // Only to a signed-in person (owner 2026-12-10, Google Maps model): answering needs a session (anti-spam), so a visitor
 // who cannot answer is not shown the question at all.
 const attrAsk=published&&viewer&&viewer.signedIn&&!viewer.isManager&&attrQueue.length>0?<PlaceAttributeQuestion slug={place.slug} locale={locale} keys={attrQueue} signedIn={viewer.signedIn} loginHref={viewer.loginHref} where="info"/>:null;
 // «Servicios y facilidades» (with the «¿Sabe si este lugar…?» question, which feeds it) is a block of «Información», after the
 // hours (owner 2026-12-10); the menu / price list, promotions and photos have their own sections.
 const amenitiesSection=highlights.length||attrAsk?<section id="comodidades" aria-labelledby="place-amenities-h" data-place-highlights data-place-amenities={amenities.length} className="scroll-mt-32 space-y-5">
  <h2 id="place-amenities-h" className={H2}>{t('Servicios y facilidades','Services and amenities')}</h2>
  {highlights.length>0&&<HighlightsGrid id="place-amenities" items={highlights}/>}
  {attrAsk}
 </section>:null;
 const infoTab=<div className={PROFILE_BLOCKS}>
  {slots.top&&<div className="space-y-4">{slots.top}</div>}
  {about}
  {slots.ownerAbout}
  {locationTab}
  {hoursTable&&<section id="horario" aria-label={t('Horario','Opening hours')} className="scroll-mt-32">{hoursTable}</section>}
  {amenitiesSection}
  {contactRows}
  {slots.message}
  {slots.checkin}
  {slots.reservation}
  {brand&&brandAbout&&<section id="acerca" aria-labelledby="place-about" data-place-brand-about={brand.slug} className="scroll-mt-32 space-y-3">
   <h2 id="place-about" className={H2}>{t(`Acerca de ${brand.name}`,`About ${brand.name}`)}</h2>
   <p className={PROFILE_TEXT}>{readableText(brandAbout)}</p>
  </section>}
  {slots.events}
  {slots.branches}
  {/* Owner 2026-11-27: «¿Es su negocio?» and «Sugerir un cambio» live only here, at the end of «Información», as rows. */}
  {published&&<section aria-labelledby={claimable?'place-claim-title':undefined} data-place-info-end className="space-y-3">
   {claimable&&<h2 id="place-claim-title" className={H2}>{t('¿Es su negocio?','Is this your business?')}</h2>}
   <ul className="divide-y divide-[#eef2f6] lg:max-w-3xl">
    {claimable&&<li data-place-claim-link><a className={ROW} href={`${prefix}/negocios/${place.slug}/reclamar`}>{rowBody(<Store className="h-5 w-5"/>,t('Reclamar este negocio gratis','Claim this business for free'))}</a></li>}
    <li><a href="#sugerir-cambio" data-place-suggest className={ROW}>{rowBody(<PenLine className="h-5 w-5"/>,t('Sugerir un cambio','Suggest an edit'))}</a></li>
   </ul>
   {/* The report form (#reportar): hidden until «Sugerir un cambio» or the «…» menu opens it. */}
   {/* Data from Overture Maps is credited on the page of each business that came from it. */}
   {hasOvertureData(place.sources)&&<p data-place-source="overture" className="text-xs text-slate-600">{t('Ficha creada con datos abiertos de ','Listing created with open data from ')}{OVERTURE_CREDIT.name}, <a className={`underline underline-offset-2 ${ring}`} href={OVERTURE_CREDIT.url} target="_blank" rel="noopener noreferrer">{OVERTURE_CREDIT.site}</a>.</p>}
   <span id="sugerir-cambio" className="block scroll-mt-24" aria-hidden="true"/>
   <PlaceReportForm slug={place.slug} locale={locale} bare/>
  </section>}
 </div>;

 // ── One page with every section (2026-12-09, Yelp pattern) and a sticky scroll-spy bar: Contactar (phones; computers
 // keep the side card) · Destacados · Información · Reseñas. Every block of the former tabs is kept, regrouped.
 const offerLabel=offerTabLabel(place.vertical.id,en);
 // «Ver menú» fallback (owner 2026-11-27): only while ContrataCR has NO menu here (no typed menu, no approved menu photos);
 // food places always get a link (their site, Instagram, Facebook, else Google Maps), other sections only a real price list.
 const menuFallback=published&&!hasMenu&&!menuPhotos.length&&!(slots.offer&&!menuSectionOf(place.vertical.id,place.attributes.kind))
  ?placeMenuLink({vertical:place.vertical.id,kind:place.attributes.kind,name:place.name,area:joinPlaceParts([place.address.locality??place.address.adminArea3,place.address.adminArea1])||null,website:place.website,attributes:place.attributes}):null;
 const hasOffer=!!(slots.offer||menuPhotos.length>0||menuFallback);
 const photosBlock=published&&viewer?<PlacePhotosTab mapsHref={mapsSearchUrl(place.name,place.address.adminArea2??place.address.adminArea1??null)} photos={photos} placeName={place.name} slug={place.slug} vertical={photoVertical} locale={locale} viewer={viewer}/>
  :photos.length>0?<section id="fotos" aria-labelledby="place-photos" data-place-photos className="scroll-mt-32 space-y-4">
   <h2 id="place-photos" className={H2}>{t('Fotos','Photos')} <span className="font-semibold text-[#94a3b8]">{photos.length}</span></h2>
   {/* 2+ photos: shown like the production professional's «Casos de éxito» (owner 2026-11-27); one photo keeps the grid. */}
   <PlacePhotoGallery en={en} placeName={place.name} photos={photos} variant={photos.length>1?'cases':'grid'}/></section>:null;
 // Its blocks carry their own titles (Menú, Precios…), so the wrapper adds none.
 const offerSection=hasOffer?<div id="precios" className="scroll-mt-32 space-y-6" data-place-offer={offerLabel}>
  {slots.offer}
  {menuPhotos.length>0&&viewer&&<PlaceMenuPhotos photos={menuPhotos} placeName={place.name} slug={place.slug} vertical={photoVertical} locale={locale} viewer={viewer}/>}
  {menuFallback&&viewer&&<PlaceMenuFallback link={menuFallback} slug={place.slug} vertical={photoVertical} locale={locale} viewer={viewer} manageHref={menuManageHref}/>}
 </div>:null;
 const offersSection=slots.offers?<div id="promociones" className="scroll-mt-32">{slots.offers}</div>:null;
 const photosSection=photosBlock?<div id="seccion-fotos" className="scroll-mt-32">{photosBlock}</div>:null;
 const reviewsSection=reviews?<div id="seccion-resenas" className="scroll-mt-32">{slots.reviews??<section id="resenas" className="space-y-3"><h2 className={H2}>{t('Reseñas','Reviews')}</h2><p className={BIZ.sub} data-place-reviews-empty>{t('Todavía no hay reseñas.','No reviews yet.')}</p></section>}</div>:null;
 // Información first (owner 2026-12-10): hours, location and contact are what most people open a place for.
 const spyTabs:SpyTab[]=[
  {id:'informacion',label:t('Información','Information')},
  ...(offerSection?[{id:'precios',label:offerLabel}]:[]),
  ...(offersSection?[{id:'promociones',label:t('Promociones','Promotions')}]:[]),
  ...(photosSection?[{id:'seccion-fotos',label:t('Fotos','Photos')}]:[]),
  ...(reviewsSection?[{id:'seccion-resenas',label:t('Reseñas','Reviews')}]:[]),
 ];

 // ── Identity card (the classic professional profile card) ──
 const nameBadge=trusted?<span data-place-verification={place.verificationLevel} className="inline-flex text-[#009FD9]"><VerifiedSeal label={verification}/></span>:null;
 const hasPhotos=photos.length>0;
 // Owner 2026-12-10: the business's logo; without one, its first real photo; without either, its monogram. Never a stock
 // photo or street view. A logo is not a photo: it never joins the gallery, the cover or the photo count (kind 'logo').
 // `media` comes ordered by `sort`, so a logo the owner uploads (sort 0) wins over an imported one (sort 100).
 const savedLogo=place.media.find(m=>m.kind==='logo')?.url,logo=savedLogo?logoUrl(savedLogo):null;
 const avatarClass=`relative grid shrink-0 place-items-center overflow-hidden rounded-full bg-[#EBF5FB] ${profileIdentityAvatarClass}`;
 // Phone cover (2026-12-09, Yelp pattern): only with a real photo of the place (the first non-menu one when it exists).
 const coverPhoto=published?photos[0]??null:null;
 // With a cover the photo is already on top: no avatar below it, phones and computers (the same as the professional profile).
 const avatarPhone=coverPhoto?'!hidden':'';
 const avatarPlace=cn(avatarPhone,'sm:col-start-1 sm:row-start-1 sm:row-span-2 sm:self-center lg:row-span-1');
 // Tapping the logo (or the photo standing in for it) opens that same picture large, like the profile photo of a
 // professional (owner 2026-12-24); the monogram does nothing.
 const verAvatar=(url:string,label:string,picture:ReactNode,className?:string)=><ImagePreviewDialog src={placePhotoSrc(url,1600)} alt={place.name} openLabel={label} closeLabel={t('Cerrar','Close')} className={cn(avatarPlace,className)}>{picture}</ImagePreviewDialog>;
 const avatar=hasPhotos&&!logo
  ?verAvatar(photos[0]!.url,t('Ver la foto en grande','View the photo large'),<span data-place-avatar="photo" className={avatarClass}>
   {/* eslint-disable-next-line @next/next/no-img-element -- approved place photo (R2), painted by the server like the professional avatar */}
   <img src={placePhotoSrc(photos[0]!.url,320)} alt={photos[0]!.caption??place.name} loading="eager" fetchPriority="high" decoding="async" className="absolute inset-0 h-full w-full bg-white object-cover"/></span>)
  :logo?verAvatar(logo,t('Ver el logo en grande','View the logo large'),<PlaceSectionAvatar verticalId={place.vertical.id} name={place.name} logo={logo}/>,'!rounded-[22%] [&>span:last-child]:!rounded-[22%]')
  :<PlaceSectionAvatar verticalId={place.vertical.id} name={place.name} logo={null} className={avatarPlace}/>;
 const kindLine=[kind??vertical,place.address.adminArea2??place.address.adminArea1??null].filter(Boolean);
 // Owner 2026-11-27, «como en prod con los perfiles»: on phones the contact buttons sit in the fixed bar at the bottom
 // (the same AccionesAlPie strip as the professional profile): WhatsApp, Llamar and Cómo llegar, only those that exist.
 // Two buttons like the professional profile: WhatsApp and Llamar; Reseñar fills in when one is missing (owner
 // 2026-11-27; Waze and Maps chips stay in the card).
 const reviewAction=pick('review');
 // Fixed bottom bar, always on screen on phones (owner 2026-12-09, like the professional profile's): Reservar (when the
 // place takes reservations), WhatsApp, Llamar and Cómo llegar, only those that exist. The first two carry their label
 // (48 px, two equal halves); a third/fourth becomes a 48 px round icon so nothing is cut at 360 px. Reseñar only fills
 // an otherwise empty bar.
 const barAll=[reserve,wa,call,go].filter((x):x is PlaceAction=>!!x);
 // Two actions, one left and one right, on every profile (owner 2026-12-10); the rest stay in the chips and «…».
 const barActions=(barAll.length?barAll:reviewAction?[reviewAction]:[]).slice(0,2);
 const BAR_ICON='inline-flex h-12 w-12 shrink-0 items-center justify-center rounded-full border border-[#d7e1ea] bg-white text-[#162543] transition-colors hover:bg-[#f6f9fb] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#009FD9]';
 const barLabel=(x:PlaceAction)=>x===wa?'WhatsApp':x.id==='call'?t('Llamar','Call'):x.id==='directions'?t('Cómo llegar','Directions'):x.id==='review'?t('Reseñar','Review'):x.id==='reserve'?t('Reservar','Reserve'):x.short;
 const contactBar=published&&barActions.length>0&&<AccionesAlPie className="lg:hidden max-sm:px-4 max-sm:pt-2.5 max-sm:pb-[calc(env(safe-area-inset-bottom)+0.75rem)] max-sm:shadow-[0_-8px_24px_rgba(22,37,67,0.08)] sm:mt-4">
  <div className="flex w-full gap-2" data-place-contact-buttons={barActions.map(x=>x.id).join(' ')}>
   {barActions.map((x,i)=>i<2?<ActionButton key={x.id} action={x} slug={place.slug} locale={locale} menuVariant="bar" placeName={place.name} className={x===wa?BAR_WA:i===0?BAR_PRIMARY:BAR_SECONDARY}>
    {x===wa?<WhatsAppLogo className="h-5 w-5 shrink-0"/>:actionIcon(x.id,'h-5 w-5 shrink-0')}<span>{barLabel(x)}</span></ActionButton>
    :<ActionButton key={x.id} action={x} slug={place.slug} locale={locale} className={BAR_ICON} ariaLabel={barLabel(x)} menuVariant="bar" placeName={place.name}>{x===wa?<WhatsAppLogo className="h-5 w-5 shrink-0"/>:actionIcon(x.id,'h-5 w-5 shrink-0')}</ActionButton>)}
  </div>
 </AccionesAlPie>;
 // Computers: Reservar, Pedir, Guardar, Compartir, Agregar fotos in the card. Phones use the quick actions below.
 const extras=<Carril className={cn(CHIP_ROW,'max-lg:hidden')} data-place-quick-actions={[reserve?.id,orderAction?.id].filter(Boolean).join(' ')}>
  {reserve&&!sideActions.some(x=>x.id==='reserve')&&<ActionButton action={reserve} slug={place.slug} locale={locale} className={PAGE_CHIP}><CalendarCheck aria-hidden="true" className="h-4 w-4 shrink-0"/>{t('Reservar','Reserve')}</ActionButton>}
  {/* «Reseñar» lives only inside Reseñas (owner 2026-11-26), like the professional profile. */}
  {orderAction&&!sideActions.some(x=>x.id==='order')&&<ActionButton action={orderAction} slug={place.slug} locale={locale} className={PAGE_CHIP}>{actionIcon('order','h-4 w-4 shrink-0')}{orderAction.label}</ActionButton>}
  {/* Guardar, Compartir, Agregar fotos: inline on computers; on phones in the bar's «…» (PlaceFichaMenu, MenuFicha like the
      professional profile). */}
  <div className="hidden lg:contents">{saveSlot}{published&&<ShareButton title={place.name} locale={locale} suggest sheet className={PAGE_CHIP}/>}{photoSlot}</div>
 </Carril>;
 // Phones (owner 2026-12-10): equal-width icon + label buttons under the header, only what exists. Never an action the
 // bottom bar already has (owner 2026-12-09, «no repetir»); the website and the social networks are rows of «Contacto».
 // Guardar and Compartir live only in the «…» (owner 2026-12-10).
 const [tileCall,tileWa,tileGo]=[call,wa,go].map(x=>x&&!barActions.some(b=>b.id===x.id||b.href===x.href)?x:null);
 const quickActions=<ProfileQuickActions>
  {tileCall&&<ActionButton action={tileCall} slug={place.slug} locale={locale} className={QUICK_ACTION}>{actionIcon('call','')}<span>{t('Llamar','Call')}</span></ActionButton>}
  {tileWa&&<ActionButton action={tileWa} slug={place.slug} locale={locale} className={QUICK_ACTION}><WhatsAppLogo/><span>WhatsApp</span></ActionButton>}
  {tileGo&&<ActionButton action={tileGo} slug={place.slug} locale={locale} className={QUICK_ACTION} placeName={place.name}>{actionIcon('directions','')}<span>{t('Cómo llegar','Directions')}</span></ActionButton>}
  {orderAction&&<ActionButton action={orderAction} slug={place.slug} locale={locale} className={QUICK_ACTION}>{actionIcon('order','')}<span>{orderAction.label}</span></ActionButton>}
 </ProfileQuickActions>;

 return <main id="contenido" data-place-page={place.slug} className="mx-auto max-w-7xl px-4 pb-8 pt-4 text-[#162543] sm:px-6 lg:px-8 lg:pt-8">
  <nav aria-label={t('Ruta de navegación','Breadcrumb')} className="mb-4 hidden text-sm text-[#526277] sm:block lg:hidden">
   <ol className="flex flex-wrap items-center gap-1"><li><a className={`hover:underline ${ring}`} href={en?'/en':'/'}>{t('Inicio','Home')}</a></li><li aria-hidden="true"><ChevronRight className="h-3.5 w-3.5"/></li>
    <li>{sectionHref?<a className={`hover:underline ${ring}`} href={category?prefix+category.href:sectionHref}>{category?.label[en?'en':'es']??vertical}</a>:vertical}</li><li aria-hidden="true"><ChevronRight className="h-3.5 w-3.5"/></li><li aria-current="page" className="min-w-0 break-words text-[#162543]">{place.name}</li></ol>
  </nav>

  {/* The search's «Recientes» lists the businesses opened, like the profiles (owner 2026-11-26). */}
  <RecordRecentVisit surface="negocios" visita={{id:`lugar:${place.slug}`,titulo:place.name,subtitulo:[kind||vertical,place.address.adminArea2].filter(Boolean).join(' · '),imagen:photos[0]?.url,iniciales:monogramInitials(place.name),href:`${en?'/en':''}/negocios/${place.slug}`}}/>

  {/* Phones with a real photo (2026-12-09, Yelp pattern): full-width cover under the app bar, name and rating; tapping it opens
      the photos large; the bar shows the name once the cover is gone. */}
  {/* sizes 60vw, not 100vw: a phone at 3x takes the 800 px file (2x sharpness) instead of the 1600 one, which took about 7 s
      to show on a slow network (2026-12-22). */}
  {coverPhoto&&<><CoverHero en={en} src={placePhotoSrc(coverPhoto.url,800)} srcSet={`${placePhotoSrc(coverPhoto.url,800)} 800w, ${placePhotoSrc(coverPhoto.url,1600)} 1600w`} sizes="60vw"
   alt={coverPhoto.caption??place.name} name={place.name} badge={trusted?<VerifiedSeal/>:null} photos={[coverPhoto,...photos.filter(p=>p.url!==coverPhoto.url)].map(p=>placePhotoSrc(p.url,1600))}
   rating={rated?{average:place.rating.average!,label:[reviewsLabel(place.rating.count,en),priceLevel].filter(Boolean).join(' · ')}:null}
   meta={[kind||vertical,...kindLine.slice(1),cuisines.slice(0,2).join(', ')].filter(x=>typeof x==='string'&&x).join(' · ')}
/>
  <DesktopCover en={en} src={placePhotoSrc(coverPhoto.url,1600)} alt={coverPhoto.caption??place.name} name={place.name}
   badge={trusted?<VerifiedSeal/>:null}
   photos={[coverPhoto,...photos.filter(p=>p.url!==coverPhoto.url)].map(p=>placePhotoSrc(p.url,1600))}
   rating={rated?{average:place.rating.average!,label:[reviewsLabel(place.rating.count,en),priceLevel].filter(Boolean).join(' · ')}:null}
   meta={[kind||vertical,...kindLine.slice(1),cuisines.slice(0,2).join(', ')].filter(x=>typeof x==='string'&&x).join(' · ')}/></>}
  {/* Same two columns as the professional profile: identity card + sections | sticky contact card (from lg).
      Phones have no side card: the «Contactar» section and the bottom bar carry its actions. */}
  <div className="grid grid-cols-1 gap-6 lg:grid-cols-[minmax(0,1fr)_352px]">
   <div className="min-w-0">
    {/* ── IDENTITY CARD: photo | name, rating, kind · zone, today's status | (lg) actions row ── */}
    <header data-place-header data-place-hero className={cn('relative mb-6 rounded-2xl border border-[#e5e7eb] bg-white px-4 pb-4 pt-3.5 shadow-sm sm:grid sm:grid-cols-[auto_minmax(0,1fr)] sm:items-start sm:gap-x-5 sm:p-6 sm:pt-6',
     // Phones: flat like the professional profile, with or without a cover (owner 2026-12-10).
     PROFILE_HEADER_FLAT,profileHeaderSpacing(!!coverPhoto),coverPhoto&&'sm:!block')}>
     <div className="flex min-w-0 flex-col items-start gap-2 text-left min-[360px]:flex-row min-[360px]:items-center min-[360px]:gap-3 sm:contents sm:gap-0">
      {avatar}
      <div className="w-full min-w-0 sm:col-start-2 sm:row-start-1 sm:w-auto sm:self-center">
       <div className={coverPhoto?CARD_HIDDEN_WITH_COVER:undefined}><ProfileIdentityName testId="place-name" name={place.name} badge={nameBadge} className={PROFILE_NAME_PHONE}/></div>
       {reviews&&(rated
        ?<ProfileRatingLine className={coverPhoto?CARD_HIDDEN_WITH_COVER:undefined} priceLevel={priceLevel} priceLabel={priceAria} data-rating-line={place.rating.count}>
         <a href="#resenas" aria-label={ratingAria} className={`relative inline-flex min-w-0 items-center gap-1.5 rounded ${ring}`}>
          <ProfileRatingValue average={ratingNumber(place.rating.average!)} label={reviewsLabel(place.rating.count,en)}/></a>
        </ProfileRatingLine>
        :<ProfileRatingLine className={coverPhoto?CARD_HIDDEN_WITH_COVER:undefined} priceLevel={priceLevel} priceLabel={priceAria} data-rating-line="none"><span>{t('Sin reseñas todavía','No reviews yet')}</span></ProfileRatingLine>)}
       {!reviews&&priceLevel&&<ProfileRatingLine priceLevel={priceLevel} priceLabel={priceAria}/>}
       {/* Owner 2026-11-27: no «No reclamado» label on the page; unclaimed places only show the quiet «¿Es su negocio?» box at the end. */}
       <ProfileMetaLine data-place-tags className={coverPhoto?CARD_HIDDEN_WITH_COVER:undefined} items={[
        kind?<span data-place-kind={String(place.attributes.kind)}>{kind}</span>:sectionHref?<a href={sectionHref} className={`hover:underline ${ring}`}>{vertical}</a>:<span>{vertical}</span>,
        ...kindLine.slice(1),
        cuisines.length>0?cuisines.slice(0,2).join(', '):null,
       ]}/>
       {place.status==='closed_permanently'&&<p data-place-closed className="mt-2 inline-flex w-fit rounded-full bg-red-600 px-3 py-1 text-[12.5px] font-bold text-white">{t('Cerrado definitivamente','Permanently closed')}</p>}
       {statusText&&<ProfileStatusLine className="lg:hidden" open={statusText.open} label={statusText.label} detail={statusText.detail} hoursHref="#horario" hoursLabel={t('Ver horario','See hours')} data-place-open-status={status!.state} data-open={statusText.open?'open':'closed'}/>}
      </div>
     </div>
     {/* Lower part of the card, like the production professional profile (professional-schedule.tsx + profile-client.tsx
         bloqueContacto): a divider, the small grey «<name> · <address>» line, Reservar/Pedir when they exist, then the
         centred icon row (website, social links, Google Maps, Waze). Owner 2026-11-27. */}
     {published&&<div className="sm:col-span-2 sm:col-start-1" data-place-actions-bar>
      {/* Only with a real street address: «<name> · San José» would repeat the line above (owner 2026-11-27). */}
      {/* Computers (owner 2026-12-11): no address line or icon row here any more; the address, website, networks and map
          apps are rows of «Información» and the side card, like the phone. */}
      <div className={cn('flex flex-col gap-3','mt-4',![tileCall,tileWa,tileGo,orderAction].some(Boolean)&&'max-lg:!mt-0')}>
       {quickActions}
       {extras}
      </div>
     </div>}
    </header>
    {!hasPhotos&&slots.streetView&&<div className="mb-6">{slots.streetView}</div>}
    {contactBar}
    {published&&viewer&&<PlaceFichaMenu slug={place.slug} vertical={photoVertical} name={place.name} locale={locale} signedIn={viewer.signedIn} loginHref={viewer.loginHref} isManager={viewer.isManager}/>}

    <SpyTabs tabs={spyTabs} label={t('Secciones del negocio','Business sections')}/>
    {/* Sections split by a soft grey band on phones (Yelp, owner 2026-12-10), a hairline on computers. */}
    <div className={PROFILE_SECTIONS} data-place-sections>
     <div id="informacion" className="scroll-mt-32" data-place-info>
      {infoTab}
      {/* Places without a description still name the section for screen readers (after it, so it adds no gap). */}
      {!about&&<h2 className={cn(H2,'sr-only')}>{t('Información','Information')}</h2>}
     </div>
     {offerSection}
     {offersSection}
     {photosSection}
     {reviewsSection}
    </div>
   </div>

   <aside aria-label={t('Contacto y ubicación','Contact and location')} className="min-w-0 max-lg:hidden">
    {sideCard}
   </aside>
  </div>

  {/* Owner 2026-11-27: no separator line above «Negocios similares cerca», and no footer lines (data credit, report link):
      the OSM/ODbL credit lives in the map's own attribution control and in the Terms («Origen de los datos»); «Reportar»
      is in the «…» menu and the report form opens at the end of «Información». */}
  {/* Same grey band as between the sections (owner 2026-12-10, «después de reseñas no hay separación»). */}
  {/* `empty:hidden`: the block arrives later and may bring nothing; without it an empty white band stayed at the end. */}
  {slots.similar&&<div className={`${PROFILE_SIMILAR_BAND} empty:hidden`} data-similar-band>{slots.similar}</div>}
 </main>;
}
