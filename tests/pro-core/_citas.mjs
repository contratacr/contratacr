// The agenda and what people ask from the site, for the comparator: which function of the database answers each command today, and the rows of each side in one shape. Not a test.
import { functions as leads, ROUTES as LEADS, states as leadStates } from "./_solicitudes.mjs";

const again = (table, who) => `(select case when exists(select 1 from ${table} where ${who}=$1 and action_id=($2::jsonb->>'actionId')::uuid) then '{"replayed":true}'::jsonb else '{}'::jsonb end)`;
const APPOINTMENT = `select pro_appointment_mutate($1,$2::jsonb)||${again("pro_appointment_actions", "actor_id")} v`, MOVE = `select pro_appointment_reschedule_mutate($1,$2::jsonb)||${again("pro_appointment_reschedule_actions", "actor_id")} v`;
const VISIT = `select pro_visit_preparation_record($1,($2::jsonb->>'requestId')::uuid,$2::jsonb)||${again("pro_visit_actions", "actor_id")} v`;
/** Whoever works for the business does it as its owner; whoever asks, as themselves. */
const ours = (sql, action) => ({ owner, id, args }) => [sql, [owner, { action, actionId: id, ...args }]];
const theirs = (sql, action, more = () => ({})) => ({ person, owner, id, args }) => [sql, [person, { action, actionId: id, ...more(owner), ...args }]];
const reads = (sql, ...names) => ({ ours: ({ owner, args }) => [sql, [owner, ...names.map((n) => args[n] ?? null)]], theirs: ({ person, args }) => [sql, [person, ...names.map((n) => args[n] ?? null)]] });
const detail = reads("select prueba_there(pro_appointment_detail($1,$2,$3)) v", "id", "after"), moves = reads("select prueba_there(pro_appointment_reschedule_page($1,$2,$3)) v", "requestId", "after"), moveSlots = reads("select prueba_there(pro_appointment_reschedule_slots($1,$2,$3,$4)) v", "requestId", "day", "durationMinutes"), preparation = reads("select pro_visit_preparation_record($1,$2) v", "requestId");
/** What the routes do by themselves (a row that is not there, the hours of the public profile with its preferences), written here as they have it. */
export const ROUTES = `${LEADS}
create function prueba_there(v jsonb) returns jsonb language plpgsql as $$ begin if v is null then raise exception 'Not there' using errcode='P0002'; end if; return v; end $$;
create function prueba_public(o uuid, d date, minutes integer, month boolean) returns jsonb language plpgsql as $$ declare n integer; v jsonb; begin
 select duration_minutes into n from pro_appointment_schedules where owner_id=o;
 v:=case when month then jsonb_build_object('days',pro_appointment_calendar(o,d,coalesce(n,minutes))) else pro_appointment_slots(o,d,coalesce(n,minutes)) end;
 if not coalesce((select enabled from pro_appointment_preferences where owner_id=o),false) or not pro_appointment_enabled(o) then return '{"enabled":false,"slots":[],"truncated":false}'; end if;
 return jsonb_build_object('enabled',true,'durationMinutes',coalesce(n,minutes),'directBooking',n is not null)||v; end $$;`;
const core = (section, row) => ({ owner, args }) => ["select jsonb_build_object('revision',pro_patch_core($1,$2,$3::jsonb,$4)) v", [owner, section, row(args), args.revision]];
const micro = (after) => (after ? JSON.parse(JSON.stringify(after).replace(/(\.\d{3})Z/g, "$1000Z")) : null);
export const functions = {
  ...leads,
  "booking.slots": ({ owner, args }) => ["select prueba_public($1,$2,$3,false) v", [owner, args.day, args.durationMinutes ?? 60]],
  "booking.calendar": ({ owner, args }) => ["select prueba_public($1,$2,$3,true) v", [owner, args.month, args.durationMinutes ?? 60]],
  "appointments.preferences": ({ owner }) => ["select pro_appointment_preferences_record($1) v", [owner]],
  "appointments.save_preferences": ({ owner, id, args }) => [`select pro_appointment_preferences_record($1,$2::jsonb)||${again("pro_appointment_preference_actions", "owner_id")} v`, [owner, { actionId: id, ...args }]],
  "visits.settings": ({ owner }) => ["select pro_visit_settings_record($1) v", [owner]],
  "visits.save_settings": ours(`select pro_visit_settings_record($1,$2::jsonb)||${again("pro_visit_actions", "actor_id")} v`, "settings"),
  "visits.read": preparation.ours, "bookings.preparation": preparation.theirs, "bookings.answer": theirs(VISIT, "answers"),
  "appointments.list": ({ owner, args }) => ["select pro_appointment_page($1,'provider',$2,$3) v", [owner, args.after ?? null, args.status ?? null]], "appointments.read": detail.ours,
  "appointments.inbox": ({ owner, args }) => ["select pro_appointment_inbox($1,$2,$3::jsonb) v", [owner, args.status ?? "pending", micro(args.after)]],
  "appointments.propose": ours(APPOINTMENT, "propose"), "appointments.confirm": ours(APPOINTMENT, "confirm"), "appointments.decline": ours(APPOINTMENT, "decline"), "appointments.cancel": ours(APPOINTMENT, "cancel"),
  "appointments.moves": moves.ours, "appointments.move_slots": moveSlots.ours, "appointments.propose_move": ours(MOVE, "propose"), "appointments.withdraw_move": ours(MOVE, "withdraw"),
  "bookings.create": theirs(APPOINTMENT, "create", (owner) => ({ professionalId: owner })), "bookings.accept": theirs(APPOINTMENT, "accept"), "bookings.cancel": theirs(APPOINTMENT, "cancel"),
  "bookings.list": ({ person, args }) => ["select pro_appointment_page($1,'client',$2,$3) v", [person, args.after ?? null, args.status ?? null]], "bookings.read": detail.theirs,
  "bookings.moves": moves.theirs, "bookings.move_slots": moveSlots.theirs, "bookings.accept_move": theirs(MOVE, "accept"), "bookings.decline_move": theirs(MOVE, "decline"),
  "agenda.item": ({ owner, args }) => ["select prueba_there(pro_agenda_item($1,$2)) v union all select prueba_there(null) limit 1", [owner, args.id]],
  "agenda.page": ({ owner, args }) => ["select pro_agenda_page($1,$2,$3,$4::jsonb,$5,$6) v", [owner, args.day, args.month, micro(args.after), args.mode ?? "day", args.q ?? ""]],
  "agenda.save": core("work", (a) => a.work), "agenda.open": core("availability", (a) => ({ start: a.start, end: a.end })), "agenda.close": core("availability", (a) => ({ start: a.start, remove: true })),
};

const at = (v) => (v === null || v === undefined ? null : new Date(v).toISOString());
const dates = (rows, ...keys) => rows.map((r) => ({ ...r, ...Object.fromEntries(keys.map((k) => [k, at(r[k])])) }));
const json = (rows, ...keys) => rows.map((r) => ({ ...r, ...Object.fromEntries(keys.map((k) => [k, typeof r[k] === "string" ? JSON.parse(r[k]) : r[k]])) }));
export const states = {
  async postgres(q, owner) {
    const rows = (text) => q(text, [owner]), mine = "(select id from pro_appointment_requests where owner_id=$1)";
    return {
      ...(await leadStates.postgres(q, owner)),
      booked: await rows(`select id,"bookingClientId" person from pro_work where user_id=$1`),
      openings: await rows('select start starts,"end" ends from pro_availability where user_id=$1'),
      preferences: await rows("select enabled::int enabled,revision from pro_appointment_preferences where owner_id=$1"),
      settings: await rows("select revision,buffer_minutes,notice_minutes,questions from pro_visit_settings where owner_id=$1"),
      requests: dates(await rows("select id::text,(row_number() over(order by position))::int place,client_user_id::text client,client_name,professional_id::text,professional_name,professional_slug,service,duration_minutes duration,location_kind,location_text,note,preference,requested_start,to_char(preferred_day,'YYYY-MM-DD') preferred_day,proposed_start,proposed_duration_minutes proposed_duration,status,revision,work_id job_id from pro_appointment_requests where owner_id=$1"), "requested_start", "proposed_start"),
      events: dates(await rows(`select request_id::text request,(row_number() over(order by position))::int place,actor_id::text person,side,action,note,start_at starts_at,end_at ends_at,status from pro_appointment_events where request_id in ${mine}`), "starts_at", "ends_at"),
      moves: dates(await rows("select id::text,(row_number() over(order by position))::int place,request_id::text request,from_start,from_end,start_at starts_at,duration_minutes duration,note,request_revision,status,revision from pro_appointment_reschedules where owner_id=$1"), "from_start", "from_end", "starts_at"),
      preparations: await rows(`select request_id::text request,questions,policy_revision,revision,answers from pro_visit_preparation where request_id in ${mine}`),
      answered: await rows(`select request_id::text request,revision,answers from pro_visit_preparation_events where request_id in ${mine}`),
      notices: await rows(`select user_id::text person,case type when 'pro_appointment_provider' then 'provider' else 'client' end side,data->>'request_id' request,data->>'action' action from notifications where (data->>'request_id')::uuid in ${mine}`),
    };
  },
  async object(tables, owner) {
    const t = await tables({
      booked: ["select id, booking_person person from jobs"], openings: ["select starts, ends from openings"], preferences: ["select enabled, revision from booking_settings"], settings: ["select revision, buffer_minutes, notice_minutes, questions from visit_settings"],
      requests: ["select id, row_number() over(order by position) place, client, client_name, professional_id, professional_name, professional_slug, service, duration, location_kind, location_text, note, preference, requested_start, preferred_day, proposed_start, proposed_duration, status, revision, job_id from requests"],
      events: ["select request_id request, row_number() over(order by position) place, person, side, action, note, starts_at, ends_at, status from request_events"],
      moves: ["select id, row_number() over(order by position) place, request_id request, from_start, from_end, starts_at, duration, note, request_revision, status, revision from reschedules"],
      preparations: ["select request_id request, questions, policy_revision, revision, answers from preparations"], answered: ["select request_id request, revision, answers from preparation_events"],
      notices: ["select key person, case key when ? then 'provider' else 'client' end side, value ->> 'request' request, value ->> 'action' action from outbox where topic = 'notice' and value ->> 'kind' <> 'quote'", owner],
    });
    return {
      ...(await leadStates.object(tables, owner)), ...t, settings: json(t.settings, "questions"), requests: dates(t.requests, "requested_start", "proposed_start"), events: dates(t.events, "starts_at", "ends_at"),
      moves: dates(t.moves, "from_start", "from_end", "starts_at"), preparations: json(t.preparations, "questions", "answers"), answered: json(t.answered, "answers"),
    };
  },
};
