import type {Metadata} from 'next';
import {DIRECTORY_LISTINGS_ENABLED,DIR_ENABLED} from '@/lib/directory/feature-flags';
import {tarjetaSocial} from '@/lib/seo/imagen-social';
import {alternativasDeIdioma} from '@/lib/seo/alternates';
import {notFound,permanentRedirect} from 'next/navigation';
import {createAdminClient} from '@/lib/supabase/admin';
import {readListings} from '@/lib/directory/d1/listings';
import {codeFromSegment,mapDeclaredFinancing,formatMoney,listingPath,mapPublicListing,mapPublicPhotos,type PublicVehicleListing} from '@/lib/directory/listing-public';
import {listingPhotoUrl} from '@/lib/directory/listing-photo-url';
import {ListingClient} from '@/components/directory/listing-client';
import {DirectoryShell} from '@/components/directory/directory-shell';
import {SectionHeaderTitle} from '@/components/mobile/section-header-title';
import {getTranslations} from 'next-intl/server';

// LOCAL PRO ONLY (V4, development only like /negocios): /vehiculos/v/<slug>-<code>. The code is authoritative; a stale
// slug redirects to the canonical one. dir_listing_public only returns public data (no ids, plate, VIN, exact point).
async function load(segment:string){
 const code=codeFromSegment(segment);if(!code)return null;
 const result=await readListings(createAdminClient()).rpc('dir_listing_public',{p_code:code});
 if(result.error||!result.data)return null;
 // Photos: the private bucket is served by /api/anuncios/foto/<id> (only while the listing is public).
 const listing=mapPublicListing(result.data as Record<string,unknown>,mapPublicPhotos((result.data as Record<string,unknown>).photos,listingPhotoUrl));
 return listing?.vertical==='vehiculos'?{listing:listing as PublicVehicleListing,financing:mapDeclaredFinancing((result.data as Record<string,unknown>).financing)}:null;
}
export const dynamic='force-dynamic';
export async function generateMetadata({params}:{params:Promise<{locale:string;slug:string}>}):Promise<Metadata>{
 if(!DIR_ENABLED||!DIRECTORY_LISTINGS_ENABLED)return {};
 const {locale,slug}=await params,listing=(await load(slug))?.listing,en=locale==='en';
 if(!listing)return {title:en?'Listing not available':'Anuncio no disponible',robots:{index:false,follow:false}};
 const path=listingPath(listing,'es'),description=`${listing.makeName} ${listing.modelName} ${listing.year} · ${formatMoney(listing.priceMinor,listing.currency,locale)}${listing.adminArea1?' · '+listing.adminArea1:''}`;
 return {title:listing.title,description,alternates:alternativasDeIdioma(locale,path),...tarjetaSocial(locale,listing.title,description,path),
  robots:{index:listing.status==='published',follow:true}};
}
export default async function VehicleListingRoute({params}:{params:Promise<{locale:string;slug:string}>}){
 // Classified listings are OFF by owner decision (feature-flags.ts): 404 while the flag is off.
 if(!DIR_ENABLED||!DIRECTORY_LISTINGS_ENABLED)notFound();
 const {locale,slug}=await params,loaded=await load(slug);if(!loaded)notFound();
 const path=listingPath(loaded.listing,locale);if(!path.endsWith('/'+slug))permanentRedirect(path);
 // Financing declared by the dealer (dir_listing_public.financing, < 180 days); always shown with the fixed notice.
 const title=(await getTranslations({locale,namespace:'directoryRoutes'}))('vehiclesTitle');
 return <DirectoryShell section={{title:title}}><SectionHeaderTitle title={title} fallbackHref="/vehiculos" tambienEnLaWeb/><ListingClient listing={loaded.listing} locale={locale} path={path} financing={loaded.financing}/></DirectoryShell>;
}
