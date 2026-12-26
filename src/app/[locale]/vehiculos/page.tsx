import type {Metadata} from 'next';
import {DIRECTORY_LISTINGS_ENABLED,DIR_ENABLED} from '@/lib/directory/feature-flags';
import {rutaDeImagenDeSeccion,tarjetaSocial} from '@/lib/seo/imagen-social';
import {alternativasDeIdioma} from '@/lib/seo/alternates';
import {notFound} from 'next/navigation';
import {PRO_PUBLIC_ENABLED} from '@/lib/pro/enabled';
import {createAdminClient} from '@/lib/supabase/admin';
import {DirectoryShell} from '@/components/directory/directory-shell';
import {VehiclesHome} from '@/components/directory/vehicles-home';
import {searchSlots} from '@/components/directory/search-section';
import {vehicleMakesFromCopy} from '@/lib/directory/d1/listings';
import {loadDirectorySearch,type SearchPageParams} from '@/lib/directory/search-server';
import { cleanCache } from '@/lib/edge-cache/clean-cache';

// LOCAL PRO ONLY (V4 + F6, development only like /negocios): /vehiculos landing with the shared directory search.
// Make chips: only makes with at least one public listing (neutral alphabetical order).
export const dynamic='force-dynamic';
// Instant load (2026-11-29, docs/qa/carga-inmediata-2026-11-29.md): the make chips read up to 2000 rows on every visit.
// They change only when a listing is published, so they are cached for 10 minutes; an error throws inside the cache so
// an outage is never stored, and the page then shows no chips instead of waiting.
const byName=(makes:{slug:string;name:string}[])=>[...new Map(makes.map(m=>[m.slug,m])).values()].sort((a,b)=>a.name.localeCompare(b.name,'es'));
const vehicleMakes=cleanCache(async()=>{
 const rows=await createAdminClient().from('public_vehicle_listings').select('make_slug,make_name').limit(2000);
 if(rows.error)throw new Error('vehicle makes failed');
 return byName((rows.data??[]).map(r=>({slug:r.make_slug as string,name:r.make_name as string})));
},['vehicle-makes-v1'],{revalidate:600});
export async function generateMetadata({params}:{params:Promise<{locale:string}>}):Promise<Metadata>{
 if(!DIR_ENABLED||!DIRECTORY_LISTINGS_ENABLED)return {};
 const {locale}=await params,en=locale==='en',path='/vehiculos';
 const title=en?'Vehicles in Costa Rica':'Vehículos en Costa Rica';
 const description=en?'Cars and motorcycles from dealers and private sellers in Costa Rica.':'Carros y motos de agencias y particulares en Costa Rica.';
 return {title:`${title} | ContrataCR`,description,alternates:alternativasDeIdioma(locale,path),...tarjetaSocial(locale,title,description,rutaDeImagenDeSeccion('vehiculos'))};
}
export default async function VehiclesRoute({params,searchParams}:{params:Promise<{locale:string}>;searchParams:Promise<SearchPageParams>}){
 // Classified listings are OFF by owner decision (feature-flags.ts): 404 while the flag is off.
 if(!DIR_ENABLED||!DIRECTORY_LISTINGS_ENABLED)notFound();
 const {locale}=await params,sp=await searchParams,en=locale==='en',basePath=(en?'/en':'')+'/vehiculos';
 const [makes,page]=await Promise.all([vehicleMakesFromCopy().then(c=>c?byName(c):vehicleMakes()).catch(()=>[] as {slug:string;name:string}[]),loadDirectorySearch('vehiculos',sp,{defaultSort:'best_rated'})]);
 const {filters,results}=searchSlots({vertical:'vehiculos',locale,page,basePath,title:en?'Vehicles for sale':'Vehículos en venta'});
 return <DirectoryShell><VehiclesHome locale={locale} makes={makes} selected={{type:page.values.type,make:page.values.make,province:page.values.province}}
  sellHref={PRO_PUBLIC_ENABLED?(en?'/en':'')+'/dashboard/pro/inventario/vehiculos':undefined} filters={filters} results={results}/></DirectoryShell>;
}
