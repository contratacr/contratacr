import type {Metadata} from 'next';
import {sectionMetadata} from '@/lib/seo/section-metadata';
import {notFound} from 'next/navigation';
import {PlacesSectionHome} from '@/components/directory/places-section-home';
import type {SearchPageParams} from '@/lib/directory/search-server';
import {startSectionPage} from '@/lib/directory/section-page-data';
import {DIR_ENABLED} from '@/lib/directory/feature-flags';

// LOCAL PRO ONLY (multivertical F6, development only like /negocios): section page /gimnasios (2026-11-17 sections, place-verticals.ts). dir_search with the section
// fixed by the page; plain GET filters; order never depends on payment (/como-ordenamos).
export const dynamic='force-dynamic';
export async function generateMetadata({params,searchParams}:{params:Promise<{locale:string}>;searchParams:Promise<Record<string,string|string[]|undefined>>}):Promise<Metadata>{
 if(!DIR_ENABLED)return {};
 const {locale}=await params,en=locale==='en';
 const title=en?'Gyms in Costa Rica':'Gimnasios en Costa Rica',description=en?'Gyms, yoga, pilates, dance and martial arts in Costa Rica with hours and location.':'Gimnasios, yoga, pilates, baile y artes marciales en Costa Rica con horario y ubicación.';
 return sectionMetadata('gimnasios',locale,await searchParams,title,description);
}
export default async function SectionRoute({params,searchParams}:{params:Promise<{locale:string}>;searchParams:Promise<SearchPageParams>}){
 if(!DIR_ENABLED)notFound();
 const {locale}=await params,sp=await searchParams,en=locale==='en',basePath=(en?'/en':'')+'/gimnasios';
 const data=startSectionPage('gimnasios',sp,{defaultSort:'best_rated'});
 return <PlacesSectionHome section="gimnasios" locale={locale} data={data} basePath={basePath}/>;
}
