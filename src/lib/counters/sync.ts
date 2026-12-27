import type {D1Database} from '../directory/d1/read';
import {sourceHost,supabaseRpc} from '../directory/d1/sync';
import {drainVisits} from './visit-queue';
import {BEAT_MS,KINDS,SOURCES,addDays,counterOf,crDay,summaryUpsert,type CounterKind,type CounterNamespace,type CountRow} from './shared';

// Cron of the visit counters in Durable Objects (docs/infra/contadores-do.md), in the main Worker: brings the history that
// the database already has, compares each closed day per place and listing, and forgets what the database no longer has.
// The database leads: a difference is written down (activity_diff) and the object is set to the database's figure.
export type CounterSyncEnv={COUNTERS?:CounterNamespace;DATOS_D1?:D1Database;NEXT_PUBLIC_SUPABASE_URL?:string;SUPABASE_SERVICE_ROLE_KEY?:string;COUNTERS_DO_WRITE?:string;VISITS_D1_WRITE?:string};
type ItemRow=CountRow&{item:string};
export type CounterSource={
 /** Up to `limit` rows of the daily counters of days <= `until` (or of exactly `only`), ordered by item, day and metric. */
 rows(kind:CounterKind,where:{until?:string;only?:string},offset:number,limit:number):Promise<ItemRow[]>;
 /** Which of these places or listings still have their row. */
 existing(kind:CounterKind,ids:readonly string[]):Promise<string[]>;
};

/** Objects written or asked in one run. */
export const BATCH=100;
const PAGE=1000,IDS=100;

export function restSource(env:CounterSyncEnv):CounterSource{
 const get=async(path:string)=>{
  const key=env.SUPABASE_SERVICE_ROLE_KEY!;
  const r=await fetch(`${env.NEXT_PUBLIC_SUPABASE_URL}/rest/v1/${path}`,{headers:{apikey:key,Authorization:`Bearer ${key}`},signal:AbortSignal.timeout(8_000)});
  if(!r.ok)throw new Error(`counters source ${r.status}`);
  return await r.json() as Record<string,unknown>[];
 };
 return {
  rows:async(kind,{until,only},offset,limit)=>{
   const s=SOURCES[kind];
   return (await get(`${s.table}?select=item:${s.id},day,metric,count&day=${only?`eq.${only}`:`lte.${until}`}&order=${s.id},day,metric&offset=${offset}&limit=${limit}`)) as ItemRow[];
  },
  existing:async(kind,ids)=>(await get(`${SOURCES[kind].parent}?select=id&id=in.(${ids.join(',')})`)).map(r=>String(r.id)),
 };
}

const state=async(db:D1Database)=>new Map((await db.prepare('select k,v from activity_state').all<{k:string;v:string}>()).results.map(r=>[r.k,r.v]));
const save=(db:D1Database,values:Record<string,string|number>)=>db.batch(Object.entries(values).map(([k,v])=>db.prepare('insert into activity_state(k,v) values(?1,?2) on conflict(k) do update set v=excluded.v').bind(k,String(v))));
const byItem=(rows:readonly ItemRow[])=>{const out=new Map<string,CountRow[]>();for(const {item,day,metric,count} of rows){if(!out.has(item))out.set(item,[]);out.get(item)!.push({day,metric,count});}return out;};

/** The closed days that the database has, one page per run. True when everything is in. */
async function seed(env:Required<Pick<CounterSyncEnv,'COUNTERS'|'DATOS_D1'>>,source:CounterSource,st:Map<string,string>):Promise<boolean>{
 const db=env.DATOS_D1,start=st.get('start')!,at=Number(st.get('seed_kind')??0),offset=Number(st.get('seed_offset')??0),kind=KINDS[at]!;
 const rows=await source.rows(kind,{until:start},offset,BATCH);
 // The last item of a full page may go on in the next one: set() replaces per row, so both halves stay.
 for(const [item,counts] of byItem(rows)){
  await counterOf(env.COUNTERS,kind,item).set(counts);
  await db.batch(counts.map(c=>db.prepare(summaryUpsert(false)).bind(kind,item,c.day,c.metric,c.count)));
 }
 if(rows.length===BATCH){await save(db,{seed_offset:offset+rows.length});return false;}
 if(at+1<KINDS.length){await save(db,{seed_kind:at+1,seed_offset:0});return false;}
 await save(db,{ready:1,seed_kind:0,seed_offset:0});
 return true;
}

/** One closed day, place by place and listing by listing. */
async function compare(env:Required<Pick<CounterSyncEnv,'COUNTERS'|'DATOS_D1'>>,source:CounterSource,st:Map<string,string>,day:string,now:number){
 const db=env.DATOS_D1,theirs=new Map<string,Map<string,number>>();
 const add=(key:string)=>{let m=theirs.get(key);if(!m){m=new Map();theirs.set(key,m);}return m;};
 for(const kind of KINDS)for(let offset=0;;offset+=PAGE){
  const rows=await source.rows(kind,{only:day},offset,PAGE);
  for(const r of rows)add(`${kind}:${r.item}`).set(r.metric,r.count);
  if(rows.length<PAGE)break;
 }
 // Also what only the copy has.
 for(const r of (await db.prepare('select kind,item from activity_daily where day=?1 group by kind,item').bind(day).all<{kind:string;item:string}>()).results)add(`${r.kind}:${r.item}`);
 // Where the last run stopped, only if it was on this same day: another day starts from the beginning.
 const resumed=st.get('compare_day')===day;
 const keys=[...theirs.keys()].sort(),from=(resumed&&st.get('compare_after'))||'',todo=keys.filter(k=>k>from),page=todo.slice(0,BATCH);
 let differences=resumed?Number(st.get('compare_differences')??0):0;
 for(const key of page){
  const [kind,item]=key.split(':') as [CounterKind,string],want=theirs.get(key)!,object=counterOf(env.COUNTERS,kind,item);
  const have=new Map((await object.daily(day,day)).map(r=>[r.metric,r.count]));
  const summary=new Map((await db.prepare('select metric,count from activity_daily where kind=?1 and item=?2 and day=?3').bind(kind,item,day).all<{metric:string;count:number}>()).results.map(r=>[r.metric,r.count]));
  const metrics=[...new Set([...want.keys(),...have.keys(),...summary.keys()])];
  const wrong=metrics.filter(m=>(want.get(m)??0)!==(have.get(m)??0));
  if(wrong.length){
   differences+=wrong.length;
   await db.batch(wrong.map(m=>db.prepare('insert or replace into activity_diff(day,kind,item,metric,source,object,at) values(?1,?2,?3,?4,?5,?6,?7)').bind(day,kind,item,m,want.get(m)??0,have.get(m)??0,new Date(now).toISOString())));
   await object.set(wrong.map(m=>({day,metric:m,count:want.get(m)??0})));
  }
  const stale=metrics.filter(m=>(want.get(m)??0)!==(summary.get(m)??0));
  if(stale.length)await db.batch(stale.map(m=>db.prepare(summaryUpsert(false)).bind(kind,item,day,m,want.get(m)??0)));
 }
 if(todo.length>page.length){await save(db,{compare_day:day,compare_after:page.at(-1)!,compare_differences:differences});return;}
 await save(db,{compared:day,compare_after:'',compare_differences:0,last_compare:JSON.stringify({day,items:keys.length,differences,at:new Date(now).toISOString()})});
 await db.prepare('delete from activity_diff where day<?1').bind(addDays(day,-30)).run();
}

/** A place or listing whose row is gone from the database took its counters with it there: here too. */
async function forget(env:Required<Pick<CounterSyncEnv,'COUNTERS'|'DATOS_D1'>>,source:CounterSource,st:Map<string,string>,day:string){
 const db=env.DATOS_D1,[kind,after='']=(st.get('gone_at')??`${KINDS[0]}:`).split(':') as [CounterKind,string?];
 const ids=(await db.prepare('select distinct item from activity_daily where kind=?1 and item>?2 order by item limit ?3').bind(kind,after,IDS).all<{item:string}>()).results.map(r=>r.item);
 if(ids.length){
  const there=new Set(await source.existing(kind,ids)),gone=ids.filter(id=>!there.has(id));
  // So many at once is more likely a wrong answer than a real removal: nothing is erased until somebody looks.
  if(gone.length>Math.max(20,ids.length*0.2))console.error('[counters] too many rows missing in the database; nothing erased',kind);
  else for(const item of gone){
   await counterOf(env.COUNTERS,kind,item).erase();
   await db.prepare('delete from activity_daily where kind=?1 and item=?2').bind(kind,item).run();
  }
 }
 if(ids.length===IDS){await save(db,{gone_at:`${kind}:${ids.at(-1)}`});return;}
 const next=KINDS[KINDS.indexOf(kind)+1];
 await save(db,next?{gone_at:`${next}:`}:{gone_at:`${KINDS[0]}:`,forgotten:day});
}

/** Cron entry (cloudflare-worker.js), before the one of the counters: the visits that wait in D1 (docs/infra/visitas-en-grupo.md). */
export async function runVisitQueue(env:CounterSyncEnv):Promise<number>{
 if(!env.DATOS_D1||!env.SUPABASE_SERVICE_ROLE_KEY)return 0;
 return drainVisits(env.DATOS_D1,supabaseRpc(env),sourceHost(env.NEXT_PUBLIC_SUPABASE_URL),env,env.COUNTERS_DO_WRITE==='1'?env.COUNTERS??null:null);
}
/** Cron entry (cloudflare-worker.js). Does nothing without the variable, the objects and the database of the summary. */
export async function runCounterSync(env:CounterSyncEnv,source?:CounterSource,clock:()=>number=Date.now):Promise<void>{
 const {COUNTERS,DATOS_D1:db}=env;
 if(env.COUNTERS_DO_WRITE!=='1'||!COUNTERS||!db||(!source&&!env.SUPABASE_SERVICE_ROLE_KEY))return;
 const from=source??restSource(env),bound={COUNTERS,DATOS_D1:db},now=clock(),today=crDay(now);
 try{
  let st=await state(db);
  // First run, or the switch was off (or the cron stopped): what the database counted meanwhile is brought again.
  if(!st.get('start')||now-Number(st.get('beat')??0)>BEAT_MS){
   await save(db,{start:today,ready:0,seed_kind:0,seed_offset:0,compare_after:'',compare_differences:0});st=await state(db);
  }
  await save(db,{beat:now});
  // The history goes in once the day the writing began is over: its total is final then, and replacing it loses nothing.
  if(st.get('ready')!=='1'){if(today>st.get('start')!)await seed(bound,from,st);return;}
  const yesterday=addDays(today,-1),hour=new Date(now-6*3_600_000).getUTCHours();
  if(![2,3,4].includes(hour))return;
  if(yesterday>st.get('start')!&&st.get('compared')!==yesterday)await compare(bound,from,st,yesterday,now);
  else if(st.get('forgotten')!==today)await forget(bound,from,st,today);
 }catch(e){console.error('[counters] sync stopped',e instanceof Error?e.message.slice(0,120):'failed');}
}
