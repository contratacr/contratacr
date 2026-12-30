import { commands, event, type Args, type Context } from "./command";
import { refuse } from "./errors";
import { btrim, isPlain, isRevision, only, size, uuid } from "./input";
import { iso } from "./store";
import { jobFor, statusOf } from "./work";

// What a business writes down about a job, for itself: its notes and its calls (pro_project_notes_read, pro_project_notes_mutate). The client never sees them.

type Kind = "note" | "call";
type Note = { id: string; job_id: string; kind: Kind; body: string | null; occurred_at: number; minutes: number | null; direction: string | null; contact: string | null; pinned: number; archived_at: number | null; revision: number; created_at: number; updated_at: number };
const PAGE = 20, MOST = 5000, MOST_PINNED = 10, VERSIONS = 50, COSTA_RICA = 6 * 3_600_000, FIRST = Date.UTC(2000, 0, 1);

const noteOf = (ctx: Context, job: string, id: string) => ctx.store.one<Note>("select * from job_notes where job_id = ? and id = ?", job, id);
const out = (ctx: Context, n: Note) => ({
  id: n.id, workId: n.job_id, kind: n.kind, body: n.body, occurredAt: iso(n.occurred_at), occurredLocal: new Date(n.occurred_at - COSTA_RICA).toISOString().slice(0, 16), durationMinutes: n.minutes, direction: n.direction, contact: n.contact,
  pinned: n.pinned === 1, archived: n.archived_at !== null, archivedAt: n.archived_at === null ? null : iso(n.archived_at), revision: n.revision, edited: !!ctx.store.one("select 1 x from events where entity = 'job_note' and entity_id = ? and action = 'update'", n.id), createdAt: iso(n.created_at), updatedAt: iso(n.updated_at),
});

/** pro_pnd_text: nothing written is null. */
function text(v: unknown, max: number, lines: boolean): string | null {
  if (v === null) return null;
  if (typeof v !== "string") return refuse("22023", "Invalid text");
  const t = v.replace(/^[ \t\r\n]+|[ \t\r\n]+$/g, "");
  return size(t) > max || /[\0-\x08\x0b\x0c\x0e-\x1f\x7f]/.test(t) || (!lines && /[\r\n\t]/.test(t)) ? refuse("22023", "Invalid text") : t || null;
}
/** An hour of Costa Rica that already was, "2026-12-28T15:30". */
function when(ctx: Context, v: unknown): number | null {
  if (v === null) return null;
  const at = typeof v === "string" && /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(v) ? Date.parse(`${v}:00Z`) : NaN;
  if (Number.isNaN(at) || new Date(at).toISOString().slice(0, 16) !== v || at < FIRST || at + COSTA_RICA > ctx.now + 60_000) return refuse("22023", "Invalid date");
  return at + COSTA_RICA;
}
const WRITTEN = ["body", "contact", "direction", "durationMinutes", "occurredAt"], ONE = ["id", "revision", "workId"];
/** What is written, by what it is; `kind` is null when there is no such note, and that is said afterwards. */
function written(ctx: Context, args: Args, kind: Kind | null) {
  const { direction, durationMinutes: minutes } = args, at = when(ctx, args.occurredAt), contact = text(args.contact, 160, false);
  if ((minutes !== null && (!isRevision(minutes) || minutes > 1440)) || (direction !== null && direction !== "inbound" && direction !== "outbound")) return refuse("22023", "Invalid call");
  const body = kind === null ? null : text(args.body, 4000, true);
  if (kind === "note" && (!body || minutes !== null || direction !== null || contact !== null)) refuse("22023", "A note is only its text");
  if (kind === "call" && (at === null || minutes === null || direction === null)) refuse("22023", "Call date, duration and direction are required");
  return { body, occurred_at: at, minutes: minutes as number | null, direction: direction as string | null, contact };
}
function saved(ctx: Context, action: string, before: ReturnType<typeof out> | null, job: string, id: string) {
  const now = noteOf(ctx, job, id)!;
  event(ctx, action, "job_note", id, before, out(ctx, now), ctx.id);
  // Asked again, once it is written down: it already says that it was edited.
  return { note: out(ctx, now) };
}
/** One change to a note that is there, as whoever asks saw it. */
function change(ctx: Context, args: Args, action: string, patch: (n: Note) => Partial<Note>, more: string[] = []) {
  only(args, [...ONE, ...more], "Invalid note fields"); const id = uuid(args.id); if (!isRevision(args.revision) || args.revision < 1 || args.revision > 2147483646) refuse("22023", "Invalid revision");
  if (!isPlain(args.workId, 160) || !args.workId) return refuse("22023", "Invalid job");
  const found = noteOf(ctx, args.workId, id), given = more.length ? written(ctx, args, found?.kind ?? null) : null, job = jobFor(ctx, args.workId).id;
  if (!found) return refuse("P0002", "Note not found");
  if (found.revision !== args.revision) refuse("40001", "Note changed");
  const before = out(ctx, found), values = patch(given ? { ...found, ...given, occurred_at: given.occurred_at ?? found.occurred_at } : found);
  ctx.store.run(`update job_notes set ${Object.keys(values).map((k) => `${k} = ?, `).join("")}revision = revision + 1, updated_at = ? where id = ?`, ...(Object.values(values) as (string | number | null)[]), ctx.now, id);
  return saved(ctx, action, before, job, id);
}

const READ = ["GET", "/api/pro/project-notes"] as const, WRITE = ["POST", "/api/pro/project-notes"] as const;
const stamp = (at: number) => `${iso(at).replace(/\D/g, "").slice(0, 17)}000`;
export const notes = commands({
  "jobnotes.list": { write: false, route: READ, run(ctx, args) {
    only(args, ["after", "kind", "q", "state", "workId"], "Invalid notes query");
    const { after, kind, q, state } = args;
    if (!["all", "note", "call"].includes(kind as string) || (state !== "active" && state !== "archived") || !isPlain(q, 160) || (after !== null && (typeof after !== "string" || !/^\d{20}_[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/.test(after)))) return refuse("22023", "Invalid notes query");
    const job = jobFor(ctx, args.workId, "P0002"), all = ctx.store.all<Note>("select * from job_notes where job_id = ? order by occurred_at desc, id desc", job.id), needle = btrim(q).toLowerCase();
    const wanted = all.filter((n) => (kind === "all" || n.kind === kind) && (!needle || [n.body, n.contact].some((v) => v?.toLowerCase().includes(needle)))), [from, last] = (after ?? "").split("_");
    const rows = wanted.filter((n) => (state === "active" ? n.archived_at === null && !n.pinned : n.archived_at !== null) && (!from || stamp(n.occurred_at) < from || (stamp(n.occurred_at) === from && n.id < last))), end = rows[PAGE - 1], count = (what: (n: Note) => boolean) => all.filter(what).length;
    return {
      items: rows.slice(0, PAGE).map((n) => out(ctx, n)), pinned: state === "active" && !from ? wanted.filter((n) => n.pinned).map((n) => out(ctx, n)) : [], nextCursor: rows.length > PAGE ? `${stamp(end.occurred_at)}_${end.id}` : null,
      counts: { all: count((n) => n.archived_at === null), note: count((n) => n.archived_at === null && n.kind === "note"), call: count((n) => n.archived_at === null && n.kind === "call"), archived: count((n) => n.archived_at !== null) },
      project: { workId: job.id, name: job.service, client: job.client_name, status: statusOf(job) },
    };
  } },
  "jobnotes.history": { write: false, route: READ, run(ctx, args) {
    only(args, ["id", "workId"], "Invalid notes query"); const id = uuid(args.id), n = noteOf(ctx, jobFor(ctx, args.workId, "P0002").id, id);
    if (!n) return refuse("P0002", "Note unavailable");
    const rows = ctx.store.all<{ id: string; at: number; action: string; before: string | null; after: string }>("select id, at, action, before, after from events where entity = 'job_note' and entity_id = ? order by n desc limit ?", id, VERSIONS);
    return { note: out(ctx, n), versions: rows.map((e) => ({ actionId: e.id, action: e.action, at: iso(e.at), before: e.before === null ? null : (JSON.parse(e.before) as unknown), after: JSON.parse(e.after) as unknown })) };
  } },
  "jobnotes.create": { write: true, route: WRITE, run(ctx, args) {
    only(args, ["id", "kind", "workId", ...WRITTEN], "Invalid note fields"); const id = uuid(args.id), { kind } = args, { store, now } = ctx;
    if (kind !== "note" && kind !== "call") return refuse("22023", "Invalid note kind");
    if (!isPlain(args.workId, 160) || !args.workId) return refuse("22023", "Invalid job");
    const f = written(ctx, args, kind), job = jobFor(ctx, args.workId).id;
    if (store.one("select 1 x from job_notes where id = ?", id)) refuse("23505", "Note id already used");
    if (store.one<{ n: number }>("select count(*) n from job_notes where job_id = ?", job)!.n >= MOST) refuse("54000", "Note limit");
    store.insert("job_notes", { id, job_id: job, kind, ...f, occurred_at: f.occurred_at ?? now - (now % 60_000), created_at: now, updated_at: now });
    return saved(ctx, "create", null, job, id);
  } },
  "jobnotes.update": { write: true, route: WRITE, run: (ctx, args) => change(ctx, args, "update", (next) => {
    const was = noteOf(ctx, next.job_id, next.id)!, { body, occurred_at, minutes, direction, contact } = next;
    if (was.archived_at !== null) refuse("22023", "Restore the note first");
    if (body === was.body && occurred_at === was.occurred_at && minutes === was.minutes && direction === was.direction && contact === was.contact) refuse("22023", "No note changes");
    return { body, occurred_at, minutes, direction, contact };
  }, WRITTEN) },
  "jobnotes.pin": { write: true, route: WRITE, run: (ctx, args) => change(ctx, args, "pin", (n) => {
    if (n.archived_at !== null || n.pinned) refuse("22023", "Note cannot be pinned");
    if (ctx.store.one<{ n: number }>("select count(*) n from job_notes where job_id = ? and pinned = 1", n.job_id)!.n >= MOST_PINNED) refuse("22023", "Pinned limit");
    return { pinned: 1 };
  }) },
  "jobnotes.unpin": { write: true, route: WRITE, run: (ctx, args) => change(ctx, args, "unpin", (n) => (n.pinned ? { pinned: 0 } : refuse("22023", "Note is not pinned"))) },
  "jobnotes.archive": { write: true, route: WRITE, run: (ctx, args) => change(ctx, args, "archive", (n) => (n.archived_at === null ? { archived_at: ctx.now, pinned: 0 } : refuse("22023", "Note already archived"))) },
  "jobnotes.restore": { write: true, route: WRITE, run: (ctx, args) => change(ctx, args, "restore", (n) => (n.archived_at !== null ? { archived_at: null } : refuse("22023", "Note is not archived"))) },
});
