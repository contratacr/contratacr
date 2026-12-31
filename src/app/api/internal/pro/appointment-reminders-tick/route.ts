import {NextResponse} from 'next/server';
import {createAdminClient} from '@/lib/supabase/admin';
import {isAuthorizedPushWorkerRequest} from '@/lib/push/worker-auth';
import {PRO_ENABLED} from '@/lib/pro/enabled';
import {inCostaRicaSendWindow} from '@/lib/pro/scheduled-reminders';

import {awayFromBase} from '@/lib/pro/core/place-today';
import {coreAll,coreOn} from '@/lib/pro/core/switch';
import {sendReminders} from '@/lib/pro/core/reminders-today';

export const runtime='nodejs';
export const dynamic='force-dynamic';
/** 24-hour appointment reminders (migration 772): in-app notice + push through notification_push_outbox. Called by the
 * Worker cron every 5 minutes inside 08:00-17:00 Costa Rica; outside the window it does nothing. */
export async function POST(request:Request){
 if(!PRO_ENABLED)return new NextResponse(null,{status:404});
 if(!process.env.PUSH_WORKER_SECRET&&!process.env.CRON_SECRET)return NextResponse.json({ok:false,error:'not_configured'},{status:503});
 if(!isAuthorizedPushWorkerRequest(request))return NextResponse.json({ok:false,error:'unauthorized'},{status:401});
 const now=Date.now();
 if(!inCostaRicaSendWindow(now))return NextResponse.json({ok:true,skipped:'outside_send_window',created:0});
 try{
  const db=createAdminClient();
  // With the businesses in their objects the appointments of the database are old: each business is asked (docs/infra/negocio-en-objetos.md, section 6).
  if(coreAll()){const r=await sendReminders(db,now);return NextResponse.json({ok:!r.failed,...r},{status:r.failed?500:200});}
  let created=0,invalidated=0,failed=0,except:string[]=[];
  if(coreOn()){
   // Only the ones that are there, and the database does not remind of theirs. One on its way waits for the next round; without knowing where they are, nobody is reminded in this one.
   const away=await awayFromBase();if(!away)return NextResponse.json({ok:false,error:'places_unknown'},{status:500});
   except=away.map(b=>b.owner);const there=new Set(away.filter(b=>b.home==='object').map(b=>b.owner));
   if(there.size)({created,invalidated,failed}=await sendReminders(db,now,there));
  }
  for(let page=0;page<10;page++){
   const as_of=new Date(now).toISOString(),r=except.length?await db.rpc('pro_appointment_reminders_run_except',{p_as_of:as_of,p_limit:100,p_except:except}):await db.rpc('pro_appointment_reminders_run',{p_as_of:as_of,p_limit:100});
   if(r.error)return NextResponse.json({ok:false,error:'run_failed'},{status:500});
   const d=r.data as {created?:number;invalidated?:number;hasMore?:boolean};
   created+=d.created??0;invalidated+=d.invalidated??0;if(!d.hasMore)break;
  }
  return failed?NextResponse.json({ok:false,created,invalidated,failed},{status:500}):NextResponse.json({ok:true,created,invalidated});
 }catch{return NextResponse.json({ok:false,error:'run_failed'},{status:500});}
}
