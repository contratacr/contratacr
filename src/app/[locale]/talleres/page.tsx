import type {Metadata} from 'next';
import {sectionMetadata} from '@/lib/seo/section-metadata';
import {notFound} from 'next/navigation';
import {PlacesSectionHome} from '@/components/directory/places-section-home';
import type {SearchPageParams} from '@/lib/directory/search-server';
import {startSectionPage} from '@/lib/directory/section-page-data';
import {ASK_BUSINESSES_ENABLED,DIR_ENABLED} from '@/lib/directory/feature-flags';
import {askBanner} from '@/components/directory/ask-businesses-banner';

// LOCAL PRO ONLY (multivertical F6, development only like /negocios): section page /talleres (2026-11-17 sections, place-verticals.ts). dir_search with the section
// fixed by the page; plain GET filters; order never depends on payment (/como-ordenamos).
export const dynamic='force-dynamic';
export async function generateMetadata({params,searchParams}:{params:Promise<{locale:string}>;searchParams:Promise<Record<string,string|string[]|undefined>>}):Promise<Metadata>{
 if(!DIR_ENABLED)return {};
 const {locale}=await params,en=locale==='en';
 const title=en?'Auto repair in Costa Rica':'Talleres mecánicos en Costa Rica',description=en?'Car repair, car washes, tire shops, parts and vehicle inspection in Costa Rica with hours and location.':'Talleres mecánicos, lavacar, llanteras, repuestos y revisión técnica en Costa Rica con horario y ubicación.';
 return sectionMetadata('talleres',locale,await searchParams,title,description);
}
export default async function SectionRoute({params,searchParams}:{params:Promise<{locale:string}>;searchParams:Promise<SearchPageParams>}){
 if(!DIR_ENABLED)notFound();
 const {locale}=await params,sp=await searchParams,en=locale==='en',basePath=(en?'/en':'')+'/talleres';
 const data=startSectionPage('talleres',sp,{defaultSort:'best_rated'});
 return <PlacesSectionHome section="talleres" locale={locale} data={data} basePath={basePath} banner={ASK_BUSINESSES_ENABLED?askBanner('repuestos',locale,sp):undefined}/>;
}
