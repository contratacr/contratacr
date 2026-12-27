import type {Call} from './read';
import {AREAS,AREA_NAMES,type Area} from './areas';
import type {LedChange} from './first';

// The copies of the catalogue, events, e-mail, audit and directory in Cloudflare D1 for the server (docs/infra/areas-d1.md). Each
// area has its own switch, off by default. Off, `readArea` hands back the same client it was given. On, whatever the copy does not
// answer, or when it is old, slow or fails, the same query goes to the database. Server only, like supabase/admin.ts, and like
// it without the "server-only" marker: the e-mail modules are also loaded by plain Node tests.
// Every route that uses an area carries a copy of this file, so the rest (copy.ts) is loaded only when an area is on.
const on=(area:Area)=>process.env[AREAS[area].sync]==='1';
export {on as areaSync};

/** Whether the pages may ask the copy of this area at all. */
export const areaRead=(area:Area)=>on(area)&&process.env[AREAS[area].read]==='1'&&(AREAS[area].needs??[]).every(on);
/** Whether D1 should save first in this area. It does once the cron has seen that the copy is complete (first.ts). */
export const areaWrite=(area:Area)=>areaRead(area)&&!!AREAS[area].write&&[AREAS[area].write!,...AREAS[area].also??[]].every(k=>process.env[k]==='1');
/** Whether D1 saves first in this area, or did before going back (its variable stays in 0): there may be something of it in D1. */
export const areaWasFirst=(area:Area)=>on(area)&&!!AREAS[area].write&&process.env[AREAS[area].write!]!==undefined;
/** The rows of several queries of an area, all of one moment, or null: ask the database. The caller has authorised them.
 * `shared`: for an answer that is kept for everybody; the mark of whoever asks (writeArea) is not looked at. */
export const queryArea=async(area:Area,what:string,queries:readonly {sql:string;args:readonly unknown[]}[],shared=false)=>areaRead(area)?import('./copy').then(m=>m.rowsOfArea(area,what,queries,shared)).catch(()=>null):null;

type Client={from(table:string):unknown};
/** `db` for reading the tables of an area: the same `db` while the area is off. Only for reads that the caller has already
 * authorised (`db` carries the service key). A read that decides a write keeps using `db` itself: the source is the one that knows. */
export function readArea<T extends Client>(area:Area,db:T):Pick<T,'from'>{
 if(!areaRead(area))return db;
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

/** What a person writes, in both places: the database first (it is still the source), then the copy, before answering. The copy
 * is held back before the write: if this Worker stops halfway, the pages go to the database until the next run. It is refreshed
 * after an error too, because a write that ran out of time may have been saved. Several areas: a write that changes all of
 * them. Off: only the write, as always. */
export async function writeArea<T>(area:Area|readonly Area[],write:()=>PromiseLike<T>):Promise<T>{
 const areas=([area].flat() as Area[]).filter(on),copy=areas.length?await import('./copy').catch(()=>null):null;
 return copy?copy.writeBoth(areas,write):write();
}

/** For an area that D1 may save first (docs/infra/escrituras-d1.md). `change`: what to leave saved in D1 (null: this write is only for the database); `write`: the write to the
 * database, as always, that is made instead while D1 is not the one that knows. Off: only `write`, as in writeArea. After D1 was
 * first and no longer is, what this person still had pending reaches the database before `write`; if it cannot, or D1 does not say, nothing is written.
 * `copies`: the areas that `write` changes; none when it goes through writeArea itself. */
export async function writeLed<T>(area:Area,owner:string,change:LedChange|null,write:()=>PromiseLike<T>,copies:readonly Area[]=[area]):Promise<T|{error:{code?:string;message:string}|null;/** The row that `one` left. */id?:string;/** The answer of an action. */value?:unknown}>{
 if(!on(area))return writeArea(copies,write);
 const copy=await import('./copy').catch(()=>null),pending={error:{message:'write pending'}};
 if(!copy)return areaWrite(area)?pending:write();
 if(change&&areaWrite(area)){const saved=await copy.saveFirst(area,owner,change);if(saved!=='database')return saved==='failed'?pending:{error:null,...saved};}
 if(!await copy.settleFirst(area,owner))return pending;
 // Asked again after going back: what D1 already did and told is not done twice.
 const before=change&&'act' in change?await copy.answeredFirst(area,owner,change):false;
 const areas=copies.filter(on);
 return before==='failed'?pending:before?{error:null,...before}:areas.length?copy.writeBoth(areas,write):write();
}

/** Before reading or writing in the database what these owners may have saved first in D1: it is there already. False: it could not be sent,
 * or D1 does not answer and it is not known (settleFirst, copy.ts). `unknown` true: go on in that case, for a write that nothing old can undo. */
export async function settleArea(area:Area,owners:readonly (string|null|undefined)[],unknown?:true):Promise<boolean>{
 if(!on(area))return true;
 const copy=await import('./copy').catch(()=>null);if(!copy)return !areaWrite(area);
 return (await Promise.all(owners.filter(o=>!!o).map(o=>copy.settleFirst(area,o!,unknown)))).every(Boolean);
}

/** After an edit saved by the server: copied now, without waiting for the next minute. If that fails, the pages go back to the
 * database until the next complete run. Nothing while the area is off. Never throws. False: neither could be done. */
export async function refreshAreas(...areas:Area[]):Promise<boolean>{
 const wanted=(areas.length?areas:AREA_NAMES).filter(on);if(!wanted.length)return true;
 return import('./copy').then(m=>areas.length?m.refreshCopies(wanted):m.refreshCopies([],wanted)).catch(()=>false);
}
