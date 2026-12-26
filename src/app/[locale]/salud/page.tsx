import type {Metadata} from 'next';
import {rutaDeImagenDeSeccion,tarjetaSocial} from '@/lib/seo/imagen-social';
import {alternativasDeIdioma} from '@/lib/seo/alternates';
import {notFound} from 'next/navigation';
import {PlacesSectionHome} from '@/components/directory/places-section-home';
import type {SearchPageParams} from '@/lib/directory/search-server';
import {startSectionPage} from '@/lib/directory/section-page-data';
import {DIR_HEALTH_ENABLED,DIR_ENABLED,healthSearchAllowed} from '@/lib/directory/feature-flags';

/** Ópticas (group tree, owner 2026-12-09): with the section off, only the opticians view (?kind=optician) is served. */
const served=(sp:Record<string,string|string[]|undefined>)=>DIR_HEALTH_ENABLED||healthSearchAllowed({kind:typeof sp.kind==='string'?sp.kind.split(','):undefined});

// LOCAL PRO ONLY (multivertical F6, development only like /negocios): section page /salud (2026-11-17 sections, place-verticals.ts). dir_search with the section
// fixed by the page; plain GET filters; order never depends on payment (/como-ordenamos).
export const dynamic='force-dynamic';
export async function generateMetadata({params,searchParams}:{params:Promise<{locale:string}>;searchParams:Promise<Record<string,string|string[]|undefined>>}):Promise<Metadata>{
 const sp=await searchParams;
 if(!DIR_ENABLED||!served(sp))return {};
 const {locale}=await params,en=locale==='en',path='/salud';
 if(!DIR_HEALTH_ENABLED){
  // Opticians only (the section stays off): a filtered view, never indexed.
  const title=en?'Opticians in Costa Rica':'Ópticas en Costa Rica',description=en?'Opticians in Costa Rica with location and hours.':'Ópticas de Costa Rica con ubicación y horario.';
  return {title:`${title} | ContrataCR`,description,robots:{index:false,follow:true}};
 }
 const title=en?'Clinics and practices in Costa Rica':'Clínicas y consultorios en Costa Rica',description=en?'Clinics, practices, laboratories and opticians in Costa Rica with location and hours. No medical advice.':'Clínicas, consultorios, laboratorios y ópticas de Costa Rica con ubicación y horario. Sin consejo médico.';
 // Search/filter results (any query parameter: province, open now, page…) stay out of the index; the plain section is indexed.
 const filtered=Object.keys(sp).length>0;
 return {title:`${title} | ContrataCR`,description,...(filtered?{robots:{index:false,follow:true}}:{}),alternates:alternativasDeIdioma(locale,path),...tarjetaSocial(locale,title,description,rutaDeImagenDeSeccion('salud'))};
}
export default async function SectionRoute({params,searchParams}:{params:Promise<{locale:string}>;searchParams:Promise<SearchPageParams>}){
 const sp=await searchParams;
 if(!DIR_ENABLED||!served(sp))notFound();
 const {locale}=await params,en=locale==='en',basePath=(en?'/en':'')+'/salud';
 const data=startSectionPage('salud',sp,{defaultSort:'best_rated'});
 return <PlacesSectionHome section="salud" locale={locale} data={data} basePath={basePath}/>;
}
