// Run: node --test scripts/pro/scheduled-reminders.test.mjs
// Appointment reminder sender (migration 772): the Worker cron calls the tick every 5 minutes, only where Pro is enabled
// (test) and only between 08:00 and 17:00 Costa Rica. Pure, no network.
import test from 'node:test';
import assert from 'node:assert/strict';
import {inCostaRicaSendWindow,reminderTickMinute,runScheduledAppointmentReminders} from '../../src/lib/pro/scheduled-reminders.ts';

const cr=(h,m=0)=>Date.parse(`2026-12-15T${String(h).padStart(2,'0')}:${String(m).padStart(2,'0')}:00-06:00`);

test('send window is 08:00-16:59 Costa Rica time', () => {
 assert.equal(inCostaRicaSendWindow(cr(7,59)),false);assert.equal(inCostaRicaSendWindow(cr(8)),true);
 assert.equal(inCostaRicaSendWindow(cr(16,59)),true);assert.equal(inCostaRicaSendWindow(cr(17)),false);
 assert.equal(inCostaRicaSendWindow(Date.parse('2026-12-15T14:00:00Z')),true,'14:00 UTC = 08:00 CR');
 assert.equal(inCostaRicaSendWindow(Date.parse('2026-12-15T23:00:00Z')),false,'23:00 UTC = 17:00 CR');
});

test('the cron calls the tick every 5 minutes, inside the window, only with Pro enabled and a secret', async () => {
 const calls=[];const handle=async r=>{calls.push(r.url+'|'+r.headers.get('authorization'));return new Response('{}');};
 assert.equal(reminderTickMinute(cr(9,5)),true);assert.equal(reminderTickMinute(cr(9,7)),false);
 assert.equal(await runScheduledAppointmentReminders(handle,{PRO_ENABLED:'false',CRON_SECRET:'s'},{},cr(9,5)),'skipped');
 assert.equal(await runScheduledAppointmentReminders(handle,{PRO_ENABLED:'true',CRON_SECRET:'s'},{},cr(9,7)),'skipped');
 assert.equal(await runScheduledAppointmentReminders(handle,{PRO_ENABLED:'true',CRON_SECRET:'s'},{},cr(7,55)),'skipped','before 08:00');
 assert.equal(await runScheduledAppointmentReminders(handle,{PRO_ENABLED:'true',CRON_SECRET:'s'},{},cr(17,0)),'skipped','from 17:00');
 assert.equal(await runScheduledAppointmentReminders(handle,{PRO_ENABLED:'true'},{},cr(9,5)),'not_configured');
 assert.equal(await runScheduledAppointmentReminders(handle,{PRO_ENABLED:'true',PUSH_WORKER_SECRET:'w'},{},cr(16,55)),'ok');
 assert.deepEqual(calls,['https://contratacr.com/api/internal/pro/appointment-reminders-tick|Bearer w']);
 assert.equal(await runScheduledAppointmentReminders(async()=>{throw new Error('x');},{PRO_ENABLED:'true',CRON_SECRET:'s'},{},cr(9,5)),'failed');
 assert.equal(await runScheduledAppointmentReminders(async()=>new Response('',{status:500}),{PRO_ENABLED:'true',CRON_SECRET:'s'},{},cr(9,5)),'failed');
});
