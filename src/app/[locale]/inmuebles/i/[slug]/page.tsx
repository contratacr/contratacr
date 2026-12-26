import type {Metadata} from 'next';
import {DIRECTORY_LISTINGS_ENABLED,DIR_ENABLED} from '@/lib/directory/feature-flags';
import {tarjetaSocial} from '@/lib/seo/imagen-social';
import {alternativasDeIdioma} from '@/lib/seo/alternates';
import {notFound,permanentRedirect} from 'next/navigation';
import {createAdminClient} from '@/lib/supabase/admin';
import {readListings} from '@/lib/directory/d1/listings';
import {codeFromSegment,formatMoney,listingPath,mapPublicListing,mapPublicPhotos,PROPERTY_TYPE_LABELS,type PublicPropertyListing} from '@/lib/directory/listing-public';
import {listingPhotoUrl} from '@/lib/directory/listing-photo-url';
import {ListingClient} from '@/components/directory/listing-client';
import {DirectoryShell} from '@/components/directory/directory-shell';
import {SectionHeaderTitle} from '@/components/mobile/section-header-title';
import {getTranslations} from 'next-intl/server';

// LOCAL PRO ONLY (R1, development only like /negocios): /inmuebles/i/<slug>-<code>. Public coordinates are always fuzzed by SQL.
async function load(segment:string){
 const code=codeFromSegment(segment);if(!code)return null;
 const result=await readListings(createAdminClient()).rpc('dir_listing_public',{p_code:code});
 if(result.error||!result.data)return null;
 // Photos: the private bucket is served by /api/anuncios/foto/<id> (only while the listing is public).
 const listing=mapPublicListing(result.data as Record<string,unknown>,mapPublicPhotos((result.data as Record<string,unknown>).photos,listingPhotoUrl));
 return listing?.vertical==='inmuebles'?listing as PublicPropertyListing:null;
}
export const dynamic='force-dynamic';
export async function generateMetadata({params}:{params:Promise<{locale:string;slug:string}>}):Promise<Metadata>{
 if(!DIR_ENABLED||!DIRECTORY_LISTINGS_ENABLED)return {};
 const {locale,slug}=await params,listing=await load(slug),en=locale==='en';
 if(!listing)return {title:en?'Listing not available':'Anuncio no disponible',robots:{index:false,follow:false}};
 const path=listingPath(listing,'es'),type=PROPERTY_TYPE_LABELS[listing.propertyType]?.[en?'en':'es']??'';
 const description=`${type} · ${listing.operation==='rent'?(en?'For rent':'Alquiler'):(en?'For sale':'Venta')} · ${formatMoney(listing.priceMinor,listing.currency,locale)}${listing.adminArea2?' · '+listing.adminArea2:''}`;
 return {title:listing.title,description,alternates:alternativasDeIdioma(locale,path),...tarjetaSocial(locale,listing.title,description,path),
  robots:{index:listing.status==='published',follow:true}};
}
export default async function PropertyListingRoute({params}:{params:Promise<{locale:string;slug:string}>}){
 // Classified listings are OFF by owner decision (feature-flags.ts): 404 while the flag is off.
 if(!DIR_ENABLED||!DIRECTORY_LISTINGS_ENABLED)notFound();
 const {locale,slug}=await params,listing=await load(slug);if(!listing)notFound();
 const path=listingPath(listing,locale);if(!path.endsWith('/'+slug))permanentRedirect(path);
 const title=(await getTranslations({locale,namespace:'directoryRoutes'}))('propertiesTitle');
 return <DirectoryShell section={{title:title}}><SectionHeaderTitle title={title} fallbackHref="/inmuebles" tambienEnLaWeb/><ListingClient listing={listing} locale={locale} path={path} financing={null}/></DirectoryShell>;
}
