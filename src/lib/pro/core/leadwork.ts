import { announce, commands, type Args, type Context } from "./command";
import { refuse } from "./errors";
import { btrim, day, isId, isObject, isPlain, isRevision, only, size, uuid } from "./input";
import { commercial, entity, itemOf, kindOf, within, type Kind } from "./opportunity";
import { iso } from "./store";

// What a business writes down for itself about an opportunity, its own or one that arrived: notes, calls and tags (pro_lead_log_*), and tasks and files, which today
// are of their routes (lead-work and lead-files). Nothing of this reaches whoever asked.

const MOST_NOTES = 200, MOST_TAGS = 20, MOST_TASKS = 200, MOST_FILES = 300, FILE_BYTES = 20_971_520;
const HIDDEN = /[\u0001-\u0008\u000b\u000c\u000e-\u001f\u007f]/;
const LOG = ["GET", "/api/pro/lead-log"] as const, LOGGED = ["POST", "/api/pro/lead-log"] as const, WORK = ["GET", "/api/pro/lead-work"] as const, WORKED = ["POST", "/api/pro/lead-work"] as const, FILES = ["GET", "/api/pro/lead-files"] as const, FILED = ["POST", "/api/pro/lead-files"] as const;

/** `kind` and `leadId` say about which one; the rest is of each command. */
function about(ctx: Context, all: Args, keys: string[], check: (args: Args) => void = () => {}): { kind: Kind; leadId: string; args: Args } {
  const { kind, rest } = kindOf(all), { leadId, ...args } = rest;
  only(args, keys, "Unexpected lead fields"); uuid(leadId); check(args);
  return { kind, leadId: itemOf(ctx, kind, leadId).id, args };
}
const count = (ctx: Context, from: string, kind: string, id: string) => ctx.store.one<{ n: number }>(`select count(*) n from ${from}`, kind, id)!.n;

type Note = { id: string; entry: string; outcome: string | null; body: string; revision: number; removed: number; created_at: number; updated_at: number };
const log = (ctx: Context, kind: Kind, leadId: string) => ({
  kind, leadId,
  items: ctx.store.all<Note>("select * from lead_notes where kind = ? and lead_id = ? and removed = 0 order by created_at desc, id desc", kind, leadId).map((n) => ({ id: n.id, entry: n.entry, outcome: n.outcome, body: n.body, revision: n.revision, createdAt: iso(n.created_at), updatedAt: iso(n.updated_at) })),
  tags: ctx.store.all<{ tag: string }>("select tag from lead_tags where kind = ? and lead_id = ? order by key", kind, leadId).map((t) => t.tag),
});
const text = (v: unknown): string => (typeof v === "string" && size(btrim(v)) <= 2000 && !HIDDEN.test(v) && !v.includes("\0") ? btrim(v) : refuse("22023", "Invalid lead log fields"));
/** A note that is still there, as whoever asks saw it. */
function noteFor(ctx: Context, kind: Kind, leadId: string, args: Args): Note {
  const n = ctx.store.one<Note>("select * from lead_notes where id = ? and kind = ? and lead_id = ?", args.id as string, kind, leadId) ?? refuse("P0002", "Entry unavailable");
  return n.removed || n.revision !== args.revision ? refuse("40001", "Entry changed") : n;
}
const known = (args: Args) => { if (!isId(args.id) || !isRevision(args.revision) || args.revision > 999_999_999) refuse("22023", "Invalid lead log fields"); };
/** As it is shown, and as it is compared: one tag, whatever its capitals. */
function tagOf(v: unknown): { tag: string; key: string } {
  const tag = typeof v === "string" ? btrim(v).replace(/\s+/g, " ") : "";
  return tag && size(tag) <= 40 && !HIDDEN.test(tag) && !tag.includes("\0") ? { tag, key: tag.toLowerCase() } : refuse("22023", "Invalid lead log fields");
}

type Task = { id: string; kind: string; lead_id: string; title: string; due: string | null; done: number; revision: number; created_at: number };
const tasks = (ctx: Context, kind: Kind, leadId: string) => ({ kind, leadId, items: ctx.store.all<Task>("select * from lead_tasks where kind = ? and lead_id = ? order by created_at, id", kind, leadId).map((t) => ({ id: t.id, title: t.title, dueDate: t.due, done: t.done === 1, revision: t.revision, createdAt: iso(t.created_at) })) });
const titleOf = (v: unknown): string => (typeof v === "string" && v.trim() && size(v.trim()) <= 160 && !HIDDEN.test(v.trim()) && !v.includes("\0") ? v.trim() : refuse("22023", "Invalid task"));
function taskFor(ctx: Context, all: Args, keys: string[], check?: (args: Args) => void) {
  const a = about(ctx, all, ["id", "revision", ...keys], (args) => { if (!isId(args.id) || !isRevision(args.revision) || args.revision < 1) refuse("22023", "Invalid task"); check?.(args); });
  const t = ctx.store.one<Task>("select * from lead_tasks where id = ? and kind = ? and lead_id = ?", a.args.id as string, a.kind, a.leadId) ?? refuse("P0002", "Task unavailable");
  return { ...a, t: t.revision === a.args.revision ? t : refuse("40001", "Task changed") };
}

type File = { id: string; entity: string; entity_id: string; purpose: string; name: string; mime: string; size: number; sha256: string; object_key: string; created_at: number };
const files = (ctx: Context, kind: Kind, leadId: string) => ({ kind, leadId, items: ctx.store.all<File>("select * from files where entity = ? and entity_id = ? order by created_at desc, id desc", entity(kind, ""), leadId).map((f) => ({ id: f.id, purpose: f.purpose, name: f.name, mimeType: f.mime, sizeBytes: f.size, createdAt: iso(f.created_at) })) });

export const leadwork = commercial(commands({
  "notes.read": { write: false, route: LOG, run(ctx, all) { const { kind, leadId } = about(ctx, all, []); return log(ctx, kind, leadId); } },
  "notes.add": { write: true, route: LOGGED, run(ctx, all) {
    const { kind, leadId, args } = about(ctx, all, ["body", "entry", "id", "outcome"], ({ id, entry, outcome, body }) => {
      if (!isId(id) || (entry === "call" ? !["good_discussion", "no_answer", "call_later", "not_interested"].includes(outcome as string) : entry !== "note" || outcome !== null) || (!text(body) && entry === "note")) refuse("22023", "Invalid lead log fields");
    });
    if (count(ctx, "lead_notes where kind = ? and lead_id = ? and removed = 0", kind, leadId) >= MOST_NOTES) refuse("54000", "Too many entries");
    ctx.store.insert("lead_notes", { id: args.id as string, kind, lead_id: leadId, entry: args.entry as string, outcome: args.outcome as string | null, body: text(args.body), created_at: ctx.now, updated_at: ctx.now });
    return log(ctx, kind, leadId);
  } },
  "notes.edit": { write: true, route: LOGGED, run(ctx, all) {
    const { kind, leadId, args } = about(ctx, all, ["body", "id", "revision"], (a) => { known(a); text(a.body); }), n = noteFor(ctx, kind, leadId, args), body = text(args.body);
    if (n.entry === "note" && !body) refuse("22023", "Invalid lead log fields");
    ctx.store.run("update lead_notes set body = ?, revision = revision + 1, updated_at = ? where id = ?", body, ctx.now, n.id);
    return log(ctx, kind, leadId);
  } },
  "notes.remove": { write: true, route: LOGGED, run(ctx, all) {
    const { kind, leadId, args } = about(ctx, all, ["id", "revision"], known), n = noteFor(ctx, kind, leadId, args);
    ctx.store.run("update lead_notes set removed = 1, revision = revision + 1, updated_at = ? where id = ?", ctx.now, n.id);
    return log(ctx, kind, leadId);
  } },
  "tags.add": { write: true, route: LOGGED, run(ctx, all) {
    const { kind, leadId, args } = about(ctx, all, ["tag"], (a) => { tagOf(a.tag); }), { tag, key } = tagOf(args.tag);
    if (!ctx.store.one("select 1 x from lead_tags where kind = ? and lead_id = ? and key = ?", kind, leadId, key)) {
      if (count(ctx, "lead_tags where kind = ? and lead_id = ?", kind, leadId) >= MOST_TAGS) refuse("54000", "Too many tags");
      ctx.store.insert("lead_tags", { kind, lead_id: leadId, key, tag });
    }
    return log(ctx, kind, leadId);
  } },
  "tags.remove": { write: true, route: LOGGED, run(ctx, all) {
    const { kind, leadId, args } = about(ctx, all, ["tag"], (a) => { tagOf(a.tag); });
    ctx.store.run("delete from lead_tags where kind = ? and lead_id = ? and key = ?", kind, leadId, tagOf(args.tag).key);
    return log(ctx, kind, leadId);
  } },

  "tasks.read": { write: false, route: WORK, run(ctx, all) { const { kind, leadId } = about(ctx, all, []); return tasks(ctx, kind, leadId); } },
  "tasks.add": { write: true, route: WORKED, run(ctx, all) {
    const { kind, leadId, args } = about(ctx, all, ["dueDate", "id", "title"], (a) => { uuid(a.id); titleOf(a.title); day(a.dueDate); }), { store, now } = ctx, id = args.id as string, title = titleOf(args.title), due = day(args.dueDate);
    const before = store.one<Task>("select * from lead_tasks where id = ?", id);
    if (before && (before.title !== title || before.due !== due || before.kind !== kind || before.lead_id !== leadId)) refuse("22023", "Task id reused");
    if (!before) {
      if (count(ctx, "lead_tasks where kind = ? and lead_id = ?", kind, leadId) >= MOST_TASKS) refuse("54000", "Too many tasks");
      store.insert("lead_tasks", { id, kind, lead_id: leadId, title, due, created_at: now, updated_at: now });
    }
    return tasks(ctx, kind, leadId);
  } },
  "tasks.done": { write: true, route: WORKED, run(ctx, all) {
    const { kind, leadId, args, t } = taskFor(ctx, all, ["done"], (a) => { if (typeof a.done !== "boolean") refuse("22023", "Invalid task"); });
    ctx.store.run("update lead_tasks set done = ?, revision = revision + 1, updated_at = ? where id = ?", args.done ? 1 : 0, ctx.now, t.id);
    return tasks(ctx, kind, leadId);
  } },
  "tasks.edit": { write: true, route: WORKED, run(ctx, all) {
    const { kind, leadId, args, t } = taskFor(ctx, all, ["dueDate", "title"], (a) => { titleOf(a.title); day(a.dueDate); });
    ctx.store.run("update lead_tasks set title = ?, due = ?, revision = revision + 1, updated_at = ? where id = ?", titleOf(args.title), day(args.dueDate), ctx.now, t.id);
    return tasks(ctx, kind, leadId);
  } },
  "tasks.remove": { write: true, route: WORKED, run(ctx, all) { const { kind, leadId, t } = taskFor(ctx, all, []); ctx.store.run("delete from lead_tasks where id = ?", t.id); return tasks(ctx, kind, leadId); } },

  // The bytes are in R2, in `<owner>/<leadId>/<id>`: the route puts them there before `files.add` and gives them out after `files.read`; it takes them away when the outbox says `file`.
  "leadfiles.list": { write: false, route: FILES, run(ctx, all) { const { kind, leadId } = about(ctx, all, []); return files(ctx, kind, leadId); } },
  "leadfiles.read": { write: false, route: FILES, run(ctx, args) {
    only(args, ["fileId"], "Invalid file");
    const f = ctx.store.one<File>("select * from files where id = ? and entity in ('lead', 'request')", uuid(args.fileId)) ?? refuse("P0002", "File unavailable");
    return { id: f.id, name: f.name, mimeType: f.mime, sizeBytes: f.size, sha256: f.sha256, objectPath: f.object_key };
  } },
  "leadfiles.add": { write: true, route: FILED, run(ctx, all) {
    const { kind, leadId, args } = about(ctx, all, ["id", "mimeType", "name", "purpose", "sha256", "sizeBytes"], (a) => {
      if (!isId(a.id) || !isPlain(a.name, 160) || !btrim(a.name) || !isPlain(a.mimeType, 100) || size(a.mimeType) < 3 || !["file", "plan", "estimate"].includes(a.purpose as string) || typeof a.sha256 !== "string" || !/^[0-9a-f]{64}$/.test(a.sha256) || !isRevision(a.sizeBytes) || a.sizeBytes < 1 || a.sizeBytes > FILE_BYTES) refuse("22023", "Invalid file");
    }), id = args.id as string;
    const before = ctx.store.one<File>("select * from files where id = ?", id);
    if (before && (before.entity !== entity(kind, "") || before.entity_id !== leadId)) refuse("22023", "File id reused");
    if (!before) {
      if (count(ctx, "files where entity = ? and entity_id = ?", entity(kind, ""), leadId) >= MOST_FILES) refuse("54000", "Too many files");
      ctx.store.insert("files", { id, entity: entity(kind, ""), entity_id: leadId, purpose: args.purpose as string, name: args.name as string, mime: args.mimeType as string, size: args.sizeBytes as number, sha256: args.sha256 as string, object_key: `${ctx.owner}/${leadId}/${id}`, created_at: ctx.now });
    }
    return files(ctx, kind, leadId);
  } },
  "leadfiles.remove": { write: true, route: FILED, run(ctx, all) {
    const { kind, leadId, args } = about(ctx, all, ["id"], (a) => { uuid(a.id); }), f = ctx.store.one<File>("select * from files where id = ? and entity = ? and entity_id = ?", args.id as string, entity(kind, ""), leadId);
    if (f) { ctx.store.run("delete from files where id = ?", f.id); announce(ctx, "file", f.object_key, null); }
    return files(ctx, kind, leadId);
  } },
}));

/** Everything that was done for a client, the last first (pro_client_history_page). The quotes of the public tool are not here: they are of the site. */
export const clientHistory = commands({
  "clients.history": { write: false, route: ["GET", "/api/pro/catalog"], run(ctx, args) {
    within(args, ["id", "after"]);
    const { id, after = null } = args, a = isObject(after) ? after : null;
    if (!isPlain(id, 160) || (after !== null && (!a || typeof a.at !== "string" || typeof a.key !== "string"))) return refuse("22023", "Invalid history");
    const all = ctx.store.all<{ id: string; service: string; stage: string; cancelled: number; starts: string; ends: string; starts_at: number | null }>("select id, service, stage, cancelled, starts, ends, starts_at from jobs where client_id = ?", id)
      .map((j) => ({ id: j.id, key: `work:${j.id}`, kind: "work", title: j.service, status: j.cancelled ? "cancelled" : j.stage, at: j.starts_at === null ? "" : iso(j.starts_at), total: null, legacy: false, start: j.starts, end: j.ends }))
      .sort((x, y) => (x.at < y.at ? 1 : x.at > y.at ? -1 : x.key < y.key ? -1 : 1)).filter((h) => !a || h.at < (a.at as string) || (h.at === a.at && h.key > (a.key as string)));
    return { items: all.slice(0, 20), nextCursor: all.length > 20 ? { at: all[19].at, key: all[19].key } : null };
  } },
});
