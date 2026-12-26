import {copyReady as directoryReady,copyQuiet as directoryQuiet,sourceHost} from '../directory/d1/sync';
import {copyReady as professionalsReady,copyQuiet as professionalsQuiet} from '../professionals/d1/sync';
import {areasOn,markQuiet,readyAreas} from '../data-d1/sync';
import type {Area} from '../data-d1/areas';
import {hayAvisosDelSitio} from '../notifications/del-sitio-minuto';
import {asks,inTime,mayAsk,notAsked,question,yesOrNo,type CronEnv} from './ask';

// The jobs of every minute ask the database once whether there is work, instead of each one looking (docs/infra/tareas-con-una-pregunta.md).
// Only a clear "no" skips a job. Anything else (off, an hour since the last time, D1 or the database do not answer, a strange answer) is
// null: everything runs as always. No job depends on this to run again.

/** What this minute has nothing to do in. `areas`: the copies that are up to date, already marked so. */
export type Quiet={push:boolean;professionals:boolean;directory:boolean;areas:Area[];/** Only with NOTICES_FROM_SITE in 1 or 0. */notices?:boolean};

/** The first thing of every minute (cloudflare-worker.js). An answer also proves that the database is up (outage-watch.ts). */
export async function askMinute(env:CronEnv,push:boolean,clock:()=>number=Date.now):Promise<Quiet|null>{
 if(!mayAsk(env))return null;
 try{
  const db=env.DATOS_D1!,dir=env.DIRECTORIO_D1,source=sourceHost(env.NEXT_PUBLIC_SUPABASE_URL),now=clock(),notices=hayAvisosDelSitio(env.NOTICES_FROM_SITE);
  if(!await inTime(asks(db,'minute',now)))return null;
  // A copy that is being filled or compared, paused or off is not asked about: its job goes on as always.
  const [areas,professionals,directory]=await inTime(Promise.all([readyAreas(db,areasOn(env),source,now),
   !!dir&&env.PROFESSIONALS_D1_SYNC==='1'&&professionalsReady(dir,source,now),!!dir&&env.DIRECTORY_D1_SYNC==='1'&&directoryReady(dir,source,now)]));
  const at=clock(),a=await question(env,{p_areas:areas,p_professionals:professionals,p_directory:directory,p_queues:[...push?['push']:[],...notices?['notices']:[]]}),changed=areas.length?a?.areas:[];
  if(!a||!Array.isArray(changed)||changed.some(x=>!areas.includes(x)))throw new Error('cron_pending answer');
  const quiet:Quiet={...notices&&{notices:!yesOrNo(a.notices)},push:push&&!yesOrNo(a.push),professionals:professionals&&!yesOrNo(a.professionals),directory:directory&&!yesOrNo(a.directory),areas:areas.filter(x=>!changed.includes(x))};
  await inTime(Promise.all([markQuiet(db,quiet.areas,at),quiet.professionals&&professionalsQuiet(dir!,at),quiet.directory&&directoryQuiet(dir!,at)]));
  return quiet;
 }catch(e){return notAsked('minute',e);}
}
