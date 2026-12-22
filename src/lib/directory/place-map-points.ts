import type {PlacesMapPoint} from '@/components/maps/places-map';
import type {PlaceSearchItem} from './search-schemas';
import {mapLinks,placeCardActions,resolvePlaceAction} from './place-actions';
import {kindLabel,placeSectionById,reviewsOn} from './place-verticals';
import {type PlaceSubcategory} from './place-subcategories';
import {placePhotoSrc} from './place-photos';
import type {CardExtra} from './card-extras';

export type PlacePrimaryAction={id:'whatsapp'|'call'|'maps';label:string;href:string;external:boolean};
/** The phone pin card's button (owner 2026-12-09): the most useful direct action, as on the result card — the owner's
 * WhatsApp (claimed places only), else Llamar, else Cómo llegar. Same data-place-action ids as the card buttons. */
export function placePrimaryAction(p:PlaceSearchItem,locale:string,extra?:CardExtra|null):PlacePrimaryAction|undefined{
 const en=locale==='en';
 const claimed=['claimed','verified','license_verified'].includes(p.verificationLevel);
 const waNum=claimed?extra?.whatsapp:null;
 if(waNum)return {id:'whatsapp',label:'WhatsApp',href:`https://wa.me/${waNum.replace(/[^0-9]/g,'').replace(/^(\d{8})$/,'506$1')}`,external:true};
 const call=resolvePlaceAction('call',{slug:p.slug,name:p.name,verticalId:p.vertical.id,locale,phone:p.phone,location:p.location});
 if(call)return {id:'call',label:en?'Call':'Llamar',href:call.href,external:false};
 return p.location?{id:'maps',label:en?'Directions':'Cómo llegar',href:mapLinks(p.location.lat,p.location.lng).google,external:true}:undefined;
}
/** The place's own first photo for the pin card (never the street view or a placeholder). */
export const placeCardPhoto=(extra?:CardExtra|null)=>extra?.photos?.[0]?placePhotoSrc(extra.photos[0],320):null;

/** «2,3 km • Escazú, San José» for the phone pin card (distance only when the search knows where the person is). */
function placeMeta(p:PlaceSearchItem,en:boolean):string|undefined{
 const km=p.distanceKm==null?null:Number(p.distanceKm);
 const dist=km!=null&&Number.isFinite(km)?(km<1?`${Math.round(km*1000)} m`:`${km.toLocaleString(en?'en-US':'es-CR',{maximumFractionDigits:1})} km`):'';
 const zone=[p.address?.adminArea3,p.address?.adminArea2].filter(Boolean).join(', ');
 return [dist,zone].filter(Boolean).join(' • ')||undefined;
}

/**
 * Pins of a page of place results for the results map (PlacesMap), ranked like the cards from `startRank` (the rank is drawn on the
 * pin, owner 2026-12-21, and orders the pins and their labels). `numbered=false` (mixed-category maps with no list order: explorer, near me) drops it. Shared by
 * the first page (PlacesSectionHome) and the infinite-scroll pages (morePlaces), so the pins loaded later are the same.
 * `active`: the subcategory the page is filtered to (taxonomy step 1): its icon on every pin; without one, every pin shows its
 * section's icon (owner 2026-12-09: all the pins of Restaurantes alike, not a dish here and a chef's hat there).
 */
export function placeMapPoints(places:PlaceSearchItem[],locale:string,startRank=1,numbered=true,active?:PlaceSubcategory|null,extras?:Record<string,CardExtra>):PlacesMapPoint[]{
 const en=locale==='en',t=(es:string,english:string)=>en?english:es;
 return places.flatMap((p,n)=>p.location?[{id:p.slug,lat:p.location.lat,lng:p.location.lng,label:p.name,href:`${en?'/en':''}/negocios/${p.slug}`,rank:numbered?startRank+n:undefined,verticalId:p.vertical.id,visual:(active?active.key:placeSectionById(p.vertical.id)?.section)??undefined,name:p.name,sub:[en?p.vertical.nameEn:p.vertical.nameEs,kindLabel(p.vertical.id,p.attributes.kind,en)].filter(Boolean).join(' · '),rating:p.rating.average!=null&&reviewsOn(p.vertical.id,p.attributes.kind)?Number(p.rating.average):null,ratingCount:reviewsOn(p.vertical.id,p.attributes.kind)?p.rating.count:0,
  // Map-first sections (owner 2026-11-26): the pin card carries open-now and the two card actions (Llamar, Cómo llegar).
  // Pin + phone pin card (owner 2026-12-09): claimed/verified places get the navy star pin; «distance • zone» on the card.
  featured:['claimed','verified','license_verified'].includes(p.verificationLevel),meta:placeMeta(p,en),primary:placePrimaryAction(p,locale,extras?.[p.slug]),photo:placeCardPhoto(extras?.[p.slug]),logo:extras?.[p.slug]?.logo??null,
  open:p.openNow===true?t('Abierto ahora','Open now'):p.openNow===false?t('Cerrado ahora','Closed now'):undefined,openNow:p.openNow,
  // 2026-11-27: on the map, «Cómo llegar» becomes the two navigation apps (Waze first, then Google Maps), like the card sheet.
  actions:placeCardActions({slug:p.slug,name:p.name,verticalId:p.vertical.id,locale,phone:p.phone,location:p.location}).flatMap((a):{id:string;label:string;href:string;external:boolean}[]=>a.type==='directions'&&p.location
   ?[{id:'waze',label:'Waze',href:mapLinks(p.location.lat,p.location.lng).waze,external:true},{id:'maps',label:'Google Maps',href:mapLinks(p.location.lat,p.location.lng).google,external:true}]
   :[{id:a.id,label:a.short||a.label,href:a.href,external:!!a.external}])}]:[]);
}
