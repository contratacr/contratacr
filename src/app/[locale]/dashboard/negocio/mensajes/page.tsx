import type {Metadata} from 'next';
import {businessPage} from '@/lib/directory/business-page';
import {BusinessNav} from '@/components/directory/business-nav';
import {BusinessPlaceSwitch} from '@/components/directory/business-place-switch';
import {PlaceThreads} from '@/components/directory/place-threads';
import {ClaimPlaceNextStep} from '@/components/pro/place-next-step';

// Yelp parity Y20/Y21/Y33 (migration 581): «Mi negocio › Mensajes». Messages and quote requests that customers sent from
// the public page, and the private conversations the business started from a review. In-app only (no e-mail, SMS or push).
// ?lugar=<slug> picks the place; ?conversacion=<id> opens one (the in-app notice links there).
export const dynamic='force-dynamic';
export const metadata:Metadata={robots:{index:false,follow:false}};
export default async function BusinessMessagesRoute({params,searchParams}:{params:Promise<{locale:string}>;searchParams:Promise<{lugar?:string;conversacion?:string}>}){
 const {locale}=await params,{lugar,conversacion}=await searchParams;
 const {user,db,places,sections,prefix,en}=await businessPage(locale,'/mensajes');
 // A notice link carries only the conversation: open the place it belongs to.
 const fromThread=!lugar&&conversacion&&/^[0-9a-f-]{36}$/i.test(conversacion)?(await db.from('dir_place_threads').select('place_id').eq('id',conversacion).maybeSingle()).data?.place_id as string|undefined:undefined;
 const place=places.find(p=>p.slug===lugar)??places.find(p=>p.id===fromThread)??places[0];
 return <main id="contenido" data-business-messages-page={place?.slug} className="mx-auto max-w-4xl space-y-5 px-4 py-6 text-[#162543] sm:py-10">
  <BusinessNav locale={locale} current="messages" sections={sections}/>
  <div className="space-y-2">
   <h1 className="text-2xl font-bold">{en?'Messages and quotes':'Mensajes y cotizaciones'}</h1>
   <p className="text-slate-700">{en?'Customers write to you and ask for quotes from your public page. Reply here; they will see it in ContrataCR.':'Los clientes le escriben y le piden cotizaciones desde su ficha pública. Responda aquí; lo verán en ContrataCR.'}</p>
  </div>
  {!place?<div data-business-no-place><ClaimPlaceNextStep locale={locale} intro={{es:'Primero reclame su negocio. Luego recibirá aquí los mensajes de sus clientes.',en:'First claim your business. Then you will receive your customers\' messages here.'}}/></div>:<>
   <BusinessPlaceSwitch locale={locale} places={places} current={place.slug} base={prefix+'/dashboard/negocio/mensajes'}/>
   <PlaceThreads key={`${place.id}:${conversacion??''}`} locale={locale} side="business" listUrl={`/api/negocio/mensajes?placeId=${place.id}`} expectedActor={user.id} initialThread={conversacion??null}/>
  </>}
 </main>;
}
