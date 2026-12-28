import type {Metadata} from 'next';
import {notFound} from 'next/navigation';
import {DirectoryShell} from '@/components/directory/directory-shell';
import {SectionHeaderTitle} from '@/components/mobile/section-header-title';
import {AskBusinessesForm} from '@/components/directory/ask-businesses-form';
import {ASK_BUSINESSES_ENABLED} from '@/lib/directory/feature-flags';
import {ASK_QUESTION_MAX,askCanton,isAskRubro} from '@/lib/directory/ask-businesses';
import {askReach} from '@/lib/directory/ask-businesses-server';
import {createClient} from '@/lib/supabase/server';
import {knownPerson} from '@/lib/supabase/get-user';
import {createAdminClient} from '@/lib/supabase/admin';

export const dynamic='force-dynamic';
export async function generateMetadata({params}:{params:Promise<{locale:string}>}):Promise<Metadata>{
 if(!ASK_BUSINESSES_ENABLED)return {};
 const en=(await params).locale==='en';
 return {title:en?'Ask the businesses':'Preguntar a los negocios',robots:{index:false,follow:false}};
}
export default async function AskBusinessesPage({params,searchParams}:{params:Promise<{locale:string}>;searchParams:Promise<Record<string,string|string[]|undefined>>}){
 if(!ASK_BUSINESSES_ENABLED)notFound();
 const [{locale},query]=await Promise.all([params,searchParams]),en=locale==='en';
 const rubro=isAskRubro(query.rubro)?query.rubro:'',canton=typeof query.canton==='string'&&askCanton(query.canton)?query.canton:'';
 const user=await knownPerson(await createClient());
 // With the kind and the canton already in the address, the count comes with the page.
 const reach=rubro&&canton?await askReach(createAdminClient(),rubro,canton,user?.id??null).catch(()=>null):null;
 const title=en?'Ask the businesses':'Preguntar a los negocios';
 return <DirectoryShell section={{title}}><SectionHeaderTitle title={title} fallbackHref="/" tambienEnLaWeb/>
  <main id="contenido" className="mx-auto w-full max-w-xl space-y-5 px-4 py-6 text-[#162543] sm:py-10">
   <h1 className="hidden text-2xl font-extrabold lg:block">{title}</h1>
   <AskBusinessesForm locale={en?'en':'es'} signedIn={!!user} start={{rubro,canton,question:typeof query.que==='string'?query.que.slice(0,ASK_QUESTION_MAX):'',reach}}/>
  </main>
 </DirectoryShell>;
}
