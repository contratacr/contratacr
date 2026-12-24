import type {Call} from './read';
import {AREAS,AREA_NAMES,type Area} from './areas';

// The copies of the catalogue, events, e-mail and audit in Cloudflare D1 for the server (docs/infra/areas-d1.md). Each area has
// its own switch, off by default. Off, `readArea` hands back the same client it was given. On, whatever the copy does not
// answer, or when it is old, slow or fails, the same query goes to the database. Server only, like supabase/admin.ts, and like
// it without the "server-only" marker: the e-mail modules are also loaded by plain Node tests.
// Every route that reads an area carries a copy of this file, so the rest (copy.ts) is loaded only when an area is on.
const on=(area:Area)=>process.env[AREAS[area].sync]==='1';

type Client={from(table:string):unknown};
/** `db` for reading the tables of an area: the same `db` while the area is off. Only for reads that the caller has already
 * authorised (`db` carries the service key). A read that decides a write keeps using `db` itself: the source is the one that knows. */
export function readArea<T extends Client>(area:Area,db:T):Pick<T,'from'>{
 if(!on(area)||process.env[AREAS[area].read]!=='1')return db;
 const from=(table:string)=>{
  if(!AREAS[area].tables.includes(table))return db.from(table);
  // Remembers the calls; when it is awaited, the copy answers them or they are made to the database.
  const calls:Call[]=[];
  const run=async()=>await (await import('./copy').then(m=>m.fromCopy(area,table,[...calls])).catch(()=>null)??calls.reduce<unknown>((q,[name,args])=>(q as Record<string,(...a:unknown[])=>unknown>)[name]!(...args),db.from(table)));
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
 await import('./copy').then(m=>m.refreshCopies(wanted)).catch(e=>console.error('[areas-d1] refresh not made',e instanceof Error?e.message.slice(0,160):'failed'));
}
