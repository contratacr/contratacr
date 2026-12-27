import type {CronEnv} from './ask';

// Notes in D1 that somebody may have just written something, so that the minute goes on asking the database (docs/infra/tareas-con-una-pregunta.md, section 10). Any request to the site
// that is not a reading counts, whatever it did: neither its path nor its person is kept, only the hour. Nobody waits for it, and what is not noted is seen one minute later at most.
// Off (`quiet` in D1) nothing is written.
const EVERY_MS=20_000,READS=new Set(['GET','HEAD','OPTIONS']),/** The jobs that arrive from outside every ten minutes: they would never let the minute rest. */JOB=/^\/api\/internal\//;
let noted=0;
export function noteWrite(request:Request,env:CronEnv,ctx:{waitUntil(p:Promise<unknown>):void}):void{
 try{
  const now=Date.now();if(READS.has(request.method)||env?.CRON_ONE_QUESTION!=='1'||!env.DATOS_D1||(now>=noted&&now-noted<EVERY_MS)||JOB.test(new URL(request.url).pathname))return;
  noted=now;
  ctx.waitUntil(env.DATOS_D1.prepare("update cron_state set v=?1 where k='written' and cast(v as integer)<?2 and exists(select 1 from cron_state q where q.k='quiet' and q.v in('compare','on'))").bind(String(now),now-EVERY_MS).run().catch(()=>{noted=0;}));
 }catch{/* never stops a request */}
}
