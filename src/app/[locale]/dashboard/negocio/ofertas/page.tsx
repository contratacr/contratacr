import type {Metadata} from 'next';
import {businessPage} from '@/lib/directory/business-page';
import {BusinessNav} from '@/components/directory/business-nav';
import {UnsavedChanges} from '@/components/directory/unsaved-changes';
import {BusinessPlaceSwitch} from '@/components/directory/business-place-switch';
import {BusinessOffersEditor} from '@/components/directory/business-offers-editor';
import {ClaimPlaceNextStep} from '@/components/pro/place-next-step';

// Yelp parity Y39 (migration 603): «Mi negocio › Ofertas» of the claimed place (?lugar=<slug>). Free; never affects order.
export const dynamic='force-dynamic';
export const metadata:Metadata={robots:{index:false,follow:false}};
export default async function BusinessOffersRoute({params,searchParams}:{params:Promise<{locale:string}>;searchParams:Promise<{lugar?:string}>}){
 const {locale}=await params,{lugar}=await searchParams;
 const {user,places,sections,prefix,en}=await businessPage(locale,'/ofertas');
 const place=places.find(p=>p.slug===lugar)??places[0];
 return <main id="contenido" data-business-offers-page={place?.slug} className="mx-auto max-w-4xl space-y-5 px-4 py-6 text-[#162543] sm:py-10">
  <BusinessNav locale={locale} current="offers" sections={sections}/>
  <UnsavedChanges actor={user.id} parts={['offers']} locale={locale}/>
  <div className="space-y-2">
   <h1 className="text-2xl font-bold">{en?'Promotions':'Promociones'}</h1>
   <p className="text-slate-700">{en?'Publish promotions for your customers. They show on your page and in the "Promotions" filter. They are free and never change the order of results.':'Publique promociones para sus clientes. Se muestran en su ficha y en el filtro "Promociones". Son gratis y nunca cambian el orden de los resultados.'}</p>
  </div>
  {!place?<div data-business-no-place><ClaimPlaceNextStep locale={locale} intro={{es:'Primero reclame su negocio. Luego podrá publicar promociones aquí.',en:'First claim your business. Then you can publish promotions here.'}}/></div>:<>
   <BusinessPlaceSwitch locale={locale} places={places} current={place.slug} base={prefix+'/dashboard/negocio/ofertas'}/>
   <BusinessOffersEditor key={place.id} locale={locale} expectedActor={user.id} placeId={place.id}/>
  </>}
 </main>;
}
