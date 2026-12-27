import type {D1Database} from '@/lib/directory/d1/read';
import {sourceHost,type SourceRpc} from '@/lib/directory/d1/sync';
import {withPromiseTimeout} from '@/lib/promise-timeout';
import {createAdminClient} from '@/lib/supabase/admin';
import {NotInCopy,answerFromCopy,rowsFromCopy,type AreaOptions,type Call} from './read';
import {quietAreas,readState,takeAreaChanges,withoutPending} from './sync';
import {AREAS,type Area} from './areas';
import {actInD1,answeredInD1,deliver,forget,saveInD1,settle,withoutPendingTable,type Act,type ActAnswer,type Forgotten,type LedChange} from './first';

// The work of index.ts with the copies in Cloudflare D1. Loaded only when an area is on: see the note there.
const MAX_AGE_MS=10*60_000,READ_TIMEOUT_MS=2_500,REST_MS=30_000,REFRESH_MS=4_000;
const restUntil=new Map<Area,number>();

export async function database():Promise<D1Database|null>{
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

/** D1 failed a moment ago for this area: nobody waits for it now. */
export const resting=(area:Area)=>Date.now()<(restUntil.get(area)??0);
export async function guarded<T>(area:Area,what:string,read:(db:D1Database,o:AreaOptions)=>Promise<T|null>,shared=false):Promise<T|null>{
 if(resting(area))return null;
 const db=await database();if(!db)return null;
 const apart=!shared&&await wroteApart(area);if(apart&&!AREAS[area].write)return null;
 try{return await withPromiseTimeout(read(db,{apart,source:sourceHost(process.env.NEXT_PUBLIC_SUPABASE_URL),maxAgeMs:MAX_AGE_MS}),READ_TIMEOUT_MS,'area copy: read timeout');}
 catch(e){
  if(e instanceof NotInCopy)return null;
  restUntil.set(area,Date.now()+REST_MS);
  console.warn('[areas-d1] not used',area,what,e instanceof Error?e.message.slice(0,160):'failed');
  return null;
 }
}

export const fromCopy=(area:Area,table:string,calls:readonly Call[])=>guarded(area,table,(db,o)=>answerFromCopy(db,area,table,calls,o));
export const rowsOfArea=(area:Area,what:string,queries:readonly {sql:string;args:readonly unknown[]}[],shared=false)=>guarded(area,what,(db,o)=>rowsFromCopy(db,area,queries,o),shared);

/** From now until a run that began later has copied everything, the database answers. False: it could not be written. */
const holdArea=(db:D1Database,area:Area,since=Date.now())=>withPromiseTimeout(db.prepare("update copy_state set v=?1 where area=?2 and k='hold'").bind(String(since),area).run(),READ_TIMEOUT_MS).then(()=>true,()=>false);

const sourceRpc=():SourceRpc=>{const client=createAdminClient({timeoutMs:REFRESH_MS});return async(name,args)=>{const a=await client.rpc(name,args);if(a.error)throw new Error(`${name} ${a.error.code??''} ${a.error.message}`);return a.data;};};

/** See writeArea (index.ts). */
export async function writeBoth<T>(areas:readonly Area[],write:()=>PromiseLike<T>):Promise<T>{
 const db=await database();if(!db)return write();
 const since=Date.now()-1;// before any question that follows the write, also within the same millisecond
 await Promise.all(areas.map(a=>holdArea(db,a,since)));
 try{return await write();}
 // With the areas they need: a place that was published a moment ago and saved now is seen in the list too.
 finally{if(!await refreshCopies(areas,areas.flatMap(a=>AREAS[a].needs??[])))await wroteApart(areas[0]!,true);}
}

/** See refreshAreas (index.ts). `also`: areas that probably did not change; one question for all of them says which did. */
export async function refreshCopies(wanted:readonly Area[],also:readonly Area[]=[]):Promise<boolean>{
 const db=await database();if(!db)return true;
 const rpc=sourceRpc(),source=sourceHost(process.env.NEXT_PUBLIC_SUPABASE_URL);
 const failed=(area:Area,e:unknown)=>{
  console.error('[areas-d1] refresh left to the next run',area,e instanceof Error?e.message.slice(0,160):'failed');
  return holdArea(db,area);
 };
 const refresh=async(area:Area)=>{
  const begun=Date.now();
  try{
   await withPromiseTimeout((async()=>{
    const st=await readState(db,area);
    if(st.get('source')!==source)return;// not loaded yet, or of another database: never read
    const r=await takeAreaChanges(db,rpc,area,Number(st.get('walk_run')??0),()=>Date.now()-begun>REFRESH_MS,Date.now,false,st.has('leads'));
    if(!r.caughtUp)throw new Error('more changes than time');
   })(),REFRESH_MS,'area copy: refresh timeout');
   return true;
  }catch(e){return failed(area,e);}
 };
 const maybe=[...new Set(also)].filter(a=>!wanted.includes(a));
 const others=async()=>{
  let quiet:Area[]=[];
  if(maybe.length>1)try{quiet=await withPromiseTimeout(quietAreas(db,rpc,maybe,source,Date.now,false),REFRESH_MS,'area copy: refresh timeout');}
  catch(e){if(!withoutPending(e))return Promise.all(maybe.map(a=>failed(a,e)));}
  return Promise.all(maybe.filter(a=>!quiet.includes(a)).map(refresh));
 };
 return (await Promise.all([...wanted.map(refresh),others()])).flat().every(Boolean);
}

/** Whether it has a zero character or half of a pair: Supabase refuses it (22P05, 22P02) and D1 would not. */
export const refusedText=(x:unknown)=>/(?:^|[^\\])(?:\\\\)*\\u(?:0000|d[89a-f][0-9a-f]{2})/i.test(JSON.stringify(x));
/** Now, without making the person wait; what is not sent now, the cron sends. Without `owner`, whatever is due. `then`: what follows once it was sent, or not. */
export async function sendNow(db:D1Database,area:Area,owner?:string,wait?:true,then?:()=>Promise<unknown>):Promise<void>{
 const failed=(e:unknown)=>{console.error('[areas-d1] left to the next run',area,e instanceof Error?e.message.slice(0,160):'failed');};
 const sent=deliver(db,sourceRpc,area,{owner}).then(()=>{},failed),sending=then?sent.then(then).then(()=>{},failed):sent;
 try{const {getCloudflareContext}=await import('@opennextjs/cloudflare');getCloudflareContext().ctx.waitUntil(sending);if(!wait)return;}catch{/* no Worker */}
 await sending;
}

/** See writeLed (index.ts). An object: it is in D1 and will reach the database. 'database': D1 is not the one that knows. 'failed': D1
 * did not confirm it, and nothing is written elsewhere: the database would be left ahead of the one that knows. */
export async function saveFirst(area:Area,owner:string,change:LedChange):Promise<{id?:string}|ActAnswer|'database'|'failed'>{
 const db=await database();if(!db)return 'database';
 // The database answers its own error.
 if(!('del' in change)&&refusedText(change))return 'database';
 let saved:boolean|string|ActAnswer;const source=sourceHost(process.env.NEXT_PUBLIC_SUPABASE_URL);
 try{saved=await withPromiseTimeout<boolean|string|ActAnswer>('act' in change?actInD1(db,area,source,owner,change):saveInD1(db,area,source,owner,change),REFRESH_MS,'area copy: write timeout');if(!saved)return 'database';}
 catch(e){
  if(withoutPendingTable(e))return 'database';
  console.error('[areas-d1] not saved',area,e instanceof Error?e.message.slice(0,160):'failed');return 'failed';
 }
 await sendNow(db,area,owner,'act' in change?change.wait:undefined);
 return typeof saved==='string'?{id:saved}:saved===true?{}:saved;
}
/** What D1 answered to this same action before (answeredInD1). 'failed': it does not say, and doing it again could be a second time. */
export async function answeredFirst(area:Area,owner:string,change:Act):Promise<{value:unknown}|false|'failed'>{
 const db=await database();if(!db)return false;
 return withPromiseTimeout(answeredInD1(db,area,owner,change),READ_TIMEOUT_MS,'area copy: read timeout').catch(e=>withoutPendingTable(e)?false:'failed');
}
/** Before a write to the database: what this person saved first in D1 is there already. When D1 does not answer, something of theirs may be
 * waiting there, and it would land on top of this write later. Then `unknown`; without it, true only while the variable of the area was
 * never set: `1` and `0` (going back, until the queue is empty) both mean that there may be a queue. */
export async function settleFirst(area:Area,owner:string,unknown=!process.env[AREAS[area].write??'']):Promise<boolean>{
 const db=await database();if(!db)return true;
 return settle(db,sourceRpc,area,owner).catch(e=>{if(withoutPendingTable(e))return true;console.warn('[areas-d1] pending writes not read',area,e instanceof Error?e.message.slice(0,160):'failed');return unknown;});
}
/** Takes out of D1, also of what is still to be sent, the rows that have these values (an account that is deleted). `ids` is only asked
 * when D1 knows or something is pending. False: nothing to do. Throws if it could not be done. */
export async function forgetFirst(area:Area,ids:()=>Promise<Forgotten>):Promise<boolean>{
 const db=await database();if(!db)return false;
 return forget(db,area,ids).catch(e=>{if(withoutPendingTable(e))return false;throw e;});
}
