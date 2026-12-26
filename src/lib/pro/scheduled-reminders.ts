type Env={PRO_ENABLED?:string;PUSH_WORKER_SECRET?:string;CRON_SECRET?:string};
type WorkerFetch<E,C>=(request:Request,env:E,ctx:C)=>Promise<Response>;
/** Owner rule (2026-12-10): every automation and send only between 08:00 and 17:00 Costa Rica time (UTC-6, no DST). */
export function inCostaRicaSendWindow(ms:number){const h=new Date(ms-6*3600000).getUTCHours();return h>=8&&h<17;}
/** Every 5 minutes: each reminder has a 15-minute due slot (pro_appointment_reminder_due, migration 772). */
export function reminderTickMinute(scheduledTime:number){return new Date(scheduledTime).getUTCMinutes()%5===0;}
/** Whether this minute is one of its own. */
export const remindersDue=(env:Env,scheduledTime:number)=>env.PRO_ENABLED==='true'&&reminderTickMinute(scheduledTime)&&inCostaRicaSendWindow(scheduledTime);
/** Worker cron entry for the 24-hour appointment reminders (migration 772). Only where PRO_ENABLED is "true" (the test
 * Worker) and only inside the send window; never throws into the other scheduled jobs. */
export async function runScheduledAppointmentReminders<E extends Env,C>(handle:WorkerFetch<E,C>,env:E,ctx:C,scheduledTime:number){
 if(!remindersDue(env,scheduledTime))return 'skipped';
 const secret=env.PUSH_WORKER_SECRET||env.CRON_SECRET;if(!secret)return 'not_configured';
 try{const r=await handle(new Request('https://contratacr.com/api/internal/pro/appointment-reminders-tick',{method:'POST',headers:{Authorization:'Bearer '+secret}}),env,ctx);return r.ok?'ok':'failed';}catch{return 'failed';}
}
