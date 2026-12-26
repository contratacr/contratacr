import type {D1Database} from '../directory/d1/read';
import {sourceHost,supabaseRpc} from '../directory/d1/sync';
import {withPromiseTimeout} from '../promise-timeout';

// Whether the scheduled jobs ask, and the question of one queue (docs/infra/tareas-con-una-pregunta.md). The one of every minute is pending.ts.
// Off unless CRON_ONE_QUESTION=1 and `scope` is `all` in D1.

export type CronEnv={DATOS_D1?:D1Database;DIRECTORIO_D1?:D1Database;NEXT_PUBLIC_SUPABASE_URL?:string;SUPABASE_SERVICE_ROLE_KEY?:string}&Record<string,unknown>;
export type Answer={areas?:unknown;professionals?:unknown;directory?:unknown;notices?:unknown;push?:unknown;email?:unknown;meta?:unknown};
/** A round of the ten-minute jobs that starts a little early still counts as the hour. */
const WHOLE_MS=55*60_000;
/** The question goes before everything else: a D1 that hangs must not leave the pushes and the watch of an outage waiting for it. */
const D1_MS=3_000,/** As the check that it replaces (outage-watch.ts): a database that takes longer is not up. */QUESTION_MS=10_000;
export const inTime=<T>(work:Promise<T>)=>withPromiseTimeout(work,D1_MS,'D1 did not answer in time');

export const mayAsk=(env:CronEnv)=>env.CRON_ONE_QUESTION==='1'&&!!env.DATOS_D1&&!!env.SUPABASE_SERVICE_ROLE_KEY&&!!sourceHost(env.NEXT_PUBLIC_SUPABASE_URL);

/** Whether to ask. No: it is off, or it is time to do everything without asking (written down first, so that it is once an hour). */
export async function asks(db:D1Database,task:'minute'|'email'|'meta',now:number):Promise<boolean>{
 const k=`whole:${task}`,st=new Map((await db.prepare("select k,v from cron_state where k in('scope',?1)").bind(k).all<{k:string;v:string}>()).results.map(r=>[r.k,r.v]));
 if(st.get('scope')!=='all')return false;
 const last=Number(st.get(k)??NaN);
 if(last<=now&&now-last<WHOLE_MS)return true;
 await db.prepare('insert into cron_state(k,v) values(?1,?2) on conflict(k) do update set v=excluded.v').bind(k,String(now)).run();
 return false;
}
export const question=(env:CronEnv,about:{p_areas?:string[];p_professionals?:boolean;p_directory?:boolean;p_queues:string[]})=>
 supabaseRpc(env,(url,o)=>fetch(url,{...o,signal:AbortSignal.timeout(QUESTION_MS)}))('cron_pending',about) as Promise<Answer|null>;
export const yesOrNo=(v:unknown):boolean=>{if(typeof v!=='boolean')throw new Error('cron_pending answer');return v;};
export const notAsked=(what:string,e:unknown):null=>{console.error('[cron] not asked, everything runs',what,e instanceof Error?e.message.slice(0,120):'failed');return null;};

/** For the jobs that arrive by HTTP every ten minutes: true only when their queue has nothing to do. Never throws. */
export async function nothingFor(queue:'email'|'meta',env:CronEnv,clock:()=>number=Date.now):Promise<boolean>{
 if(!mayAsk(env))return false;
 try{return await inTime(asks(env.DATOS_D1!,queue,clock()))&&!yesOrNo((await question(env,{p_queues:[queue]}))?.[queue]);}
 catch(e){notAsked(queue,e);return false;}
}
