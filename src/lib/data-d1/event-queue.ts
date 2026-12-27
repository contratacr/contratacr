import type {D1Database} from '../directory/d1/read';
import type {SourceRpc} from '../directory/d1/sync';

// Usage events that D1 receives first and Supabase receives in groups (docs/infra/eventos-en-grupo.md, migration 0028 of D1 and 841).
// Supabase is still where they are read and counted: this is only a waiting room of a minute or two, not a copy and not an area.
//  · Nothing is lost: a row leaves only once Supabase has answered for all of it.
//  · Nothing counts twice: every event carries an identifier made before it is saved, and Supabase keeps the first one.
//  · One sender at a time (`lease`). It is not what avoids repeating: it lets the deletion of an account wait for what is on its way.

//  · Screens seen (record_app_usage) wait in a queue of their own, `screen_queue` (0036, 852), with a switch of their own: a Worker of before never finds a kind it does not know.

export type EventKind='interaction'|'journey';
type Kind=EventKind|'screen';
type Waiting={n:string;kind:Kind;events:string};
type Group={n:string[]}&Record<Kind,unknown[]>;
type Send=(g:Group,now:number)=>Promise<void>;
const group=(n:string[]=[]):Group=>({n,interaction:[],journey:[],screen:[]}),size=(g:Group)=>g.interaction.length+g.journey.length+g.screen.length;

const TAKE={event_queue:100,screen_queue:500},GROUP=500,RUN_MS=15_000,LEASE_MS=20_000,/** What Supabase receives after this is refused; before the lease ends. */UNTIL_MS=12_000,LATE_MS=3_600_000;
const withoutTables=(e:unknown)=>e instanceof Error&&/no such table.*(event_(queue|state)|screen_queue)/i.test(e.message);

/** A zero character or half of a pair: Supabase refuses it (22P05, 22P02), and with it the whole group. */
const unreadable=(text:string)=>/(?:^|[^\\])(?:\\\\)*\\u(?:0000|d[89a-f][0-9a-f]{2})/i.test(text);
const place=(now:number)=>`${String(now).padStart(15,'0')}-${crypto.randomUUID()}`;
/** Leaves what one request brought. False: D1 is not receiving them, and nothing was written. */
export async function enqueueEvents(db:D1Database,source:string,kind:EventKind,viewer:string|null,events:readonly Record<string,unknown>[],now=Date.now(),/** Only while `profiles` of visit_state is `on` (docs/infra/visitas-en-grupo.md). */visit=false):Promise<boolean>{
 const text=JSON.stringify(events);
 if(unreadable(text))return false;
 const r=await db.prepare("insert into event_queue(n,at,viewer,kind,events) select ?1,?2,?3,?4,?5 where(select count(*) from event_state where(k='ready' and v='1') or(k='source' and v=?6))=2"+(visit?" and exists(select 1 from visit_state where k='profiles' and v='on')":''))
  .bind(place(now),now,viewer?.toLowerCase()??null,kind,text,source).run();
 return (r.meta?.changes??0)>0;
}
/** One screen that one person saw. `screen`: what record_app_usage takes, without the `p_`, and `at`. False: as above. */
export async function enqueueScreen(db:D1Database,source:string,screen:Record<string,unknown>&{user:string|null},now=Date.now()):Promise<boolean>{
 const text=JSON.stringify([screen]);if(unreadable(text))return false;
 const r=await db.prepare("insert into screen_queue(n,at,viewer,events) select ?1,?2,?3,?4 where(select count(*) from event_state where(k in('ready','screens') and v='1') or(k='source' and v=?5))=3").bind(place(now),now,screen.user?.toLowerCase()??null,text,source).run();
 return (r.meta?.changes??0)>0;
}

const put=(db:D1Database,k:string,v:string|number)=>db.prepare('update event_state set v=?2 where k=?1 and v<>?2').bind(k,String(v)).run();
const received=(name:string,a:unknown,g:Group)=>{if((a as {received?:number}|null)?.received!==size(g))throw new Error(`${name} answer`);};
const until=(now:number)=>new Date(now+UNTIL_MS).toISOString();
const sendEvents=(rpc:SourceRpc):Send=>async(g,now)=>received('usage_events_apply',await rpc('usage_events_apply',{p_interactions:g.interaction,p_journeys:g.journey,p_until:until(now)}),g);
const sendScreens=(rpc:SourceRpc):Send=>async(g,now)=>received('usage_screens_apply',await rpc('usage_screens_apply',{p_screens:g.screen,p_until:until(now)}),g);
/** Supabase answered that it cannot read it: unlike a silence, nothing of it was saved. */
const refused=(e:unknown)=>e instanceof Error&&/usage_(events|screens)_apply 400$/.test(e.message);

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
   sent=await drain(db,'event_queue',sendEvents(rpc),begun,clock);
  }else if(wanted&&now!.source!==source&&!await screensWait(db))await put(db,'source',source);// empty, both: it may change database
  if(wanted&&now!.ready==='0'){
   await sendEvents(rpc)(group(),clock());// 841 is in place
   await put(db,'ready',1);console.log('[usage-events] D1 receives them first');
  }
 }catch(e){if(!withoutTables(e))console.error('[usage-events] left to the next run',e instanceof Error?e.message.slice(0,120):'failed');}
 // Never set: the queue of screens was never used. `0` (going back): it may still have something.
 return env.USAGE_SCREENS_D1_WRITE?sent+await drainScreens(db,rpc,source,env,clock):sent;
}
const screensWait=async(db:D1Database)=>{try{return (await db.prepare('select 1 x from screen_queue limit 1').all()).results.length>0;}catch(e){if(withoutTables(e))return false;throw e;}};
/** The same for the screens. They come in only while the events do: same database, same time to send them. Never throws. */
async function drainScreens(db:D1Database,rpc:SourceRpc,source:string,env:Record<string,unknown>,clock:()=>number):Promise<number>{
 let sent=0;
 try{
  const begun=clock(),{results:[now]}=await db.prepare("select (select v from event_state where k='ready') ready,(select v from event_state where k='screens') screens,(select v from event_state where k='source') source,(select min(n) from screen_queue) oldest").all<{ready:string;screens:string|null;source:string;oldest:string|null}>();
  const wanted=env.USAGE_SCREENS_D1_WRITE==='1'&&!!source&&now!.ready==='1'&&now!.source===source;
  if(!wanted&&now!.screens==='1'){await put(db,'screens',0);console.log('[usage-events] Supabase receives the screens first');}
  if(now!.oldest!==null){
   if(now!.source!==source){console.error('[usage-events] the screens are of another database');return 0;}
   if(begun-Number(now!.oldest.slice(0,15))>LATE_MS)console.error('[usage-events] screens waiting for more than an hour');
   sent=await drain(db,'screen_queue',sendScreens(rpc),begun,clock);
  }
  if(wanted&&now!.screens==='0'){
   await sendScreens(rpc)(group(),clock());// 852 is in place
   await put(db,'screens',1);console.log('[usage-events] D1 receives the screens first');
  }
 }catch(e){if(!withoutTables(e))console.error('[usage-events] screens left to the next run',e instanceof Error?e.message.slice(0,120):'failed');}
 return sent;
}
async function drain(db:D1Database,table:'event_queue'|'screen_queue',send:Send,begun:number,clock:()=>number):Promise<number>{
 let sent=0,mine='0';
 /** Taken, or kept for another group. Not kept when something failed: it may be on its way until its time is over. */
 const hold=async()=>{const now=clock(),next=String(now+LEASE_MS),r=await db.prepare("update event_state set v=?1 where k='lease' and(v=?2 or cast(v as integer)<?3)").bind(next,mine,now).run();mine=next;return r.meta?.changes===1;};
 while(clock()-begun<RUN_MS){
  if(!await hold())return sent;
  const {results}=await db.prepare(`select n,${table==='screen_queue'?"'screen' kind":'kind'},events from ${table} order by n limit ?1`).bind(TAKE[table]).all<Waiting>(),groups:Group[]=[];
  for(const row of results){
   const events=JSON.parse(row.events) as unknown[];let last=groups.at(-1);
   if(!last||size(last)+events.length>GROUP)groups.push(last=group());
   last.n.push(row.n);last[row.kind].push(...events);
  }
  const leave=async(n:string[])=>{if(n.length)await db.prepare(`delete from ${table} where n in(select value from json_each(?1))`).bind(JSON.stringify(n)).run();};
  let stuck=false;
  for(const [i,g] of groups.entries()){
   if(i&&(clock()-begun>=RUN_MS||!await hold()))return sent;
   try{await send(g,clock());}
   catch(e){
    if(!refused(e))throw e;
    // Something in it cannot be read: each one apart. What fails alone is left out only if others got in: otherwise the fault is not theirs.
    const bad:string[]=[];let good=0;
    for(const n of g.n){
     if(clock()-begun>=RUN_MS||!await hold())return sent;
     const row=results.find(r=>r.n===n)!,events=JSON.parse(row.events) as unknown[];
     try{await send({...group([n]),[row.kind]:events},clock());await leave([n]);good++;sent++;}catch(x){if(!refused(x))throw x;bad.push(n);}
    }
    if(good&&bad.length){await leave(bad);console.error('[usage-events] refused',bad.length);}else if(bad.length){stuck=true;console.error('[usage-events] Supabase refuses them',bad.length);}
    continue;
   }
   await leave(g.n);sent+=g.n.length;
  }
  if(stuck||results.length<TAKE[table])break;
 }
 await db.prepare("update event_state set v='0' where k='lease' and v=?1").bind(mine).run();
 return sent;
}

const pause=(ms:number)=>new Promise(r=>setTimeout(r,ms));
/** Waits for whoever is sending. Whether someone was. */
async function quiet(db:D1Database,wait:number):Promise<boolean>{
 let waited=false;
 for(const end=Date.now()+wait;Date.now()<end;await pause(500)){
  const {results:[r]}=await db.prepare("select v from event_state where k='lease'").all<{v:string}>();
  if(Number(r?.v??0)<=Date.now())return waited;
  waited=true;
 }
 return waited;
}
/** An account that is deleted: what waits of it leaves, and what is on its way arrives before the deletion. */
export async function forgetEvents(db:D1Database,viewer:string,wait=LEASE_MS+2_000):Promise<void>{
 // One without the other: 0036 may not be there.
 for(const table of ['event_queue','screen_queue'])try{await db.prepare(`delete from ${table} where viewer=?1`).bind(viewer.toLowerCase()).run();}catch(e){if(!withoutTables(e))throw e;}
 try{await quiet(db,wait);}catch(e){if(!withoutTables(e))throw e;}
}
/** Someone of the team signed in: what they saw before, as a visitor of this same session, is not counted. `sent`: what was on its way has arrived; true if there was something. */
export async function forgetScreens(db:D1Database,user:string,session:string,visitor:string,wait=LEASE_MS+2_000):Promise<{sent:Promise<boolean>}>{
 await db.prepare("delete from screen_queue where viewer=?1 or(viewer is null and json_extract(events,'$[0].session')=?2 and json_extract(events,'$[0].visitor')=?3)").bind(user.toLowerCase(),session,visitor).run();
 return {sent:quiet(db,wait)};
}
