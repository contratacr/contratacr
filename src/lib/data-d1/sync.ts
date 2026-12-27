import type {D1Database,D1Statement} from '../directory/d1/read';
import {sourceHost,supabaseRpc,type SourceRpc} from '../directory/d1/sync';
import {AREAS,AREA_NAMES,LATER_COLUMNS,LED,TABLES,WITHDRAWN_COLUMNS,areaOf,ledBy,type Area} from './tables';
import {drainFirst} from './first';
import {drainEvents} from './event-queue';

// Keeps the copies of the catalogue, events, e-mail and audit in Cloudflare D1 up to date (docs/infra/areas-d1.md). Same design
// as the directory and the professionals (professionals/d1/sync.ts), in a private database of its own and once for every table.
// Every minute one question says which areas changed (quietAreas); of those, and right after an edit (index.ts), the rows that changed. On the first load, once a day (a week for
// the audit) and after a gap: fingerprints of every row, and only the data of those that differ.

export const COPY_SCHEMA='1';
export type AreaSyncEnv={DATOS_D1?:D1Database;NEXT_PUBLIC_SUPABASE_URL?:string;SUPABASE_SERVICE_ROLE_KEY?:string}&Record<string,unknown>;
export type SourceRow={k:string;h:string;r:Record<string,unknown>};
export type TableAnswer={at:number;rows:SourceRow[];gone:string[]};
type Changes={ids:number[];tables:(TableAnswer&{t:string})[];gap:boolean;more:boolean};
export type AreaSyncReport={ran:boolean;written:number;removed:number;compared:number;complete:boolean;reason?:string};

const ROWS=100,LIST=500,RUN_MS=20_000,LEASE_MS=60_000,DAY_MS=86_400_000;
/** A comparison that would remove more than this is not believed: the pages go back to the source until someone looks. */
const suspicious=(gone:number,total:number)=>gone>Math.max(20,total*0.2);
const IDS='(select value from json_each(?1))';

/** `guard`: D1 may be the one that knows (first.ts): what it has not sent yet is neither replaced nor removed by the copy. */
const uniqueOf=(table:string,guard:boolean)=>guard?LED[ledBy(table)!]?.tables[table]:undefined;
/** Not a row (`from`: how to read its column) that waits in pending_writes. */
export const notPending=(table:string,columns:readonly string[],from:(c:string)=>string)=>`not exists(select 1 from pending_writes p where p.area='${ledBy(table)}' and p.k=json_array('${table}',${columns.map(from).join(',')}))`;

export function storeStatements(db:D1Database,table:string,rows:readonly SourceRow[],at:number,run:number,guard=false):D1Statement[]{
 if(!rows.length)return [];
 const without=WITHDRAWN_COLUMNS[table];if(without?.some(c=>c in rows[0]!.r))rows=rows.map(x=>({...x,r:Object.fromEntries(Object.entries(x.r).filter(([c])=>!without.includes(c)))}));
 const spec=TABLES[table]!,names=Object.keys(spec).filter(c=>c in rows[0]!.r||!LATER_COLUMNS[table]?.includes(c));
 // A column that the copy does not know (or lost) means that the source changed: stop, and the pages read the source.
 for(const {r} of rows)if(Object.keys(r).length!==names.length||names.some(c=>!(c in r)))throw new Error(`${table}: other columns`);
 const text=JSON.stringify(rows);
 // A bound value holds 2 MB at most.
 if(text.length>600_000&&rows.length>1){const half=rows.length>>1;return [...storeStatements(db,table,rows.slice(0,half),at,run,guard),...storeStatements(db,table,rows.slice(half),at,run,guard)];}
 // Of the comparison that is on now, also when it began after the caller read its number: its end removes older ones.
 const all=['_h','_at','_seen',...names],unique=uniqueOf(table,guard);
 // Neither removed nor written by a newer answer.
 const current=(tbl:string)=>`not exists(select 1 from copy_gone g where g.tbl=${tbl} and g.k=json_extract(j.value,'$.k') and g.at>=?2)`;
 const mine=unique&&notPending(table,unique,c=>`json_extract(j.value,'$.r.${c}')`),other=unique&&`${unique.map(c=>`t.${c}=json_extract(j.value,'$.r.${c}')`).join(' and ')} and t._k<>json_extract(j.value,'$.k')`;
 const insert=db.prepare(`insert into ${table}(_k,${all.join(',')}) select json_extract(j.value,'$.k'),json_extract(j.value,'$.h'),?2,(select max(?3,cast(v as integer)) from copy_state where area=?4 and k='walk_run'),${names.map(c=>spec[c]==='json'?`nullif(j.value->'$.r.${c}','null')`:`json_extract(j.value,'$.r.${c}')`).join(',')}`
  +` from json_each(?1) j where ${current('?5')}${unique?` and ${mine} and not exists(select 1 from ${table} t where ${other})`:''}`
  +` on conflict(_k) do update set ${all.map(c=>`${c}=excluded.${c}`).join(',')} where excluded._at>=${table}._at`).bind(text,at,run,areaOf(table),table);
 // The same favourite with another identifier: the one of the source stays.
 return unique?[db.prepare(`delete from ${table} where _k in(select t._k from json_each(?1) j cross join ${table} t on ${other} where t._at<=?2 and ${current('?3')} and ${mine})`).bind(text,at,table),insert]:[insert];
}
export function removeStatements(db:D1Database,table:string,keys:readonly string[],at:number,guard=false):D1Statement[]{
 if(!keys.length)return [];
 const s=JSON.stringify(keys),unique=uniqueOf(table,guard);
 return [unique?db.prepare(`delete from ${table} where _k in ${IDS} and _at<=?2 and ${notPending(table,unique,c=>`${table}.${c}`)}`).bind(s,at):db.prepare(`delete from ${table} where _k in ${IDS} and _at<=?2`).bind(s,at),
  db.prepare('insert into copy_gone(tbl,k,at) select ?3,value,?2 from json_each(?1) where true on conflict(tbl,k) do update set at=max(at,excluded.at)').bind(s,at,table)];
}
async function store(db:D1Database,table:string,rows:readonly SourceRow[],at:number,run:number,guard:boolean):Promise<void>{
 const all=storeStatements(db,table,rows,at,run,guard);
 if(uniqueOf(table,guard)){if(all.length)await db.batch(all);}else for(const one of all)await one.run();
}
async function remove(db:D1Database,table:string,keys:readonly string[],at:number,guard:boolean):Promise<number>{
 const all=removeStatements(db,table,keys,at,guard);if(!all.length)return 0;
 const [r]=await db.batch(all);
 return r?.meta?.changes??0;
}
/** Removals first, then the rows. How many really left. */
export async function applyRows(db:D1Database,table:string,a:TableAnswer,run:number,guard=false):Promise<number>{
 if(!Object.hasOwn(TABLES,table)||!Array.isArray(a?.rows)||!Array.isArray(a.gone)||!Number.isSafeInteger(a.at))throw new Error('area_sync answer');
 const removed=await remove(db,table,a.gone,a.at,guard);
 await store(db,table,a.rows,a.at,run,guard);
 return removed;
}
const setState=(db:D1Database,area:Area,values:Record<string,string|number>):D1Statement[]=>Object.entries(values).map(([k,v])=>db.prepare('insert into copy_state(area,k,v) values(?1,?2,?3) on conflict(area,k) do update set v=excluded.v').bind(area,k,String(v)));
export const readState=async(db:D1Database,area:Area)=>new Map((await db.prepare('select k,v from copy_state where area=?1').bind(area).all<{k:string;v:string}>()).results.map(r=>[r.k,r.v]));

/** Copies what the source noted, page by page. Returns only when there is nothing left, or `late` (caughtUp=false). Used by the
 * cron and, without waiting for it, after an edit: `at` puts their answers in order. `confirm` false: the next run confirms. */
export async function takeAreaChanges(db:D1Database,rpc:SourceRpc,area:Area,run:number,late:()=>boolean,clock:()=>number=Date.now,confirm=true,guard=false):Promise<{written:number;removed:number;caughtUp:boolean}>{
 const out={written:0,removed:0,caughtUp:false};let done:number[]=[];
 while(!late()){
  const askedAt=clock(),r=await rpc('area_sync_changes',{p_area:area,p_done:done,p_limit:ROWS}) as Changes;
  if(!Array.isArray(r?.ids)||!Array.isArray(r.tables)||r.tables.some(t=>!AREAS[area].tables.includes(t.t)))throw new Error('area_sync_changes answer');
  // The source was not noting changes: compare everything, from a minute later (a change being saved right now is not noted).
  if(r.gap){run++;await db.batch(setState(db,area,{complete:0,walk_on:1,walk_run:run,walk_table:0,walk_cursor:'',walk_n:0,walk_from:askedAt+50_000}));}
  for(const t of r.tables){out.removed+=await applyRows(db,t.t,t,run,guard);out.written+=t.rows.length;}
  done=r.ids;
  // Nothing more was noted: up to date as of this question. A failed refresh of the panel before it is covered too.
  if(!r.more){out.caughtUp=true;await db.batch([...setState(db,area,{fresh_at:askedAt}),db.prepare("update copy_state set v='0' where area=?1 and k='hold' and cast(v as integer)<?2").bind(area,askedAt)]);
   // One more question tells the source that these notes were copied, and takes whatever came meanwhile.
   if(!done.length||!confirm)break;
  }else out.caughtUp=false;
 }
 return out;
}

/** Costa Rica hour, for the comparison. */
const hourCR=(now:number)=>new Date(now-6*3_600_000).getUTCHours();

const comparisonDue=(st:Map<string,string>,area:Area,now:number)=>now-Number(st.get('walk_done_at')??0)>DAY_MS*(AREAS[area].compareDays-0.2)&&[2,3,4].includes(hourCR(now));

/** The areas whose copy is complete and only waits for changes. `compare`: one whose comparison is due is not. */
export async function readyAreas(db:D1Database,areas:readonly Area[],source:string,now:number,compare=true):Promise<Area[]>{
 if(!areas.length)return [];
 const state=new Map<string,Map<string,string>>();
 for(const r of (await db.prepare(`select area,k,v from copy_state where area in ${IDS}`).bind(JSON.stringify(areas)).all<{area:string;k:string;v:string}>()).results){if(!state.has(r.area))state.set(r.area,new Map());state.get(r.area)!.set(r.k,r.v);}
 return areas.filter(a=>{const st=state.get(a);return !!st&&st.get('schema')===COPY_SCHEMA&&!!source&&st.get('source')===source&&st.get('complete')==='1'&&st.get('walk_on')!=='1'&&!(Number(st.get('pause_until')??0)>now)&&!(compare&&comparisonDue(st,a,now));});
}
/** Nothing changed in these until `askedAt`: as at the end of takeAreaChanges. Never earlier than what another run already said. */
export async function markQuiet(db:D1Database,quiet:readonly Area[],askedAt:number):Promise<void>{
 if(quiet.length)await db.prepare(`update copy_state set v=case k when 'hold' then '0' else ?1 end where area in(select value from json_each(?2)) and((k='fresh_at' and cast(v as integer)<cast(?1 as integer)) or (k='hold' and v<>'0' and cast(v as integer)<cast(?1 as integer)))`).bind(String(askedAt),JSON.stringify(quiet)).run();
}
/** One small question for several areas (migration 813): those where nothing changed are marked as up to date and returned; each of the
 * others needs its own. `compare`: an area whose comparison is due is one of those. Throws when the source does not answer. */
export async function quietAreas(db:D1Database,rpc:SourceRpc,areas:readonly Area[],source:string,clock:()=>number=Date.now,compare=true):Promise<Area[]>{
 const ready=await readyAreas(db,areas,source,clock(),compare);
 if(!ready.length)return [];
 const askedAt=clock(),pending=await rpc('area_sync_pending',{p_areas:ready});
 if(!Array.isArray(pending))throw new Error('area_sync_pending answer');
 const quiet=ready.filter(a=>!pending.includes(a));
 await markQuiet(db,quiet,askedAt);
 return quiet;
}
/** The database does not have migration 813 yet: every area is asked for on its own, as before. */
export const withoutPending=(e:unknown)=>e instanceof Error&&/area_sync_pending.*(404|PGRST202|could not find|does not exist)/i.test(e.message);

export async function syncArea(db:D1Database,rpc:SourceRpc,area:Area,source:string,clock:()=>number=Date.now):Promise<AreaSyncReport>{
 const report:AreaSyncReport={ran:false,written:0,removed:0,compared:0,complete:false},begun=clock(),{tables}=AREAS[area];
 let st=await readState(db,area);const n=(k:string)=>Number(st.get(k)??0);
 if(st.get('schema')!==COPY_SCHEMA)return {...report,reason:'schema'};
 if(!source||(st.get('source')&&st.get('source')!==source))return {...report,reason:'source'};// never two databases in one copy
 if(n('pause_until')>begun)return {...report,reason:'paused'};
 const lease=await db.prepare("update copy_state set v=?1 where area=?3 and k='lease' and cast(v as integer)<?2").bind(String(begun+LEASE_MS),begun,area).run();
 if(lease.meta?.changes!==1)return {...report,reason:'busy'};
 report.ran=true;
 const late=()=>clock()-begun>RUN_MS;
 try{
  const guard=st.has('leads');// migration 0024 of D1; in `resenas`, 0026
  if(!st.get('source'))await db.batch(setState(db,area,{source}));
  const c=await takeAreaChanges(db,rpc,area,n('walk_run'),late,clock,true,guard);report.written=c.written;report.removed=c.removed;
  st=await readState(db,area);const now=clock();
  if(c.caughtUp&&st.get('walk_on')!=='1'&&(st.get('complete')!=='1'||comparisonDue(st,area,now))){
   await db.batch(setState(db,area,{walk_on:1,walk_run:n('walk_run')+1,walk_table:0,walk_cursor:'',walk_n:0,walk_from:now}));st=await readState(db,area);
  }
  while(c.caughtUp&&st.get('walk_on')==='1'&&n('walk_from')<=clock()&&!late()){
   const run=n('walk_run'),table=tables[n('walk_table')]!,r=await rpc('area_sync_list',{p_table:table,p_after:st.get('walk_cursor')||null,p_limit:LIST}) as {at:number;rows:[string,string][];next:string|null};
   if(!Array.isArray(r?.rows))throw new Error('area_sync_list answer');
   const ids=JSON.stringify(r.rows.map(x=>x[0])),[,have]=await db.batch<{_k:string;_h:string}>([db.prepare(`update ${table} set _seen=?2 where _k in ${IDS} and _seen<>?2`).bind(ids,run),db.prepare(`select _k,_h from ${table} where _k in ${IDS}`).bind(ids)]);
   const known=new Map(have!.results.map(x=>[x._k,x._h])),want=r.rows.filter(([k,h])=>known.get(k)!==h).map(x=>x[0]);report.compared+=r.rows.length;
   for(let i=0;i<want.length;i+=ROWS){
    // The page is asked for again when there was no time for all of it: what is already copied is skipped then.
    if(late())return report;
    const a=await rpc('area_sync_rows',{p_table:table,p_keys:want.slice(i,i+ROWS)}) as TableAnswer;report.removed+=await applyRows(db,table,a,run,guard);report.written+=a.rows.length;
   }
   const listed=n('walk_n')+r.rows.length;
   if(r.next){await db.batch(setState(db,area,{walk_cursor:r.next,walk_n:listed}));st.set('walk_cursor',r.next).set('walk_n',String(listed));continue;}
   const unique=uniqueOf(table,guard),[left,total]=await db.batch<{k:string;n:number}>([unique?db.prepare(`select _k k from ${table} where _seen<?1 and ${notPending(table,unique,c=>`${table}.${c}`)}`).bind(run):db.prepare(`select _k k from ${table} where _seen<?1`).bind(run),db.prepare(`select count(*) n from ${table}`)]);
   const lost=left!.results.map(x=>x.k),had=total!.results[0]?.n??0;
   if(suspicious(lost.length,had)){
    console.error('[areas-d1] comparison would remove too many rows; copy switched off',area,table);
    await db.batch(setState(db,area,{complete:0,walk_on:0,pause_until:clock()+DAY_MS}));
    break;
   }
   const removed=await remove(db,table,lost,r.at,guard);report.removed+=removed;
   // The counts of both sides, to look at them before switching the reads on.
   const counts={[`compared_${table}`]:JSON.stringify({source:listed,copy:had-removed,at:new Date(clock()).toISOString()})};
   if(n('walk_table')+1<tables.length){await db.batch(setState(db,area,{...counts,walk_table:n('walk_table')+1,walk_cursor:'',walk_n:0}));st=await readState(db,area);continue;}
   await db.batch([...setState(db,area,{...counts,complete:1,walk_on:0,walk_cursor:'',walk_done_at:clock()}),
    db.prepare(`delete from copy_gone where at<?1 and tbl in(select value from json_each(?2))`).bind(r.at-2*DAY_MS*1000,JSON.stringify(tables))]);
   break;
  }
 }catch(e){
  // The next minute tries again: one small question a minute is no load.
  report.reason=e instanceof Error?e.message.slice(0,120):'failed';
  console.error('[areas-d1] sync stopped',area,report.reason);
 }finally{
  report.complete=(await readState(db,area).catch(()=>st)).get('complete')==='1';
  await db.prepare("update copy_state set v='0' where area=?1 and k='lease'").bind(area).run().catch(()=>{});
 }
 return report;
}

export const areasOn=(env:Record<string,unknown>)=>AREA_NAMES.filter(a=>env[AREAS[a].sync]==='1');
/** Cron entry (cloudflare-worker.js). Does nothing without the database and the variable of some area. `known`: the areas that the question of
 * the minute (cron/pending.ts) already found up to date; without it, it asks. */
export async function runAreaCopySync(env:AreaSyncEnv,known?:readonly Area[]):Promise<void>{
 if(!env.DATOS_D1||!env.SUPABASE_SERVICE_ROLE_KEY)return;
 const areas=areasOn(env),rpc=supabaseRpc(env),source=sourceHost(env.NEXT_PUBLIC_SUPABASE_URL);
 // First what D1 saved and the database does not have, also with every switch off: nothing that was saved is left behind.
 const sent=await drainFirst(env.DATOS_D1,rpc,source,env)+await drainEvents(env.DATOS_D1,rpc,source,env);
 if(!areas.length)return;
 // What was just sent changed the database after that question.
 if(sent)known=undefined;
 let quiet:readonly Area[]=known??[];
 if(!known)try{quiet=await quietAreas(env.DATOS_D1,rpc,areas,source);}
 // A source that does not answer is not asked again, area by area: the next minute tries.
 catch(e){if(!withoutPending(e)){console.error('[areas-d1] sync stopped',e instanceof Error?e.message.slice(0,120):'failed');return;}}
 for(const area of areas)if(!quiet.includes(area))await syncArea(env.DATOS_D1,rpc,area,source).catch(()=>{});
}
