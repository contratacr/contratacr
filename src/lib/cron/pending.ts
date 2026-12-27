import {copyReady as directoryReady,copyQuiet as directoryQuiet,sourceHost} from '../directory/d1/sync';
import {copyReady as professionalsReady,copyQuiet as professionalsQuiet} from '../professionals/d1/sync';
import {areasOn,markQuiet,readyAreas} from '../data-d1/sync';
import type {Area} from '../data-d1/areas';
import {hayAvisosDelSitio} from '../notifications/del-sitio-minuto';
import {after,canRest} from './still';
import {asks,inTime,mayAsk,more,notAsked,put,question,yesOrNo,type CronEnv} from './ask';

// The jobs of every minute ask the database once whether there is work, instead of each one looking (docs/infra/tareas-con-una-pregunta.md).
// Only a clear "no" skips a job. Anything else (off, an hour since the last time, D1 or the database do not answer, a strange answer) is
// null: everything runs as always. No job depends on this to run again.

/** What this minute has nothing to do in. `areas`: the copies that are up to date, already marked so. */
export type Quiet={push:boolean;professionals:boolean;directory:boolean;areas:Area[];/** Only with NOTICES_FROM_SITE in 1 or 0. */notices?:boolean;
 /** With `more`: the jobs of the calendar that this minute has nothing for, and the rounds of ten minutes left for this one. */reminders?:boolean;digest?:boolean;late?:('email'|'meta')[];
 /** This minute did not ask (still.ts): it says nothing of whether the database is up. */rested?:true};

/** The first thing of every minute (cloudflare-worker.js). An answer also proves that the database is up (outage-watch.ts). `due`: the jobs of the calendar whose minute this is. */
export async function askMinute(env:CronEnv,push:boolean,due:readonly ('reminders'|'digest')[]=[],clock:()=>number=Date.now):Promise<Quiet|null>{
 if(!mayAsk(env))return null;
 try{
  const db=env.DATOS_D1!,dir=env.DIRECTORIO_D1,source=sourceHost(env.NEXT_PUBLIC_SUPABASE_URL),now=clock(),notices=hayAvisosDelSitio(env.NOTICES_FROM_SITE);
  const st=await inTime(asks(db,'minute',now));if(!st)return null;
  // Only the Worker that sends the pushes has rounds of ten minutes.
  const rounds=more(st)&&push?ROUNDS:[],calendar=more(st)?due:[];
  // A copy that is being filled or compared, paused or off is not asked about: its job goes on as always.
  const [areas,professionals,directory]=await inTime(Promise.all([readyAreas(db,areasOn(env),source,now),
   !!dir&&env.PROFESSIONALS_D1_SYNC==='1'&&professionalsReady(dir,source,now),!!dir&&env.DIRECTORY_D1_SYNC==='1'&&directoryReady(dir,source,now)]));
  const about=JSON.stringify([areas,professionals,directory,push,notices,rounds]),rest=!due.length&&canRest(st,about,now);
  if(rest&&st.get('quiet')==='on')return {...notices&&{notices:true},push,professionals,directory,areas,rested:true};
  const at=clock(),a=await question(env,{p_areas:areas,p_professionals:professionals,p_directory:directory,p_queues:[...push?['push']:[],...notices?['notices']:[],...rounds,...calendar]}),changed=areas.length?a?.areas:[];
  if(!a||!Array.isArray(changed)||changed.some(x=>!areas.includes(x)))throw new Error('cron_pending answer');
  const no=(q:'push'|'email'|'meta'|'reminders'|'digest')=>!yesOrNo(a[q]),late=rounds.filter(q=>!no(q)&&st.get(`owed:${q}`)==='1');
  const quiet:Quiet={...notices&&{notices:!yesOrNo(a.notices)},push:push&&no('push'),professionals:professionals&&!yesOrNo(a.professionals),directory:directory&&!yesOrNo(a.directory),areas:areas.filter(x=>!changed.includes(x)),
   ...Object.fromEntries(calendar.map(q=>[q,no(q)])),...late.length&&{late}};
  const nothing=!changed.length&&!(professionals&&!quiet.professionals)&&!(directory&&!quiet.directory)&&!(push&&!quiet.push)&&quiet.notices!==false&&rounds.every(no)&&calendar.every(no);
  await inTime(Promise.all([...after(db,st,about,at,nothing,rest),markQuiet(db,quiet.areas,at),quiet.professionals&&professionalsQuiet(dir!,at),quiet.directory&&directoryQuiet(dir!,at),
   rounds.length&&put(db,'calm',JSON.stringify({at,no:['push' as const,...rounds].filter(no)})).run(),...late.map(q=>put(db,`owed:${q}`,'0').run())]));
  return quiet;
 }catch(e){return notAsked('minute',e);}
}
const ROUNDS=['email','meta'] as const;

/** The rounds of ten minutes that were skipped because there was nothing, once, now that there is something. The next round does what fails here. */
export async function runLateRounds<E extends {PUSH_WORKER_SECRET?:string;CRON_SECRET?:string},C>(handle:(request:Request,env:E,ctx:C)=>Promise<Response>,env:E,ctx:C,late:Quiet['late']=[]):Promise<void>{
 for(const queue of late)try{
  const r=await handle(new Request(`https://contratacr.com/api/internal/${queue}/drain`,{method:'POST',headers:{Authorization:`Bearer ${env.CRON_SECRET||env.PUSH_WORKER_SECRET}`}}),env,ctx);
  if(!r.ok)throw new Error(String(r.status));
 }catch(e){console.error('[cron] late round',queue,e instanceof Error?e.message.slice(0,60):'failed');}
}
