import type {D1Database} from '@/lib/directory/d1/read';
import {sourceHost} from '@/lib/directory/d1/sync';
import {withPromiseTimeout} from '@/lib/promise-timeout';
import {createAdminClient} from '@/lib/supabase/admin';
import {NotInCopy,answerFromCopy,rowsFromCopy,type AreaOptions,type Call} from './read';
import {readState,takeAreaChanges} from './sync';
import {AREAS,type Area} from './areas';

// The work of index.ts with the copies in Cloudflare D1. Loaded only when an area is on: see the note there.
const MAX_AGE_MS=10*60_000,READ_TIMEOUT_MS=2_500,REST_MS=30_000,REFRESH_MS=4_000;
const restUntil=new Map<Area,number>();

async function database():Promise<D1Database|null>{
 try{
  const {getCloudflareContext}=await import('@opennextjs/cloudflare');
  return (getCloudflareContext().env as {DATOS_D1?:D1Database}).DATOS_D1??null;
 }catch{return null;/* next dev, next start: no Worker */}
}

// Whoever wrote something that could neither be copied nor hold the copy back (writeArea): their reads go to the database until
// the copy is too old to be used anyway.
const OWN_WRITE='ccr_escritura';
async function wroteApart(area:Area,set=false):Promise<boolean>{
 if(!AREAS[area].own)return false;
 try{
  const jar=await (await import('next/headers')).cookies();
  if(set)jar.set(OWN_WRITE,'1',{maxAge:MAX_AGE_MS/1000,httpOnly:true,secure:true,sameSite:'lax',path:'/'});
  return jar.has(OWN_WRITE);
 }catch{return false;/* outside a request */}
}

async function guarded<T>(area:Area,what:string,read:(db:D1Database,o:AreaOptions)=>Promise<T|null>):Promise<T|null>{
 if(Date.now()<(restUntil.get(area)??0))return null;
 const db=await database();if(!db||await wroteApart(area))return null;
 try{return await withPromiseTimeout(read(db,{source:sourceHost(process.env.NEXT_PUBLIC_SUPABASE_URL),maxAgeMs:MAX_AGE_MS}),READ_TIMEOUT_MS,'area copy: read timeout');}
 catch(e){
  if(e instanceof NotInCopy)return null;
  restUntil.set(area,Date.now()+REST_MS);
  console.warn('[areas-d1] not used',area,what,e instanceof Error?e.message.slice(0,160):'failed');
  return null;
 }
}

export const fromCopy=(area:Area,table:string,calls:readonly Call[])=>guarded(area,table,(db,o)=>answerFromCopy(db,area,table,calls,o));
export const rowsOfArea=(area:Area,what:string,queries:readonly {sql:string;args:readonly unknown[]}[])=>guarded(area,what,(db,o)=>rowsFromCopy(db,area,queries,o));

/** From now until a run that began later has copied everything, the database answers. False: it could not be written. */
const holdArea=(db:D1Database,area:Area,since=Date.now())=>withPromiseTimeout(db.prepare("update copy_state set v=?1 where area=?2 and k='hold'").bind(String(since),area).run(),READ_TIMEOUT_MS).then(()=>true,()=>false);

/** See writeArea (index.ts). */
export async function writeBoth<T>(area:Area,write:()=>PromiseLike<T>):Promise<T>{
 const db=await database();if(!db)return write();
 await holdArea(db,area,Date.now()-1);// before any question that follows the write, also within the same millisecond
 try{return await write();}
 // With the areas it needs: a place that was published a moment ago and saved now is seen in the list too.
 finally{if(!await refreshCopies([area,...AREAS[area].needs??[]]))await wroteApart(area,true);}
}

/** See refreshAreas (index.ts). */
export async function refreshCopies(wanted:readonly Area[]):Promise<boolean>{
 const db=await database();if(!db)return true;
 const done=await Promise.all(wanted.map(async area=>{
  const begun=Date.now();
  try{
   const client=createAdminClient({timeoutMs:REFRESH_MS});
   await withPromiseTimeout((async()=>{
    const st=await readState(db,area);
    if(st.get('source')!==sourceHost(process.env.NEXT_PUBLIC_SUPABASE_URL))return;// not loaded yet, or of another database: never read
    const r=await takeAreaChanges(db,async(name,args)=>{const a=await client.rpc(name,args);if(a.error)throw new Error(`${name} ${a.error.message}`);return a.data;},
     area,Number(st.get('walk_run')??0),()=>Date.now()-begun>REFRESH_MS,Date.now,false);
    if(!r.caughtUp)throw new Error('more changes than time');
   })(),REFRESH_MS,'area copy: refresh timeout');
   return true;
  }catch(e){
   console.error('[areas-d1] refresh left to the next run',area,e instanceof Error?e.message.slice(0,160):'failed');
   return holdArea(db,area);
  }
 }));
 return done.every(Boolean);
}
