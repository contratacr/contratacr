import 'server-only';
import {withPromiseTimeout} from '@/lib/promise-timeout';
import {facetsFromCopy,searchFromCopy,statsFromCopy,type D1Database,type SearchArgs} from './read';
import {removalStatements,sourceHost} from './sync';

// The copy of the public directory in Cloudflare D1 for the pages (docs/infra/directorio-d1.md). Off unless
// DIRECTORY_D1_READ=1 and the copy is complete, recent and of this same database; then, and for whatever it does not answer
// or when it fails, every caller goes on to the database as before.
const MAX_AGE_MS=30*60_000,READ_TIMEOUT_MS=2_500,REST_MS=30_000;
let restUntil=0;

async function database():Promise<D1Database|null>{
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
/** The answer of a directory reader from the copy, or null: ask the database. Never throws. */
export async function readDirectoryCopy(name:string,args:Record<string,unknown>):Promise<{data:unknown;error:null}|null>{
 if(process.env.DIRECTORY_D1_READ!=='1'||!Object.hasOwn(READERS,name)||Date.now()<restUntil)return null;
 const db=await database();if(!db)return null;
 try{
  const data=await withPromiseTimeout(READERS[name]!(db,args,{source:sourceHost(process.env.NEXT_PUBLIC_SUPABASE_URL),maxAgeMs:MAX_AGE_MS}),READ_TIMEOUT_MS,'directory copy: read timeout');
  return data==null?null:{data,error:null};
 }catch(e){
  restUntil=Date.now()+REST_MS;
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
 const db=await database();if(!db)return;
 for(let attempt=0;attempt<2;attempt++){
  try{await withPromiseTimeout(db.batch(removalStatements(db,[r.slug],Date.now())),READ_TIMEOUT_MS,'directory copy: removal timeout');return;}
  catch(e){if(attempt)console.error('[directorio-d1] removal left to the next run',e instanceof Error?e.message.slice(0,160):'failed');}
 }
}
