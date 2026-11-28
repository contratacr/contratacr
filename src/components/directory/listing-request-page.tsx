import 'server-only';
import {notFound,permanentRedirect,redirect} from 'next/navigation';
import {DIRECTORY_LISTINGS_ENABLED,DIR_ENABLED} from '@/lib/directory/feature-flags';
import {createAdminClient} from '@/lib/supabase/admin';
import {createClient} from '@/lib/supabase/server';
import {safeGetUser} from '@/lib/supabase/get-user';
import {codeFromSegment,listingPath,mapPublicListing} from '@/lib/directory/listing-public';
import {ACTION_TO_KIND,kindAllowed} from '@/lib/directory/listing-requests';
import {DirectoryShell} from '@/components/directory/directory-shell';
import {ListingRequestForm} from '@/components/directory/listing-request-form';
import {SafetyNotice,secondaryButton,tr} from '@/components/directory/listing-detail-parts';
import Link from 'next/link';
import {prefijoDeIdioma} from '@/lib/prefijo-de-idioma';

/**
 * Multivertical V5 (2026-11-28): /vehiculos/v/<slug>-<code>/solicitar?accion=interes|prueba and
 * /inmuebles/i/<slug>-<code>/solicitar?accion=interes|visita. Needs a session (login returns here). A reserved listing
 * shows a notice instead of the form (the database refuses requests on it too). noindex: it is a form, not content.
 */
export async function ListingRequestPage({vertical,locale,slug,accion}:{vertical:'vehiculos'|'inmuebles';locale:string;slug:string;accion:string|undefined}){
 if(!DIR_ENABLED||!DIRECTORY_LISTINGS_ENABLED)notFound();
 const code=codeFromSegment(slug);if(!code)notFound();
 const result=await createAdminClient().rpc('dir_listing_public',{p_code:code});
 if(result.error||!result.data)notFound();
 const listing=mapPublicListing(result.data as Record<string,unknown>);
 if(!listing||listing.vertical!==vertical)notFound();
 const kind=ACTION_TO_KIND[accion??'interes'];if(!kind||!kindAllowed(kind,vertical))notFound();
 const back=listingPath(listing,locale),here=`${back}/solicitar?accion=${accion??'interes'}`;
 if(!back.endsWith('/'+slug))permanentRedirect(`${back}/solicitar?accion=${accion??'interes'}`);
 const db=await createClient(),user=await safeGetUser(db);
 if(!user)redirect(`${prefijoDeIdioma(locale)}/login?redirect=${encodeURIComponent(here)}`);
 const t=tr(locale);
 const profile=await createAdminClient().from('profiles').select('full_name').eq('id',user.id).maybeSingle();
 return <DirectoryShell><main id="contenido" className="mx-auto w-full max-w-xl px-4 py-6 sm:py-10">
  {listing.status==='reserved'
   ?<div className="space-y-4 text-[#162543]" data-listing-request-reserved>
     <h1 className="text-2xl font-extrabold">{t('Anuncio reservado','Listing reserved')}</h1>
     <SafetyNotice><p>{t('El vendedor marcó este anuncio como reservado y por ahora no recibe solicitudes.','The seller marked this listing as reserved and it is not taking requests for now.')}</p></SafetyNotice>
     <Link href={back} className={secondaryButton}>{t('Volver al anuncio','Back to the listing')}</Link>
    </div>
   :<ListingRequestForm code={listing.code} kind={kind} title={listing.title} backHref={back} locale={locale} vehicle={vertical==='vehiculos'}
     rent={listing.vertical==='inmuebles'&&listing.operation==='rent'} defaultName={(profile.data?.full_name as string|null)??''} email={user.email??''}/>}
 </main></DirectoryShell>;
}
