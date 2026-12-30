import {logoUrl} from '@/lib/files/logos';
import type {Metadata} from 'next';
import {notFound,redirect} from 'next/navigation';
import {ChevronLeft,MapPin} from 'lucide-react';
import {cn} from '@/lib/utils';
import {ProfileIdentityName} from '@/components/professionals/profile-identity-name';
import {createAdminClient} from '@/lib/supabase/admin';
import {createClient} from '@/lib/supabase/server';
import {safeGetUser} from '@/lib/supabase/get-user';
import {DirectoryShell} from '@/components/directory/directory-shell';
import {SectionHeaderTitle} from '@/components/mobile/section-header-title';
import {PlaceClaim} from '@/components/directory/place-claim';
import {BIZ,ring} from '@/components/directory/biz-ui';
import {PlaceSectionAvatar} from '@/components/directory/place-section-avatar';
import {placeSlugSchema} from '@/lib/directory/schemas';
import {readArea} from '@/lib/data-d1';
import {readBusiness} from '@/lib/directory/d1/business';
import {claimsOnTheirWay,claimToFinish} from '@/lib/directory/open-claims';
import {DIR_CLAIM_SMS_ENABLED,healthKindPublic,DIR_ENABLED} from '@/lib/directory/feature-flags';
import type {ClaimOptions} from '@/lib/directory/claim-schemas';
import type {PublicPlace} from '@/lib/directory/types';
import {PRO_PUBLIC_ENABLED} from '@/lib/pro/enabled';

// /negocios/<slug>/reclamar (2026-11-19, Yelp model): the claim flow on its own page, with the section's benefits
// (place-verticals.ts claimBenefits). The place page keeps only a compact «Reclamar este negocio gratis» row.
// One linear flow (owner 2026-12-07): signed out → straight to sign-in ONCE (server redirect, no second «Inicie sesión»
// screen), whose ?redirect= is this same page (slug validated above, rutaInternaSegura on the login side); signed in →
// «Paso 1 de 3» (choose how to verify) → «Paso 2 de 3» (code) → «Paso 3 de 3» (confirmation).
// Choices and rules are those of PlaceClaim (e-mail on the place, website-domain e-mail, staff review; SMS behind its
// flags). A place that is not published or already has a manager goes back to its page. Never indexed.
export const dynamic='force-dynamic';
async function load(slug:string){
 if(!placeSlugSchema.safeParse(slug).success)return null;
 const result=await readBusiness(createAdminClient()).rpc('dir_place_public',{p_slug:slug});
 if(result.error||!result.data)return null;
 const place=result.data as PublicPlace;
 return place.vertical?.id==='health'&&!healthKindPublic(place.attributes?.kind)?null:place;
}
export async function generateMetadata({params}:{params:Promise<{locale:string;slug:string}>}):Promise<Metadata>{
 if(!DIR_ENABLED)return {};
 const {locale,slug}=await params,place=await load(slug),en=locale==='en';
 return {title:place?(en?`Claim ${place.name}`:`Reclamar ${place.name}`):(en?'Place not available':'Lugar no disponible'),robots:{index:false,follow:false}};
}
export default async function PlaceClaimRoute({params}:{params:Promise<{locale:string;slug:string}>}){
 if(!DIR_ENABLED)notFound();
 const {locale,slug}=await params,place=await load(slug);if(!place)notFound();
 const en=locale==='en',prefix=en?'/en':'',db=createAdminClient(),t=(es:string,english:string)=>en?english:es;
 const back=`${prefix}/negocios/${slug}`;
 const [claim,user]=await Promise.all([readArea('resenas',db).from('dir_places').select('claim_status').eq('slug',slug).maybeSingle(),createClient().then(safeGetUser)]);
 // The person who left the code half way comes back to that step (the button in «Mi negocio»); nobody else sees that there is a claim.
 const pending=user&&place.status==='published'&&claim.data?.claim_status==='claim_pending'?await claimToFinish(db,user.id,slug):null;
 if(place.status!=='published'||claim.data?.claim_status!=='unclaimed'&&!pending)redirect(back);
 // They already sent their claim, and it is on its way: the same as when it is under review.
 if(user&&(await claimsOnTheirWay(user.id)).some(c=>c.slug===slug))redirect(back);
 if(!user)redirect(`${prefix}/login?redirect=${encodeURIComponent(`${prefix}/negocios/${slug}/reclamar`)}`);
 const options=await db.rpc('dir_claim_options',{p_slug:slug});
 const o=!options.error&&options.data?options.data as ClaimOptions:null;
 const choices={emailListed:o?.emailListed??null,websiteHost:o?.websiteHost??null,sms:DIR_CLAIM_SMS_ENABLED&&!!o?.smsEnabled&&!!o?.phoneListed};
 const area=[place.address.locality??place.address.adminArea2,place.address.adminArea1].filter(Boolean).join(', ');
 // Phones (owner 2026-11-27): the same «← Reclamar negocio» bar as the place page, painted by the server (no jump on
 // hydrate); the arrow goes back to the listing. The in-page back link stays only from lg, where the bar does not exist.
 const barTitle=t('Reclamar negocio','Claim business');
 return <DirectoryShell section={{title:barTitle,pasos:{paso:pending?2:1,total:3}}}><SectionHeaderTitle title={barTitle} fallbackHref={`/negocios/${slug}`} volverSiempreA tambienEnLaWeb/><main id="contenido" data-place-claim-page={slug} className="mx-auto max-w-3xl space-y-6 px-4 pb-12 pt-4 text-[#162543] sm:px-6 lg:pt-8">
  <a href={back} data-place-claim-back className={`min-h-11 items-center gap-1 text-sm font-semibold text-[#007fae] hover:underline max-lg:hidden lg:inline-flex ${ring}`}><ChevronLeft aria-hidden="true" className="h-4 w-4"/>{t('Volver a la ficha','Back to the listing')}</a>
  <header className={cn(BIZ.card,'flex items-center gap-3 p-4 sm:gap-5 sm:p-6')}>
   <PlaceSectionAvatar verticalId={place.vertical.id} name={place.name} logo={logoUrl(place.media?.find(m=>m.kind==='logo')?.url??'')||undefined}/>
   <div className="min-w-0 flex-1"><ProfileIdentityName name={t(`Reclamar "${place.name}"`,`Claim "${place.name}"`)}/>
    {area&&<p className="mt-1.5 flex items-center gap-1 text-[12.5px] text-[#68778d]"><MapPin aria-hidden="true" className="h-3.5 w-3.5 shrink-0"/>{area}</p>}</div>
  </header>
  <PlaceClaim slug={slug} locale={locale} choices={choices} vertical={place.vertical.id} proEnabled={PRO_PUBLIC_ENABLED} pending={pending}/>
 </main></DirectoryShell>;
}
