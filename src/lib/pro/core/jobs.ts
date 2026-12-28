import { advance, plain, seen, workspaceRevision, type Client } from "./clients";
import { commands, type Args, type Context } from "./command";
import { refuse } from "./errors";
import { clock, dayStart, DAY, instant, MINUTE, visitSettings } from "./hours";
import { btrim, day, isObject, isPlain, isRevision, only } from "./input";
import { hasEntries } from "./ledger";
import { dayInCostaRica, iso } from "./store";
import { jobChanged } from "./requests";

// The jobs with their hours, as the agenda sees them: pro_patch_core (`work` and `availability`), pro_agenda_* and pro_visit_work_buffer.

export type Job = { id: string; position: number; client_id: string; client_name: string; service: string; stage: string; starts: string; ends: string; cancelled: number; booking_person: string | null; starts_at: number | null; ends_at: number | null };
export const COLUMNS = "id, position, client_id, client_name, service, stage, starts, ends, cancelled, booking_person, starts_at, ends_at";
export const MOST_JOBS = 10_000;
export const jobOf = (ctx: Context, id: string) => ctx.store.one<Job>(`select ${COLUMNS} from jobs where id = ?`, id);
export const jobOut = (j: Job) => ({ id: j.id, client: j.client_name, service: j.service, stage: j.stage, start: j.starts, end: j.ends, clientId: j.client_id, cancelled: j.cancelled === 1, ...(j.booking_person === null ? {} : { bookingClientId: j.booking_person }) });
export type JobInput = Omit<Job, "position" | "starts_at" | "ends_at">;

/** Between two visits goes the time that the business asked for, and nobody from outside enters with less notice than it wants. Only when the hour is new: an old one is not judged again. */
function spaced(ctx: Context, j: JobInput, before: Job | undefined) {
  const from = instant(j.starts), to = instant(j.ends), { store, now } = ctx;
  if (before && before.starts === j.starts && before.ends === j.ends && before.cancelled === j.cancelled) return;
  if (j.cancelled || from === null || to === null || from <= now) return;
  const { buffer_minutes, notice_minutes } = visitSettings(ctx), gap = buffer_minutes * MINUTE;
  if (gap > 0 && store.one("select 1 x from jobs where id <> ? and cancelled = 0 and starts_at < ? and ends_at > ?", j.id, to + gap, from - gap)) refuse("23514", "Leave the configured time between visits");
  if (j.booking_person !== null && notice_minutes > 15 && from <= now + notice_minutes * MINUTE) refuse("23514", "Respect the configured advance notice");
}
export function putJob(ctx: Context, j: JobInput, before = jobOf(ctx, j.id)): Job {
  if (before && before.client_id !== j.client_id && hasEntries(ctx, j.id)) refuse("22023", "A job with money keeps its client");
  spaced(ctx, j, before);
  const row = { client_id: j.client_id, client_name: j.client_name, service: j.service, stage: j.stage, starts: j.starts, ends: j.ends, cancelled: j.cancelled, booking_person: j.booking_person, starts_at: instant(j.starts), ends_at: instant(j.ends), updated_at: ctx.now };
  if (before) ctx.store.run(`update jobs set ${Object.keys(row).map((k) => `${k} = ?`).join(", ")}, revision = revision + 1 where id = ?`, ...Object.values(row), j.id);
  else {
    const { n, last } = ctx.store.one<{ n: number; last: number }>("select count(*) n, coalesce(max(position), 0) last from jobs")!;
    if (n >= MOST_JOBS) refuse("22023", "Record limit");
    ctx.store.insert("jobs", { id: j.id, position: last + 1, created_at: ctx.now, ...row });
  }
  return jobOf(ctx, j.id)!;
}

const STAGES = ["new", "quoting", "scheduled", "completed"], NEEDED = ["cancelled", "client", "clientId", "end", "id", "service", "stage", "start"];
function input(v: unknown): JobInput {
  if (!isObject(v) || !NEEDED.every((k) => k in v) || Object.keys(v).some((k) => !NEEDED.includes(k) && k !== "bookingClientId" && k !== "quoteId" && k !== "externalQuoteId")) return refuse("22023", "Invalid work");
  for (const k of ["id", "client", "clientId", "service"]) if (!isPlain(v[k], 160) || !btrim(v[k] as string)) refuse("22023", "Invalid work");
  if (!STAGES.includes(v.stage as string) || typeof v.cancelled !== "boolean" || !isPlain(v.start, 40) || !isPlain(v.end, 40) || (v.bookingClientId !== undefined && !isPlain(v.bookingClientId, 160))) refuse("22023", "Invalid work");
  // These are the quotes of the public tool, which are not in the object: refused, as the database refuses one it does not know. Those of here are in quote-jobs.ts.
  if (v.quoteId || v.externalQuoteId) refuse("22023", "Invalid quote");
  return { id: v.id as string, client_id: v.clientId as string, client_name: v.client as string, service: v.service as string, stage: v.stage as string, starts: v.start as string, ends: v.end as string, cancelled: v.cancelled ? 1 : 0, booking_person: (v.bookingClientId as string | undefined) ?? null };
}
const revisionOf = (args: Args) => { if (!isRevision(args.revision)) refuse("22023", "Invalid revision"); };
const READ = ["GET", "/api/pro/agenda"] as const, WRITE = ["PATCH", "/api/pro/agenda"] as const;
type Opening = { starts: string; ends: string; starts_at: number; ends_at: number };

export const jobs = commands({
  "agenda.item": { write: false, route: READ, run(ctx, args) {
    only(args, ["id"], "Invalid work");
    const j = isPlain(args.id, 160) ? jobOf(ctx, args.id) : undefined;
    return j ? { revision: workspaceRevision(ctx), work: jobOut(j) } : refuse("P0002", "Work unavailable");
  } },
  /** One day, with the days of its month that have something; or what comes, by name. */
  "agenda.page": { write: false, route: READ, run(ctx, args) {
    const { day: asked, month, mode = "day", q = "", after = null } = args, { store, now } = ctx;
    if (Object.keys(args).some((k) => !["day", "month", "mode", "q", "after"].includes(k)) || day(asked) === null || typeof month !== "string" || day(`${month}-01`) === null || (mode !== "day" && mode !== "upcoming") || !isPlain(q, 160)) return refuse("22023", "Invalid page");
    const from = dayStart(asked as string), to = from + DAY, a = isObject(after) ? { at: instant(after.start), id: after.id } : null;
    if (after !== null && (!a || a.at === null || !isPlain(a.id, 160))) refuse("22023", "Invalid cursor");
    const rows = store.all<Job>(mode === "day" ? `select ${COLUMNS} from jobs where starts_at < ? and ends_at > ? order by starts_at, id` : `select ${COLUMNS} from jobs where cancelled = 0 and stage <> 'completed' and ends_at > ? order by starts_at, id`, ...(mode === "day" ? [to, from] : [now]))
      .filter((j) => (mode === "day" || plain(`${j.client_name} ${j.service}`).includes(plain(q))) && (!a || j.starts_at! > a.at! || (j.starts_at === a.at && j.id > (a.id as string))));
    const first = dayStart(`${month}-01`), next = new Date(first); next.setUTCMonth(next.getUTCMonth() + 1);
    const openings = mode === "day" ? store.all<Opening>("select * from openings where starts_at < ? and ends_at > ? order by starts", Math.max(to, next.getTime()), Math.min(from, first)) : [];
    const busy = mode === "day" ? [...store.all<{ s: number; e: number }>("select starts_at s, ends_at e from jobs where cancelled = 0 and starts_at < ? and ends_at > ?", next.getTime(), first), ...openings.map((o) => ({ s: o.starts_at, e: o.ends_at }))] : [], marks: string[] = [];
    for (let at = first; mode === "day" && at < next.getTime(); at += DAY) if (busy.some((b) => b.s < at + DAY && b.e > at)) marks.push(dayInCostaRica(at));
    return {
      revision: workspaceRevision(ctx), work: rows.slice(0, 20).map(jobOut), availability: openings.filter((o) => o.starts_at < to && o.ends_at > from).map((o) => ({ start: o.starts, end: o.ends })), marks,
      nextCursor: rows.length > 20 ? { start: iso(rows[19].starts_at!), id: rows[19].id } : null,
    };
  } },
  "agenda.save": { write: true, route: WRITE, run(ctx, args) {
    only(args, ["revision", "work"], "Invalid work"); revisionOf(args);
    const j = input(args.work); seen(ctx, args.revision);
    const before = jobOf(ctx, j.id), from = instant(j.starts), to = instant(j.ends);
    if ((before?.booking_person ?? null) !== j.booking_person && before) refuse("22023", "Booking identity is immutable");
    if (!before && j.booking_person !== null) refuse("22023", "Booking identity is immutable");
    const client = ctx.store.one<Pick<Client, "archived">>("select archived from clients where id = ?", j.client_id);
    if (!client || (client.archived && before?.client_id !== j.client_id)) refuse("22023", "Inactive client");
    if (!j.cancelled) {
      if ((j.stage === "scheduled" || j.starts || j.ends) && (from === null || to === null || to <= from)) refuse("22023", "Invalid appointment time");
      if (j.stage === "scheduled" && ctx.store.one("select 1 x from jobs where id <> ? and cancelled = 0 and stage = 'scheduled' and starts_at < ? and ends_at > ?", j.id, to, from)) refuse("22023", "Overlapping appointment");
    }
    if (before) jobChanged(ctx, before, j);
    putJob(ctx, j, before);
    return { revision: advance(ctx) };
  } },
  "agenda.open": { write: true, route: WRITE, run(ctx, args) {
    only(args, ["end", "revision", "start"], "Invalid opening"); revisionOf(args);
    const from = instant(args.start), to = instant(args.end);
    if (from === null || to === null || to <= from || to - from > 8 * 3_600_000 || from < ctx.now + 15 * MINUTE) return refuse("22023", "Invalid opening");
    seen(ctx, args.revision);
    const starts = clock(from)!, { store } = ctx;
    if (store.one("select 1 x from openings where starts <> ? and starts_at < ? and ends_at > ?", starts, to, from)) refuse("22023", "Overlapping availability");
    if (!store.one("select 1 x from openings where starts = ?", starts) && store.one<{ n: number }>("select count(*) n from openings")!.n >= 1000) refuse("22023", "Record limit");
    store.run("insert into openings(starts, ends, starts_at, ends_at) values(?, ?, ?, ?) on conflict(starts) do update set ends = excluded.ends, ends_at = excluded.ends_at", starts, clock(to), from, to);
    return { revision: advance(ctx) };
  } },
  "agenda.close": { write: true, route: WRITE, run(ctx, args) {
    only(args, ["revision", "start"], "Invalid opening"); revisionOf(args);
    const at = instant(args.start); if (at === null) refuse("22023", "Invalid opening");
    seen(ctx, args.revision);
    ctx.store.run("delete from openings where starts_at = ?", at);
    return { revision: advance(ctx) };
  } },
});
