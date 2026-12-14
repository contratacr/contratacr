// Run: node scripts/pro/verify-appointment-reminder-sender-db.mjs
// Migration 772 on PGlite with the same base as verify-appointment-reminders-db.mjs: reminders move into the 08:00-17:00
// Costa Rica window and are queued for push. No network, shared database or delivery.
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {PGlite} from '@electric-sql/pglite';
const db=new PGlite(),uid=()=>crypto.randomUUID(),owner=uid(),other=uid(),client=uid(),stranger=uid(),professional=uid();
const day=new Date(Date.now()+3*86400000).toISOString().slice(0,10),at=hour=>`${day}T${String(hour).padStart(2,'0')}:00:00-06:00`;
await db.exec(`create role anon;create role authenticated;create role service_role bypassrls;create schema auth;
create function auth.uid() returns uuid language sql as $$select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid$$;grant usage on schema auth to authenticated;
create table profiles(id uuid primary key,full_name text,role text,is_disabled boolean,is_provider boolean);
create table professionals(id uuid primary key,profile_id uuid not null references profiles(id),business_name text,slug text,is_banned boolean);
create table quotes(id uuid primary key default gen_random_uuid(),professional_id uuid not null references professionals(id) on delete cascade,client_id uuid references profiles(id) on delete cascade,booking_id uuid,project_id uuid,proposal_id uuid,title text,client_name text,client_phone text,client_cedula text,client_email text,public_code text not null unique,quote_number integer,items jsonb not null default '[]',tax_mode text not null default 'incluido' check(tax_mode in ('incluido','mas_iva','exento')),subtotal integer not null default 0,tax_amount integer not null default 0,total integer not null default 0,notes text,valid_until date,status text not null default 'sent' check(status in ('sent','accepted','declined','withdrawn')),accepted_at timestamptz,declined_at timestamptz,deleted_at timestamptz,created_source_host text,created_app_environment text,created_supabase_project_ref text,created_at timestamptz not null default now(),updated_at timestamptz not null default now(),unique(professional_id,quote_number));
alter table quotes enable row level security;
create policy quotes_select_client on quotes for select to authenticated using(client_id=auth.uid());
create policy quotes_select_professional on quotes for select to authenticated using(exists(select 1 from professionals p where p.id=quotes.professional_id and p.profile_id=auth.uid()));
grant select on quotes,professionals to authenticated;grant all on profiles,professionals,quotes to service_role;
`);
for(const [id,role] of [[owner,'professional'],[other,'professional'],[client,'client'],[stranger,'client']])await db.query('insert into profiles values($1,$2,$3,false,$4)',[id,role,role,role==='professional']);
await db.query('insert into professionals values($1,$2,$3,$4,false)',[professional,owner,'Proveedor','proveedor-local']);
const run=async file=>db.exec(await readFile('docs/pro/sql/'+file,'utf8'));
await run('memberships-draft.sql');await run('pro-entitled-draft.sql');
const original={version:1,clients:[{id:'reservation-'+client,name:'Contacto intacto',email:'private@example.test',phone:'88881111',notes:'Nota privada original',archived:false}],products:[],movements:[],work:[],availability:[{start:at(8),end:at(18)}],quotes:[],quoteLinks:[],social:[]};
await db.query('select pro_save_workspace($1,$2,0)',[owner,original]);await db.query("insert into pro_memberships(user_id,status) values($1,'active')",[owner]);
// Actual Pro module SQL installs real keys, history, guards, triggers and service-only grants.
for(const file of ['catalog-storage-draft.sql','catalog-item-types-local.sql','catalog-mutations-draft.sql','catalog-pages-draft.sql','panel-storage-draft.sql','panel-queries-draft.sql','appointment-requests-local.sql','client-operations-draft.sql','invoice-drafts-local.sql','visit-preparation-local.sql','quote-choices-local.sql','appointment-reschedule-local.sql','appointment-opt-in-local.sql','appointment-schedule-local.sql'])await run(file);
// Install the real notification table/policies/check and complete token/outbox/claim migrations.
await db.exec("create function public.uuid_generate_v4() returns uuid language sql as $$select gen_random_uuid()$$;create table auth.users(id uuid primary key);create function auth.role() returns text language sql as $$select coalesce(nullif(current_setting('request.jwt.claim.role',true),''),current_user)$$;");
const notifications=await readFile('supabase/migrations/002_sprint2.sql','utf8');await db.exec(notifications.slice(notifications.indexOf('CREATE TABLE IF NOT EXISTS public.notifications'),notifications.indexOf('-- SAVED PROFESSIONALS')));
await db.exec(await readFile('supabase/migrations/018_notifications_delete_policy.sql','utf8'));
await db.exec(await readFile('supabase/migrations/235_avisos_resenas_y_precio.sql','utf8'));
await db.exec(await readFile('supabase/migrations/140_user_push_tokens.sql','utf8'));
await db.exec(await readFile('supabase/migrations/167_notification_push_outbox.sql','utf8'));
await db.exec(await readFile('supabase/migrations/201_push_outbox_no_avisos_viejos.sql','utf8'));
// Current once-notice trigger returns immediately for appointment and other non-campaign types.
const once=await readFile('supabase/migrations/238_correo_automatizado_coordinado.sql','utf8'),start=once.indexOf('create or replace function public.capture_once_notification_receipt()'),end=once.indexOf('\n$$;',start)+4;await db.exec(once.slice(start,end));await db.exec('create trigger trg_capture_once_notification_receipt before insert on notifications for each row execute function capture_once_notification_receipt();grant select,update,delete on notifications to authenticated;grant all on notifications to service_role;');
await run('appointment-notifications-local.sql');
const preserved=async()=>({contacts:(await db.query('select to_jsonb(c) row from pro_clients c order by id')).rows,legacy:(await db.query('select * from pro_workspace_legacy_backup')).rows,panel:(await db.query('select * from pro_panel_legacy_backup')).rows});
const before=await preserved(),priorCheck=(await db.query("select pg_get_expr(conbin,conrelid) v from pg_constraint where conrelid='notifications'::regclass and conname='notifications_type_check'")).rows[0].v;
const sql=await readFile('docs/pro/sql/appointment-reminders-local.sql','utf8');await db.exec(sql);
// Migration 772 as shipped, over the same base.
await db.exec(await readFile('supabase/migrations/772_pro_appointment_reminder_sender.sql','utf8'));
const extendedCheck=(await db.query("select pg_get_expr(conbin,conrelid) v from pg_constraint where conrelid='notifications'::regclass and conname='notifications_type_check'")).rows[0].v;
for(const [,type]of priorCheck.matchAll(/'([^']+)'::text/g))assert.ok(extendedCheck.includes("'"+type+"'::text"));
await db.exec("set role service_role;select set_config('request.jwt.claim.role','service_role',false);");
const preference=async(actor,input=null)=>(await db.query('select pro_appointment_reminder_preferences_record($1,$2) r',[actor,input])).rows[0].r;
const runAt=async(asOf,limit=100)=>(await db.query('select pro_appointment_reminders_run($1,$2) r',[asOf,limit])).rows[0].r;
const mutate=async(actor,input)=>(await db.query('select pro_appointment_mutate($1,$2) r',[actor,input])).rows[0].r;
const dueOf=start=>new Date(Date.parse(start)-86400000).toISOString();
const shift=(instant,ms)=>new Date(Date.parse(instant)+ms).toISOString();
const make=(hour,patch={})=>({action:'create',id:uid(),actionId:uid(),professionalId:professional,service:'PRIVATE_SERVICE',durationMinutes:60,locationKind:'customer',locationText:'PRIVATE_ADDRESS',note:'PRIVATE_NOTE',start:at(hour),preferredDay:null,preference:'',...patch});
const confirm=async(request)=>mutate(owner,{action:'confirm',id:request.id,actionId:uid(),revision:request.revision});
const notices=async()=>(await db.query("select id,user_id,type,title,message,data,read from notifications where type like 'pro_appointment_reminder_%' order by created_at,id")).rows;
const count=async(table)=>(await db.query('select count(*)::int n from '+table)).rows[0].n;
const rollback=async(fn)=>{await db.exec('begin');try{await fn();}finally{await db.exec('rollback');}};
// ---- 772: send window 08:00-17:00 Costa Rica and push delivery through the outbox.
const sendAt=async start=>(await db.query('select pro_appointment_reminder_send_at($1) r',[start])).rows[0].r.toISOString();
const cr=(d,h,m=0)=>new Date(`${d}T${String(h).padStart(2,'0')}:${String(m).padStart(2,'0')}:00-06:00`).toISOString();
const prev=new Date(Date.parse(day+'T12:00:00Z')-86400000).toISOString().slice(0,10);
assert.equal(await sendAt(at(10)),cr(prev,10),'inside the window: exactly 24 h before');
assert.equal(await sendAt(at(7)),cr(prev,8),'before 08:00: same day at 08:00');
assert.equal(await sendAt(at(19)),cr(prev,16,45),'after 16:45: same day at 16:45');
assert.equal(await sendAt(at(17)),cr(prev,16,45));assert.equal(await sendAt(cr(day,16,45)),cr(prev,16,45));
for(const h of [0,6,8,12,16,17,20,23]){const s=Date.parse(await sendAt(at(h)));const local=new Date(s-6*3600000);const mins=local.getUTCHours()*60+local.getUTCMinutes();assert.ok(mins>=480&&mins<=1005,`hour ${h}`);assert.ok(s<Date.parse(at(h)));}
await db.query('select pro_appointment_preferences_record($1,$2)',[owner,{actionId:uid(),revision:0,enabled:true}]);
await db.query('insert into pro_appointment_reminder_rollout(owner_id,enabled) values($1,true)',[owner]);
await db.query("update pro_appointment_reminder_rollout set enabled_since='2000-01-01' where owner_id=$1",[owner]);
const late=await mutate(client,make(17));await confirm(late);await db.query("update pro_appointment_events set at='2000-01-01' where request_id=$1",[late.id]);
await preference(client,{enabled:true,expectedRevision:0,actionId:uid()});await preference(owner,{enabled:true,expectedRevision:0,actionId:uid()});
await db.query("update pro_appointment_reminder_preferences set enabled_since='2000-01-01'");
assert.equal((await runAt(dueOf(at(17)))).created,0,'17:00 the day before is outside the window');
await rollback(async()=>{
 const r=await runAt(cr(prev,16,45));assert.equal(r.created,2,'sent at 16:45 the day before');
 const n=await notices();assert.ok(n.every(x=>x.data.push_suppressed===false));
 const out=(await db.query("select status from notification_push_outbox where notification_id = any($1::uuid[])",[n.map(x=>x.id)])).rows;
 assert.deepEqual(out.map(o=>o.status),['pending','pending'],'queued for push');
 assert.equal((await runAt(cr(prev,16,50))).created,0,'once');
});
assert.equal((await runAt(cr(prev,17,0))).created,0,'the 16:45 slot closes at 17:00');
console.log('appointment reminder sender (772): window and push outbox OK');
