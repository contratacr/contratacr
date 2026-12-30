import { bytes, FILES, type File } from "./jobfiles";
import { commands, event, type Args, type Context } from "./command";
import { refuse } from "./errors";
import { btrim, isPlain, isRevision, only, size, uuid } from "./input";
import { askedBy, mayShow } from "./showing";
import { iso } from "./store";
import { jobFor } from "./work";

// Two photos of a job side by side, before and after (pro_work_file_comparisons_*). The client of the job sees the ones that the business shows, while the two photos are there and the
// files of the job are shown. Nothing is deleted: one that is not wanted is put away.

const PATH = "/api/pro/work-file-comparisons", READ = ["GET", PATH] as const, WRITE = ["POST", PATH] as const, MOST = 20;
type Pair = { id: string; job_id: string; before_id: string; after_id: string; title: string | null; caption: string | null; shown: number; archived: number; revision: number; created_at: number; updated_at: number };
type Photo = File & { display_name: string | null };
const PHOTOS = `${FILES.replace(" from files f", ", p.display_name from files f")} left join job_file_places p on p.file_id = f.id where f.entity = 'job' and f.mime = 'image/jpeg' and j.ready = 1 and p.trashed_at is null`;
const photo = (ctx: Context, job: string, id: string) => ctx.store.one<Photo>(`${PHOTOS} and f.entity_id = ? and f.id = ?`, job, id), called = (f: Photo) => f.display_name ?? f.name;
const pairOf = (ctx: Context, job: string, id: string) => ctx.store.one<Pair>("select * from comparisons where id = ? and job_id = ?", id, job);
const nameOf = (ctx: Context, id: string) => ctx.store.one<{ v: string }>("select coalesce(p.display_name, f.name) v from files f left join job_file_places p on p.file_id = f.id where f.id = ?", id)?.v ?? null;
const out = (ctx: Context, c: Pair) => ({
  id: c.id, workId: c.job_id, beforeFileId: c.before_id, afterFileId: c.after_id, title: c.title, caption: c.caption, clientVisible: c.shown === 1, archived: c.archived === 1, revision: c.revision, createdAt: iso(c.created_at), updatedAt: iso(c.updated_at),
  beforeName: nameOf(ctx, c.before_id), afterName: nameOf(ctx, c.after_id), available: !!photo(ctx, c.job_id, c.before_id) && !!photo(ctx, c.job_id, c.after_id),
});
const words = (v: unknown, max: number): string | null => { if (v !== null && !isPlain(v, 1000)) return refuse("22023", "Invalid text"); const t = btrim((v as string | null) ?? "") || null; return t !== null && (size(t) > max || /[\u0000-\u001f\u007f]/.test(t)) ? refuse("22023", "Invalid text") : t; };
const room = (ctx: Context, job: string) => { if (ctx.store.one<{ n: number }>("select count(*) n from comparisons where job_id = ? and archived = 0", job)!.n >= MOST) refuse("22023", "Comparison limit"); };
/** What one shows: two different photos of the job, which are there now. */
function content(ctx: Context, job: string, args: Args) {
  const before = uuid(args.beforeFileId, "Invalid photo"), after = uuid(args.afterFileId, "Invalid photo"); if (before === after) refuse("22023", "Choose two different photos");
  const title = words(args.title, 120), caption = words(args.caption, 300); if (!photo(ctx, job, before) || !photo(ctx, job, after)) refuse("22023", "Photo unavailable"); return { before_id: before, after_id: after, title, caption };
}
function saved(ctx: Context, action: string, job: string, id: string, before: object | null) { const item = out(ctx, pairOf(ctx, job, id)!); event(ctx, action, "comparison", id, before, item, ctx.id); return { action, item }; }
/** One that is there, as whoever asks saw it. */
const change = (action: string, more: string[], run: (ctx: Context, args: Args, c: Pair) => Record<string, string | number | null>) => ({ write: true, route: WRITE, run(ctx: Context, args: Args) {
  only(args, ["comparisonId", "revision", "workId", ...more], "Unexpected comparison fields"); const job = jobFor(ctx, args.workId, "P0002").id, id = uuid(args.comparisonId, "Invalid comparison"); if (!isRevision(args.revision)) refuse("22023", "Invalid revision");
  const c = pairOf(ctx, job, id) ?? refuse("P0002", "Comparison unavailable"); if (c.revision !== args.revision) refuse("40001", "Comparison changed"); const before = out(ctx, c), next = run(ctx, args, c);
  ctx.store.run(`update comparisons set ${Object.keys(next).map((k) => `${k} = ?, `).join("")}revision = revision + 1, updated_at = ? where id = ?`, ...Object.values(next), ctx.now, id); return saved(ctx, action, job, id, before);
} });
const inUse = (c: Pair) => { if (c.archived) refuse("22023", "Comparison archived"); };
/** The ones that the client of the job sees now. */
function shown(ctx: Context, job: string) {
  const hidden = new Set(ctx.store.all<{ item_id: string }>("select item_id from hidden_documents where job_id = ? and kind = 'file'", job).map((h) => h.item_id)); if (!mayShow(ctx, job, "showFiles")) return [];
  return ctx.store.all<Pair>("select * from comparisons where job_id = ? and shown = 1 and archived = 0 order by created_at, id", job).flatMap((c) => { const before = photo(ctx, job, c.before_id), after = photo(ctx, job, c.after_id); return before && after && !hidden.has(before.id) && !hidden.has(after.id) ? [{ c, before, after }] : []; });
}

export const comparisons = commands({
  "comparisons.list": { write: false, route: READ, run(ctx, args) {
    only(args, ["workId"], "Invalid comparison query"); const job = jobFor(ctx, args.workId, "P0002").id, { store } = ctx, photos = store.all<Photo>(`${PHOTOS} and f.entity_id = ?`, job).map((f) => ({ id: f.id, name: called(f) }));
    return {
      workId: job, max: MOST, items: store.all<Pair>("select * from comparisons where job_id = ? order by archived, created_at, id", job).map((c) => out(ctx, c)),
      photos: photos.sort((a, b) => a.name.toLowerCase().localeCompare(b.name.toLowerCase(), "es") || (a.id < b.id ? -1 : 1)).slice(0, 300),
      history: store.all<{ entity_id: string; action: string; at: number; title: string | null }>("select entity_id, action, at, json_extract(after, '$.title') title from events where entity = 'comparison' and entity_id in (select id from comparisons where job_id = ?) order by at desc, id limit 40", job).map((e) => ({ comparisonId: e.entity_id, action: e.action, at: iso(e.at), title: e.title })),
    };
  } },
  "comparisons.create": { write: true, route: WRITE, run(ctx, args) {
    only(args, ["afterFileId", "beforeFileId", "caption", "title", "workId"], "Unexpected comparison fields"); const job = jobFor(ctx, args.workId, "P0002").id, row = content(ctx, job, args), id = crypto.randomUUID(); room(ctx, job);
    ctx.store.insert("comparisons", { id, job_id: job, ...row, created_at: ctx.now, updated_at: ctx.now }); return saved(ctx, "create", job, id, null);
  } },
  "comparisons.update": change("update", ["afterFileId", "beforeFileId", "caption", "title"], (ctx, args, c) => { inUse(c); return content(ctx, c.job_id, args); }),
  "comparisons.visibility": change("visibility", ["visible"], (_, { visible }, c) => { if (typeof visible !== "boolean") return refuse("22023", "Invalid visibility"); if (visible) inUse(c); return { shown: visible ? 1 : 0 }; }),
  "comparisons.archive": change("archive", [], (_, __, c) => { inUse(c); return { archived: 1, shown: 0 }; }),
  "comparisons.restore": change("restore", [], (ctx, _, c) => { if (!c.archived) refuse("22023", "Comparison not archived"); room(ctx, c.job_id); return { archived: 0 }; }),

  "bookings.comparisons": { write: false, route: "client", run(ctx, args) {
    only(args, ["requestId"], "Invalid query"); const { job } = askedBy(ctx, args.requestId), side = (f: Photo) => ({ name: called(f), sizeBytes: f.size });
    return { items: shown(ctx, job).map(({ c, before, after }) => ({ id: c.id, title: c.title, caption: c.caption, updatedAt: iso(c.updated_at), before: side(before), after: side(after) })) };
  } },
  /** Where the bytes of one of the two are; judged again each time. */
  "bookings.comparison_photo": { write: false, route: "client", run(ctx, args) {
    only(args, ["comparisonId", "requestId", "side"], "Invalid query"); if (args.side !== "before" && args.side !== "after") return refuse("22023", "Invalid side"); const { job } = askedBy(ctx, args.requestId), id = uuid(args.comparisonId);
    const f = shown(ctx, job).find((x) => x.c.id === id)?.[args.side] ?? refuse("P0002", "Photo unavailable"); return { ...bytes(f), displayName: called(f) };
  } },
});
