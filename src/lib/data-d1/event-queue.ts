import type {D1Database} from '../directory/d1/read';
import type {SourceRpc} from '../directory/d1/sync';

// Usage events that D1 receives first and Supabase receives in groups (docs/infra/eventos-en-grupo.md, migration 0028 of D1 and 841).
// Supabase is still where they are read and counted: this is only a waiting room of a minute or two, not a copy and not an area.
//  · Nothing is lost: a row leaves only once Supabase has answered for all of it.
//  · Nothing counts twice: every event carries an identifier made before it is saved, and Supabase keeps the first one.
//  · One sender at a time (`lease`). It is not what avoids repeating: it lets the deletion of an account wait for what is on its way.

export type EventKind='interaction'|'journey';
type Waiting={n:string;kind:EventKind;events:string};
type Group={n:string[];interaction:unknown[];journey:unknown[]};

const TAKE=100,GROUP=500,RUN_MS=15_000,LEASE_MS=20_000,/** What Supabase receives after this is refused; before the lease ends. */UNTIL_MS=12_000,LATE_MS=3_600_000;
const withoutTables=(e:unknown)=>e instanceof Error&&/no such table.*event_(queue|state)/i.test(e.message);

/** Leaves what one request brought. False: D1 is not receiving them, and nothing was written. */
export async function enqueueEvents(db:D1Database,source:string,kind:EventKind,viewer:string|null,events:readonly Record<string,unknown>[],now=Date.now()):Promise<boolean>{
 const text=JSON.stringify(events);
 // A zero character or half of a pair: Supabase refuses it (22P05, 22P02), and with it the whole group.
 if(/(?:^|[^\\])(?:\\\\)*\\u(?:0000|d[89a-f][0-9a-f]{2})/i.test(text))return false;
 const r=await db.prepare("insert into event_queue(n,at,viewer,kind,events) select ?1,?2,?3,?4,?5 where(select count(*) from event_state where(k='ready' and v='1') or(k='source' and v=?6))=2")
  .bind(`${String(now).padStart(15,'0')}-${crypto.randomUUID()}`,now,viewer?.toLowerCase()??null,kind,text,source).run();
 return (r.meta?.changes??0)>0;
}

const put=(db:D1Database,k:string,v:string|number)=>db.prepare('update event_state set v=?2 where k=?1 and v<>?2').bind(k,String(v)).run();
const send=async(rpc:SourceRpc,g:Group,now:number)=>{
 const a=await rpc('usage_events_apply',{p_interactions:g.interaction,p_journeys:g.journey,p_until:new Date(now+UNTIL_MS).toISOString()}) as {received?:number};
 if(a?.received!==g.interaction.length+g.journey.length)throw new Error('usage_events_apply answer');
};
/** Supabase answered that it cannot read it: unlike a silence, nothing of it was saved. */
const refused=(e:unknown)=>e instanceof Error&&/usage_events_apply 400$/.test(e.message);

/** Every minute (sync.ts), also with the variable off: sends what waits and says whether D1 receives the next ones. Never throws. */
export async function drainEvents(db:D1Database,rpc:SourceRpc,source:string,env:Record<string,unknown>,clock:()=>number=Date.now):Promise<number>{
 let sent=0;
 try{
  const begun=clock(),wanted=env.USAGE_EVENTS_D1_WRITE==='1'&&!!source;
  const {results:[now]}=await db.prepare("select (select v from event_state where k='ready') ready,(select v from event_state where k='source') source,(select v from event_state where k='lease') lease,(select min(n) from event_queue) oldest").all<{ready:string;source:string;lease:string;oldest:string|null}>();
  // Off: new ones go to Supabase at once; those that wait are still sent below.
  if(!wanted&&now!.ready==='1'){await put(db,'ready',0);console.log('[usage-events] Supabase receives them first');}
  if(now!.oldest!==null){
   if(now!.source!==source){console.error('[usage-events] the queue is of another database');return 0;}
   if(begun-Number(now!.oldest.slice(0,15))>LATE_MS)console.error('[usage-events] events waiting for more than an hour');
   sent=await drain(db,rpc,begun,clock);
  }else if(wanted&&now!.source!==source)await put(db,'source',source);// empty: it may change database
  if(wanted&&now!.ready==='0'){
   await send(rpc,{n:[],interaction:[],journey:[]},clock());// 841 is in place
   await put(db,'ready',1);console.log('[usage-events] D1 receives them first');
  }
 }catch(e){if(!withoutTables(e))console.error('[usage-events] left to the next run',e instanceof Error?e.message.slice(0,120):'failed');}
 return sent;
}
async function drain(db:D1Database,rpc:SourceRpc,begun:number,clock:()=>number):Promise<number>{
 let sent=0,mine='0';
 /** Taken, or kept for another group. Not kept when something failed: it may be on its way until its time is over. */
 const hold=async()=>{const now=clock(),next=String(now+LEASE_MS),r=await db.prepare("update event_state set v=?1 where k='lease' and(v=?2 or cast(v as integer)<?3)").bind(next,mine,now).run();mine=next;return r.meta?.changes===1;};
 while(clock()-begun<RUN_MS){
  if(!await hold())return sent;
  const {results}=await db.prepare('select n,kind,events from event_queue order by n limit ?1').bind(TAKE).all<Waiting>(),groups:Group[]=[];
  for(const row of results){
   const events=JSON.parse(row.events) as unknown[];let last=groups.at(-1);
   if(!last||last.interaction.length+last.journey.length+events.length>GROUP)groups.push(last={n:[],interaction:[],journey:[]});
   last.n.push(row.n);last[row.kind].push(...events);
  }
  const leave=async(n:string[])=>{if(n.length)await db.prepare('delete from event_queue where n in(select value from json_each(?1))').bind(JSON.stringify(n)).run();};
  let stuck=false;
  for(const [i,g] of groups.entries()){
   if(i&&(clock()-begun>=RUN_MS||!await hold()))return sent;
   try{await send(rpc,g,clock());}
   catch(e){
    if(!refused(e))throw e;
    // Something in it cannot be read: each one apart. What fails alone is left out only if others got in: otherwise the fault is not theirs.
    const bad:string[]=[];let good=0;
    for(const n of g.n){
     if(clock()-begun>=RUN_MS||!await hold())return sent;
     const row=results.find(r=>r.n===n)!,events=JSON.parse(row.events) as unknown[];
     try{await send(rpc,{n:[n],interaction:[],journey:[],[row.kind]:events},clock());await leave([n]);good++;sent++;}catch(x){if(!refused(x))throw x;bad.push(n);}
    }
    if(good&&bad.length){await leave(bad);console.error('[usage-events] refused',bad.length);}else if(bad.length){stuck=true;console.error('[usage-events] Supabase refuses them',bad.length);}
    continue;
   }
   await leave(g.n);sent+=g.n.length;
  }
  if(stuck||results.length<TAKE)break;
 }
 await db.prepare("update event_state set v='0' where k='lease' and v=?1").bind(mine).run();
 return sent;
}

const pause=(ms:number)=>new Promise(r=>setTimeout(r,ms));
/** An account that is deleted: what waits of it leaves, and what is on its way arrives before the deletion. */
export async function forgetEvents(db:D1Database,viewer:string,wait=LEASE_MS+2_000):Promise<void>{
 try{
  await db.prepare('delete from event_queue where viewer=?1').bind(viewer.toLowerCase()).run();
  for(const end=Date.now()+wait;Date.now()<end;await pause(500)){
   const {results:[r]}=await db.prepare("select v from event_state where k='lease'").all<{v:string}>();
   if(Number(r?.v??0)<=Date.now())return;
  }
 }catch(e){if(!withoutTables(e))throw e;}
}
