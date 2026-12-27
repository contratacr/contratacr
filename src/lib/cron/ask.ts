import type {D1Database} from '../directory/d1/read';
import {sourceHost,supabaseRpc} from '../directory/d1/sync';
import {compared,looksAtHour,nothingInCopy} from './hour';
import {withPromiseTimeout} from '../promise-timeout';

// Whether the scheduled jobs ask, and the question of one queue (docs/infra/tareas-con-una-pregunta.md). The one of every minute is pending.ts.
// Off unless CRON_ONE_QUESTION=1 and `scope` is `all` in D1.

export type CronEnv={DATOS_D1?:D1Database;DIRECTORIO_D1?:D1Database;NEXT_PUBLIC_SUPABASE_URL?:string;SUPABASE_SERVICE_ROLE_KEY?:string}&Record<string,unknown>;
export type Answer={areas?:unknown;professionals?:unknown;directory?:unknown;notices?:unknown;push?:unknown;email?:unknown;meta?:unknown;reminders?:unknown;digest?:unknown};
/** A round of the ten-minute jobs that starts a little early still counts as the hour. */
const WHOLE_MS=55*60_000;
/** The question goes before everything else: a D1 that hangs must not leave the pushes and the watch of an outage waiting for it. */
const D1_MS=3_000,/** As the check that it replaces (outage-watch.ts): a database that takes longer is not up. */QUESTION_MS=10_000;
export const inTime=<T>(work:Promise<T>)=>withPromiseTimeout(work,D1_MS,'D1 did not answer in time');

export const mayAsk=(env:CronEnv)=>env.CRON_ONE_QUESTION==='1'&&!!env.DATOS_D1&&!!env.SUPABASE_SERVICE_ROLE_KEY&&!!sourceHost(env.NEXT_PUBLIC_SUPABASE_URL);

/** Whether to ask, with what is written down in D1. null: it is off, or it is time to do everything without asking (written down first, so that it is once an hour). */
export async function asks(db:D1Database,task:'minute'|'email'|'meta'|'push',now:number,/** Whether this hour can do without the full round. */spare?:(st:Map<string,string>)=>Promise<boolean>):Promise<Map<string,string>|null>{
 const k=`whole:${task}`,st=new Map((await db.prepare("select k,v from cron_state where k in('scope','more','calm','owed:email','owed:meta','quiet','written','still','hour','full:email','full:meta','whole:minute',?1)").bind(k).all<{k:string;v:string}>()).results.map(r=>[r.k,r.v]));
 if(st.get('scope')!=='all')return null;
 const last=Number(st.get(k)??NaN);
 if(last<=now&&now-last<WHOLE_MS)return st;
 const spared=!!spare&&await spare(st).catch(()=>false);
 await put(db,k,String(now)).run();
 if(spared)return st;
 if(looksAtHour(st)&&(task==='email'||task==='meta'))await put(db,`full:${task}`,String(now)).run();
 return null;
}
export const put=(db:D1Database,k:string,v:string)=>db.prepare('insert into cron_state(k,v) values(?1,?2) on conflict(k) do update set v=excluded.v').bind(k,v);
/** `more` in `all`: the minute also asks for the rounds of ten minutes and for the jobs of the calendar (section 9 of the document). */
export const more=(st:Map<string,string>)=>st.get('more')==='all';
/** What the last minute found with nothing to do, and when. A minute later it no longer counts: the job of the minute may have stopped. */
const CALM_MS=90_000,/** While the minute asks every other time (still.ts). */CALM_QUIET_MS=150_000;
const calm=(st:Map<string,string>,queue:string,now:number)=>{const {at,no}=JSON.parse(st.get('calm')??'{}') as {at?:number;no?:string[]};return more(st)&&at!<=now&&now-at!<(st.get('quiet')==='on'?CALM_QUIET_MS:CALM_MS)&&!!no?.includes(queue);};
export const question=(env:CronEnv,about:{p_areas?:string[];p_professionals?:boolean;p_directory?:boolean;p_queues:string[]})=>
 supabaseRpc(env,(url,o)=>fetch(url,{...o,signal:AbortSignal.timeout(QUESTION_MS)}))('cron_pending',about) as Promise<Answer|null>;
export const yesOrNo=(v:unknown):boolean=>{if(typeof v!=='boolean')throw new Error('cron_pending answer');return v;};
export const notAsked=(what:string,e:unknown):null=>{console.error('[cron] not asked, everything runs',what,e instanceof Error?e.message.slice(0,120):'failed');return null;};

/** For the jobs that arrive by HTTP every ten minutes: true only when their queue has nothing to do. Never throws. The push does not ask: it only
 * looks at what the minute found, which is who sends it. */
export async function nothingFor(queue:'email'|'meta'|'push',env:CronEnv,clock:()=>number=Date.now):Promise<boolean>{
 if(!mayAsk(env))return false;
 try{
  const db=env.DATOS_D1!,now=clock();let compare=false;
  const st=await inTime(asks(db,queue,now,async st=>{
   const no=await nothingInCopy(db,env,st,queue,calm(st,queue,now),now);compare=no&&st.get('hour')==='compare';
   return no&&!compare;
  }));
  if(compare)await compared(db,!yesOrNo((await question(env,{p_queues:[queue]}))?.[queue]));
  if(!st)return false;
  if(calm(st,queue,now)){
   // What arrives after that answer does not wait for the next round: the minute that sees it does this one.
   if(queue!=='push')await inTime(put(db,`owed:${queue}`,'1').run());
   return true;
  }
  return queue!=='push'&&!yesOrNo((await question(env,{p_queues:[queue]}))?.[queue]);
 }catch(e){notAsked(queue,e);return false;}
}
