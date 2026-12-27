import { verticalName } from "@/lib/directory/section-name";
import {placeTypeName} from '@/lib/directory/group-tree';
import type {Metadata} from 'next';
import {cache,Suspense} from 'react';
import {publicRpc} from '@/lib/edge-cache/public-rpc';
import {readDirectoryCopy} from '@/lib/directory/d1';
import type {PlacePageCopy} from '@/lib/directory/d1/pages-store';
import {nearPlaces} from '@/lib/directory/near-places';
import {cn} from '@/lib/utils';
import {Skeleton} from '@/components/ui/content-loading';
import {notFound} from 'next/navigation';
import {createAdminClient} from '@/lib/supabase/admin';
import {createClient} from '@/lib/supabase/server';
import {safeGetUser} from '@/lib/supabase/get-user';
import {DirectoryShell} from '@/components/directory/directory-shell';
import {BusinessBackTitle} from '@/components/directory/business-back-title';
import {PAGE_CHIP,PLACE_PHONE_CHIP,PlacePage} from '@/components/directory/place-page';
import {placeCardExtras} from '@/lib/directory/card-extras';
import {PlaceBranches,nearestBranches} from '@/components/directory/place-branches';
import {PlacePrices} from '@/components/directory/place-prices';
import {PlaceReviews} from '@/components/directory/place-reviews';
import {PlaceListingsSection} from '@/components/directory/place-listings-section';
import {placeSlugSchema} from '@/lib/directory/schemas';
import {DIRECTORY_LISTINGS_ENABLED,healthKindPublic,placeSectionPath,DIR_ENABLED,placeIndexable} from '@/lib/directory/feature-flags';
import {placeJsonLd} from '@/lib/directory/place-jsonld';
import {DatosEstructurados} from '@/components/seo/datos-estructurados';
import {mapPublicListing,type PublicListing} from '@/lib/directory/listing-public';
import type {PublicPlace} from '@/lib/directory/types';
import type {PublicPriceCurrent} from '@/lib/directory/price-schemas';
import type {PublicPlaceReviews,ReplyTarget} from '@/lib/directory/review-schemas';
import {cookies} from 'next/headers';
import {PlacePriceReport} from '@/components/directory/place-price-report';
import {PRICE_REPORT_KINDS} from '@/lib/directory/moderation-schemas';
import {PRO_WS_COOKIE} from '@/lib/pro/workspace-gate';
import {PRO_PUBLIC_ENABLED} from '@/lib/pro/enabled';
import {crTodayISO} from '@/lib/time-cr';
import type {PublicMenu} from '@/lib/directory/menu-schemas';
import {isServiceReviewVertical,placeSectionById,RESERVATION_VERTICALS} from '@/lib/directory/place-verticals';
import {PLACE_SEARCH_VERTICALS,type DirectorySearchResult,type PlaceSearchItem} from '@/lib/directory/search-schemas';
import {readableText} from '@/lib/readable-text';
import {PlaceSimilar} from '@/components/directory/place-similar';
import {PlaceReservation} from '@/components/directory/place-reservation';
import {PlaceEvents} from '@/components/directory/place-events';
import {SaveToList} from '@/components/directory/save-to-list';
import {PlacePhotoUpload} from '@/components/directory/place-photo-upload';
import type {PhotoCategory} from '@/lib/directory/place-photos';
import {menuSectionOf} from '@/lib/directory/place-menu-link';
import {nextAttrQuestion,type AttrState} from '@/lib/directory/place-questions';
import {shownPlaces} from '@/lib/directory/business-access';
import type {OrderLink,PlaceBrand,PlaceEvent,PublicBrand,ReservationConfig} from '@/lib/directory/place-features';
import {LoadFailed} from '@/components/error/load-failed';
import {tarjetaSocial} from '@/lib/seo/imagen-social';
import {alternativasDeIdioma} from '@/lib/seo/alternates';
import {BIZ} from '@/components/directory/biz-ui';
import {proMoney} from '@/lib/pro/money';
import {placeStreetViews} from '@/lib/directory/street-view-server';
import {PlaceStreetView} from '@/components/directory/place-street-view';
import {PlaceActivityBeacon} from '@/components/directory/place-activity-beacon';
import {PlaceContactNudge} from '@/components/directory/place-contact-nudge';
import {PlaceMessageBox} from '@/components/directory/place-message-box';
import {PlaceCheckin} from '@/components/directory/place-checkin';
import {PlaceOffers,type PublicOffer} from '@/components/directory/place-offers';
import {reviewReactionCounts} from '@/lib/directory/review-reactions';
import {areaRead,readArea} from '@/lib/data-d1';
import {readReviews,reviewStarsFromCopy} from '@/lib/directory/d1/reviews';
import {placeParts,type PlaceParts} from '@/lib/directory/d1/place';
import {readBusiness} from '@/lib/directory/d1/business';
import {readPrices} from '@/lib/directory/d1/prices';
import {listingsOfPlaceFromCopy} from '@/lib/directory/d1/listings';
import { hasAuthCookie } from '@/lib/session/cookie';

// LOCAL PRO ONLY (multivertical F1–F5/P1/P2/V4, development only like /sitio): canonical page of a place, /negocios/<slug>.
// Only published (or permanently closed) places; every pharmacy since the owner decision of 2026-11-17 (its permit
// status is shown on the page; the per-vertical requires_license gate stays in SQL).
// Extra blocks: claim (while unclaimed), prices (public_price_current: source, date, stale greyed; never Rx),
// menu link (restaurants with a published menu), public listings of a dealer/agency, reviews. Hours source (OSM note).
// 2026-11-17 sections: cafés/bakeries/bars keep the menu (cafe_bar); banks/ATMs are map points (no reviews, prices or
// price reports; the claim only keeps the listing up to date); health/vet places show the review-scope note.
// Place features round (2026-11-17): banks accept service reviews again (same scope note as health); reservations +
// waitlist (claimed restaurants/cafés that opted in), Q&A on every page, upcoming events, «Pedir» link-out, brand link,
// «Guardar» in a list; the claim box benefits follow the section (place-verticals.ts claimBenefits).
export const dynamic='force-dynamic';
// M1 (moderation round): user price report form (pharmacies and supermarkets; restaurants use the menu); reply editor for the business
// under each review (its managers, or an admin/manager of its Pro team working in the owner's company) and «report
// review» for everyone else.
async function replyTargets(db:ReturnType<typeof createAdminClient>,userId:string,slug:string):Promise<ReplyTarget[]|null>{
 const own=await readReviews(db).rpc('dir_review_reply_targets',{p_actor:userId,p_slug:slug});
 if(!own.error&&own.data)return own.data as ReplyTarget[];
 // The Pro team path (a member of the owner's Pro workspace) exists only while Pro is on (PRO_ENABLED).
 if(!PRO_PUBLIC_ENABLED)return null;
 const owner=(await cookies()).get(PRO_WS_COOKIE)?.value;
 if(!owner||!/^[0-9a-f-]{36}$/i.test(owner)||owner===userId)return null;
 const role=await db.rpc('pro_role_of',{p_actor:userId,p_owner:owner});
 if(role.error||!role.data)return null;
 const allowed=await db.rpc('pro_role_allows',{p_role:role.data,p_capability:'listing.publish'});
 if(allowed.error||allowed.data!==true)return null;
 const team=await readReviews(db).rpc('dir_review_reply_targets',{p_actor:owner,p_slug:slug});
 return team.error?null:team.data as ReplyTarget[]|null;
}
/** 5→1 distribution of the published reviews (index 0 = 1 star): five head-only counts, half stars rounded up from .5. */
async function reviewDistribution(db:ReturnType<typeof createAdminClient>,placeId:string):Promise<number[]|null>{
 const copied=await reviewStarsFromCopy(placeId);if(copied)return copied;
 const bands:[number,number][]=[[0,1.5],[1.5,2.5],[2.5,3.5],[3.5,4.5],[4.5,6]];
 const counts=await Promise.all(bands.map(([lo,hi])=>db.from('dir_reviews').select('id',{count:'exact',head:true}).eq('place_id',placeId).eq('moderation_status','published').gte('rating',lo).lt('rating',hi)));
 return counts.some(c=>c.error)?null:counts.map(c=>c.count??0);
}
/** 547: per approved uploaded photo URL, what it shows and who added it: «Foto de <nombre>» with the same profile name the
 *  person's reviews show; «Foto del negocio» for the owner's. Uploader ids never leave the server. */
type PhotoRow={url:string;category:string|null;origin:string;uploader_id:string|null};
async function placePhotoMeta(db:ReturnType<typeof createAdminClient>,placeId:string,copied?:PhotoRow[]|null){
 const rows=copied?{data:copied,error:null}:await db.from('dir_place_media').select('url,category,origin,uploader_id').eq('place_id',placeId).eq('kind','photo').eq('status','active').neq('origin','seed').limit(200);
 if(rows.error||!rows.data?.length)return undefined;
 const ids=[...new Set(rows.data.filter(r=>r.origin==='user'&&r.uploader_id).map(r=>r.uploader_id as string))];
 const names=ids.length?await db.from('profiles').select('id,full_name').in('id',ids):null;
 const nameOf=new Map((names?.data??[]).map(p=>[p.id as string,((p.full_name as string|null)??'').trim()]));
 return Object.fromEntries(rows.data.map(r=>[r.url as string,{category:(r.category as PhotoCategory|null)??null,owner:r.origin==='owner',
  by:r.origin==='user'?nameOf.get(r.uploader_id as string)||null:null}]));
}
// The public page from the D1 copy (docs/infra/directorio-d1.md; off by default), only for a visitor without a session: whoever
// has one (the owner, a reviewer) gets everything live. null = not there: every block is read as before.
const copyOf=cache(async function copyOf(slug:string):Promise<PlacePageCopy|null>{
 if(process.env.DIRECTORY_D1_READ!=='1'||hasAuthCookie((await cookies()).getAll()))return null;
 return ((await readDirectoryCopy('place_page',{slug}))?.data??null) as PlacePageCopy|null;
});
/** A block that the copy already answered, shaped like the database's answer. */
const have=(data:unknown)=>Promise.resolve({data,error:null}) as Promise<{data:any;error:null}>;// eslint-disable-line @typescript-eslint/no-explicit-any
// One read per request: generateMetadata and the page share it (React cache).
const load=cache(async function load(slug:string){
 if(!placeSlugSchema.safeParse(slug).success)return null;
 const copy=await copyOf(slug);
 if(copy)return copy.place.vertical.id==='health'&&!healthKindPublic(copy.place.attributes?.kind)?null:copy.place;
 // Always read live (0 s fresh); the kept answer (up to 1 h old, dropped as soon as the place is gone) is only for a failing database (2026-11-30: a 500 for about a minute on
 // every place while the isolate's Supabase breaker was open). It takes no person, session or device.
 const result=await publicRpc<unknown>('dir_place_public',{p_slug:slug},{freshSeconds:0,maxStaleSeconds:0,maxErrorSeconds:3600});
 // A database failure or timeout (bounded-fetch.ts) is not «Lugar no disponible»: it throws to the error page (5xx,
 // retried later by crawlers) instead of a 404 that would drop the place from the index.
 if(result.error)throw new Error('dir_place_public failed');
 if(!result.data)return null;
 const place=result.data as PublicPlace;
 // Launch flag: a health place does not exist publicly while the section is off.
 return place.vertical?.id==='health'&&!healthKindPublic(place.attributes?.kind)?null:place;
});
/** The brand of a place and its branches: the database checks every branch one by one, and robots reading a chain page by page
 * exhausted it (2026-12-23). Same answer for everyone; a branch that is hidden leaves the list within 30 minutes. */
const BRAND_CACHE={freshSeconds:900,maxStaleSeconds:1800,maxErrorSeconds:86400};
/** Starts a Supabase query now (its builder only runs when someone calls then). */
const start=<T,>(q:PromiseLike<T>):Promise<T>=>Promise.resolve(q);
export async function generateMetadata({params}:{params:Promise<{locale:string;slug:string}>}):Promise<Metadata>{
 if(!DIR_ENABLED)return {};
 const {locale,slug}=await params,place=await load(slug),en=locale==='en';
 if(!place)return {title:en?'Place not available':'Lugar no disponible',robots:{index:false,follow:false}};
 const path='/negocios/'+slug,area=[place.address.locality,place.address.adminArea1].filter(Boolean).join(', ');
 const vertical=placeTypeName(place.vertical.id,place.attributes?.kind,en,place.vertical.nameEs,place.name),description=`${vertical}${area?' · '+area:''}`;
 // Indexing rule (feature-flags.ts placeIndexable, DIR_INDEX_IMPORTED): claimed/verified places are indexed; imported
 // unclaimed ones only with a phone, opening hours or a website. Permanently closed places stay out of the index.
 const index=place.status==='published'&&placeIndexable({verificationLevel:place.verificationLevel,hasPhone:!!place.phone,hasHours:place.hours.length>0,hasWebsite:!!place.website});
 return {title:`${place.name} | ContrataCR`,description,alternates:alternativasDeIdioma(locale,path),
  // Its own image (opengraph-image.tsx next to this file): the name and the photo, with the credit written on it.
  ...tarjetaSocial(locale,place.name,description,path),robots:{index,follow:index}};
}
export default async function PlaceRoute({params}:{params:Promise<{locale:string;slug:string}>}){
 if(!DIR_ENABLED)notFound();
 const {locale,slug}=await params;
 if(!placeSlugSchema.safeParse(slug).success)notFound();
 const en=locale==='en',prefix=en?'/en':'',db=createAdminClient({placeExtras:true});
 // Speed (owner 2026-12-09, «abrir un negocio tarda demasiado»; measured on test: 0.9–2.0 s of server time per uncached
 // render). The reads went out in four waves (the place, then 13 reads, then 10 more, then the similar cards). Now every
 // read starts as soon as what it needs is known: the reads keyed only by the slug or the person go out TOGETHER with the
 // place itself, the ones that need the claim id or the reviews chain on those, and «Negocios similares cerca» (a section
 // search + its card extras, below the fold) streams in its own Suspense boundary instead of holding the first byte.
 // Carga inmediata (2026-11-29): the reviews are read with their «Útil» counts and the visitor's votes (dir_place_reviews_sorted).
 const viewer=createClient().then(safeGetUser);
 const copy=await copyOf(slug),live=copy?.live;
 // The reviews have a copy of their own (docs/infra/resenas-d1.md; off by default, and then this is `db`).
 const rdb=readReviews(db);
 // So do the hours and details of the business (docs/infra/negocio-d1.md); its main data goes through publicRpc in `load`.
 const bdb=readBusiness(db);
 // The other blocks have one too (docs/infra/ficha-d1.md; off by default, and then `parts` is null): one question for all of them. What
 // the public copy already answered is not asked again. That one is only for visitors without a session, because it can be behind.
 const parts:Promise<Partial<PlaceParts>|null>|null=copy?(live!.photoMeta||live!.reservation||live!.menu?placeParts(slug,['claim','photos','reservation','menu']):null)
  :placeParts(slug,['claim','messages','photos','events','order','about','offers','reservation','menu']);
 // eslint-disable-next-line @typescript-eslint/no-explicit-any
 const block=(name:keyof PlaceParts,ask:()=>PromiseLike<any>):Promise<{data:any;error:unknown}>=>parts?parts.then(p=>p?{data:p[name],error:null}:ask()):start(ask());
 // The internal id is only read when a block below still needs it.
 const claimP:PromiseLike<{data:{id?:string;claim_status:string}|null}>=copy&&!live!.photoMeta&&!live!.reviews?have({claim_status:copy.unclaimed?'unclaimed':copy.claimed?'claimed':'other'})
  :copy&&!live!.photoMeta&&areaRead('resenas')?start(readArea('resenas',db).from('dir_places').select('id').eq('slug',slug).maybeSingle()).then(r=>({data:r.data&&{id:r.data.id as string,claim_status:copy.unclaimed?'unclaimed':copy.claimed?'claimed':'other'}}))
  :block('claim',()=>db.from('dir_places').select('id,claim_status').eq('slug',slug).maybeSingle());
 const pricesP=copy&&!live!.prices?have(null):start(readPrices(db).rpc('public_price_current',{p_place_slug:slug,p_item_slug:null}));
 // A database without migration 604 (or a failing call) falls back to the plain public list, so reviews never vanish.
 const reviewsP=copy&&!live!.reviews?have({summary:copy.place.rating,sort:'recientes',canVote:false,items:[],nextCursor:null}):viewer.then(async u=>{const sorted=await rdb.rpc('dir_place_reviews_sorted',{p_slug:slug,p_sort:'recientes',p_after:null,p_actor:u?.id??null});
  return sorted.error?db.rpc('dir_place_reviews_public',{p_slug:slug,p_after:null}):sorted;});
 const eventsP=copy?have(copy.events):block('events',()=>db.rpc('dir_place_events_public',{p_slug:slug}));
 const orderP=copy?have(copy.order):block('order',()=>db.rpc('dir_order_link_public',{p_slug:slug}));
 const brandP=copy&&!live!.brand?have(null):publicRpc<PlaceBrand>('dir_place_brand_public',{p_slug:slug},BRAND_CACHE);
 // The visitor's own review (one per person and place): the form edits it instead of asking for a new one.
 const ownReviewP=viewer.then(async u=>{if(!u)return null;const mine=await rdb.rpc('dir_review_mine',{p_actor:u.id,p_slug:slug});
  const own=mine.error?null:mine.data as {rating:number|string;comment:string|null}|null;return own?{rating:Number(own.rating),comment:own.comment??''}:null;});
 // 581: the owner's «Sobre el negocio»; 600: active offers of the business.
 const aboutP=copy?have(copy.about):block('about',()=>db.rpc('dir_place_about_public',{p_slug:slug}));
 const offersP=copy?have(copy.offers):block('offers',()=>db.rpc('dir_place_offers_public',{p_slug:slug}));
 const manageReadP=viewer.then(u=>u?replyTargets(db,u.id,slug):null);
 const businessP=viewer.then(u=>u?shownPlaces(db,u.id):[] as {slug:string}[]);
 const placeIdP=claimP.then(c=>c.data?.id as string|undefined);
 const photoMetaP=copy&&!live!.photoMeta?Promise.resolve(copy.photoMeta??undefined):placeIdP.then(async id=>id?placePhotoMeta(db,id,(await parts)?.photos):undefined);
 const reviewDataP=reviewsP.then(r=>r.data&&!r.error?r.data as PublicPlaceReviews:null);
 const distributionP=Promise.all([reviewDataP,placeIdP]).then(([r,id])=>r&&r.summary.count>0&&id?reviewDistribution(db,id):null);
 // 720 (2026-12-09): «Gracias / Me encanta / Uy» counts of the listed reviews and this visitor's own; null (hidden) while
 // the migration is not applied or the read fails.
 const reactionsP=Promise.all([reviewDataP,viewer]).then(([r,u])=>r&&r.items.length?reviewReactionCounts(rdb,'place',r.items.map(x=>x.id),u?.id??null):null);
 const brandFullP=brandP.then(b=>{const pb=b.error?null:b.data as PlaceBrand|null;return pb&&pb.branches>1?publicRpc<PublicBrand>('dir_brand_public',{p_slug:pb.slug},BRAND_CACHE):null;});
 // Nothing above waits for the place; it is read now, together with them.
 const place=await load(slug);if(!place)notFound();
 const vertical=place.vertical.id;
 // Classified listings are OFF by owner decision: dealers/agencies show as places only (no listings block).
 const listingView=!DIRECTORY_LISTINGS_ENABLED?null:vertical==='vehicle_dealer'?'public_vehicle_listings':vertical==='real_estate'?'public_property_listings':null;
 const [claim,prices,reviews,menu,listings,user,hoursSource,events,order,brand,reservation,ownerAbout,offersRes,manageP,businessList,photoMeta,attrRes,streetViews,messagingOk,distribution,brandFull,reactions,ownReview]=await Promise.all([
  claimP,pricesP,reviewsP,
  (vertical==='restaurant'||vertical==='cafe_bar')&&(!copy||live!.menu)?block('menu',()=>db.rpc('dir_place_menu_public',{p_slug:slug})):Promise.resolve(null),
  listingView?start(listingsOfPlaceFromCopy(vertical==='vehicle_dealer'?'vehiculos':'inmuebles',slug,6).then(async c=>c??await db.from(listingView).select('*',{count:'exact'}).eq('place_slug',slug).order('published_at',{ascending:false}).order('code').limit(6))):Promise.resolve(null),
  viewer,
  copy?have(copy.hoursSource):place.hours.length?start(bdb.rpc('dir_place_hours_source',{p_slug:slug})):Promise.resolve(null),
  eventsP,orderP,brandP,
  (RESERVATION_VERTICALS as readonly string[]).includes(vertical)&&(!copy||live!.reservation)?block('reservation',()=>db.rpc('dir_reservation_public_config',{p_slug:slug})):Promise.resolve(null),
  aboutP,offersP,manageReadP,businessP,photoMetaP,
  copy?have(copy.attributes):place.status==='published'?viewer.then(u=>bdb.rpc('dir_place_attribute_state',{p_slug:slug,p_actor:u?.id??null})):Promise.resolve(null),
  place.media.some(m=>m.kind==='photo')?Promise.resolve(null):placeIdP.then(id=>id?placeStreetViews([id],db):null),
  copy?have(copy.messages):place.status==='published'?claimP.then(c=>c.data?.claim_status==='claimed'&&c.data.id?block('messages',()=>db.rpc('dir_place_messaging_ok',{p_place:c.data!.id as string})):null):Promise.resolve(null),
  distributionP,brandFullP,reactionsP,ownReviewP,
 ]);
 const upcoming=events.error?[]:(events.data as PlaceEvent[]|null)??[];
 const orderLink=order.error?null:order.data as OrderLink|null,placeBrand=brand.error?null:brand.data as PlaceBrand|null;
 const reservationConfig=reservation&&!reservation.error?reservation.data as ReservationConfig|null:null;
 const unclaimed=claim.data?.claim_status==='unclaimed'&&place.status==='published';
 // Claim (2026-11-19, Yelp model): a compact link in the side card (after the tabs on phones); the flow and its benefits live in /negocios/<slug>/reclamar.
 const menuData=menu&&!menu.error?menu.data as PublicMenu|null:null;
 const placeListings=(listings?.data??[]).map(r=>mapPublicListing(r as Record<string,unknown>)).filter((l):l is PublicListing=>!!l);
 const loginHref=user?null:`${prefix}/login?redirect=${encodeURIComponent(`${prefix}/negocios/${slug}`)}`;
 const reportPrices=place.status==='published'&&vertical in PRICE_REPORT_KINDS;
 // «Mi empresa» shortcut (free, outside Pro): only the owner/managers of THIS claimed place see the shortcut (not Pro team members).
 const appUrl=(process.env.NEXT_PUBLIC_APP_URL||'https://contratacr.com').replace(/\/$/,'');
 const reviewData=reviews.data&&!reviews.error?reviews.data as PublicPlaceReviews:null;
 // «Lugares similares cerca» (2026-11-26 redesign): same section, nearest first (best rated when the place has no location).
 const section=placeSectionById(vertical),searchVertical=section&&(PLACE_SEARCH_VERTICALS as readonly string[]).includes(section.section)?section.section:null;
 const loc=place.location;
 const placeId=claim.data?.id as string|undefined;
 const manage=manageP;
 const managesHere=!!user&&businessList.some(p=>p.slug===slug);
 const branches=brandFull&&!brandFull.error&&brandFull.data&&!('mergedInto' in (brandFull.data as object))?nearestBranches((brandFull.data as PublicBrand).branches,slug,place.location,4):[];
 // Branch cards are rare (brands with several branches) and their extras are one read; the similar places stream below.
 const branchExtras=branches.length?await placeCardExtras(branches.map(b=>b.slug)):{};
 // «Vista de la calle» (Mapillary, CC BY-SA 4.0): only when the place has no photo of its own (dir_place_street_view, 543).
 const photoVertical=menuSectionOf(vertical,place.attributes.kind)??vertical;
 // 548: «¿Sabe si este lugar…?» — community-confirmed attributes and what this person already answered.
 const attrState=attrRes&&!attrRes.error?attrRes.data as AttrState|null:null;
 const reviewQuestions=(()=>{const out:string[]=[];for(;;){const k=nextAttrQuestion(vertical,place.attributes,attrState,out);if(!k)break;out.push(k);}return out;})();
 const ownStreetView=streetViews&&placeId?streetViews.get(placeId)??null:null;
 // Spread on purpose: PlacePage renders slots.streetView once place-page.tsx declares it (until then it is ignored).
 const streetViewSlot=ownStreetView?{streetView:<PlaceStreetView view={ownStreetView} en={en} placeName={place.name}/>}:{};
 const reviewNote=!isServiceReviewVertical(vertical)?undefined:vertical==='banking'
  ?(en?'Reviews may only describe attention and service (punctuality, treatment, cleanliness, waiting time). They are not about rates, fees, financial products or credit decisions, and ContrataCR gives no financial advice.'
   :'Las reseñas solo pueden describir la atención y el servicio (puntualidad, trato, limpieza, tiempo de espera). No tratan sobre tasas, comisiones, productos financieros ni decisiones de crédito, y ContrataCR no da asesoría financiera.')
  :(en?'Reviews may only describe attention and service (punctuality, treatment, cleanliness, waiting time). They are not about diagnoses, treatments or results, and ContrataCR gives no medical advice.'
   :'Las reseñas solo pueden describir la atención y el servicio (puntualidad, trato, limpieza, tiempo de espera). No tratan sobre diagnósticos, tratamientos ni resultados, y ContrataCR no da consejo médico.');
 const published=place.status==='published';
 // 581: claimed places with an active manager take messages and quote requests (the SQL checks it again on send).
 const takesMessages=published&&claim.data?.claim_status==='claimed'&&!managesHere&&!!messagingOk?.data;
 const aboutText=ownerAbout&&!ownerAbout.error&&typeof ownerAbout.data==='string'?ownerAbout.data:null;
 // «Desde» slot of the contact card: the lowest current fuel price per litre of a gas station (price data only, never invented).
 const fuelPrices=vertical==='fuel'&&prices.data&&!prices.error?(prices.data as PublicPriceCurrent).items.filter(i=>i.current&&i.item.unitBase==='l').map(i=>i.current!):[];
 const priceNote=fuelPrices.length?`${en?'From':'Desde'} ${proMoney(Math.min(...fuelPrices.map(o=>o.price)),en)} /${en?'liter':'litro'}`:null;
 // Owner 2026-11-27: no empty «Menú/Precios» tab — prices count only when at least one item has a price.
 const hasPrices=!!(prices.data&&!prices.error&&(prices.data as PublicPriceCurrent).items?.some(i=>i.current||i.lastKnown));
 const hasOffer=!!(menuData&&menuData.sections.length>0)||hasPrices||reportPrices||placeListings.length>0;
 // Phones: ← «Volver a resultados», the same on every profile (owner 2026-12-10). The shell paints the same bar
 // on the server (header pixel-stable on reload, 2026-11-27); SectionHeaderTitle keeps the back and «…» wiring.
 // Opened from a link, with nothing behind: the arrow goes to the list of the section, which is what the title says.
 const listPath=!DIRECTORY_LISTINGS_ENABLED&&(place.vertical.pathEs==='vehiculos'||place.vertical.pathEs==='inmuebles')?'/':`/${placeSectionPath(place)}`;
 const barTitle=en?'Back to results':'Volver a resultados';
 return <DirectoryShell section={{title:barTitle,menu:true}}><BusinessBackTitle title={barTitle} assistantTitle={en?'Back to assistant':'Volver al asistente'} fallbackHref={listPath}/>{published&&<DatosEstructurados datos={placeJsonLd(place,`${appUrl}${prefix}/negocios/${slug}`)}/>}<PlacePage place={place} locale={locale} hoursSource={hoursSource&&!hoursSource.error?hoursSource.data as string|null:null}
  orderLink={orderLink} brand={placeBrand} priceNote={priceNote} viewer={{signedIn:!!user,loginHref,isManager:!!manage}} claimable={unclaimed} photoMeta={photoMeta} attrState={attrState} menuManageHref={managesHere?(vertical==='restaurant'||vertical==='cafe_bar'?`${prefix}/dashboard/negocio/menu?lugar=${slug}`:`${prefix}/dashboard/negocio`):null} hasMenu={!!menuData&&menuData.sections.length>0} reservation={!!reservationConfig}
  photoSlot={published?<PlacePhotoUpload slug={slug} locale={locale} signedIn={!!user} loginHref={loginHref} isManager={!!manage} popover buttonClass={PAGE_CHIP} vertical={photoVertical}/>:null}
  saveSlot={published?<SaveToList slug={slug} locale={locale} signedIn={!!user} loginHref={loginHref} chipClass={PAGE_CHIP}/>:null}
  coverSaveSlot={published?<SaveToList slug={slug} locale={locale} signedIn={!!user} loginHref={loginHref} chipClass={PLACE_PHONE_CHIP}/>:null}
  slots={{
   ...streetViewSlot,
   ownerAbout:aboutText?<section aria-labelledby="place-owner-about" data-place-owner-about className="space-y-2">
     <h2 id="place-owner-about" className={BIZ.h2}>{en?'About the business':'Sobre el negocio'}</h2>
     <p className="ccr-justificado max-w-2xl whitespace-pre-line text-[15px] leading-7 text-[#334155] [overflow-wrap:anywhere]">{readableText(aboutText)}</p>
     <p className="text-xs text-[#68778d]">{en?'Written by the business.':'Escrito por el negocio.'}</p></section>:null,
   offers:published&&offersRes&&!offersRes.error&&Array.isArray(offersRes.data)&&offersRes.data.length?<PlaceOffers offers={offersRes.data as PublicOffer[]} locale={locale}/>:null,
   // Check-in only where it gives something (owner 2026-12-10, «¿se necesita?»): a place with an offer «al hacer check-in».
   checkin:published&&!managesHere&&offersRes&&!offersRes.error&&Array.isArray(offersRes.data)&&(offersRes.data as PublicOffer[]).some(o=>o.onCheckin)?<PlaceCheckin slug={slug} locale={locale} signedIn={!!user} loginHref={loginHref}/>:null,
   message:takesMessages?<PlaceMessageBox slug={slug} placeName={place.name} locale={locale} signedIn={!!user} loginHref={loginHref}/>:null,
   top:managesHere?<div data-place-manage className="flex flex-col gap-3 rounded-2xl border border-[#d7e1ea] bg-[#F7FAFC] p-4 text-[#162543] sm:flex-row sm:items-center sm:justify-between">
     <p className="text-sm">{en?'You manage this page. Update contact details, hours, menu, reservations and events for free.':'Usted administra esta ficha. Actualice gratis el contacto, el horario, el menú, las reservas y los eventos.'}</p>
     <a data-place-manage-link href={`${prefix}/dashboard/negocio`} className={cn(BIZ.primary,'shrink-0 text-sm')}>{en?'Manage this page':'Administrar esta ficha'}</a>
    </div>:null,
   reservation:reservationConfig?<PlaceReservation slug={slug} locale={locale} config={reservationConfig}/>:null,
   offer:hasOffer?<>
    {menuData&&menuData.sections.length>0&&<section aria-labelledby="place-menu-title" className="space-y-3">
     <h2 id="place-menu-title" className={BIZ.h2}>{en?'Menu':'Menú'}</h2>
     <p><a data-place-menu-link className={BIZ.secondary} href={`${prefix}/negocios/${slug}/menu`}>{en?'See the menu':'Ver el menú'}</a></p></section>}
    {hasPrices&&<PlacePrices prices={prices.data as PublicPriceCurrent} locale={locale}/>}
    {reportPrices&&<PlacePriceReport slug={slug} locale={locale} loginHref={loginHref} today={crTodayISO()}/>}
    {placeListings.length>0&&<PlaceListingsSection listings={placeListings} locale={locale} total={listings?.count??undefined}/>}
   </>:null,
   events:upcoming.length?<PlaceEvents events={upcoming} locale={locale}/>:null,
   // Q&A is not rendered on the place page (6ac114902), so its data is not fetched; the API and component stay.
   reviews:reviewData?<PlaceReviews slug={slug} locale={locale} placeName={place.name} vertical={photoVertical} questions={reviewQuestions} initial={reviewData} signedIn={!!user} manage={manage} note={reviewNote} distribution={distribution} reactions={reactions} own={ownReview}/>
    // A failed read is not «Todavía no hay reseñas» (2026-12-22): it says so and offers to reload.
    :<section id="resenas" data-place-reviews-failed className="space-y-3"><h2 className={BIZ.h2}>{en?'Reviews':'Reseñas'}</h2><LoadFailed className="py-6"/></section>,
   branches:branches.length&&placeBrand?<PlaceBranches brand={placeBrand} branches={branches} locale={locale} extras={branchExtras}/>:null,
   // Streamed below the fold (its own Suspense): the section search and its card extras never hold the first byte.
   similar:place.status==='published'&&searchVertical?<Suspense fallback={<SimilarPlacesSkeleton/>}><SimilarPlacesBlock slug={slug} locale={locale} verticalId={place.vertical.id} searchVertical={searchVertical} loc={loc}
    // Owner 2026-12-10: named after the section («Más restaurantes cerca»), not the generic «Negocios similares».
    title={loc?similarTitle(verticalName(place.vertical.id,en,place.vertical.nameEs),en):(en?`More in ${verticalName(place.vertical.id,true,place.vertical.nameEn)}`:`Más en ${verticalName(place.vertical.id,false,place.vertical.nameEs)}`)}
    moreHref={!DIRECTORY_LISTINGS_ENABLED&&(place.vertical.pathEs==='vehiculos'||place.vertical.pathEs==='inmuebles')?null:`${en?'/en':''}/${placeSectionPath(place)}`}/></Suspense>:null,
  }}/>{published&&!managesHere&&<><PlaceActivityBeacon slug={slug}/><PlaceContactNudge/></>}</DirectoryShell>;
}

/** «Restaurantes similares» (owner 2026-12-10, same wording as «Profesionales similares»): plural section names read as
 *  they are; the rest («Belleza», «Lavacar») as «Negocios similares». */
function similarTitle(name:string,en:boolean){
 const n=name.toLowerCase(),plural=/s$/.test(n.split(/[\s,]+/)[0]??"");
 return en?(plural?`Similar ${n}`:'Similar businesses'):(plural?`${name} similares`:'Negocios similares');
}

/** «Negocios similares cerca», streamed: the nearest places of the same kind (near-places.ts, kept half a day) and the card
 *  extras of the results. Nothing found, or a place without a position → nothing drawn. */
async function SimilarPlacesBlock({slug,locale,verticalId,searchVertical,loc,title,moreHref}:{slug:string;locale:string;verticalId:string;searchVertical:string;loc:PublicPlace['location'];title:string;moreHref:string|null}){
 const similar=loc?await nearPlaces(verticalId,loc,slug).catch(()=>[]):[];
 if(!similar.length)return null;
 const extras=await placeCardExtras(similar.map(i=>i.slug));
 return <PlaceSimilar locale={locale} sectionPath={searchVertical} places={similar.map(item=>({item,photo:extras[item.slug]?.photo??null,logo:extras[item.slug]?.logo??null,streetView:extras[item.slug]?.streetView??null}))} title={title} moreHref={moreHref}/>;
}
function SimilarPlacesSkeleton(){
 return <div aria-hidden="true" className="space-y-4" data-similar-skeleton><Skeleton className="h-7 w-64 rounded-lg"/><div className="flex gap-3 overflow-hidden">{[0,1,2].map(i=><Skeleton key={i} className="h-56 w-64 shrink-0 rounded-2xl"/>)}</div></div>;
}
