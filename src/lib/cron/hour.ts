import type {D1Database} from '../directory/d1/read';
import {sourceHost} from '../directory/d1/sync';
import {readyAreas} from '../data-d1/sync';
import type {CronEnv} from './ask';

// The full round of each hour of the ten-minute jobs, answered from D1 (docs/infra/tareas-con-una-pregunta.md, section 11). Off unless `hour` is `on` in D1 (0072).
// That round is what corrects a question that says "nothing" and is wrong. Here the check is another one, of the rows themselves: the copy of the queue has none that has not ended,
// due or not. It never asks the question again, and any doubt is the full round. Every six hours it runs whatever the copy says.
type Queue='email'|'meta'|'push';
const FULL_MS=6*3_600_000-300_000,FRESH_MS=180_000,/** The minute does its own full round each 55 minutes, and then sends what waits without asking. */MINUTE_MS=60*60_000,DAY_MS=86_400_000;
/** What is not one of the ends of the queue, also a state that nobody knew when this was written. */
const LEFT={
 email:{area:'envios',sql:"select 1 x from email_deliveries where status is null or status not in('accepted','uncertain','failed','cancelled') limit 1"},
 // And the ones sent whose data had to be erased since the last full round: whether it was is not in the copy.
 meta:{area:'actividad',sql:"select 1 x from growth_conversion_events where status is null or status not in('sent','browser_only','suppressed','expired') or(status='sent' and(sent_at is null or julianday(sent_at) between julianday(?1) and julianday(?2))) limit 1"},
} as const;

export const looksAtHour=(st:Map<string,string>)=>st.get('hour')==='on'||st.get('hour')==='compare';

/** Whether D1 says that this hour has nothing for the queue. `calm`: the last minute found nothing in it. */
export async function nothingInCopy(db:D1Database,env:CronEnv,st:Map<string,string>,queue:Queue,calm:boolean,now:number):Promise<boolean>{
 if(!looksAtHour(st)||!calm)return false;
 // The pushes: the minute is alive and sent all that waited by itself less than an hour ago. This second way is for when it stops.
 if(queue==='push'){const at=Number(st.get('whole:minute')??NaN);return at<=now&&now-at<MINUTE_MS;}
 const full=Number(st.get(`full:${queue}`)??NaN),{area,sql}=LEFT[queue];
 if(!(full<=now&&now-full<FULL_MS)||env[queue==='email'?'SENDS_D1_SYNC':'ACTIVITY_D1_SYNC']!=='1')return false;
 const [ready,fresh]=await Promise.all([readyAreas(db,[area],sourceHost(env.NEXT_PUBLIC_SUPABASE_URL),now,false),
  db.prepare("select 1 x where exists(select 1 from copy_state where area=?1 and k='fresh_at' and cast(v as integer) between ?2 and ?3) and not exists(select 1 from copy_state where area=?1 and k='hold' and v<>'0')").bind(area,now-FRESH_MS,now).all()]);
 if(!ready.length||!fresh.results.length)return false;
 const left=db.prepare(sql),iso=(at:number)=>new Date(at).toISOString();
 return !(await (queue==='meta'?left.bind(iso(full-DAY_MS),iso(now-DAY_MS)):left).all()).results.length;
}
/** Comparing: whether the database says the same at this moment. The full round runs anyway. */
export const compared=(db:D1Database,right:boolean)=>db.prepare("insert into cron_state(k,v) values(?1,'1') on conflict(k) do update set v=cast(cast(v as integer)+1 as text)").bind(right?'hour:right':'hour:wrong').run();
