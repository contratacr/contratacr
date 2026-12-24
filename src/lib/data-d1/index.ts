import type {D1Database} from '@/lib/directory/d1/read';
import {sourceHost} from '@/lib/directory/d1/sync';
import {withPromiseTimeout} from '@/lib/promise-timeout';
import {createAdminClient} from '@/lib/supabase/admin';
import {NotInCopy,answerFromCopy,type Call} from './read';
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

async function fromCopy(area:Area,table:string,calls:readonly Call[]){
 if(Date.now()<(restUntil.get(area)??0))return null;
 const db=await database();if(!db)return null;
 try{return await withPromiseTimeout(answerFromCopy(db,area,table,calls,{source:sourceHost(process.env.NEXT_PUBLIC_SUPABASE_URL),maxAgeMs:MAX_AGE_MS}),READ_TIMEOUT_MS,'area copy: read timeout');}
 catch(e){
  if(e instanceof NotInCopy)return null;
  restUntil.set(area,Date.now()+REST_MS);
  console.warn('[areas-d1] not used',area,table,e instanceof Error?e.message.slice(0,160):'failed');
  return null;
 }
}

type Client={from(table:string):unknown};
/** `db` for reading the tables of an area: the same `db` while the area is off. Only for reads that the caller has already
 * authorised (`db` carries the service key). A read that decides a write keeps using `db` itself: the source is the one that knows. */
export function readArea<T extends Client>(area:Area,db:T):Pick<T,'from'>{
 if(!on(area)||process.env[AREAS[area].read]!=='1')return db;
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

/** After an edit saved by the server: copied now, without waiting for the next minute. If that fails, the pages go back to the
 * database until the next complete run. Nothing while the area is off. Never throws. */
export async function refreshAreas(...areas:Area[]):Promise<void>{
 const wanted=(areas.length?areas:AREA_NAMES).filter(on);if(!wanted.length)return;
 const db=await database();if(!db)return;
 await Promise.all(wanted.map(async area=>{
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
  }catch(e){
   console.error('[areas-d1] refresh left to the next run',area,e instanceof Error?e.message.slice(0,160):'failed');
   await withPromiseTimeout(db.prepare("update copy_state set v=?1 where area=?2 and k='hold'").bind(String(Date.now()),area).run(),READ_TIMEOUT_MS).catch(()=>{});
  }
 }));
}
