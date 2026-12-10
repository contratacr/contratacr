import type {Metadata} from 'next';
import {notFound,redirect} from 'next/navigation';
import {createClient} from '@/lib/supabase/server';
import {safeGetUser} from '@/lib/supabase/get-user';
import {DIR_ENABLED} from '@/lib/directory/feature-flags';
import {prefijoDeIdioma} from '@/lib/prefijo-de-idioma';
import {DirectoryShell} from '@/components/directory/directory-shell';
import {SectionHeaderTitle} from '@/components/mobile/section-header-title';
import {PlaceThreads} from '@/components/directory/place-threads';

// Yelp parity Y20/Y21 (migration 581): «Mis mensajes», the person's conversations with businesses of the directory
// (messages, quote requests and private messages a business sent about a review). Directory on only; in-app only.
export const dynamic='force-dynamic';
export const metadata:Metadata={robots:{index:false,follow:false}};
export default async function MyBusinessMessagesRoute({params,searchParams}:{params:Promise<{locale:string}>;searchParams:Promise<{conversacion?:string}>}){
 if(!DIR_ENABLED)notFound();
 const {locale}=await params,{conversacion}=await searchParams,prefix=prefijoDeIdioma(locale),en=locale==='en';
 const user=await safeGetUser(await createClient());
 if(!user)redirect(prefix+'/login?redirect='+encodeURIComponent(prefix+'/mis-mensajes'+(conversacion?`?conversacion=${conversacion}`:'')));
 const title=en?'My messages':'Mis mensajes';
 return <DirectoryShell section={{title}}><SectionHeaderTitle title={title} fallbackHref="/dashboard/profesional?tab=mis_mensajes" tambienEnLaWeb/><main id="contenido" data-my-messages-page className="mx-auto max-w-3xl space-y-5 px-4 py-6 text-[#162543] sm:py-10">
  <div className="space-y-2">
   <h1 className="text-2xl font-bold">{en?'My messages with businesses':'Mis mensajes con negocios'}</h1>
   <p className="text-slate-700">{en?'Your messages and quote requests to businesses of the directory, and their replies.':'Sus mensajes y solicitudes de cotización a negocios del directorio, y sus respuestas.'}</p>
  </div>
  <PlaceThreads locale={locale} side="customer" listUrl="/api/mis-mensajes" expectedActor={user.id} initialThread={conversacion??null}/>
 </main></DirectoryShell>;
}
