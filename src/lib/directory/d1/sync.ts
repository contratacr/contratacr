import {D1_SCHEMA,encodePlace,type SourcePlace} from './encode';
import {storePages,type SourcePage} from './pages-store';
import type {D1Database,D1Statement} from './read';

// Keeps the copy of the public directory in Cloudflare D1 up to date (docs/infra/directorio-d1.md). Runs in the every-minute
// cron of the main Worker, after the outage watch (never with the database down), one small read at a time:
//  1. the changes the database noted since the last run (migration 782), removals first;
//  2. while a comparison is on (the first load, once a day, or after a gap): one page of slugs, and only the places that are
//     missing or were edited. At its end, whatever the database did not list is removed;
//  3. the cards' extras and pages (migration 783) of the places that lack them, some hundreds each minute. A failure here
//     only pauses this part.
// Any error stops the run and waits five minutes. The copy says until when it is up to date; the pages stop using it when that
// is old (read.ts).

export type DirectorySyncEnv={DIRECTORY_D1_SYNC?:string;DIRECTORIO_D1?:D1Database;NEXT_PUBLIC_SUPABASE_URL?:string;SUPABASE_SERVICE_ROLE_KEY?:string};
export type SourceRpc=(name:string,args:Record<string,unknown>)=>Promise<unknown>;
export type SyncReport={ran:boolean;changes:number;written:number;removed:number;compared:number;complete:boolean;pages:number;reason?:string;pagesReason?:string};

const EXPORT=100,PAGES=50,PAGES_A_RUN=500,CHANGES=500,SLUGS=1000;
const RUN_MS=35_000,LEASE_MS=120_000,PAUSE_MS=300_000,DAY_MS=86_400_000,SOURCE_TIMEOUT_MS=15_000;
/** A comparison that would remove more than this is not believed: the pages go back to the database until someone looks. */
const suspicious=(gone:number,total:number)=>gone>Math.max(100,total*0.2);

export const sourceHost=(url:string|undefined):string=>{try{return new URL(url??'').hostname;}catch{return '';}};

export function supabaseRpc(env:DirectorySyncEnv,doFetch:typeof fetch=fetch):SourceRpc{
 const base=(env.NEXT_PUBLIC_SUPABASE_URL??'').replace(/\/$/,''),key=env.SUPABASE_SERVICE_ROLE_KEY??'';
 return async(name,args)=>{
  const r=await doFetch(`${base}/rest/v1/rpc/${name}`,{method:'POST',headers:{apikey:key,Authorization:`Bearer ${key}`,'Content-Type':'application/json'},body:JSON.stringify(args),signal:AbortSignal.timeout(SOURCE_TIMEOUT_MS)});
  if(!r.ok){await r.body?.cancel();throw new Error(`${name} ${r.status}`);}
  return r.json();
 };
}

const COLUMNS=['slug','sec','v','kind','a1','a2','p1','p2','p3','lat','lng','ra','rc','is24','hh','cuis','brand','brand_label','plv','soda','atm','pub','res','price','nm','kw','txt','lex','hay',
 'o_rel','o_best','o_new','o_dist','o_pa','o_pd','src_ms'] as const;
// Not a place that the application hid after this read of the database began.
const ALLOWED="not exists(select 1 from gone g where g.slug=json_extract(j.value,'$.slug') and g.at>=?2)";
const SLUGS_IN='(select value from json_each(?1))';

/** The statements that take places out of the copy (`note`: the application hid them, see ALLOWED). */
export function removalStatements(db:D1Database,slugs:readonly string[],note:number|null):D1Statement[]{
 const s=JSON.stringify(slugs);
 return [...['place','card','open_at','offer'].map(t=>db.prepare(`delete from ${t} where slug in ${SLUGS_IN}`).bind(s)),
  ...(note==null?[]:[db.prepare('insert into gone(slug,at) select value,?2 from json_each(?1) where true on conflict(slug) do update set at=max(at,excluded.at)').bind(s,note)])];
}

/** Writes places in one transaction. `startedAt`: when their read of the database began. */
export async function storePlaces(db:D1Database,places:readonly SourcePlace[],run:number,startedAt:number):Promise<void>{
 if(!places.length)return;
 const rows=JSON.stringify(places.map(encodePlace)),slugs=JSON.stringify(places.map(p=>p.slug));
 // A bound value holds 2 MB at most.
 if(rows.length>600_000&&places.length>1){
  const half=places.length>>1;
  await storePlaces(db,places.slice(0,half),run,startedAt);return storePlaces(db,places.slice(half),run,startedAt);
 }
 await db.batch([
  db.prepare(`delete from open_at where slug in ${SLUGS_IN}`).bind(slugs),
  db.prepare(`delete from offer where slug in ${SLUGS_IN}`).bind(slugs),
  db.prepare(`insert into place(${COLUMNS.join(',')},seen) select ${COLUMNS.map(c=>`json_extract(j.value,'$.row.${c}')`).join(',')},?3 from json_each(?1) j where ${ALLOWED}`
   +` on conflict(slug) do update set ${[...COLUMNS.slice(1),'seen'].map(c=>`${c}=excluded.${c}`).join(',')}`).bind(rows,startedAt,run),
  db.prepare(`insert into card(slug,j) select json_extract(j.value,'$.slug'),json_extract(j.value,'$.card') from json_each(?1) j where ${ALLOWED} on conflict(slug) do update set j=excluded.j`).bind(rows,startedAt),
  db.prepare(`insert into open_at(slug,f,t) select json_extract(j.value,'$.slug'),json_extract(x.value,'$[0]'),json_extract(x.value,'$[1]') from json_each(?1) j cross join json_each(j.value,'$.open') x where ${ALLOWED}`).bind(rows,startedAt),
  db.prepare(`insert into offer(slug,f,t) select json_extract(j.value,'$.slug'),json_extract(x.value,'$[0]'),json_extract(x.value,'$[1]') from json_each(?1) j cross join json_each(j.value,'$.offers') x where ${ALLOWED}`).bind(rows,startedAt),
 ]);
}

/** Costa Rica hour, for the daily comparison. */
const hourCR=(now:number)=>new Date(now-6*3_600_000).getUTCHours();

const comparisonDue=(st:Map<string,string>,now:number)=>now-Number(st.get('walk_done_at')??0)>DAY_MS*0.8&&[2,3,4].includes(hourCR(now));

/** The copy is complete, with no page waiting, and only waits for changes: the question of the minute (cron/pending.ts) can speak for it. */
export async function copyReady(db:D1Database,source:string,now:number):Promise<boolean>{
 const st=new Map((await db.prepare("select k,v from state union all select 'todo',cast(exists(select 1 from page_todo) as text)").all<{k:string;v:string}>()).results.map(r=>[r.k,r.v]));
 return st.get('schema')===D1_SCHEMA&&!!source&&st.get('source')===source&&st.get('complete')==='1'&&st.get('walk_on')!=='1'&&!(Number(st.get('pause_until')??0)>now)&&!comparisonDue(st,now)
  &&!(st.get('pages')==='1'&&st.get('todo')!=='0');
}
/** Nothing changed until `askedAt`. Never earlier than what another run already said. */
export async function copyQuiet(db:D1Database,askedAt:number):Promise<void>{
 await db.prepare("update state set v=?1 where k='fresh_at' and cast(v as integer)<cast(?1 as integer)").bind(String(askedAt)).run();
}

export async function syncDirectoryCopy(db:D1Database,rpc:SourceRpc,source:string,clock:()=>number=Date.now):Promise<SyncReport>{
 const report:SyncReport={ran:false,changes:0,written:0,removed:0,compared:0,complete:false,pages:0};
 const begun=clock(),st=new Map((await db.prepare('select k,v from state').all<{k:string;v:string}>()).results.map(r=>[r.k,r.v]));
 const n=(k:string)=>Number(st.get(k)??0);
 const set=(values:Record<string,string|number>)=>{for(const [k,v] of Object.entries(values))st.set(k,String(v));
  return Object.entries(values).map(([k,v])=>db.prepare('insert into state(k,v) values(?1,?2) on conflict(k) do update set v=excluded.v').bind(k,String(v)));};
 if(st.get('schema')!==D1_SCHEMA)return {...report,reason:'schema'};
 if(!source||(st.get('source')&&st.get('source')!==source))return {...report,reason:'source'};// never two databases in one copy
 if(n('pause_until')>begun)return {...report,reason:'paused'};
 // One run at a time, also when a minute's run is longer than a minute.
 const lease=await db.prepare("update state set v=?1 where k='lease' and cast(v as integer)<?2").bind(String(begun+LEASE_MS),begun).run();
 if(lease.meta?.changes!==1)return {...report,reason:'busy'};
 report.ran=true;
 const late=()=>clock()-begun>RUN_MS;
 const copy=async(slugs:readonly string[])=>{
  for(let i=0;i<slugs.length;i+=EXPORT){
   if(late())return false;
   const part=slugs.slice(i,i+EXPORT),startedAt=clock(),r=await rpc('dir_sync_places',{p_slugs:part}) as {places:SourcePlace[];sectionNames:string[]};
   if(!Array.isArray(r?.places)||!Array.isArray(r.sectionNames))throw new Error('dir_sync_places answer');
   if(JSON.stringify(r.sectionNames)!==st.get('names'))
    await db.batch([db.prepare('delete from section_name'),db.prepare('insert or ignore into section_name(n) select value from json_each(?1)').bind(JSON.stringify(r.sectionNames)),...set({names:JSON.stringify(r.sectionNames)})]);
   await storePlaces(db,r.places,n('walk_run'),startedAt);report.written+=r.places.length;
   const found=new Set(r.places.map(p=>p.slug)),gone=part.filter(s=>!found.has(s));
   if(gone.length){await db.batch(removalStatements(db,gone,null));report.removed+=gone.length;}
  }
  return true;
 };
 try{
  if(!st.get('source'))await db.batch(set({source}));
  // 1. changes
  let done:number[]=[],caughtUp=false;
  while(!late()){
   const askedAt=clock(),r=await rpc('dir_sync_changes',{p_done:done,p_limit:CHANGES}) as {gap:boolean;rows:[number,string,boolean][]};
   if(!Array.isArray(r?.rows))throw new Error('dir_sync_changes answer');
   // The database was not noting changes: compare everything, from a minute later (a change being saved right now is not noted).
   if(r.gap)await db.batch(set({complete:0,walk_on:1,walk_run:n('walk_run')+1,walk_cursor:'',walk_started_at:askedAt,walk_from:askedAt+50_000}));
   // What only changed a photo or a text in the meantime is not seen by the comparison: every page is copied again.
   if(r.gap&&st.get('pages')==='1')await db.batch([db.prepare('delete from page'),db.prepare('insert or ignore into page_todo(slug) select slug from place')]);
   if(!r.rows.length){done=[];caughtUp=true;await db.batch(set({fresh_at:askedAt}));break;}
   const gone=[...new Set(r.rows.filter(x=>x[2]).map(x=>x[1]))],edited=[...new Set(r.rows.filter(x=>!x[2]).map(x=>x[1]))];
   if(gone.length){await db.batch(removalStatements(db,gone,null));report.removed+=gone.length;}
   // A removed place that is public again is among the edited ones, now or in the next page.
   const all=await copy(edited);
   done=r.rows.filter(x=>x[2]||all).map(x=>x[0]);report.changes+=done.length;
   if(!all)break;
   // Less than a whole answer: nothing else was noted when it was asked, and now all of it is copied. Waiting for an empty one never ended while
   // somebody was loading businesses: the copy grew old and the pages waited.
   if(r.rows.length<CHANGES){caughtUp=true;await db.batch(set({fresh_at:askedAt}));break;}
  }
  if(done.length)await rpc('dir_sync_changes',{p_done:done,p_limit:1});
  // 2. comparison
  const now=clock();
  if(caughtUp&&st.get('walk_on')!=='1'&&(st.get('complete')!=='1'||comparisonDue(st,now)))
   await db.batch(set({walk_on:1,walk_run:n('walk_run')+1,walk_cursor:'',walk_started_at:now,walk_from:now}));
  if(caughtUp&&st.get('walk_on')==='1'&&n('walk_from')<=now&&!late()){
   const r=await rpc('dir_sync_slugs',{p_after:st.get('walk_cursor')||null,p_limit:SLUGS}) as {rows:[string,number][];next:string|null};
   if(!Array.isArray(r?.rows))throw new Error('dir_sync_slugs answer');
   const slugs=JSON.stringify(r.rows.map(x=>x[0])),[,have]=await db.batch<{slug:string;src_ms:number}>([
    db.prepare(`update place set seen=?2 where slug in ${SLUGS_IN} and seen<>?2`).bind(slugs,n('walk_run')),db.prepare(`select slug,src_ms from place where slug in ${SLUGS_IN}`).bind(slugs)]);
   const known=new Map(have!.results.map(x=>[x.slug,x.src_ms]));report.compared=r.rows.length;
   // The page is asked for again when there was no time for all of it: what is already copied is skipped then.
   if(await copy(r.rows.filter(([s,ms])=>known.get(s)!==ms).map(x=>x[0]))){
    if(r.next)await db.batch(set({walk_cursor:r.next}));
    else{
     const run=n('walk_run'),[left,total]=await db.batch<{slug:string;n:number}>([db.prepare('select slug from place where seen<?1').bind(run),db.prepare('select count(*) n from place')]);
     const lost=left!.results.map(x=>x.slug);
     if(suspicious(lost.length,total!.results[0]?.n??0)){
      console.error('[directorio-d1] comparison would remove too many places; copy switched off');
      await db.batch(set({complete:0,walk_on:0,pause_until:clock()+DAY_MS}));
     }else{
      for(let i=0;i<lost.length;i+=1000)await db.batch(removalStatements(db,lost.slice(i,i+1000),null));
      report.removed+=lost.length;
      await db.batch([...set({complete:1,walk_on:0,walk_cursor:'',walk_done_at:clock()}),db.prepare('delete from gone where at<?1').bind(clock()-DAY_MS)]);
     }
    }
   }
  }
  // 3. pages
  if(caughtUp&&st.get('pages')==='1'&&n('pages_pause_until')<=clock()){
   try{
    while(!late()&&report.pages<PAGES_A_RUN){
     const todo=(await db.prepare('select slug from page_todo limit ?1').bind(PAGES).all<{slug:string}>()).results.map(x=>x.slug);
     if(!todo.length)break;
     const startedAt=clock(),r=await rpc('dir_sync_pages',{p_slugs:todo}) as {places:SourcePage[]};
     if(!Array.isArray(r?.places))throw new Error('dir_sync_pages answer');
     await storePages(db,todo,r.places,startedAt);report.pages+=todo.length;
    }
   }catch(e){
    report.pagesReason=e instanceof Error?e.message.slice(0,120):'failed';
    console.error('[directorio-d1] pages stopped',report.pagesReason);
    await db.batch(set({pages_pause_until:clock()+PAUSE_MS}));
   }
  }
 }catch(e){
  report.reason=e instanceof Error?e.message.slice(0,120):'failed';
  console.error('[directorio-d1] sync stopped',report.reason);
  await db.batch(set({pause_until:clock()+PAUSE_MS})).catch(()=>{});
 }finally{
  await db.prepare("update state set v='0' where k='lease'").run().catch(()=>{});
 }
 report.complete=st.get('complete')==='1';
 return report;
}

/** Cron entry (cloudflare-worker.js). Does nothing without DIRECTORY_D1_SYNC=1 and the database. */
export async function runDirectoryCopySync(env:DirectorySyncEnv):Promise<void>{
 if(env.DIRECTORY_D1_SYNC!=='1'||!env.DIRECTORIO_D1||!env.SUPABASE_SERVICE_ROLE_KEY)return;
 await syncDirectoryCopy(env.DIRECTORIO_D1,supabaseRpc(env),sourceHost(env.NEXT_PUBLIC_SUPABASE_URL));
}
