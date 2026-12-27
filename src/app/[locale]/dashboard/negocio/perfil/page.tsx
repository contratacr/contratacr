import type {Metadata} from 'next';
import {businessPage} from '@/lib/directory/business-page';
import {BusinessNav} from '@/components/directory/business-nav';
import {UnsavedChanges} from '@/components/directory/unsaved-changes';
import {BusinessProfileEditor} from '@/components/directory/business-profile-editor';
import {BusinessAboutEditor} from '@/components/directory/business-about-editor';
import {BusinessAttributesEditor} from '@/components/directory/business-attributes-editor';
import {BusinessUnsavedGuard} from '@/components/directory/business-unsaved';
import {ClaimPlaceNextStep} from '@/components/pro/place-next-step';

// Launch without Pro (2026-11-18): contact data and opening hours of a claimed place (owner/managers, free).
// 2026-11-28 (Yelp parity Y35): plus «Sobre el negocio» (BusinessAboutEditor, migration 581).
// Writes go through /api/negocio/perfil (SQL dir_owner_place_update). ?lugar=<slug> picks the place.
export const dynamic='force-dynamic';
export const metadata:Metadata={robots:{index:false,follow:false}};
export default async function BusinessProfileRoute({params,searchParams}:{params:Promise<{locale:string}>;searchParams:Promise<{lugar?:string}>}){
 const {locale}=await params,{lugar}=await searchParams;
 const {user,places,sections,en}=await businessPage(locale,'/perfil');
 const place=places.find(p=>p.slug===lugar)??places[0];
 return <main id="contenido" data-business-profile-page className="mx-auto max-w-4xl space-y-4 px-4 py-6 text-[#162543] sm:py-10">
  <BusinessNav locale={locale} current="profile" sections={sections}/>
  <UnsavedChanges actor={user.id} parts={['about','hours','attributes']} locale={locale}/>
  <h1 className="text-2xl font-bold">{en?'Contact, hours and description':'Contacto, horario y descripción'}</h1>
  <p className="text-slate-700">{en?'What you save here appears on your public page right away. To change the name, section or location, use "Report a problem" on your page.':'Lo que guarde aquí aparece de inmediato en su ficha pública. Para cambiar el nombre, la sección o la ubicación, use "Reportar un problema" en su ficha.'}</p>
  {place?.status==='draft'&&<p data-business-profile-pending className="rounded-xl border border-amber-200 bg-amber-50 p-3 text-sm text-amber-950">{en?'This business is pending verification: only you can see it until it is published. Verify the phone from "My business".':'Este negocio está pendiente de verificación: solo usted lo ve hasta que se publique. Verifique el teléfono desde "Mi negocio".'}</p>}
  {place?<><BusinessProfileEditor key={place.id} locale={locale} expectedActor={user.id} places={places.map(p=>({id:p.id,slug:p.slug,name:p.name}))} placeId={place.id}/>
   <BusinessAboutEditor key={'about-'+place.id} locale={locale} expectedActor={user.id} placeId={place.id}/>
   <BusinessAttributesEditor key={'attrs-'+place.id} locale={locale} expectedActor={user.id} placeId={place.id}/><BusinessUnsavedGuard/></>
   :<div data-business-no-place><ClaimPlaceNextStep locale={locale} intro={{es:'Primero reclame su negocio. Luego podrá editar su contacto y horario aquí.',en:'First claim your business. Then you can edit its contact details and hours here.'}}/></div>}
 </main>;
}
