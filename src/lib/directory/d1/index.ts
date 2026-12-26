import 'server-only';
import {withPromiseTimeout} from '@/lib/promise-timeout';
import {createAdminClient} from '@/lib/supabase/admin';
import {cardsFromCopy,nearFromCopy,pageFromCopy,sitemapFromCopy,zoneFromCopy} from './pages';
import {renewStatements} from './pages-store';
import {facetsFromCopy,searchFromCopy,statsFromCopy,type D1Database,type SearchArgs} from './read';
import {removalStatements,sourceHost} from './sync';

// The copy of the public directory in Cloudflare D1 for the pages (docs/infra/directorio-d1.md). Off unless
// DIRECTORY_D1_READ=1 and the copy is complete, recent and of this same database; then, and for whatever it does not answer
// or when it fails, every caller goes on to the database as before.
const MAX_AGE_MS=30*60_000,READ_TIMEOUT_MS=2_500,REST_MS=30_000;
// The pages rest apart: a copy without their tables (or a failure in them) never takes the lists away.
const restUntil={lists:0,pages:0};

export async function directoryDatabase():Promise<D1Database|null>{
 try{
  const {getCloudflareContext}=await import('@opennextjs/cloudflare');
  return (getCloudflareContext().env as {DIRECTORIO_D1?:D1Database}).DIRECTORIO_D1??null;
 }catch{return null;/* next dev, next start: no Worker */}
}

const READERS:Record<string,(db:D1Database,args:Record<string,unknown>,o:{source:string;maxAgeMs:number})=>Promise<unknown>>={
 dir_search:(db,a,o)=>searchFromCopy(db,a as SearchArgs,o),
 dir_facets:(db,a,o)=>facetsFromCopy(db,a as SearchArgs,o),
 dir_section_filter_stats:(db,a,o)=>statsFromCopy(db,String(a.p_vertical),o),
};
const PAGE_READERS:typeof READERS={
 near_places:(db,a,o)=>nearFromCopy(db,a as Parameters<typeof nearFromCopy>[1],o),
 zone_places:(db,a,o)=>zoneFromCopy(db,a as Parameters<typeof zoneFromCopy>[1],o),
 sitemap:(db,a,o)=>sitemapFromCopy(db,a as Parameters<typeof sitemapFromCopy>[1],o),
 card_extras:(db,a,o)=>cardsFromCopy(db,a as Parameters<typeof cardsFromCopy>[1],o),
 place_page:(db,a,o)=>pageFromCopy(db,a as Parameters<typeof pageFromCopy>[1],o),
};
/** The answer of a directory reader from the copy, or null: ask the database. Never throws. */
export async function readDirectoryCopy(name:string,args:Record<string,unknown>):Promise<{data:unknown;error:null}|null>{
 if(process.env.DIRECTORY_D1_READ!=='1')return null;
 const group=Object.hasOwn(READERS,name)?'lists':Object.hasOwn(PAGE_READERS,name)?'pages':null;
 if(!group||Date.now()<restUntil[group])return null;
 const db=await directoryDatabase();if(!db)return null;
 try{
  const data=await withPromiseTimeout((group==='lists'?READERS:PAGE_READERS)[name]!(db,args,{source:sourceHost(process.env.NEXT_PUBLIC_SUPABASE_URL),maxAgeMs:MAX_AGE_MS}),READ_TIMEOUT_MS,'directory copy: read timeout');
  return data==null?null:{data,error:null};
 }catch(e){
  restUntil[group]=Date.now()+REST_MS;
  console.warn('[directorio-d1] not used',name,e instanceof Error?e.message.slice(0,160):'failed');
  return null;
 }
}

/** After a decision that takes a place off the site: out of the copy now, without waiting for the next minute. `result` is what
 * the database function answered ({slug, status|placeStatus}); anything still published is left alone. Never throws: if it
 * fails, the note the database made in the same transaction removes it in the next run. */
export async function hideFromDirectoryCopy(result:unknown):Promise<void>{
 const r=result as {slug?:unknown;placeStatus?:unknown;status?:unknown}|null,status=r?.placeStatus??r?.status;
 if(typeof r?.slug!=='string'||!['draft','hidden','closed_permanently','removed'].includes(String(status)))return;
 const db=await directoryDatabase();if(!db)return;
 for(let attempt=0;attempt<2;attempt++){
  try{await withPromiseTimeout(db.batch(removalStatements(db,[r.slug],Date.now())),READ_TIMEOUT_MS,'directory copy: removal timeout');return;}
  catch(e){if(attempt)console.error('[directorio-d1] removal left to the next run',e instanceof Error?e.message.slice(0,160):'failed');}
 }
}

/** After a visitor wrote something that a page shows at once (a review): it comes from the database until the next run copies it.
 * Never throws; if it fails, the next run copies the change anyway. */
export async function renewDirectoryPage(slug:string):Promise<void>{
 if(process.env.DIRECTORY_D1_READ!=='1')return;
 const db=await directoryDatabase();if(!db)return;
 try{await withPromiseTimeout(db.batch(renewStatements(db,slug,Date.now())),READ_TIMEOUT_MS,'directory copy: renewal timeout');}
 catch(e){console.warn('[directorio-d1] page left to the next run',e instanceof Error?e.message.slice(0,160):'failed');}
}
/** The same after the business edited its own data, known by its id. Nothing, not even a question, while the copy is off. */
export async function renewDirectoryPlace(placeId:string):Promise<void>{
 if(process.env.DIRECTORY_D1_READ!=='1')return;
 try{const r=await createAdminClient().from('dir_places').select('slug').eq('id',placeId).maybeSingle();if(r.data)await renewDirectoryPage(r.data.slug as string);}
 catch(e){console.warn('[directorio-d1] page left to the next run',e instanceof Error?e.message.slice(0,160):'failed');}
}
