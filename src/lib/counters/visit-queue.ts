import type {D1Database} from '../directory/d1/read';
import type {SourceRpc} from '../directory/d1/sync';
import {countInObject,type CounterKind,type CounterNamespace} from './shared';

// Visits to businesses and listings that D1 receives first and Supabase receives in groups (docs/infra/visitas-en-grupo.md, 0067 of D1 and 924). Supabase still decides which ones
// count and is still where they are read: this is a waiting room, not a copy.
//  · Nothing is lost: a row leaves only once Supabase has answered for its group.
//  · Nothing counts twice: the key of the row is the visit itself, and Supabase keeps one per device, metric and day, whichever way it arrives.
//  · The object of the counters (contadores-do.md) hears of each one after Supabase, as before.
export type Visit={kind:CounterKind;/** Address of the business, or public code of the listing. */item:string;metric:string;visitor:string;actor:string|null;day:string};
type Waiting=Visit&{k:string;known:number|null};
type Answer={received?:number;visits?:{k:string;id:string;there:boolean}[]}|null;

/** How long a visit waits for others, and how many make a group go at once. */
export const HOLD_MS=10*60_000,FULL=200;
const RUN_MS=15_000,LEASE_MS=20_000,/** What Supabase receives after this is refused; before the lease ends. */UNTIL_MS=12_000,LATE_MS=3_600_000,AT_ONCE=10;
const withoutTables=(e:unknown)=>e instanceof Error&&/no such table.*visit_(queue|state)/i.test(e.message);

/** Leaves one visit. `known` undefined: D1 receives it instead of Supabase (`on`); otherwise what Supabase, which already counted it, said (`compare`). False: D1 is not receiving them. */
export async function enqueueVisit(db:D1Database,source:string,v:Visit,known?:boolean,now=Date.now()):Promise<boolean>{
 const r=await db.prepare(`insert into visit_queue(k,at,kind,item,metric,visitor,actor,day,known) select ?1,?2,?3,?4,?5,?6,?7,?8,?9
  where(select count(*) from visit_state where(k='mode' and v=?10) or(k='ready' and v='1') or(k='source' and v=?11))=3 on conflict(k) do update set at=at`)
  .bind(`${v.day}|${v.kind}|${v.item}|${v.metric}|${v.visitor}${known===undefined?'':'|c'}`,now,v.kind,v.item,v.metric,v.visitor,v.actor?.toLowerCase()??null,v.day,known===undefined?null:Number(known),known===undefined?'on':'compare',source).run();
 return (r.meta?.changes??0)>0;
}

/** Every minute (cloudflare-worker.js), also with the variable in 0: sends what waits when it is time, and says whether D1 may receive the next ones. Asks only D1 while nothing is due.
 * Never throws. Answers how many left. */
export async function drainVisits(db:D1Database,rpc:SourceRpc,source:string,env:Record<string,unknown>,counters:CounterNamespace|null,clock:()=>number=Date.now):Promise<number>{
 // Never set: the queue was never used.
 if(!env.VISITS_D1_WRITE)return 0;
 let sent=0,mine='0';
 try{
  const begun=clock(),wanted=env.VISITS_D1_WRITE==='1'&&!!source,put=(k:string,v:string)=>db.prepare('update visit_state set v=?2 where k=?1 and v<>?2').bind(k,v).run();
  const {results:[now]}=await db.prepare("select (select v from visit_state where k='mode') mode,(select v from visit_state where k='ready') ready,(select v from visit_state where k='source') source,min(at) oldest,count(*) n from visit_queue").all<{mode:string;ready:string;source:string;oldest:number|null;n:number}>();
  if(!wanted&&now!.ready==='1'){await put('ready','0');console.log('[visits] Supabase receives them first');}
  if(now!.n){
   if(now!.source!==source){console.error('[visits] the queue is of another database');return 0;}
   if(begun-now!.oldest!>LATE_MS)console.error('[visits] waiting for more than an hour');
   // Going back, nothing is held.
   if(!wanted||now!.mode==='off'||now!.n>=FULL||begun-now!.oldest!>=HOLD_MS){
    /** Taken, or kept for another group. Not kept when something failed: it may be on its way until its time is over. */
    const hold=async()=>{const t=clock(),next=String(t+LEASE_MS),r=await db.prepare("update visit_state set v=?1 where k='lease' and(v=?2 or cast(v as integer)<?3)").bind(next,mine,t).run();mine=next;return r.meta?.changes===1;};
    while(clock()-begun<RUN_MS&&await hold()){
     const {results}=await db.prepare('select k,kind,item,metric,visitor,actor,day,known from visit_queue order by at limit ?1').bind(FULL).all<Waiting>();
     for(const compare of [false,true]){
      const group=results.filter(r=>(r.known!==null)===compare);
      if(group.length)sent+=await send(db,rpc,group,compare,counters,clock());
     }
     if(results.length<FULL)break;
    }
    if(mine!=='0')await db.prepare("update visit_state set v='0' where k='lease' and v=?1").bind(mine).run();
   }
  }else if(wanted&&now!.source!==source)await put('source',source);// empty: it may change database
  if(wanted&&now!.ready==='0'){
   await ask(rpc,[],false,clock());// 924 is in place
   await put('ready','1');console.log('[visits] D1 may receive them');
  }
 }catch(e){if(!withoutTables(e))console.error('[visits] left to the next run',e instanceof Error?e.message.slice(0,120):'failed');}
 return sent;
}

async function ask(rpc:SourceRpc,group:readonly Waiting[],write:boolean,now:number){
 const answer=await rpc('visits_apply',{p_visits:group.map(({k,kind,item,metric,visitor,actor,day})=>({k,kind,item,metric,visitor,actor,day})),p_until:new Date(now+UNTIL_MS).toISOString(),p_write:write}) as Answer;
 if(answer?.received!==group.length||!Array.isArray(answer.visits))throw new Error('visits_apply answer');
 return new Map(answer.visits.map(v=>[v.k,v]));
}
async function send(db:D1Database,rpc:SourceRpc,group:readonly Waiting[],compare:boolean,counters:CounterNamespace|null,now:number):Promise<number>{
 const found=await ask(rpc,group,!compare,now),leave=db.prepare('delete from visit_queue where k in(select value from json_each(?1))').bind(JSON.stringify(group.map(r=>r.k)));
 if(compare){
  // `gone`: it counted and is no longer public. `other`: Supabase left it out then and would count it now, or the visit that it counted is not there.
  const n={same:0,other:0,gone:0};
  for(const r of group){const f=found.get(r.k);n[f?f.there?'same':'other':r.known?'gone':'same']++;}
  await db.batch([leave,...Object.entries(n).filter(([,x])=>x).map(([k,x])=>db.prepare('update visit_state set v=cast(cast(v as integer)+?2 as integer) where k=?1').bind(k,x))]);
  return group.length;
 }
 await leave.run();
 if(counters){
  // As in recordVisit: one that fails is set right by the comparison of each night, which takes the figure of Supabase.
  const counted=group.flatMap(r=>{const f=found.get(r.k);return f?[{...r,id:f.id}]:[];});let failed=0;
  for(let i=0;i<counted.length;i+=AT_ONCE)await Promise.all(counted.slice(i,i+AT_ONCE).map(r=>countInObject(counters,db,r.kind,r.id,r.day,r.metric,r.visitor).catch(()=>{failed++;})));
  if(failed)console.error('[counters] not counted',failed);
 }
 return group.length;
}

/** An account that is deleted: whose visit it was leaves; the visit itself says nothing of anyone, and Supabase no longer has what tied it to a business. */
export async function forgetVisits(db:D1Database,actor:string):Promise<void>{
 try{await db.prepare('delete from visit_queue where actor=?1').bind(actor.toLowerCase()).run();}catch(e){if(!withoutTables(e))throw e;}
}
