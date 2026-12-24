import type {Metadata} from 'next';
import {rutaDeImagenDeSeccion,tarjetaSocial} from '@/lib/seo/imagen-social';
import {alternativasDeIdioma} from '@/lib/seo/alternates';
import {notFound} from 'next/navigation';
import {PlacesSectionHome} from '@/components/directory/places-section-home';
import type {SearchPageParams} from '@/lib/directory/search-server';
import {startSectionPage} from '@/lib/directory/section-page-data';
import {DIR_ENABLED} from '@/lib/directory/feature-flags';

// LOCAL PRO ONLY (multivertical F6, development only like /negocios): section page /mercados-y-carnicerias (2026-11-26, OSM import, migration 537; place-verticals.ts). dir_search with the section
// fixed by the page; plain GET filters; order never depends on payment (/como-ordenamos).
export const dynamic='force-dynamic';
export async function generateMetadata({params,searchParams}:{params:Promise<{locale:string}>;searchParams:Promise<Record<string,string|string[]|undefined>>}):Promise<Metadata>{
 if(!DIR_ENABLED)return {};
 const {locale}=await params,en=locale==='en',path='/mercados-y-carnicerias';
 const title=en?'Markets and butchers in Costa Rica':'Mercados y carnicerías en Costa Rica',description=en?'Butchers, fish markets, municipal markets and farmers markets in Costa Rica, with hours and phone.':'Carnicerías, pescaderías, mercados municipales y ferias del agricultor de Costa Rica, con horario y teléfono.';
 // Search/filter results (any query parameter: province, open now, page…) stay out of the index; the plain section is indexed.
 const filtered=Object.keys(await searchParams).length>0;
 return {title:`${title} | ContrataCR`,description,...(filtered?{robots:{index:false,follow:true}}:{}),alternates:alternativasDeIdioma(locale,path),...tarjetaSocial(locale,title,description,rutaDeImagenDeSeccion('mercados-y-carnicerias'))};
}
export default async function SectionRoute({params,searchParams}:{params:Promise<{locale:string}>;searchParams:Promise<SearchPageParams>}){
 if(!DIR_ENABLED)notFound();
 const {locale}=await params,sp=await searchParams,en=locale==='en',basePath=(en?'/en':'')+'/mercados-y-carnicerias';
 const data=startSectionPage('mercados-y-carnicerias',sp,{defaultSort:'best_rated'});
 return <PlacesSectionHome section="mercados-y-carnicerias" locale={locale} data={data} basePath={basePath}/>;
}
