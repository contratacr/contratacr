import type {Metadata} from 'next';
import {businessPage} from '@/lib/directory/business-page';
import {BusinessNav} from '@/components/directory/business-nav';
import {UnsavedChanges} from '@/components/directory/unsaved-changes';
import {PlaceTools} from '@/components/pro/place-tools';

// Launch without Pro (2026-11-18): events (public /eventos, staff-moderated) and the «Pedir» link-out of a claimed
// place, free for its owner/managers, through /api/negocio/lugar. Brand information stays with staff-approved brand
// owners (not offered here).
export const dynamic='force-dynamic';
export const metadata:Metadata={robots:{index:false,follow:false}};
export default async function BusinessPlaceToolsRoute({params,searchParams}:{params:Promise<{locale:string}>;searchParams:Promise<{lugar?:string|string[]}>}){
 const {locale}=await params,{lugar}=await searchParams;
 const {user,sections,en}=await businessPage(locale,'/lugar');
 return <main id="contenido" data-place-tools-page data-business-place-page className="mx-auto max-w-4xl space-y-4 px-4 py-6 text-[#162543] sm:py-10">
  <BusinessNav locale={locale} current="place" sections={sections}/>
  <UnsavedChanges actor={user.id} parts={['events']} locale={locale}/>
  <h1 className="text-2xl font-bold">{en?'Events and "Order" button':'Eventos y botón "Pedir"'}</h1>
  <p className="text-slate-700">{en?'Publish events on the ':'Publique eventos en la '}<a className="font-semibold text-[#0083b0] underline focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#009FD9]" href={`${en?'/en':''}/eventos`}>{en?'Events page':'página de Eventos'}</a>{en?' and add one way to order from your own channel. Order and visibility never depend on payment.':' y agregue una forma de pedir por su propio canal. El orden y la visibilidad nunca dependen de pagos.'}</p>
  <PlaceTools locale={locale} expectedActor={user.id} endpoint="/api/negocio/lugar" brandEndpoint={null} initialPlace={typeof lugar==='string'?lugar:undefined}/>
 </main>;
}
