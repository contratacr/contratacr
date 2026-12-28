import { advance, plain, put } from "./clients";
import { commands, type Args, type Context } from "./command";
import { refuse } from "./errors";
import { agenda, askable, clock, DAY, dayStart, hoursOf, instant, isDuration, MINUTE, receives, slotsOf, visitSettings } from "./hours";
import { btrim, day, ids, isId, isObject, isPlain, isRevision, only, size, uuid } from "./input";
import { jobOf, MOST_JOBS, putJob, type Job } from "./jobs";
import { clientIdOf, askBefore, logEvent, openRequest, recordOf, requestOf, span, tellOther, type Request, type Side } from "./requests";
import { dayInCostaRica, iso } from "./store";

// What people ask a business from ContrataCR, until it is agreed, moved or cancelled: pro_appointment_*, pro_visit_* and their reschedules (294 and after).
// `appointments.*` is what the business does; `bookings.*`, what whoever asks does, about theirs and nothing else.

const PAGE = 20, OPEN = "'requested', 'proposed', 'confirmed'", STATUSES = ["requested", "proposed", "confirmed", "declined", "cancelled", "completed"];
const small = (v: unknown): v is number => isRevision(v) && v <= 999_999_999;
const within = (args: Args, keys: string[]) => { if (Object.keys(args).some((k) => !keys.includes(k))) refuse("22023", "Invalid query"); };
/** The request, for whoever may see it. Somebody else is not told whether it exists. */
function mine(ctx: Context, id: unknown, side: Side, code: "42501" | "P0002" = "42501"): Request {
  const r = requestOf(ctx, uuid(id));
  return r && (side === "provider" || r.client === ctx.session.person.id) ? r : refuse(code, "Request unavailable");
}
const settings = (ctx: Context) => ctx.store.one<{ enabled: number; revision: number }>("select enabled, revision from booking_settings");
const accepting = (ctx: Context) => receives(ctx) && settings(ctx)?.enabled === 1;

// ---- What the business asks before a visit
type Question = { id: string; label: string; service: string; required: boolean };
type Answer = { id: string; value: string };
type Preparation = { questions: string; revision: number; answers: string };
const preparationOf = (ctx: Context, id: string) => ctx.store.one<Preparation>("select questions, revision, answers from preparations where request_id = ?", id);
function answered(ctx: Context, id: string) {
  const p = preparationOf(ctx, id); if (!p) return;
  const answers = JSON.parse(p.answers) as Answer[];
  if ((JSON.parse(p.questions) as Question[]).some((q) => q.required && !answers.some((a) => a.id === q.id && btrim(a.value)))) refuse("23514", "Complete required preparation answers before confirming");
}
function preparation(ctx: Context, r: Request, side: Side) {
  const p = preparationOf(ctx, r.id);
  return {
    requestId: r.id, requestRevision: r.revision, revision: p?.revision ?? 0, questions: JSON.parse(p?.questions ?? "[]") as Question[], answers: JSON.parse(p?.answers ?? "[]") as Answer[], editable: side === "client" && openRequest(r), side,
    history: ctx.store.all<{ revision: number; at: number; answers: string }>("select revision, at, answers from preparation_events where request_id = ? order by revision desc limit 20", r.id).map((e) => ({ revision: e.revision, at: iso(e.at), answers: JSON.parse(e.answers) as Answer[] })),
  };
}
const visitOut = (ctx: Context) => { const s = visitSettings(ctx); return { revision: s.revision, bufferMinutes: s.buffer_minutes, noticeMinutes: s.notice_minutes, questions: JSON.parse(s.questions) as Question[] }; };

// ---- One request, step by step
const result = (r: Request) => ({ id: r.id, revision: r.revision, status: r.status, workId: r.job_id });
/** The one that is going to change, as whoever asks saw it, if its state still allows it. */
function seenRequest(ctx: Context, args: Args, side: Side, states: string[]): Request {
  const r = mine(ctx, args.id, side);
  if (!small(args.revision)) refuse("22023", "Invalid action fields");
  if (r.revision !== args.revision) refuse("40001", "Request changed");
  return states.includes(r.status) ? r : refuse("40001", "Invalid request state");
}
function noteOf(v: unknown): string { return isPlain(v, 500) ? btrim(v) : refuse("22023", "Invalid note"); }
function change(ctx: Context, r: Request, side: Side, action: string, note: string, patch: Partial<Pick<Request, "status" | "job_id" | "proposed_start" | "proposed_duration">>) {
  const names = Object.keys(patch);
  ctx.store.run(`update requests set ${names.map((n) => `${n} = ?, `).join("")}revision = revision + 1, updated_at = ? where id = ?`, ...Object.values(patch), ctx.now, r.id);
  const after = requestOf(ctx, r.id)!, [from, to] = span(after, after.job_id === null ? undefined : jobOf(ctx, after.job_id));
  logEvent(ctx, after, side, action, note, from, to);
  return result(after);
}
/** It was agreed: it is a job now, of a client that is made if it was not there. What the business wrote down about that client is not touched. */
function agree(ctx: Context, r: Request, at: number, duration: number): string {
  const { store, now } = ctx, id = clientIdOf(r);
  if (store.one<{ n: number }>("select count(*) n from jobs")!.n >= MOST_JOBS) refuse("54000", "Work limit reached");
  const client = store.one<{ name: string; archived: number }>("select name, archived from clients where id = ?", id);
  if (!client) store.run("insert into clients(id, position, name, search, created_at, updated_at) values(?, (select coalesce(max(position), 0) + 1 from clients), ?, ?, ?, ?)", id, r.client_name, plain(r.client_name), now, now);
  else if (client.archived) store.run("update clients set archived = 0, updated_at = ? where id = ?", now, id);
  putJob(ctx, { id: r.id, client_id: id, client_name: client?.name ?? r.client_name, service: r.service, stage: "scheduled", starts: clock(at)!, ends: clock(at + duration * MINUTE)!, cancelled: 0, booking_person: r.client });
  advance(ctx);
  return r.id;
}
function settle(ctx: Context, r: Request, side: Side, action: string, at: number | null, duration: number) {
  if (at === null || !agenda(ctx, at, at).free(at, duration)) return refuse("40001", "Slot unavailable");
  const job_id = agree(ctx, r, at, duration);
  answered(ctx, r.id);
  return change(ctx, r, side, action, "", { status: "confirmed", job_id });
}
function cancel(ctx: Context, args: Args, side: Side) {
  only(args, ["id", "note", "revision"], "Invalid action fields");
  const r = seenRequest(ctx, args, side, ["requested", "proposed", "confirmed"]), note = noteOf(args.note);
  if (r.job_id !== null) {
    const j = jobOf(ctx, r.job_id);
    if (!j || j.cancelled || j.stage === "completed" || j.booking_person !== r.client || j.starts_at === null || j.starts_at <= ctx.now) return refuse("40001", "Appointment already changed or started");
    putJob(ctx, { ...j, cancelled: 1 }, j);
    advance(ctx);
  }
  return change(ctx, r, side, "cancel", note, { status: "cancelled" });
}
function detail(ctx: Context, args: Args, side: Side) {
  within(args, ["id", "after"]);
  const { after = null } = args;
  if (after !== null && (!Number.isSafeInteger(after) || (after as number) < 1)) refuse("22023", "Invalid cursor");
  const r = mine(ctx, args.id, side, "P0002"), rows = ctx.store.all<{ position: number; action: string; side: string; note: string; starts_at: number | null; ends_at: number | null; status: string; at: number }>(`select * from request_events where request_id = ? and position < ? order by position desc limit ${PAGE + 1}`, r.id, (after as number | null) ?? Number.MAX_SAFE_INTEGER);
  return {
    request: recordOf(ctx, r, side), nextCursor: rows.length > PAGE ? rows[PAGE - 1].position : null,
    events: rows.slice(0, PAGE).map((e) => ({ position: e.position, action: e.action, side: e.side, note: e.note, start: clock(e.starts_at), end: clock(e.ends_at), status: e.status, at: iso(e.at) })),
  };
}
function list(ctx: Context, args: Args, side: Side) {
  within(args, ["after", "status"]);
  const { after = null, status = null } = args;
  if ((after !== null && (!Number.isSafeInteger(after) || (after as number) < 1)) || (status !== null && !STATUSES.includes(status as string))) refuse("22023", "Invalid page");
  const where = ["position < ?"], values: (string | number)[] = [(after as number | null) ?? Number.MAX_SAFE_INTEGER];
  // The business lists what was asked from the site; whoever asked, also the job that they were invited to.
  if (side === "client") { where.push("client = ?"); values.push(ctx.session.person.id); } else where.push("origin = 'booking'");
  if (status !== null) { where.push("status = ?"); values.push(status as string); }
  const rows = ctx.store.all<Request>(`select * from requests where ${where.join(" and ")} order by position desc limit ${PAGE + 1}`, ...values);
  return { items: rows.slice(0, PAGE).map((r) => recordOf(ctx, r, side)), nextCursor: rows.length > PAGE ? rows[PAGE - 1].position : null };
}

// ---- Another hour for what was agreed
type Reschedule = { position: number; id: string; request_id: string; from_start: number; from_end: number; starts_at: number; duration: number; note: string; request_revision: number; status: string; revision: number; created_at: number; updated_at: number };
/** The appointment stands and has not started: only then is it moved. */
const standing = (ctx: Context, r: Request, j: Job) => r.status === "confirmed" && !j.cancelled && j.stage === "scheduled" && j.starts_at !== null && j.starts_at > ctx.now;
const booked = (ctx: Context, r: Request): Job | undefined => { const j = r.job_id === null ? undefined : jobOf(ctx, r.job_id); return j?.booking_person === r.client ? j : undefined; };
const moved = (p: Reschedule, r: Request) => ({ id: p.id, revision: p.revision, status: p.status, requestRevision: r.revision });
const rescheduleOf = (ctx: Context, id: string) => ctx.store.one<Reschedule>("select * from reschedules where id = ?", id);
function answerMove(ctx: Context, args: Args, side: Side, action: "accept" | "decline" | "withdraw") {
  only(args, ["id", "requestId", "revision"], "Invalid fields");
  const { store, now } = ctx, id = uuid(args.id), r = mine(ctx, args.requestId, side), j = booked(ctx, r) ?? refuse("42501", "Unavailable appointment");
  if (action === "accept" && !receives(ctx)) refuse("42501", "Provider unavailable");
  if (!small(args.revision)) refuse("22023", "Invalid revision");
  const p = rescheduleOf(ctx, id);
  if (!p || p.request_id !== r.id) return refuse("42501", "Unavailable proposal");
  if (p.status !== "proposed" || p.revision !== args.revision) refuse("40001", "Proposal changed");
  const status = { accept: "accepted", decline: "declined", withdraw: "withdrawn" }[action];
  if (action === "accept") {
    if (!standing(ctx, r, j) || r.revision !== p.request_revision || j.starts_at !== p.from_start || j.ends_at !== p.from_end) refuse("40001", "Appointment changed or started");
    if (!agenda(ctx, p.starts_at, p.starts_at, j.id).free(p.starts_at, p.duration)) refuse("40001", "Slot unavailable");
    const to = p.starts_at + p.duration * MINUTE;
    putJob(ctx, { ...j, starts: clock(p.starts_at)!, ends: clock(to)! }, j);
    store.run("update requests set revision = revision + 1, updated_at = ? where id = ?", now, r.id);
    advance(ctx);
    logEvent(ctx, requestOf(ctx, r.id)!, "client", "reschedule", p.note, p.starts_at, to);
  }
  store.run("update reschedules set status = ?, revision = revision + 1, updated_at = ? where id = ?", status, now, p.id);
  tellOther(ctx, r, side, `reschedule_${status}`);
  return moved(rescheduleOf(ctx, p.id)!, requestOf(ctx, r.id)!);
}
function moves(ctx: Context, args: Args, side: Side) {
  within(args, ["requestId", "after"]);
  const { after = null } = args;
  if (after !== null && (!Number.isSafeInteger(after) || (after as number) < 1)) refuse("22023", "Invalid cursor");
  const r = mine(ctx, args.requestId, side, "P0002"), j = booked(ctx, r) ?? refuse("P0002", "Unavailable appointment"), active = standing(ctx, r, j) && receives(ctx);
  const rows = ctx.store.all<Reschedule>(`select * from reschedules where request_id = ? and position < ? order by position desc limit ${PAGE + 1}`, r.id, (after as number | null) ?? Number.MAX_SAFE_INTEGER);
  const stale = (p: Reschedule) => p.status === "proposed" && (!active || p.request_revision !== r.revision || p.from_start !== j.starts_at || p.from_end !== j.ends_at || !agenda(ctx, p.starts_at, p.starts_at, j.id).free(p.starts_at, p.duration));
  return {
    requestId: r.id, side, requestRevision: r.revision, current: { start: clock(j.starts_at), end: clock(j.ends_at), durationMinutes: (j.ends_at! - j.starts_at!) / MINUTE },
    canPropose: side === "provider" && active && !ctx.store.one("select 1 x from reschedules where request_id = ? and status = 'proposed'", r.id),
    items: rows.slice(0, PAGE).map((p) => ({ id: p.id, position: p.position, revision: p.revision, status: p.status, stale: stale(p), fromStart: clock(p.from_start), fromEnd: clock(p.from_end), start: clock(p.starts_at), end: clock(p.starts_at + p.duration * MINUTE), durationMinutes: p.duration, note: p.note, requestRevision: p.request_revision, createdAt: iso(p.created_at), updatedAt: iso(p.updated_at) })),
    nextCursor: rows.length > PAGE ? rows[PAGE - 1].position : null,
  };
}
function moveSlots(ctx: Context, args: Args, side: Side) {
  only(args, ["day", "durationMinutes", "requestId"], "Invalid day or duration");
  const asked = day(args.day), { durationMinutes } = args;
  if (asked === null || !askable(ctx, asked) || !isDuration(durationMinutes)) return refuse("22023", "Invalid day or duration");
  const r = mine(ctx, args.requestId, side, "P0002"), j = booked(ctx, r) ?? refuse("P0002", "Unavailable appointment"), from = dayStart(asked);
  return { slots: standing(ctx, r, j) && receives(ctx) ? slotsOf(agenda(ctx, from, from + DAY, j.id), asked, durationMinutes, true) : [], truncated: false };
}

const REQUESTS = ["GET", "/api/pro/appointment-requests"] as const, REQUEST = ["POST", "/api/pro/appointment-requests"] as const, MOVES = ["GET", "/api/pro/appointment-reschedule"] as const, MOVE = ["POST", "/api/pro/appointment-reschedule"] as const;
const VISIT = ["GET", "/api/pro/visit-preparation"] as const;

/** Why it cannot is said with `blocked`: the route has its words for each one. */
function quoteContext(ctx: Context, args: Args, prepare: boolean) {
  only(args, ["requestId"], "Invalid request");
  const r = requestOf(ctx, uuid(args.requestId)) ?? refuse("P0002", "Request unavailable");
  if (r.status !== "requested" && r.status !== "proposed" && r.status !== "confirmed") return { blocked: "closed" as const };
  const clientId = clientIdOf(r), read = () => ctx.store.one<{ name: string; archived: number }>("select name, archived from clients where id = ?", clientId);
  let client = read();
  if (!client && prepare) {
    const name = r.client_name.trim() || "Cliente";
    if (name.length > 160) return refuse("22023", "Invalid customer");
    put(ctx, [{ id: clientId, name, email: "", phone: "", notes: "", archived: false }]); client = read();
  }
  if (!client) return { blocked: "no_client" as const };
  return client.archived ? { blocked: "client_archived" as const } : { blocked: null, requestId: r.id, clientId, service: r.service, clientName: client.name };
}

export const appointments = commands({
  // What a public profile shows, before and after signing in.
  "booking.slots": { write: false, route: "public", run(ctx, args) {
    const { durationMinutes = 60, ...rest } = args; only(rest, ["day"], "Invalid day");
    const asked = day(rest.day); if (asked === null || !askable(ctx, asked) || !isDuration(durationMinutes)) return refuse("22023", "Invalid day or duration");
    if (!ctx.store.opened() || !accepting(ctx)) return { enabled: false, slots: [], truncated: false };
    // With a week of its own, the business says how long; without one, whoever asks.
    const hours = hoursOf(ctx), duration = hours?.durationMinutes ?? durationMinutes, from = dayStart(asked);
    return { enabled: true, durationMinutes: duration, directBooking: hours !== null, slots: slotsOf(agenda(ctx, from, from + DAY), asked, duration), truncated: false };
  } },
  "booking.calendar": { write: false, route: "public", run(ctx, args) {
    const { durationMinutes = 60, ...rest } = args; only(rest, ["month"], "Invalid month");
    const first = typeof rest.month === "string" ? day(rest.month) : null, today = dayInCostaRica(ctx.now), end = dayInCostaRica(ctx.now + 90 * DAY);
    if (first === null || !first.endsWith("-01") || first < `${today.slice(0, 7)}-01` || first > `${end.slice(0, 7)}-01` || !isDuration(durationMinutes)) return refuse("22023", "Invalid month");
    if (!ctx.store.opened() || !accepting(ctx)) return { enabled: false, slots: [], truncated: false };
    const hours = hoursOf(ctx), duration = hours?.durationMinutes ?? durationMinutes, from = dayStart(first), calendar = agenda(ctx, from, from + 31 * DAY), days = [];
    for (let at = from, d = first; d.slice(0, 7) === first.slice(0, 7); at += DAY, d = dayInCostaRica(at)) {
      const slots = askable(ctx, d) ? slotsOf(calendar, d, duration) : [];
      if (slots.length) days.push({ day: d, count: slots.length, slots: slots.slice(0, 3) });
    }
    return { enabled: true, durationMinutes: duration, directBooking: hours !== null, days };
  } },

  "appointments.preferences": { write: false, route: ["GET", "/api/pro/appointment-preferences"], run(ctx) {
    if (!receives(ctx)) refuse("42501", "Forbidden");
    const s = settings(ctx); return { enabled: s?.enabled === 1, revision: s?.revision ?? 0 };
  } },
  "appointments.save_preferences": { write: true, route: ["POST", "/api/pro/appointment-preferences"], run(ctx, args) {
    only(args, ["enabled", "revision"], "Invalid preferences");
    if (!receives(ctx)) refuse("42501", "Forbidden");
    if (typeof args.enabled !== "boolean" || !isRevision(args.revision)) refuse("22023", "Invalid preferences");
    if (args.revision !== (settings(ctx)?.revision ?? 0)) refuse("40001", "Preferences changed");
    ctx.store.run("insert into booking_settings(one, enabled, revision, updated_at) values(1, ?, 1, ?) on conflict(one) do update set enabled = excluded.enabled, revision = revision + 1, updated_at = excluded.updated_at", args.enabled ? 1 : 0, ctx.now);
    return { enabled: args.enabled, revision: (args.revision as number) + 1 };
  } },
  "visits.settings": { write: false, route: VISIT, run(ctx) { if (!receives(ctx)) refuse("42501", "Forbidden"); return visitOut(ctx); } },
  "visits.save_settings": { write: true, route: ["POST", "/api/pro/visit-preparation"], run(ctx, args) {
    if (!receives(ctx)) refuse("42501", "Forbidden");
    only(args, ["bufferMinutes", "noticeMinutes", "questions", "revision"], "Invalid operation");
    const { bufferMinutes: gap, noticeMinutes: notice, questions } = args;
    if (!isRevision(args.revision) || !isRevision(gap) || !isRevision(notice) || !Array.isArray(questions) || questions.length > 3) return refuse("22023", "Invalid operation");
    if (args.revision !== visitSettings(ctx).revision) refuse("40001", "Settings changed");
    if (gap > 180 || gap % 15 || notice < 15 || notice > 10_080 || notice % 15) refuse("22023", "Invalid scheduling preference");
    for (const q of questions) if (!isObject(q) || Object.keys(q).sort().join() !== "id,label,required,service" || typeof q.required !== "boolean" || !isPlain(q.label, 16_000) || !btrim(q.label) || size(btrim(q.label)) > 160 || !isPlain(q.service, 160) || !isId(q.id)) refuse("22023", "Invalid question");
    if (new Set((questions as Question[]).map((q) => q.id)).size !== questions.length) refuse("22023", "Duplicate question");
    ctx.store.run("insert into visit_settings(one, revision, buffer_minutes, notice_minutes, questions) values(1, 1, ?, ?, ?) on conflict(one) do update set revision = revision + 1, buffer_minutes = excluded.buffer_minutes, notice_minutes = excluded.notice_minutes, questions = excluded.questions", gap, notice, JSON.stringify(questions));
    return visitOut(ctx);
  } },
  "visits.read": { write: false, route: VISIT, run(ctx, args) { only(args, ["requestId"], "Invalid request"); return preparation(ctx, mine(ctx, args.requestId, "provider"), "provider"); } },

  "appointments.list": { write: false, route: REQUESTS, run: (ctx, args) => list(ctx, args, "provider") },
  "appointments.read": { write: false, route: REQUESTS, run: (ctx, args) => detail(ctx, args, "provider") },
  /** What it takes to quote a request (/api/pro/appointment-quote-context): its client, which `quote_prepare` writes down if it was never one. */
  "appointments.quote_context": { write: false, route: ["GET", "/api/pro/appointment-quote-context"], run: (ctx, args) => quoteContext(ctx, args, false) },
  "appointments.quote_prepare": { write: true, route: ["POST", "/api/pro/appointment-quote-context"], run: (ctx, args) => quoteContext(ctx, args, true) },
  /** Everything with a day, asked from the site or written by the business: what waits, first. */
  "appointments.inbox": { write: false, route: ["GET", "/api/pro/appointment-list"], run(ctx, args) {
    within(args, ["status", "after"]);
    const { status = "pending", after = null } = args, { store, now } = ctx, today = dayInCostaRica(now);
    if (!["pending", "confirmed", "completed", "cancelled", "all"].includes(status as string)) refuse("22023", "Invalid page");
    const a = isObject(after) ? { at: instant(after.at), source: after.source, id: after.id } : null;
    if (after !== null && (!a || a.at === null || (a.source !== "request" && a.source !== "manual") || !isPlain(a.id, 160))) refuse("22023", "Invalid cursor");
    type Entry = { id: string; source: string; client: string; service: string; start: number | null; at: number; status: string; detail_status: string };
    const entries: Entry[] = store.all<Request & { j_start: number | null; j_stage: string | null; j_cancelled: number | null }>("select r.*, j.starts_at j_start, j.stage j_stage, j.cancelled j_cancelled from requests r left join jobs j on j.id = r.job_id where r.origin = 'booking'").map((r) => {
      const start = r.j_start ?? r.proposed_start ?? r.requested_start;
      return { id: r.id, source: "request", client: r.client_name, service: r.service, start, at: start ?? r.created_at, status: r.j_cancelled || r.status === "cancelled" || r.status === "declined" ? "cancelled" : r.j_stage === "completed" || r.status === "completed" ? "completed" : openRequest(r) ? "pending" : "confirmed", detail_status: r.status };
    });
    for (const j of store.all<Job>("select * from jobs where not exists(select 1 from requests where job_id = jobs.id and origin = 'booking')")) {
      // The plan, the contract and the estimate of a job also say in which part it is; they come with the jobs (pro_work_header_facts).
      const from = j.starts_at === null ? null : dayInCostaRica(j.starts_at), to = j.ends_at === null ? from : dayInCostaRica(j.ends_at);
      const phase = j.cancelled ? "cancelled" : j.stage === "completed" ? "completed" : from !== null && today >= from && today <= to! ? "in_progress" : from !== null && from > today ? "scheduled" : j.stage;
      entries.push({ id: j.id, source: "manual", client: j.client_name, service: j.service, start: j.starts_at, at: j.starts_at ?? 0, status: phase === "cancelled" || phase === "completed" ? phase : phase === "scheduled" || phase === "in_progress" ? "confirmed" : "pending", detail_status: phase });
    }
    const compare = (x: { at: number; source: string; id: string }, y: { at: number; source: string; id: string }) => x.at - y.at || (x.source < y.source ? -1 : x.source > y.source ? 1 : x.id < y.id ? -1 : x.id > y.id ? 1 : 0);
    const rows = entries.filter((e) => (status === "all" || e.status === status) && (!a || compare(e, a as { at: number; source: string; id: string }) > 0)).sort(compare), last = rows[24];
    return { items: rows.slice(0, 25).map(({ at: _at, ...e }) => ({ ...e, start: e.start === null ? null : iso(e.start) })), nextCursor: rows.length > 25 ? { at: iso(last.at), source: last.source, id: last.id } : null };
  } },
  "appointments.propose": { write: true, route: REQUEST, run(ctx, args) {
    if (!receives(ctx)) refuse("42501", "Provider unavailable");
    only(args, ["durationMinutes", "id", "note", "revision", "start"], "Invalid action fields");
    const r = seenRequest(ctx, args, "provider", ["requested", "proposed"]), note = noteOf(args.note);
    if (typeof args.start !== "string" || !isRevision(args.durationMinutes) || args.durationMinutes > 999) return refuse("22023", "Invalid proposal");
    const at = instant(args.start), duration = args.durationMinutes;
    if (at === null || !agenda(ctx, at, at).free(at, duration)) return refuse("40001", "Slot unavailable");
    return change(ctx, r, "provider", "propose", note, { status: "proposed", proposed_start: at, proposed_duration: duration });
  } },
  "appointments.confirm": { write: true, route: REQUEST, run(ctx, args) {
    if (!receives(ctx)) refuse("42501", "Provider unavailable");
    only(args, ["id", "revision"], "Invalid action fields");
    const r = seenRequest(ctx, args, "provider", ["requested"]);
    return settle(ctx, r, "provider", "confirm", r.requested_start, r.duration);
  } },
  "appointments.decline": { write: true, route: REQUEST, run(ctx, args) {
    only(args, ["id", "note", "revision"], "Invalid action fields");
    return change(ctx, seenRequest(ctx, args, "provider", ["requested", "proposed"]), "provider", "decline", noteOf(args.note), { status: "declined" });
  } },
  "appointments.cancel": { write: true, route: REQUEST, run: (ctx, args) => cancel(ctx, args, "provider") },
  "appointments.moves": { write: false, route: MOVES, run: (ctx, args) => moves(ctx, args, "provider") },
  "appointments.move_slots": { write: false, route: MOVES, run: (ctx, args) => moveSlots(ctx, args, "provider") },
  "appointments.propose_move": { write: true, route: MOVE, run(ctx, args) {
    only(args, ["durationMinutes", "id", "note", "requestId", "requestRevision", "start"], "Invalid fields");
    const { store, now } = ctx, id = uuid(args.id), r = mine(ctx, args.requestId, "provider"), j = booked(ctx, r) ?? refuse("42501", "Unavailable appointment");
    if (!receives(ctx)) refuse("42501", "Provider unavailable");
    const { durationMinutes: duration } = args;
    if (!small(args.requestRevision) || typeof args.start !== "string" || !isRevision(duration) || duration > 999 || !isPlain(args.note, 500)) return refuse("22023", "Invalid proposal");
    if (r.revision !== args.requestRevision || !standing(ctx, r, j)) refuse("40001", "Appointment changed or started");
    const at = instant(args.start);
    if (at === null || !agenda(ctx, at, at, j.id).free(at, duration) || (at === j.starts_at && at + duration * MINUTE === j.ends_at)) return refuse("40001", "Unavailable or unchanged slot");
    if (store.one<{ n: number }>("select count(*) n from reschedules where request_id = ?", r.id)!.n >= 100) refuse("54000", "History limit");
    store.insert("reschedules", { id, request_id: r.id, from_start: j.starts_at, from_end: j.ends_at, starts_at: at, duration, note: btrim(args.note), request_revision: r.revision, created_at: now, updated_at: now });
    tellOther(ctx, r, "provider", "reschedule_proposed");
    return moved(rescheduleOf(ctx, id)!, r);
  } },
  "appointments.withdraw_move": { write: true, route: MOVE, run: (ctx, args) => answerMove(ctx, args, "provider", "withdraw") },

  // ---- Whoever asks
  "bookings.create": { write: true, route: "client", run(ctx, args) {
    const { store, now, session: { person, owner } } = ctx, { service, durationMinutes, locationKind, locationText, note, preference, start, preferredDay } = args;
    if (settings(ctx)?.enabled !== 1) refuse("42501", "New requests are paused");
    if (!receives(ctx)) refuse("42501", "Provider unavailable");
    only(args, ["durationMinutes", "id", "locationKind", "locationText", "note", "preference", "preferredDay", "service", "start"], "Invalid request fields");
    const id = uuid(args.id);
    if (person.id === ctx.owner) refuse("42501", "Cannot request own service");
    if (requestOf(ctx, id)) refuse("22023", "Request ID already exists");
    if (!isPlain(service, 16_000) || !btrim(service) || size(btrim(service)) > 160 || !isPlain(locationText, 500) || !isPlain(note, 500) || !isPlain(preference, 200) || !["agree", "provider", "customer", "online"].includes(locationKind as string) || (start !== null && typeof start !== "string") || !isDuration(durationMinutes)) return refuse("22023", "Invalid request values");
    if (locationKind === "customer" && !btrim(locationText)) refuse("22023", "Location required");
    const preferred = day(preferredDay); if (preferred !== null && !askable(ctx, preferred)) refuse("22023", "Invalid preferred date");
    const at = start === null ? null : instant(start), calendar = at === null ? null : agenda(ctx, at, at);
    if (start !== null && !calendar?.free(at, durationMinutes)) refuse("40001", "Slot unavailable");
    // A hundred a day in all the businesses together is counted outside; here, the ones of this one.
    if (store.one<{ n: number }>(`select count(*) n from requests where client = ? and status in (${OPEN})`, person.id)!.n >= 20 || store.one<{ n: number }>("select count(*) n from requests where client = ? and created_at >= ?", person.id, dayStart(dayInCostaRica(now)))!.n >= 100) refuse("54000", "Request limit reached");
    const pro = owner!.professional!, cut = (v: string, other: string) => [...(btrim(v) || other)].slice(0, 160).join("");
    store.insert("requests", { id, client: person.id, client_name: cut(person.name, "Cliente"), professional_id: pro.id, professional_name: cut(owner!.businessName, "Profesional"), professional_slug: pro.slug, service: btrim(service), duration: durationMinutes, location_kind: locationKind as string, location_text: btrim(locationText), note: btrim(note), preference: btrim(preference), requested_start: at, preferred_day: preferred, created_at: now, updated_at: now });
    const questions = askBefore(ctx, id, service);
    let r = requestOf(ctx, id)!; const hours = at === null ? null : hoursOf(ctx);
    // With a week of its own, an hour that is offered is agreed at once, if nothing has to be answered first.
    if (at !== null && hours) {
      if (durationMinutes !== hours.durationMinutes || !calendar!.offered(at)) refuse("40001", "Duration changed");
      if (!questions.some((q) => q.required)) { store.run("update requests set status = 'confirmed', job_id = ? where id = ?", agree(ctx, r, at, durationMinutes), id); r = requestOf(ctx, id)!; }
    }
    logEvent(ctx, r, "client", "create", r.note, at, at === null ? null : at + durationMinutes * MINUTE);
    return result(r);
  } },
  "bookings.accept": { write: true, route: "client", run(ctx, args) {
    const r = mine(ctx, args.id, "client");
    if (!receives(ctx)) refuse("42501", "Provider unavailable");
    only(args, ["id", "revision"], "Invalid action fields");
    seenRequest(ctx, args, "client", ["proposed"]);
    return settle(ctx, r, "client", "accept", r.proposed_start, r.proposed_duration!);
  } },
  "bookings.cancel": { write: true, route: "client", run(ctx, args) { mine(ctx, args.id, "client"); return cancel(ctx, args, "client"); } },
  "bookings.list": { write: false, route: "client", run: (ctx, args) => list(ctx, args, "client") },
  /** Some of theirs, by their number: the list of a person crosses businesses, and which ones go in a page is known outside (where-today.ts). */
  "bookings.some": { write: false, route: "client", run(ctx, args) { only(args, ["ids"], "Invalid request"); return { items: ids(args.ids).flatMap((id) => { const r = requestOf(ctx, id); return r?.client === ctx.session.person.id ? [recordOf(ctx, r, "client")] : []; }) }; } },
  "bookings.read": { write: false, route: "client", run: (ctx, args) => detail(ctx, args, "client") },
  "bookings.preparation": { write: false, route: "client", run(ctx, args) { only(args, ["requestId"], "Invalid request"); return preparation(ctx, mine(ctx, args.requestId, "client"), "client"); } },
  "bookings.answer": { write: true, route: "client", run(ctx, args) {
    const r = mine(ctx, args.requestId, "client"), { store, now } = ctx, { answers } = args;
    if (!isRevision(args.revision)) refuse("22023", "Invalid operation");
    if (!openRequest(r)) refuse("42501", "Preparation is read only");
    only(args, ["answers", "requestId", "revision"], "Invalid answers");
    if (!Array.isArray(answers) || answers.length > 3) return refuse("22023", "Invalid answers");
    const p = preparationOf(ctx, r.id)!, known = new Set((JSON.parse(p.questions) as Question[]).map((q) => q.id));
    if (p.revision !== args.revision) refuse("40001", "Preparation changed");
    for (const a of answers) if (!isObject(a) || Object.keys(a).sort().join() !== "id,value" || !isPlain(a.value, 500) || !known.has(a.id as string)) refuse("22023", "Invalid answer");
    if (new Set((answers as Answer[]).map((a) => a.id)).size !== answers.length) refuse("22023", "Duplicate answer");
    store.run("update preparations set revision = revision + 1, answers = ?, updated_at = ? where request_id = ?", JSON.stringify(answers), now, r.id);
    store.insert("preparation_events", { request_id: r.id, revision: p.revision + 1, answers: JSON.stringify(answers), at: now });
    store.run("update requests set revision = revision + 1, updated_at = ? where id = ?", now, r.id);
    return preparation(ctx, requestOf(ctx, r.id)!, "client");
  } },
  "bookings.moves": { write: false, route: "client", run: (ctx, args) => moves(ctx, args, "client") },
  "bookings.move_slots": { write: false, route: "client", run: (ctx, args) => moveSlots(ctx, args, "client") },
  "bookings.accept_move": { write: true, route: "client", run(ctx, args) { mine(ctx, args.requestId, "client"); return answerMove(ctx, args, "client", "accept"); } },
  "bookings.decline_move": { write: true, route: "client", run(ctx, args) { mine(ctx, args.requestId, "client"); return answerMove(ctx, args, "client", "decline"); } },
});
