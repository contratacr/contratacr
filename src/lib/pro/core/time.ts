import { commands, event, nameOf, type Args, type Context } from "./command";
import { active, addTime, costsMoved, internal, liveLine, minutesOf, noteOf, over, pastDay, reasonOf, voidTime, type Line } from "./costs";
import { billedIn } from "./billed";
import { refuse } from "./errors";
import { btrim, cents, day, isObject, isPlain, isRevision, only, size, uuid } from "./input";
import { jobOf, type Job } from "./jobs";
import { within } from "./opportunity";
import { dayInCostaRica, iso } from "./store";
import { jobFor } from "./work";

// The hours of the people of a business (pro_time_*, pro_work_timer_*): what they do, by hand or with a clock, one open for each person. Each entry is one line of the
// costs of its job (costs.ts), so the hours and the costs always say the same. Whoever may not see what an hour costs never receives it.

const MOST_ACTIVITIES = 100, MOST_CENTS = 10_000_000_000, SHOWN = 200, REPORTED = 1000, DAY = 86_400_000, MINUTE = 60_000;
type Activity = { id: string; name: string; rate_cents: number; cost_cents: number | null; billable: number; archived: number; revision: number };
type Entry = { id: string; job_id: string; activity_id: string | null; minutes: number; day: string; billable: number; rate_cents: number | null; cost_cents: number | null; note: string; line_id: string; person: string; person_name: string; crew_id: string | null; revision: number; created_at: number };
type Timer = { id: string; person: string; person_name: string; job_id: string; activity_id: string | null; billable: number; note: string; status: "running" | "stopped" | "saved" | "discarded"; started_at: number; stopped_at: number | null; entry_id: string | null; revision: number };

function without(v: unknown): unknown {
  if (Array.isArray(v)) return v.map(without);
  return isObject(v) ? Object.fromEntries(Object.entries(v).map(([k, x]) => [k, k === "costCents" ? null : without(x)])) : v;
}
const shown = <T extends object>(ctx: Context, v: T): T => (internal(ctx) ? v : (without(v) as T));
const shownTotals = <T extends { totals: object }>(ctx: Context, v: T) => { if (internal(ctx)) return v; const all = without(v) as T; return { ...all, totals: { ...all.totals, uncostedMinutes: 0 }, costsHidden: true }; };

const activityOf = (ctx: Context, id: string | null) => (id === null ? undefined : ctx.store.one<Activity>("select * from activities where id = ?", id));
const activityOut = (a: Activity) => ({ id: a.id, name: a.name, rateCents: a.rate_cents, costCents: a.cost_cents, billable: a.billable === 1, archived: a.archived === 1, revision: a.revision });
/** One that can still be chosen, or none. */
function chosen(ctx: Context, v: unknown): Activity | null {
  if (v === null) return null;
  const a = activityOf(ctx, uuid(v)); return a && !a.archived ? a : refuse("40001", "Activity unavailable");
}
function activityChange(ctx: Context, args: Args, archived: 0 | 1) {
  only(args, ["activityId", "revision"], "Invalid activity"); if (!isRevision(args.revision)) refuse("22023", "Invalid activity");
  const a = activityOf(ctx, uuid(args.activityId));
  if (!a || a.revision !== args.revision) return refuse("40001", "Activity changed");
  if (a.archived === archived) refuse("22023", "Invalid archive transition");
  ctx.store.run("update activities set archived = ?, revision = revision + 1 where id = ?", archived, a.id);
  return activitySaved(ctx, archived ? "activity_archive" : "activity_restore", a, a.id);
}
function activitySaved(ctx: Context, action: string, before: Activity | undefined, id: string) {
  const activity = activityOut(activityOf(ctx, id)!);
  event(ctx, action, "activity", id, before ? activityOut(before) : null, activity, ctx.id);
  return shown(ctx, { activity });
}

function entryOut(ctx: Context, e: Entry, live: Line | undefined = liveLine(ctx, e.line_id)) {
  const minutes = live?.minutes ?? e.minutes;
  return {
    id: e.id, workId: e.job_id, workTitle: jobOf(ctx, e.job_id)!.service, activityId: e.activity_id, activityName: activityOf(ctx, e.activity_id)?.name ?? null, source: "manual", status: "stopped", startedAt: null, stoppedAt: null, minutes, recordedOn: e.day, billable: e.billable === 1,
    rateCents: e.rate_cents, costCents: e.cost_cents, note: e.note, costEntryId: e.line_id, billableCents: e.billable && e.rate_cents !== null ? over(minutes, e.rate_cents) : null, voided: !live, adjusted: !!live && live.id !== e.line_id, revision: e.revision, personGrantId: e.crew_id, personName: e.person_name, invoicedDraftId: billedIn(ctx, "time", e.id),
  };
}
const entryOf = (ctx: Context, id: string) => ctx.store.one<Entry>("select * from time_entries where id = ?", id);
/** Hours that somebody did: the entry, and its line in the costs of the job. */
function record(ctx: Context, v: { id: string; job: Job; activity: Activity | null; billable: boolean; day: string; minutes: number; note: string; name: string; crew?: { id: string; person: string } }): Entry {
  active(ctx, v.job);
  const line = addTime(ctx, v.job, crypto.randomUUID(), v.day, v.minutes, v.activity?.cost_cents ?? null, [v.activity?.name, v.note].filter(Boolean).join(" · ")); costsMoved(ctx);
  ctx.store.insert("time_entries", { id: v.id, job_id: v.job.id, activity_id: v.activity?.id ?? null, minutes: v.minutes, day: v.day, billable: v.billable ? 1 : 0, rate_cents: v.activity?.rate_cents ?? null, cost_cents: v.activity?.cost_cents ?? null, note: v.note, line_id: line, person: v.crew?.person ?? ctx.session.person.id, person_name: v.name, crew_id: v.crew?.id ?? null, created_at: ctx.now });
  return entryOf(ctx, v.id)!;
}
function entrySaved(ctx: Context, action: string, before: object | null, e: Entry) {
  const entry = entryOut(ctx, e); event(ctx, action, "time_entry", e.id, before, entry, ctx.id);
  return shown(ctx, { entry, alreadyStopped: false });
}

const openTimer = (ctx: Context) => ctx.store.one<Timer>("select * from timers where person = ? and status in ('running', 'stopped')", ctx.session.person.id);
const timerOut = (ctx: Context, t: Timer) => ({
  id: t.id, workId: t.job_id, service: jobOf(ctx, t.job_id)!.service, activityId: t.activity_id, activityName: activityOf(ctx, t.activity_id)?.name ?? null, billable: t.billable === 1, note: t.note, status: t.status, startedAt: iso(t.started_at), stoppedAt: t.stopped_at === null ? null : iso(t.stopped_at),
  minutes: Math.max(1, Math.min(1440, Math.ceil(((t.stopped_at ?? ctx.now) - t.started_at) / MINUTE))), personName: t.person_name, revision: t.revision, timeEntryId: t.entry_id,
});
/** The one of whoever asks, and of nobody else, as they saw it. */
function timerFor(ctx: Context, args: Args, keys: string[]): Timer {
  only(args, ["revision", "timerId", ...keys], "Invalid timer"); if (!isRevision(args.revision)) refuse("22023", "Invalid timer");
  const t = ctx.store.one<Timer>("select * from timers where id = ? and person = ?", uuid(args.timerId), ctx.session.person.id) ?? refuse("42501", "Timer unavailable");
  return t.revision === args.revision ? t : refuse("40001", "Timer changed");
}
function timerSaved(ctx: Context, action: string, before: Timer | undefined, id: string, patch: Partial<Timer> = {}) {
  if (Object.keys(patch).length) ctx.store.run(`update timers set ${Object.keys(patch).map((k) => `${k} = ?, `).join("")}revision = revision + 1 where id = ?`, ...Object.values(patch), id);
  const after = ctx.store.one<Timer>("select * from timers where id = ?", id)!, timer = timerOut(ctx, after);
  event(ctx, action, "timer", id, before ? timerOut(ctx, before) : null, timer, ctx.id);
  return { action, timer, entryId: after.entry_id };
}
const flag = (v: unknown): boolean => (typeof v === "boolean" ? v : refuse("22023", "Invalid time"));

/** From one day to another, a year at most. */
function period(from: unknown, to: unknown): [string, string] {
  const a = day(from), b = day(to);
  return a !== null && b !== null && b >= a && (Date.parse(b) - Date.parse(a)) / DAY <= 366 ? [a, b] : refuse("22023", "Invalid time period");
}
type Hour = { id: string; workId: string; workTitle: string; date: string; minutes: number; billable: boolean; billableCents: number | null; costCents: number | null; activity: string | null; activityId: string | null; personKey: string; personName: string; source: string; note: string; line: Line; at: number };
/** Whether a line, corrected or not, is of an entry. */
const ofEntry = (ctx: Context, line: Line) => !!ctx.store.one("with recursive walk(id) as (select ?1 union select c.replaces_id from job_costs c join walk on c.id = walk.id where c.replaces_id is not null) select 1 x from walk join time_entries e on e.line_id = walk.id", line.id);
/** The hours that count between two days, of one job or of all: the entries, and the lines that were written straight in the costs, once each. */
function hoursBetween(ctx: Context, from: string, to: string, job?: string): Hour[] {
  const { store } = ctx, where = job === undefined ? "" : " and job_id = ?", more = job === undefined ? [] : [job], names = new Map<string, string>(), title = (id: string) => { if (!names.has(id)) names.set(id, jobOf(ctx, id)!.service); return names.get(id)!; };
  const own = store.all<Entry>(`select * from time_entries where day between ? and ?${where}`, from, to, ...more).flatMap((e): Hour[] => {
    const line = liveLine(ctx, e.line_id); if (!line) return [];
    const minutes = line.minutes!;
    return [{ id: e.id, workId: e.job_id, workTitle: title(e.job_id), date: e.day, minutes, billable: e.billable === 1, billableCents: e.billable && e.rate_cents !== null ? over(minutes, e.rate_cents) : null, costCents: line.hourly_cents === null ? null : line.amount_cents, activity: activityOf(ctx, e.activity_id)?.name ?? null, activityId: e.activity_id, personKey: e.crew_id === null ? `person:${e.person}` : `grant:${e.crew_id}`, personName: e.person_name, source: "manual", note: e.note, line, at: e.created_at }];
  });
  const written = store.all<Line>(`select * from job_costs c where kind = 'time' and day between ? and ?${where} and not exists(select 1 from job_costs r where r.reversal_id = c.id)`, from, to, ...more).filter((l) => !ofEntry(ctx, l))
    .map((l): Hour => ({ id: l.id, workId: l.job_id, workTitle: title(l.job_id), date: l.day, minutes: l.minutes!, billable: false, billableCents: null, costCents: l.hourly_cents === null ? null : l.amount_cents, activity: null, activityId: null, personKey: "owner", personName: "Propietario", source: "ledger", note: l.note, line: l, at: l.created_at }));
  return [...own, ...written];
}
const sum = <T>(all: T[], of: (t: T) => number | null) => all.reduce((t, x) => t + (of(x) ?? 0), 0);
const totalsOf = (rows: Hour[]) => ({ entries: rows.length, minutes: sum(rows, (h) => h.minutes), billableMinutes: sum(rows, (h) => (h.billable ? h.minutes : 0)), billableCents: sum(rows, (h) => h.billableCents), costCents: sum(rows, (h) => h.costCents), uncostedMinutes: sum(rows, (h) => (h.costCents === null ? h.minutes : 0)) });
const byName = (a: string | null, b: string | null) => (a === b ? 0 : a === null ? 1 : b === null ? -1 : a < b ? -1 : 1);
const newest = (a: Hour, b: Hour) => (a.date < b.date ? 1 : a.date > b.date ? -1 : b.at - a.at || byName(a.id, b.id));
/** Minutes and money by what `key` says, the most first. */
function grouped(rows: Hour[], key: (h: Hour) => string | null, name: (h: Hour) => string | null) {
  const all = new Map<string | null, { key: string | null; name: string | null; minutes: number; billableCents: number }>();
  for (const h of rows) { const k = key(h), g = all.get(k) ?? { key: k, name: name(h), minutes: 0, billableCents: 0 }; g.minutes += h.minutes; g.billableCents += h.billableCents ?? 0; all.set(k, g); }
  return [...all.values()].sort((a, b) => b.minutes - a.minutes || byName(a.name, b.name));
}

const READ = ["GET", "/api/pro/time-tracking"] as const, WRITE = ["POST", "/api/pro/time-tracking"] as const, CLOCK = ["GET", "/api/pro/work-timers"] as const, CLOCKED = ["POST", "/api/pro/work-timers"] as const;
export const time = commands({
  "hours.read": { write: false, route: READ, run(ctx, args) {
    only(args, ["from", "to", "workId"], "Invalid time query");
    const [from, to] = period(args.from, args.to), job = jobFor(ctx, args.workId, "P0002"), rows = hoursBetween(ctx, from, to, job.id), mine = rows.filter((h) => h.source !== "ledger"), written = rows.filter((h) => h.source === "ledger").sort(newest);
    const entries = ctx.store.all<Entry>("select * from time_entries where job_id = ? and day between ? and ? order by day desc, created_at desc, id limit ?", job.id, from, to, SHOWN).map((e) => entryOut(ctx, e));
    const ledger = written.slice(0, SHOWN).map((h) => ({ id: h.id, workId: h.workId, workTitle: h.workTitle, activityId: null, activityName: null, source: "ledger", status: "stopped", startedAt: null, stoppedAt: null, minutes: h.minutes, recordedOn: h.date, billable: false, rateCents: null, costCents: h.line.hourly_cents, note: h.note, costEntryId: h.id, billableCents: null, voided: false, adjusted: false, revision: 1 }));
    const by = [...grouped(mine, (h) => h.activityId, (h) => h.activity), ...(written.length ? [{ key: null, name: null, minutes: sum(written, (h) => h.minutes), billableCents: 0 }] : [])];
    return shownTotals(ctx, {
      workId: job.id, serverNow: iso(ctx.now), period: { from, to }, running: null, activities: ctx.store.all<Activity>("select * from activities order by archived, name, id limit ?", MOST_ACTIVITIES).map(activityOut),
      entries: [...entries, ...ledger].sort((a, b) => (a.recordedOn < b.recordedOn ? 1 : a.recordedOn > b.recordedOn ? -1 : 0)).slice(0, SHOWN), totals: { ...totalsOf(rows), byActivity: by.map((g) => ({ activityId: g.key, name: g.name, minutes: g.minutes, billableCents: g.billableCents })) },
    });
  } },
  "hours.add": { write: true, route: WRITE, run(ctx, args) {
    only(args, ["activityId", "billable", "date", "entryId", "minutes", "note", "workId", ...("personGrantId" in args ? ["personGrantId"] : [])], "Invalid time fields");
    const id = uuid(args.entryId), billable = flag(args.billable), note = noteOf(args.note), minutes = minutesOf(args.minutes), on = pastDay(ctx, args.date), job = active(ctx, jobFor(ctx, args.workId));
    // Of somebody of only this job (crew.ts), whom the business writes it for.
    const who = args.personGrantId == null ? undefined : ctx.store.one<{ id: string; person: string; name: string }>("select id, person, name from crew where id = ? and job_id = ? and active = 1", uuid(args.personGrantId), job.id) ?? refuse("40001", "Team member unavailable");
    if (entryOf(ctx, id)) refuse("22023", "Entry identity already exists");
    return entrySaved(ctx, "manual", null, record(ctx, { id, job, activity: chosen(ctx, args.activityId), billable, day: on, minutes, note, name: who ? btrim(who.name) || "Miembro" : nameOf(ctx) || "Propietario", crew: who }));
  } },
  "hours.void": { write: true, route: WRITE, run(ctx, args) {
    only(args, ["entryId", "reason", "revision"], "Invalid void");
    const reason = reasonOf(args.reason), e = entryOf(ctx, uuid(args.entryId)) ?? refuse("42501", "Entry unavailable"); if (!isRevision(args.revision) || args.revision < 1) refuse("22023", "Invalid void");
    const line = e.revision === args.revision ? liveLine(ctx, e.line_id) : undefined, before = entryOut(ctx, e); if (!line) return refuse("40001", "Entry changed");
    voidTime(ctx, line, reason); costsMoved(ctx); ctx.store.run("update time_entries set revision = revision + 1 where id = ?", e.id);
    return entrySaved(ctx, "void", before, entryOf(ctx, e.id)!);
  } },
  "activities.save": { write: true, route: WRITE, roles: ["admin", "manager"], run(ctx, args) {
    only(args, ["activityId", "billable", "costCents", "name", "rateCents", "revision"], "Invalid activity fields");
    const id = uuid(args.activityId), name = isPlain(args.name, 16_000) ? btrim(args.name) : "", rate = cents(args.rateCents, MOST_CENTS), cost = args.costCents === null ? null : cents(args.costCents, MOST_CENTS), billable = flag(args.billable) ? 1 : 0, before = activityOf(ctx, id), { store } = ctx;
    if (!name || size(name) > 80 || !isRevision(args.revision)) refuse("22023", "Invalid activity values");
    if ((before?.revision ?? 0) !== args.revision) refuse("40001", "Activity changed");
    if (before?.archived) refuse("22023", "Restore the activity first");
    if (before) store.run("update activities set name = ?, rate_cents = ?, cost_cents = ?, billable = ?, revision = revision + 1 where id = ?", name, rate, cost, billable, id);
    else {
      if (store.one<{ n: number }>("select count(*) n from activities")!.n >= MOST_ACTIVITIES) refuse("54000", "Activity limit reached");
      store.insert("activities", { id, name, rate_cents: rate, cost_cents: cost, billable });
    }
    return activitySaved(ctx, "activity_save", before, id);
  } },
  "activities.archive": { write: true, route: WRITE, run: (ctx, args) => activityChange(ctx, args, 1) },
  "activities.restore": { write: true, route: WRITE, run: (ctx, args) => activityChange(ctx, args, 0) },

  "timers.read": { write: false, route: CLOCK, run(ctx, args) {
    only(args, [], "Invalid timer"); const t = openTimer(ctx);
    return { timer: t ? timerOut(ctx, t) : null, serverNow: iso(ctx.now), activities: ctx.store.all<Activity>("select * from activities where archived = 0 order by name, id").map((a) => ({ id: a.id, name: a.name, billable: a.billable === 1 })) };
  } },
  "timers.start": { write: true, route: CLOCKED, run(ctx, args) {
    only(args, ["activityId", "billable", "note", "workId"], "Invalid timer");
    const billable = flag(args.billable), note = noteOf(args.note), activity = chosen(ctx, args.activityId), job = jobFor(ctx, args.workId), { store, session } = ctx, person = session.person.id;
    if (job.cancelled) refuse("42501", "Job unavailable");
    if (openTimer(ctx)) refuse("40001", "A timer is already open");
    const member = store.one<{ name: string }>("select name from members where person = ? and active = 1", person)?.name;
    store.insert("timers", { id: ctx.id, person, person_name: (member && btrim(member)) || nameOf(ctx) || "Propietario", job_id: job.id, activity_id: activity?.id ?? null, billable: billable ? 1 : 0, note, status: "running", started_at: ctx.now });
    return timerSaved(ctx, "start", undefined, ctx.id);
  } },
  "timers.stop": { write: true, route: CLOCKED, run(ctx, args) {
    const t = timerFor(ctx, args, []); if (t.status !== "running") refuse("40001", "Timer not running");
    return timerSaved(ctx, "stop", t, t.id, { status: "stopped", stopped_at: ctx.now });
  } },
  "timers.discard": { write: true, route: CLOCKED, run(ctx, args) {
    const t = timerFor(ctx, args, []); if (t.status !== "running" && t.status !== "stopped") refuse("40001", "Timer closed");
    return timerSaved(ctx, "discard", t, t.id, { status: "discarded", stopped_at: t.stopped_at ?? ctx.now });
  } },
  /** Its hours, as whoever did them says they were: an entry like the others. */
  "timers.save": { write: true, route: CLOCKED, run(ctx, args) {
    const billable = flag(args.billable), note = noteOf(args.note), activity = chosen(ctx, args.activityId), t = timerFor(ctx, args, ["activityId", "billable", "date", "minutes", "note"]);
    if (t.status !== "stopped") refuse("40001", "Stop the timer before saving");
    const minutes = minutesOf(args.minutes), on = pastDay(ctx, args.date); if (on < dayInCostaRica(ctx.now - 366 * DAY)) refuse("22023", "Invalid time values");
    const id = crypto.randomUUID(); entrySaved(ctx, "manual", null, record(ctx, { id, job: jobOf(ctx, t.job_id)!, activity, billable, day: on, minutes, note, name: t.person_name }));
    return timerSaved(ctx, "save", t, t.id, { status: "saved", entry_id: id, activity_id: activity?.id ?? null, billable: billable ? 1 : 0, note });
  } },

  /** The hours of every job between two days, by person and by job. */
  "hours.report": { write: false, route: ["GET", "/api/pro/time-report"], run(ctx, args) {
    within(args, ["from", "to", "workId", "person", "billable"]);
    const [from, to] = period(args.from, args.to), { workId = null, person = null, billable = "all" } = args;
    if ((workId !== null && !isPlain(workId, 160)) || (person !== null && !isPlain(person, 200)) || !["all", "billable", "nonbillable"].includes(billable as string)) refuse("22023", "Invalid report filter");
    const all = hoursBetween(ctx, from, to), rows = all.filter((h) => (workId === null || h.workId === workId) && (person === null || h.personKey === person) && (billable === "all" || h.billable === (billable === "billable"))).sort(newest);
    return shownTotals(ctx, {
      period: { from, to }, filters: { workId, person, billable }, truncated: rows.length > REPORTED, totals: totalsOf(rows),
      rows: rows.slice(0, REPORTED).map((h) => ({ id: h.id, workId: h.workId, workTitle: h.workTitle, date: h.date, minutes: h.minutes, billable: h.billable, billableCents: h.billableCents, costCents: h.costCents, activity: h.activity, personKey: h.personKey, personName: h.personName, source: h.source, note: h.note })),
      byPerson: grouped(rows, (h) => h.personKey, (h) => h.personName), byWork: grouped(rows, (h) => h.workId, (h) => h.workTitle).map((g) => ({ workId: g.key, title: g.name, minutes: g.minutes, billableCents: g.billableCents })),
      people: grouped(all, (h) => h.personKey, (h) => h.personName).map((g) => ({ key: g.key, name: g.name })).sort((a, b) => byName(a.name, b.name)), jobs: ctx.store.all<{ workId: string; title: string }>("select id workId, service title from jobs order by service, id limit 500"),
    });
  } },
});
