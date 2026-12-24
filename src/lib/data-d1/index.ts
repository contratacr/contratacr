import type {D1Database} from '@/lib/directory/d1/read';
import {sourceHost} from '@/lib/directory/d1/sync';
import {withPromiseTimeout} from '@/lib/promise-timeout';
import {createAdminClient} from '@/lib/supabase/admin';
import {NotInCopy,answerFromCopy,rowsFromCopy,type AreaOptions,type Call} from './read';
import {readState,takeAreaChanges} from './sync';
import {AREAS,AREA_NAMES,type Area} from './tables';

// The copies of the catalogue, events, e-mail and audit in Cloudflare D1 for the server (docs/infra/areas-d1.md). Each area has
// its own switch, off by default. Off, `readArea` hands back the same client it was given. On, whatever the copy does not
// answer, or when it is old, slow or fails, the same query goes to the database. Server only, like supabase/admin.ts, and like
// it without the "server-only" marker: the e-mail modules are also loaded by plain Node tests.
const MAX_AGE_MS=10*60_000,READ_TIMEOUT_MS=2_500,REST_MS=30_000,REFRESH_MS=4_000;
const restUntil=new Map<Area,number>();
const on=(area:Area)=>process.env[AREAS[area].sync]==='1';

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

const fromCopy=(area:Area,table:string,calls:readonly Call[])=>guarded(area,table,(db,o)=>answerFromCopy(db,area,table,calls,o));

/** Whether the pages may ask the copy of this area at all. */
export const areaRead=(area:Area)=>on(area)&&process.env[AREAS[area].read]==='1';
/** The rows of several queries of an area, all of one moment, or null: ask the database. The caller has authorised them. */
export const queryArea=async(area:Area,what:string,queries:readonly {sql:string;args:readonly unknown[]}[])=>areaRead(area)?guarded(area,what,(db,o)=>rowsFromCopy(db,area,queries,o)):null;

type Client={from(table:string):unknown};
/** `db` for reading the tables of an area: the same `db` while the area is off. Only for reads that the caller has already
 * authorised (`db` carries the service key). A read that decides a write keeps using `db` itself: the source is the one that knows. */
export function readArea<T extends Client>(area:Area,db:T):Pick<T,'from'>{
 if(!areaRead(area))return db;
 const from=(table:string)=>{
  if(!AREAS[area].tables.includes(table))return db.from(table);
  // Remembers the calls; when it is awaited, the copy answers them or they are made to the database.
  const calls:Call[]=[];
  const run=async()=>await (await fromCopy(area,table,[...calls])??calls.reduce<unknown>((q,[name,args])=>(q as Record<string,(...a:unknown[])=>unknown>)[name]!(...args),db.from(table)));
  const query:unknown=new Proxy({},{get:(_,name)=>name==='then'?(ok?:(v:unknown)=>unknown,bad?:(e:unknown)=>unknown)=>run().then(ok,bad)
   :typeof name==='string'?(...args:unknown[])=>{calls.push([name,args]);return query;}:undefined});
  return query;
 };
 return {from} as unknown as Pick<T,'from'>;
}

/** From now until a run that began later has copied everything, the database answers. False: it could not be written. */
const holdArea=(db:D1Database,area:Area,since=Date.now())=>withPromiseTimeout(db.prepare("update copy_state set v=?1 where area=?2 and k='hold'").bind(String(since),area).run(),READ_TIMEOUT_MS).then(()=>true,()=>false);

/** What a person writes, in both places: the database first (it is still the source), then the copy, before answering. The copy
 * is held back before the write: if this Worker stops halfway, the pages go to the database until the next run. It is refreshed
 * after an error too, because a write that ran out of time may have been saved. Off: only the write, as always. */
export async function writeArea<T>(area:Area,write:()=>PromiseLike<T>):Promise<T>{
 const db=on(area)?await database():null;if(!db)return write();
 await holdArea(db,area,Date.now()-1);// before any question that follows the write, also within the same millisecond
 try{return await write();}
 finally{if(!await refreshAreas(area))await wroteApart(area,true);}
}

/** After an edit saved by the server: copied now, without waiting for the next minute. If that fails, the pages go back to the
 * database until the next complete run. Nothing while the area is off. Never throws. False: neither could be done. */
export async function refreshAreas(...areas:Area[]):Promise<boolean>{
 const wanted=(areas.length?areas:AREA_NAMES).filter(on);if(!wanted.length)return true;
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
