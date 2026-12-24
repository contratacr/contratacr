import type {D1Database} from '@/lib/directory/d1/read';
import {sourceHost} from '@/lib/directory/d1/sync';
import {withPromiseTimeout} from '@/lib/promise-timeout';
import {createAdminClient} from '@/lib/supabase/admin';
import {NotInCopy,answerFromCopy,type Call} from './read';
import {readState,takeAreaChanges} from './sync';
import type {Area} from './areas';

// The work of index.ts with the copies in Cloudflare D1. Loaded only when an area is on: see the note there.
const MAX_AGE_MS=10*60_000,READ_TIMEOUT_MS=2_500,REST_MS=30_000,REFRESH_MS=4_000;
const restUntil=new Map<Area,number>();

async function database():Promise<D1Database|null>{
 try{
  const {getCloudflareContext}=await import('@opennextjs/cloudflare');
  return (getCloudflareContext().env as {DATOS_D1?:D1Database}).DATOS_D1??null;
 }catch{return null;/* next dev, next start: no Worker */}
}

export async function fromCopy(area:Area,table:string,calls:readonly Call[]){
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

export async function refreshCopies(wanted:readonly Area[]):Promise<void>{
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
