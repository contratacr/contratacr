import 'server-only';
import {peekPublicRpc,publicRpc} from '@/lib/edge-cache/public-rpc';
import {createAdminClient} from '@/lib/supabase/admin';
import {readDirectoryCopy} from './d1';
import {placeSlugSchema} from './small-schemas';
import {DIR_ASSISTANT_TOOLS_ENABLED,DIR_ENABLED,healthKindPublic,healthSearchAllowed,isHealthSearchVertical,withoutDisabledVerticals} from './feature-flags';
import type {PublicPlace} from './types';
import {sectionRatingSort} from './place-verticals';
import {SECTION_FRESH_SECONDS,SECTION_LAST_GOOD} from './read-deadline';
import {parseSectionParams,type DirectorySearchResult,type PlaceSearchItem,type SearchVertical} from './search-schemas';
import {sitemapSections} from './sitemap-sections';

/**
 * Places for the assistant (docs/asistente/plan.md, «Una sola búsqueda»). It NEVER adds a section search to the database: the
 * D1 copy first, then an answer the section pages already left in the cache of the data center (same arguments, same key).
 * With neither, `null`: the assistant then links to the section page instead of listing. Only a site that is not
 * contratacr.com (local, CI and the test Worker, whose directory is a small sample) asks the database. Off unless DIR_ASSISTANT_TOOLS_ENABLED.
 */
/** Unknown address = production: no direct reads. */
export function lecturaDirecta(direccion=process.env.NEXT_PUBLIC_APP_URL):boolean{
 try{return !/(^|\.)contratacr\.com$/i.test(new URL(direccion??'').hostname);}catch{return false;}
}
export const seccionesDelAsistente=():string[]=>DIR_ENABLED?sitemapSections().map(s=>s.section):[];
export async function lugaresDelAsistente(section:string,o:{province?:string;canton?:string;filtro?:Record<string,string>;texto?:string;abierto?:boolean}):Promise<PlaceSearchItem[]|null>{
 if(!DIR_ASSISTANT_TOOLS_ENABLED)return null;
 const leer=async(abierto:boolean):Promise<PlaceSearchItem[]|null>=>{
  const params=new URLSearchParams({...o.filtro,...(o.province?{province:o.province}:{}),...(o.canton?{canton:o.canton}:{}),...(o.texto?{q:o.texto,limit:'8'}:{}),...(abierto?{openNow:'1'}:{})});
  params.set('vertical',section);
  // The same order as the page of the section; a service name inside a section keeps the order of the category page.
  if(!o.texto)params.set('sort',sectionRatingSort(section)?'best_rated':'relevance');
  const {parsed}=parseSectionParams(params);
  if(!parsed.ok||(isHealthSearchVertical(parsed.vertical)&&!healthSearchAllowed(parsed.filters)))return null;
  const args={p_vertical:parsed.vertical as SearchVertical,p_q:parsed.q,p_filters:parsed.filters,p_lat:parsed.lat,p_lng:parsed.lng,p_radius_km:parsed.radiusKm,p_sort:parsed.sort,p_cursor:parsed.cursor,p_limit:parsed.limit};
  let data=(await readDirectoryCopy('dir_search',args))?.data as DirectorySearchResult|undefined,edad=0;
  if(!data){
   const visto=await peekPublicRpc<DirectorySearchResult>('dir_search',args,{freshSeconds:abierto?60:SECTION_FRESH_SECONDS,...(abierto?{}:{maxStaleSeconds:SECTION_LAST_GOOD.maxStaleSeconds})}).catch(()=>null);
   if(visto?.data){data=visto.data;edad=visto.ageSeconds??0;}
  }
  if(!data&&lecturaDirecta()){
   const r=await createAdminClient({directory:true}).rpc('dir_search',args);
   if(!r.error)data=r.data as DirectorySearchResult;
  }
  if(!data)return null;
  // An answer of some minutes ago does not know who is open now.
  return withoutDisabledVerticals(data.items).filter((i):i is PlaceSearchItem=>i.kind==='place').map(i=>edad>600?{...i,openNow:null}:i);
 };
 const lista=await leer(!!o.abierto);
 // «Open now» without an answer of its own: the plain list, which says on each place what is known.
 return lista===null&&o.abierto?leer(false):lista;
}
/** The public page of one place (/negocios/<slug>), read as the page reads it: the D1 copy, then the shared cache. */
export async function lugarPublico(slug:string):Promise<PublicPlace|null>{
 if(!DIR_ENABLED||!placeSlugSchema.safeParse(slug).success)return null;
 const copia=(await readDirectoryCopy('place_page',{slug}).catch(()=>null))?.data as {place?:PublicPlace}|null|undefined;
 const lugar=copia?.place??((await publicRpc<unknown>('dir_place_public',{p_slug:slug},{freshSeconds:60,maxStaleSeconds:0,maxErrorSeconds:3600})).data as PublicPlace|null);
 return !lugar||(lugar.vertical?.id==='health'&&!healthKindPublic(lugar.attributes?.kind))?null:lugar;
}
