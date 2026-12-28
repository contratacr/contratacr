// The jobs, for the comparator: which function of the database answers each command today, and the rows of each side in one shape. Not a test.
import { functions as before, ROUTES as BEFORE, states as beforeStates } from "./_comercial.mjs";

const again = (table, who, key = "action_id", name = "actionId") => `(select case when exists(select 1 from ${table} where ${who}=$1 and ${key}=($2::jsonb->>'${name}')::uuid) then '{"replayed":true}'::jsonb else '{}'::jsonb end)`;
const sends = (sql, action) => ({ owner, id, args }) => [sql, [owner, { action, actionId: id, ...args }]];
const task = (action) => sends(`select pro_work_tasks_mutate($1,$2::jsonb)||${again("pro_work_task_actions", "actor_id")} v`, action);
const plan = (action, name = "pro_work_schedule_mutate") => sends(`select ${name}($1,$2::jsonb)||${again("pro_work_schedule_actions", "actor_id")} v`, action), milestone = (action) => plan(action, "pro_work_milestones_mutate");
// The person is the owner in all of them: whoever else did it, the database writes down the owner (docs/infra/negocio-en-objetos.md, section 4).
const hours = (action, more = {}) => ({ owner, id, args }) => [`select pro_time_mutate_person($1,$2::jsonb)||${again("pro_time_actions", "actor_id")} v`, [owner, { action, actionId: id, ...more, ...args }]];
const timer = (action) => ({ person, owner, id, args }) => ["select pro_work_timer_mutate($1,$3,$2::jsonb) v", [owner, { action, actionId: id, ...args }, person]];
const cost = (action) => ({ owner, id, args }) => [`select pro_work_costs_mutate($1,$2::jsonb)||${again("pro_work_cost_requests", "user_id", "request_id", "requestId")} v`, [owner, { action, requestId: id, ...args }]];
const spend = (action, more = {}) => ({ owner, id, args }) => [`select pro_expenses_save($1,$2::jsonb)||${again("pro_expense_requests", "user_id")} v`, [owner, { action, actionId: id, ...more, ...args }]];
const track = (action) => ({ owner, args }) => ["select prueba_track($1,$2::jsonb) v", [owner, { action, ...args }]];
const there = (sql) => `select prueba_there(${sql}) v`;
/** What is of its route today (work-tracking), written here as it has it. */
export const ROUTES = `${BEFORE}
create function prueba_iso(t timestamptz) returns text language sql as $$ select to_char(t at time zone 'UTC','YYYY-MM-DD"T"HH24:MI:SS.MS"Z"') $$;
create function prueba_statuses(o uuid) returns jsonb language sql as $$ select coalesce((select tracking_statuses from pro_business_prefs where user_id=o),'["Recibido","En diagnóstico","Esperando repuesto o material","En proceso","Listo para entregar","Entregado"]') $$;
create function prueba_track(o uuid, i jsonb) returns jsonb language plpgsql as $$ declare a text:=i->>'action'; w pro_work; t pro_work_tracking; s jsonb:=prueba_statuses(o); live boolean; begin
 if a='open' then
  return (with rows as(select j.id,j.service,j.client,k.status,k.status=s->>(jsonb_array_length(s)-2) ready,k.updated_at,pro_work_tracking_balance(o,j.id) b from pro_work_tracking k join pro_work j on j.user_id=o and j.id=k.work_id where k.user_id=o and k.revoked_at is null and k.status<>s->>-1 and not j.cancelled)
   select jsonb_build_object('statuses',s,'orders',coalesce(jsonb_agg(jsonb_build_object('workId',id,'service',service,'client',client,'status',status,'ready',ready,'updatedAt',prueba_iso(updated_at),'balanceCents',b) order by updated_at desc,id),'[]'),'pendingCents',coalesce(sum(b),0),'readyCount',count(*) filter(where ready)) from rows);
 end if;
 select * into w from pro_work where user_id=o and id=i->>'workId'; if not found then raise exception 'x' using errcode='P0002'; end if;
 select * into t from pro_work_tracking where user_id=o and work_id=w.id; live:=t.token is not null and t.revoked_at is null;
 if a='read' then
  return jsonb_build_object('statuses',s,'clientId',w."clientId",'client',(select jsonb_build_object('name',name,'phone',phone) from pro_clients where user_id=o and id=w."clientId"),
   'tracking',case when live then jsonb_build_object('status',t.status,'description',t.description,'promisedOn',t.promised_on,'showBalance',t.show_balance,'createdAt',prueba_iso(t.created_at),'token',t.token) end,
   'events',case when live then coalesce((select jsonb_agg(jsonb_build_object('id',id,'status',status,'note',note,'at',prueba_iso(created_at)) order by created_at desc) from pro_work_tracking_events where user_id=o and work_id=w.id and created_at>=t.created_at),'[]') else '[]'::jsonb end);
 end if;
 if a='enable' then
  if live then return '{"ok":true}'; end if;
  insert into pro_work_tracking(user_id,work_id,token,status,description,promised_on,show_balance) values(o,w.id,translate(encode(sha256(gen_random_uuid()::text::bytea),'base64'),'+/=','-_'),s->>0,coalesce(i->>'description',''),(i->>'promisedOn')::date,coalesce((i->>'showBalance')::boolean,false))
   on conflict(user_id,work_id) do update set token=excluded.token,status=excluded.status,description=excluded.description,promised_on=excluded.promised_on,show_balance=excluded.show_balance,revoked_at=null,created_at=now(),updated_at=now();
  insert into pro_work_tracking_events(user_id,work_id,status,note) values(o,w.id,s->>0,''); return '{"ok":true}';
 end if;
 if not live then raise exception 'x' using errcode='P0002'; end if;
 if a='revoke' then update pro_work_tracking set revoked_at=now(),updated_at=now() where user_id=o and work_id=w.id;
 elsif a='settings' then update pro_work_tracking set description=i->>'description',promised_on=(i->>'promisedOn')::date,show_balance=(i->>'showBalance')::boolean,updated_at=now() where user_id=o and work_id=w.id;
 else
  if not s ? (i->>'status') then raise exception 'x' using errcode='22023'; end if;
  update pro_work_tracking set status=i->>'status',updated_at=now() where user_id=o and work_id=w.id; insert into pro_work_tracking_events(user_id,work_id,status,note) values(o,w.id,i->>'status',coalesce(i->>'note',''));
 end if; return '{"ok":true}'; end $$;
create function prueba_advance(o uuid, i jsonb) returns jsonb language plpgsql as $$ declare s jsonb:=prueba_statuses(o); w pro_work; t pro_work_tracking; l pro_work_tracking_events; begin
 if i->>'status' is null or not s ? (i->>'status') or length(i->>'note')>500 then raise exception 'x' using errcode='22023'; end if;
 select * into w from pro_work where user_id=o and id=i->>'workId'; if not found or w.cancelled then raise exception 'x' using errcode='P0002'; end if;
 select * into t from pro_work_tracking where user_id=o and work_id=w.id;
 if t.token is null or t.revoked_at is not null then
  perform prueba_track(o,jsonb_build_object('action','enable','workId',w.id)); select * into t from pro_work_tracking where user_id=o and work_id=w.id;
  if s->>0=i->>'status' then update pro_work_tracking_events set note=i->>'note' where user_id=o and work_id=w.id and created_at>=t.created_at; return jsonb_build_object('token',t.token); end if;
 else
  select * into l from pro_work_tracking_events where user_id=o and work_id=w.id and created_at>=t.created_at order by created_at desc,status=t.status desc limit 1; -- the two of one change have the same hour
  if t.status=i->>'status' and l.status=t.status and l.note=i->>'note' then return jsonb_build_object('token',t.token); end if;
 end if;
 perform prueba_track(o,i||'{"action":"status"}'); return jsonb_build_object('token',t.token); end $$;
create function prueba_page(o uuid, k text) returns jsonb language sql as $$ select jsonb_build_object('here',exists(select 1 from pro_work_tracking where user_id=o and token=k),'tracking',case when exists(select 1 from pro_work_tracking where user_id=o and token=k) then pro_work_tracking_public(k)-array['business','logo','whatsapp','slug'] end) $$;`;
export const functions = {
  ...before,
  "jobs.list": ({ owner, args }) => ["select pro_projects_page($1,$2,$3,$4) v", [owner, args.status ?? "active", args.q ?? "", args.after ?? null]],
  "jobtasks.list": ({ owner, args }) => [there("pro_work_tasks_read($1,$2,$3,$4,$5)"), [owner, args.workId, args.status ?? "open", args.after ?? null, args.archived ?? false]],
  "jobtasks.read": ({ owner, args }) => [there("pro_work_tasks_read($1,$2,'open',null,false,$3)"), [owner, args.workId, args.taskId]],
  ...Object.fromEntries(["create", "update", "complete", "reopen", "archive", "restore"].map((a) => [`jobtasks.${a}`, task(a)])),
  "schedule.read": ({ owner, args }) => ["select pro_work_schedule_read($1,$2,null,$3) v", [owner, args.workId, args.after ?? null]], "schedule.options": ({ owner, args }) => ["select pro_work_schedule_read($1,$2,null,$3,true,$4) v", [owner, args.workId, args.after ?? null, args.q ?? ""]],
  "phases.save": plan("phase_save"), "phases.archive": plan("phase_archive"), "schedule.plan": plan("task_plan"), "schedule.clear": plan("task_clear"),
  "milestones.list": ({ owner, args }) => ["select pro_work_milestones_read($1,$2,null,$3,$4) v", [owner, args.workId, args.status ?? "active", args.after ?? null]], "milestones.save": milestone("milestone_save"), "milestones.archive": milestone("milestone_archive"), "milestones.restore": milestone("milestone_restore"),
  "calendar.read": ({ person, owner }) => ["select pro_work_calendar_read($1,$2) v", [owner, person]], "calendar.save": ({ person, owner, args }) => ["select pro_work_calendar_save($1,$2,$3::jsonb) v", [owner, person, args]],
  "hours.read": ({ owner, args }) => [there("pro_time_read($1,$2,$3,$4)"), [owner, args.workId, args.from, args.to]], "hours.add": hours("manual", { personGrantId: null }), "hours.void": hours("void"),
  "activities.save": hours("activity_save"), "activities.archive": hours("activity_archive"), "activities.restore": hours("activity_restore"),
  // The database calls the owner by name in what is written by hand, and by account in what comes from the clock: the same person twice. Here, once.
  "hours.report": ({ owner, args }) => ["select replace(pro_time_report_read($1,$2::jsonb)::text,'name:Persona Propietaria','person:'||$1::text)::jsonb v", [owner, args.person === `person:${owner}` ? { ...args, person: "name:Persona Propietaria" } : args]],
  "timers.read": ({ person, owner }) => ["select pro_work_timer_read($1,$2) v", [owner, person]], ...Object.fromEntries(["start", "stop", "discard", "save"].map((a) => [`timers.${a}`, timer(a)])),
  "costs.read": ({ owner, args }) => [there("pro_work_costs_read($1,$2,$3,'entries','',$4::jsonb)"), [owner, args.clientId, args.workId, args.after ?? null]], "costs.candidates": ({ owner, args }) => [there("pro_work_costs_read($1,$2,$3,'candidates',$4,$5::jsonb)"), [owner, args.clientId, args.workId, args.q ?? "", args.after ?? null]],
  ...Object.fromEntries(["add_time", "edit_time", "void_time", "link_expense", "unlink_expense", "create_expense"].map((a) => [`costs.${a}`, cost(a)])),
  "suppliers.page": ({ owner, args }) => ["select pro_expenses_read($1,$2::jsonb) v", [owner, { kind: "suppliers", q: args.q ?? "", after: args.after ?? null, archived: args.archived ? "1" : "0" }]], "suppliers.save": spend("supplier"),
  // What a bill has besides (category, tax, receipt) comes with the purchases.
  "expenses.page": ({ owner, args }) => ["select jsonb_set(v,'{items}',coalesce((select jsonb_agg(e-array['billable','paymentMethod','vatRateBps','category','netCents','vatCents','invoicedDraftId','receipt'] order by n) from jsonb_array_elements(v->'items') with ordinality t(e,n)),'[]')) v from (select pro_expenses_read($1,$2::jsonb) v) x", [owner, { kind: "expenses", q: args.q ?? "", after: args.after ?? null }]], "expenses.save": spend("expense", { currency: "CRC" }),
  "jobfiles.list": ({ owner, args }) => [there("pro_work_files_read($1,$2,$3)"), [owner, args.workId, args.after ?? null]], "jobfiles.read": ({ owner, args }) => [there("pro_work_files_read($1,$2,null,$3)"), [owner, args.workId, args.fileId]], "jobfiles.open": ({ owner, args }) => [there("pro_work_file_download($1,$2)"), [owner, args.fileId]],
  "jobfiles.reserve": ({ owner, args }) => ["select pro_work_file_reserve($1,$2::jsonb) v", [owner, args]], "jobfiles.ready": ({ owner, args }) => ["select pro_work_file_ready($1,$2,$3) v", [owner, args.fileId, args.sha256]], "jobfiles.share": sends(`select pro_work_file_publish($1,$2::jsonb)||${again("pro_work_file_publish_actions", "actor_id")} v`, "publish"),
  "bookings.files": ({ person, args }) => [there("pro_work_files_client_read($1,$2,$3)"), [person, args.id, args.after ?? null]], "bookings.file": ({ person, args }) => [there("pro_work_file_download($1,$2)"), [person, args.fileId]],
  ...Object.fromEntries(["list", "history"].map((v) => [`jobnotes.${v}`, ({ owner, args }) => [there("pro_project_notes_read($1,$2::jsonb)"), [owner, { view: v, ...args }]]])),
  ...Object.fromEntries(["create", "update", "pin", "unpin", "archive", "restore"].map((a) => [`jobnotes.${a}`, sends(`select pro_project_notes_mutate($1,$2::jsonb)||${again("pro_project_note_actions", "actor_id")} v`, a)])),
  // The assistant reads these two by name, and writes the third in several steps (src/lib/asistente/tools/negocio/).
  "clients.names": ({ owner }) => [`select jsonb_build_object('items',coalesce((select jsonb_agg(jsonb_build_object('id',id,'name',name,'phone',phone,'archived',archived) order by position desc) from pro_clients where user_id=$1),'[]'),'revision',coalesce((select revision from pro_workspace_core where user_id=$1),0)) v`, [owner]],
  "jobs.names": ({ owner }) => [`select jsonb_build_object('items',coalesce((select jsonb_agg(jsonb_build_object('id',id,'service',service,'client',client,'clientId',"clientId",'cancelled',cancelled,'stage',stage) order by position desc) from pro_work where user_id=$1),'[]')) v`, [owner]],
  "tracking.advance": ({ owner, args }) => ["select prueba_advance($1,$2::jsonb) v", [owner, args]],
  "tracking.read": track("read"), "tracking.open": track("open"), "tracking.enable": track("enable"), "tracking.settings": track("settings"), "tracking.status": track("status"), "tracking.revoke": track("revoke"),
  "tracking.page": ({ owner, args }) => ["select prueba_page($1,$2) v", [owner, args.token]],
};

const json = (rows, ...keys) => rows.map((r) => ({ ...r, ...Object.fromEntries(keys.map((k) => [k, typeof r[k] === "string" ? JSON.parse(r[k]) : r[k]])) }));
const day = (name, as = name) => `to_char(${name},'YYYY-MM-DD') as "${as}"`;
export const states = {
  async postgres(q, owner) {
    const rows = (text) => q(text, [owner]);
    return {
      ...(await beforeStates.postgres(q, owner)),
      jobTasks: await rows(`select id::text,work_id job_id,title,details,${day("due_date", "due")},assignee,status,archived::int archived,revision from pro_work_tasks where owner_id=$1`),
      jobTaskHistory: await rows("select task_id::text task,action_id::text id,action,before_task before,after_task after from pro_work_task_history where owner_id=$1"),
      jobNotes: await rows("select id::text,work_id job_id,kind,body,(extract(epoch from occurred_at)*1000)::float8 occurred_at,duration_minutes minutes,direction,contact,pinned::int pinned,(archived_at is not null)::int archived,revision from pro_project_notes where owner_id=$1"), jobNoteHistory: await rows("select note_id::text note,action_id::text id,action,before_value before,after_value after from pro_project_note_history where owner_id=$1"),
      heads: await rows("select work_id job_id,revision from pro_work_schedule_heads where owner_id=$1"), phases: await rows("select id::text,work_id job_id,title,position place,archived::int archived from pro_work_schedule_phases where owner_id=$1"),
      plans: await rows(`select task_id::text,work_id job_id,phase_id::text,${day("planned_start", "starts")},${day("planned_end", "ends")} from pro_work_schedule_plans where owner_id=$1`), waits: await rows("select task_id::text,predecessor_id::text before_id from pro_work_schedule_dependencies where owner_id=$1"),
      milestones: await rows(`select id::text,work_id job_id,title,${day("milestone_date", "day")},notes,archived::int archived from pro_work_schedule_milestones where owner_id=$1`),
      planned: await rows(`select action_id::text id,input->>'action' action,before_state before,coalesce(result->'phase',result->'plan',result->'milestone') after from pro_work_schedule_actions where actor_id=$1`),
      calendar: await rows("select revision,to_jsonb(work_days) work_days,exceptions from pro_work_calendars where owner_id=$1"),
      activities: await rows("select id::text,name,rate_cents::float8 rate_cents,cost_cents::float8 cost_cents,billable::int billable,archived::int archived,revision from pro_time_activities where owner_id=$1"),
      entries: await rows(`select e.id::text,work_id job_id,activity_id::text,minutes,${day("recorded_on", "day")},billable::int billable,rate_cents::float8 rate_cents,cost_cents::float8 cost_cents,note,cost_entry_id::text line_id,p.name person_name,revision from pro_time_entries e left join pro_time_entry_people p on p.owner_id=e.owner_id and p.entry_id=e.id where e.owner_id=$1`),
      timers: await rows("select id::text,person_id::text person,person_name,work_id job_id,activity_id::text,billable::int billable,note,status,time_entry_id::text entry_id,revision from pro_work_timers where owner_id=$1"),
      lines: await rows(`select id::text,(row_number() over(order by position))::int place,work_id job_id,kind,${day("recorded_on", "day")},minutes,hourly_cost_cents::float8 hourly_cents,amount_cents::float8 amount_cents,note,expense_id::text,supplier_name,reversal_id::text from pro_work_cost_entries where user_id=$1`),
      counters: await rows("select coalesce((select revision from pro_work_cost_state where user_id=$1),0)::int costs,coalesce((select revision from pro_expense_state where user_id=$1),0)::int expenses"),
      suppliers: await rows("select id::text,name,identification,email,phone,archived::int archived from pro_expense_suppliers where user_id=$1"),
      expenses: await rows(`select e.id::text,supplier_id::text,supplier_name,${day("expense_date", "day")},${day("due_date", "due")},concept,amount_cents::float8 amount_cents,a.work_id job_id,a.entry_id::text line_id from pro_internal_expenses e left join pro_work_expense_assignments a on a.user_id=e.user_id and a.expense_id=e.id where e.user_id=$1`),
      jobFiles: await rows("select id::text,work_id job_id,source_name,name,mime_type mime,raw_sha256,sha256,size_bytes size,object_path object_key,ready::int ready,client_user_id::text client,recipient_name client_name,service,(published_at is not null)::int shared from pro_work_files where owner_id=$1"),
      tracking: await rows(`select work_id job_id,status,description,${day("promised_on", "promised")},show_balance::int show_balance,(revoked_at is not null)::int revoked from pro_work_tracking where user_id=$1`), tracked: await rows("select work_id job_id,status,note from pro_work_tracking_events where user_id=$1"),
    };
  },
  async object(tables, owner) {
    const { counters, ...t } = await tables({
      jobTasks: ["select id, job_id, title, details, due, assignee, status, archived, revision from job_tasks"], jobTaskHistory: ["select entity_id task, id, action, before, after from events where entity = 'job_task'"],
      jobNotes: ["select id, job_id, kind, body, occurred_at, minutes, direction, contact, pinned, archived_at is not null archived, revision from job_notes"], jobNoteHistory: ["select entity_id note, id, action, before, after from events where entity = 'job_note'"],
      heads: ["select job_id, revision from job_plans"], phases: ["select id, job_id, title, position place, archived from job_phases"], plans: ["select task_id, job_id, phase_id, starts, ends from task_plans"], waits: ["select task_id, before_id from task_waits"],
      milestones: ["select id, job_id, title, day, notes, archived from job_milestones"], planned: ["select id, action, before, after from events where entity in ('job_phase', 'job_plan', 'job_milestone')"], calendar: ["select revision, work_days, exceptions from work_calendar"],
      activities: ["select id, name, rate_cents, cost_cents, billable, archived, revision from activities"], entries: ["select id, job_id, activity_id, minutes, day, billable, rate_cents, cost_cents, note, line_id, person_name, revision from time_entries"],
      timers: ["select id, person, person_name, job_id, activity_id, billable, note, status, entry_id, revision from timers"],
      lines: ["select id, row_number() over(order by position) place, job_id, kind, day, minutes, hourly_cents, amount_cents, note, expense_id, supplier_name, reversal_id from job_costs"], counters: ["select key, value from meta where key in ('costs_revision', 'expenses_revision')"],
      suppliers: ["select id, name, identification, email, phone, archived from suppliers"], expenses: ["select id, supplier_id, supplier_name, day, due, concept, amount_cents, job_id, line_id from expenses"],
      jobFiles: ["select f.id, f.entity_id job_id, j.source_name, f.name, f.mime, j.raw_sha256, f.sha256, f.size, f.object_key, j.ready, j.client, j.client_name, j.service, j.shared_at is not null shared from files f join job_files j on j.file_id = f.id"],
      tracking: ["select job_id, status, description, promised, show_balance, revoked_at is not null revoked from tracking"], tracked: ["select job_id, status, note from tracking_events"],
    }), counter = (name) => Number(counters.find((r) => r.key === `${name}_revision`)?.value ?? 0);
    const rest = await beforeStates.object(tables, owner);
    return { ...rest, ...t, jobTaskHistory: json(t.jobTaskHistory, "before", "after"), jobNoteHistory: json(t.jobNoteHistory, "before", "after"), planned: json(t.planned, "before", "after"), calendar: json(t.calendar, "work_days", "exceptions"), counters: [{ costs: counter("costs"), expenses: counter("expenses") }] };
  },
};
