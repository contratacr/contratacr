import 'server-only';
import {directoryDatabase} from '@/lib/directory/d1';
import type {D1Database} from '@/lib/directory/d1/read';
import {sourceHost} from '@/lib/directory/d1/sync';
import {withPromiseTimeout} from '@/lib/promise-timeout';
import {createAdminClient} from '@/lib/supabase/admin';
import {CopySearch,NotInCopy,hoursRows,profileRow,supplyRows,todayRows,type CopyOptions} from './read';
import {takeChanges} from './sync';

// The copy of the public professional profiles in Cloudflare D1 for the pages (docs/infra/profesionales-d1.md). Off unless
// PROFESSIONALS_D1_READ=1 and the copy is complete, recent and of this same database; then, and for whatever it does not
// answer or when it fails or is slow, every caller goes on to the database as before.
const MAX_AGE_MS=10*60_000,READ_TIMEOUT_MS=2_500,REST_MS=30_000,REFRESH_MS=4_000;
let restUntil=0;

async function read<T>(name:string,work:(db:D1Database,o:CopyOptions)=>Promise<T|null>):Promise<T|null>{
 if(process.env.PROFESSIONALS_D1_READ!=='1'||Date.now()<restUntil)return null;
 const db=await directoryDatabase();if(!db)return null;
 try{return await withPromiseTimeout(work(db,{source:sourceHost(process.env.NEXT_PUBLIC_SUPABASE_URL),maxAgeMs:MAX_AGE_MS}),READ_TIMEOUT_MS,'profiles copy: read timeout');}
 catch(e){
  if(e instanceof NotInCopy)return null;
  restUntil=Date.now()+REST_MS;
  console.warn('[profesionales-d1] not used',name,e instanceof Error?e.message.slice(0,160):'failed');
  return null;
 }
}
/** The rows of a search; `build` adds its filters to the same builder it uses with the database. */
export const searchCopy=(build:(q:CopySearch)=>CopySearch)=>read('search',(db,o)=>build(new CopySearch()).run(db,o));
export const profileCopy=(slug:string)=>read('profile',(db,o)=>profileRow(db,slug,o));
export const hoursCopy=()=>read('hours',hoursRows);
export const todayCopy=(ids:readonly string[])=>read('today',(db,o)=>todayRows(db,ids.map(x=>x.toLowerCase()),o));
export const supplyCopy=()=>read('supply',supplyRows);

/** After a decision or an edit saved by the server: copied now, without waiting for the next minute. If that fails, the pages go
 * back to the database until the next complete run. Never throws. */
export async function refreshProfessionalsCopy():Promise<void>{
 if(process.env.PROFESSIONALS_D1_SYNC!=='1')return;
 const db=await directoryDatabase();if(!db)return;
 const begun=Date.now(),client=createAdminClient({timeoutMs:REFRESH_MS});
 try{
  await withPromiseTimeout((async()=>{
   const st=new Map((await db.prepare("select k,v from pro_state where k in('source','walk_run')").all<{k:string;v:string}>()).results.map(r=>[r.k,r.v]));
   if(st.get('source')!==sourceHost(process.env.NEXT_PUBLIC_SUPABASE_URL))return;// not loaded yet, or of another database: never read
   const r=await takeChanges(db,async(name,args)=>{const a=await client.rpc(name,args);if(a.error)throw new Error(`${name} ${a.error.message}`);return a.data;},
    Number(st.get('walk_run')??0),()=>Date.now()-begun>REFRESH_MS,Date.now,false);
   if(!r.caughtUp)throw new Error('more changes than time');
  })(),REFRESH_MS,'profiles copy: refresh timeout');
 }catch(e){
  console.error('[profesionales-d1] refresh left to the next run',e instanceof Error?e.message.slice(0,160):'failed');
  await withPromiseTimeout(db.prepare("update pro_state set v=?1 where k='hold'").bind(String(Date.now())).run(),READ_TIMEOUT_MS).catch(()=>{});
 }
}
