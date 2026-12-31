import { PRO_DOC_FORMATS, type ProDocMime } from "../file-formats";
import { commands, event, type Args, type Command, type Context } from "./command";
import { refuse } from "./errors";
import { DAY } from "./hours";
import { btrim, isPlain, isRevision, only, size, uuid } from "./input";
import { bytes, FILES, out, QUOTA, type File } from "./jobfiles";
import { within } from "./opportunity";
import { askedBy, mayShow } from "./showing";
import { dayInCostaRica, iso } from "./store";
import { jobFor } from "./work";

// How the files of a job are put in order (pro_work_file_organizer_*): folders, another name, favorites and the trash; and the folders that its client sees. The files
// themselves are of jobfiles.ts: here they only change place, or go for good from the trash. A job has at most 200 folders and 500 files: all of it is read at once.

type Folder = { id: string; job_id: string; parent_id: string | null; name: string; trashed_at: number | null; client_visible: number; revision: number; created_at: number };
type Place = { folder_id: string | null; display_name: string | null; favorite: number | null; trashed_at: number | null; meta: number | null };
type Placed = File & Place;
const DEEP = 5, MOST = 200, STAYS = 30, compare = new Intl.Collator("es").compare;
const PLACED = FILES.replace(" from files f", ", p.folder_id, p.display_name, p.favorite, p.trashed_at, p.revision meta from files f") + " left join job_file_places p on p.file_id = f.id";
const until = (at: number | null) => (at === null ? null : dayInCostaRica(at + STAYS * DAY)), when = (at: number | null) => (at === null ? null : iso(at));
const byName = <T extends { id: string }>(name: (x: T) => string) => (a: T, b: T) => compare(name(a).toLowerCase(), name(b).toLowerCase()) || (a.id < b.id ? -1 : 1);
const shownAs = (f: Placed) => f.display_name ?? f.name;
const fileOut = (f: Placed) => ({ ...out(f), originalName: f.name, name: shownAs(f), folderId: f.folder_id, favorite: f.favorite === 1, trashedAt: when(f.trashed_at), restoreUntil: until(f.trashed_at), metaRevision: f.meta ?? 0 });

/** The folders of a job, with what is asked of them. */
function tree(ctx: Context, job: string) {
  const all = new Map(ctx.store.all<Folder>("select * from job_folders where job_id = ?", job).map((f) => [f.id, f])), list = [...all.values()];
  /** From this one to the root. */
  const up = (id: string | null): Folder[] => { const way: Folder[] = []; for (let f = id === null ? undefined : all.get(id); f && way.length < 8; f = f.parent_id === null ? undefined : all.get(f.parent_id)) way.push(f); return way; };
  /** This one and all that is inside, each with how far down it is. */
  const down = (id: string): { id: string; h: number }[] => { const found = [{ id, h: 1 }]; for (const at of found) if (at.h < 8) found.push(...list.filter((f) => f.parent_id === at.id).map((f) => ({ id: f.id, h: at.h + 1 }))); return found; };
  return { all, list, up, down, gone: (id: string | null) => up(id).some((f) => f.trashed_at !== null) };
}
const filesOf = (ctx: Context, job: string) => ctx.store.all<Placed>(`${PLACED} where f.entity = 'job' and f.entity_id = ? order by f.created_at desc, f.id`, job);
const folderOut = (ctx: Context, f: Folder) => ({
  id: f.id, parentId: f.parent_id, name: f.name, revision: f.revision, trashedAt: when(f.trashed_at), clientVisible: f.client_visible === 1, restoreUntil: until(f.trashed_at),
  items: ctx.store.one<{ n: number }>("select (select count(*) from job_file_places where folder_id = ?1 and trashed_at is null) + (select count(*) from job_folders where parent_id = ?1 and trashed_at is null) n", f.id)!.n,
});
/** Asked one by one: a statement here joins five at most. */
const STANDS = [["task_files", "file_id"], ["file_family_members", "file_id"], ["file_comments", "family_id"], ["punch_items", "photo_file_id"], ["file_notes", "file_id"], ["comparisons", "before_id"], ["comparisons", "after_id"]];
/** One that was given to somebody, that goes or went with a task, that has versions or of which something was said, is kept. */
const inUse = (ctx: Context, f: File) => f.shared_at !== null || !!ctx.store.one("select 1 x where " + STANDS.map(([t, c]) => `exists(select 1 from ${t} where ${c} = ?1)`).join(" or "), f.id);
const kept = () => refuse("22023", "File in use");
function purge(ctx: Context, files: Placed[]): string[] {
  if (files.some((f) => inUse(ctx, f))) kept();
  for (const f of files) for (const [table, key] of [["job_file_places", "file_id"], ["job_files", "file_id"], ["files", "id"]]) ctx.store.run(`delete from ${table} where ${key} = ?`, f.id);
  return files.sort((a, b) => (a.id < b.id ? -1 : 1)).map((f) => f.object_key);
}
/** What has been in the trash of a job longer than it stays: the files that may go, the folders, and the ones that somebody was given, which are kept. */
function expired(ctx: Context, job: string) {
  const tr = tree(ctx, job), today = dayInCostaRica(ctx.now), old = (f: { trashed_at: number | null }) => f.trashed_at !== null && until(f.trashed_at)! < today, tops = tr.list.filter(old), inside = new Set(tops.flatMap((f) => tr.down(f.id).map((x) => x.id)));
  const files = filesOf(ctx, job).filter((f) => f.ready === 1 && (old(f) || (f.folder_id !== null && inside.has(f.folder_id)))), go = files.filter((f) => !inUse(ctx, f)); return { today, tops, inside, files, go, bytes: go.reduce((n, f) => n + f.size, 0) };
}
type Purge = { id: string; job_id: string; files: number; folders: number; kept: number; bytes: number; items: string; at: number };
const purgeOut = (p: Purge) => ({ id: p.id, scope: "work", workId: p.job_id, mode: "expired", purgedFiles: p.files, purgedFolders: p.folders, keptFiles: p.kept, bytesFreed: p.bytes, items: JSON.parse(p.items), at: iso(p.at) });
const TRASH = "/api/pro/file-purge";
const NAME = /[\u0000-\u001f\u007f-\u009f/\\]/, named = (v: unknown, min: number, max: number): string => { const name = typeof v === "string" ? btrim(v) : refuse("22023", "Invalid name"); return size(name) >= min && size(name) <= max && !NAME.test(name) ? name : refuse("22023", "Invalid name"); };
/** Where something is going to be: the root, or a folder that is there and not in the trash. */
function target(tr: ReturnType<typeof tree>, v: unknown): string | null { const id = v === null ? null : uuid(v); return id === null || (tr.all.has(id) && !tr.gone(id)) ? id : refuse("40001", "Folder unavailable"); }
const yes = (v: unknown) => (typeof v === "boolean" ? Number(v) : refuse("22023", "Invalid file action"));

const SEE = ["GET", "/api/pro/work-file-organizer"] as const, PUT = ["POST", "/api/pro/work-file-organizer"] as const, SUBJECT = ["revision", "subjectId", "workId"];
type Tree = ReturnType<typeof tree>;
/** What a change says and leaves written. `paths`: the bytes that whoever is outside has to delete. */
function said(ctx: Context, action: string, what: "file" | "folder", id: string, before: unknown, after: unknown, paths: string[] = []) { event(ctx, action, `job_${what}_order`, id, before, after, ctx.id); return { action, [what]: after, objectPaths: paths }; }
/** One change to a folder that is there, as whoever asks saw it. */
const folder = (action: string, more: string[], run: (ctx: Context, args: Args, f: Folder, tr: Tree) => { set: string; values: (string | number | null)[] } | { paths: string[] }): Command => ({ write: true, route: PUT, run(ctx, args) {
  only(args, [...SUBJECT, ...more], "Invalid file action"); const id = uuid(args.subjectId); if (!isRevision(args.revision)) refuse("22023", "Invalid file action");
  const job = jobFor(ctx, args.workId).id, tr = tree(ctx, job); if ("targetId" in args) target(tr, args.targetId); const f = tr.all.get(id) ?? refuse("42501", "Folder unavailable"); if (f.revision !== args.revision) refuse("40001", "Folder changed");
  const before = folderOut(ctx, f), made = run(ctx, args, f, tr); if ("paths" in made) return said(ctx, action, "folder", id, before, { id, name: f.name, purged: true, files: made.paths.length }, made.paths);
  ctx.store.run(`update job_folders set ${made.set}, revision = revision + 1 where id = ?`, ...made.values, id); return said(ctx, action, "folder", id, before, folderOut(ctx, tree(ctx, job).all.get(id)!));
} });
const file = (action: string, more: string[], run: (ctx: Context, args: Args, f: Placed, tr: Tree) => { set: string; values: (string | number | null)[] } | { paths: string[] }): Command => ({ write: true, route: PUT, run(ctx, args) {
  only(args, [...SUBJECT, ...more], "Invalid file action"); const id = uuid(args.subjectId); if (!isRevision(args.revision)) refuse("22023", "Invalid file action");
  const job = jobFor(ctx, args.workId).id, tr = tree(ctx, job), find = () => ctx.store.one<Placed>(`${PLACED} where f.entity = 'job' and f.id = ? and f.entity_id = ? and j.ready = 1`, id, job); if ("targetId" in args) target(tr, args.targetId);
  const f = find() ?? refuse("42501", "File unavailable"); if ((f.meta ?? 0) !== args.revision) refuse("40001", "File changed");
  const before = fileOut(f), made = run(ctx, args, f, tr); if ("paths" in made) return said(ctx, action, "file", id, before, { id, name: shownAs(f), purged: true }, made.paths);
  if (f.meta === null) ctx.store.insert("job_file_places", { file_id: id, updated_at: ctx.now }); else ctx.store.run("update job_file_places set revision = revision + 1, updated_at = ? where file_id = ?", ctx.now, id);
  ctx.store.run(`update job_file_places set ${made.set} where file_id = ?`, ...made.values, id); return said(ctx, action, "file", id, before, fileOut(find()!));
} });
const trashed = (f: { trashed_at: number | null }) => { if (f.trashed_at === null) refuse("40001", "Not in trash"); }, there = (f: { trashed_at: number | null }, what: string) => { if (f.trashed_at !== null) refuse("22023", `Restore before ${what}`); };

export const jobfolders = commands({
  "folders.read": { write: false, route: SEE, run(ctx, args) {
    within(args, ["workId", "view", "folderId", "q"]); const { view } = args, q = args.q === undefined ? "" : isPlain(args.q, 1000) ? btrim(args.q).toLowerCase() : refuse("22023", "Invalid file query"), at = args.folderId === undefined || args.folderId === null ? null : uuid(args.folderId);
    if (!["folder", "favorites", "trash", "search"].includes(view as string) || size(q) > 80) refuse("22023", "Invalid file query");
    const job = jobFor(ctx, args.workId, "P0002").id, tr = tree(ctx, job), all = filesOf(ctx, job), ready = all.filter((f) => f.ready === 1), named = byName<Folder>((f) => f.name), live = tr.list.filter((f) => !tr.gone(f.id)).sort(named);
    if (at !== null && (!tr.all.has(at) || (view === "folder" && tr.gone(at)))) refuse("P0002", "Folder unavailable");
    let folders: Folder[] = [], files: Placed[], crumbs: Folder[] = [];
    if (view === "folder") { crumbs = tr.up(at).reverse(); folders = tr.list.filter((f) => f.parent_id === at && f.trashed_at === null).sort(named); files = ready.filter((f) => f.trashed_at === null && f.folder_id === at); }
    // What is inside a folder of the trash comes back with it: only what was thrown away by itself is listed.
    else if (view === "trash") { const last = <T extends { id: string; trashed_at: number | null }>(a: T, b: T) => b.trashed_at! - a.trashed_at! || (a.id < b.id ? -1 : 1); folders = tr.list.filter((f) => f.trashed_at !== null && !tr.gone(f.parent_id)).sort(last); files = ready.filter((f) => f.trashed_at !== null && !tr.gone(f.folder_id)).sort(last); }
    else { files = ready.filter((f) => f.trashed_at === null && !tr.gone(f.folder_id) && (view !== "favorites" || f.favorite === 1) && [shownAs(f), f.name].some((n) => n.toLowerCase().includes(q))); if (view === "search" && q) folders = live.filter((f) => f.name.toLowerCase().includes(q)); }
    return {
      workId: job, view, folderId: at, breadcrumb: crumbs.map(({ id, name }) => ({ id, name })), folders: folders.map((f) => folderOut(ctx, f)), files: files.map(fileOut),
      allFolders: live.map((f) => ({ id: f.id, parentId: f.parent_id, name: f.name })), trashCount: all.filter((f) => f.trashed_at !== null).length + tr.list.filter((f) => f.trashed_at !== null).length,
    };
  } },
  /** What the files of all the jobs take. The library of the business is not here. */
  "folders.quota": { write: false, route: SEE, run(ctx, args) { only(args, [], "Invalid query"); return { usedBytes: ctx.store.one<{ n: number }>("select coalesce(sum(size), 0) n from files where entity = 'job'")!.n, limitBytes: QUOTA }; } },
  "folders.create": { write: true, route: PUT, run(ctx, args) {
    only(args, ["folderId", "name", "parentId", "workId"], "Invalid file action"); const job = jobFor(ctx, args.workId).id, tr = tree(ctx, job), parent = target(tr, args.parentId), id = uuid(args.folderId), name = named(args.name, 1, 80);
    if (parent !== null && tr.up(parent).length >= DEEP) refuse("22023", "Folder too deep"); if (tr.list.length >= MOST) refuse("54000", "Folder limit");
    ctx.store.insert("job_folders", { id, job_id: job, parent_id: parent, name, created_at: ctx.now }); return said(ctx, "create_folder", "folder", id, null, folderOut(ctx, tree(ctx, job).all.get(id)!));
  } },
  "folders.rename": folder("rename_folder", ["name"], (_, args) => ({ set: "name = ?", values: [named(args.name, 1, 80)] })),
  "folders.move": folder("move_folder", ["targetId"], (_, args, f, tr) => {
    there(f, "moving"); const to = args.targetId as string | null, inside = tr.down(f.id); if (to !== null && inside.some((x) => x.id === to)) refuse("22023", "Invalid move");
    if (tr.up(to).length + Math.max(...inside.map((x) => x.h)) > DEEP) refuse("22023", "Folder too deep"); return { set: "parent_id = ?", values: [to] };
  }),
  "folders.trash": folder("trash_folder", [], (ctx, _, f) => { if (f.trashed_at !== null) refuse("40001", "Already in trash"); return { set: "trashed_at = ?", values: [ctx.now] }; }),
  /** Into the root, when the one where it was is still in the trash. */
  "folders.restore": folder("restore_folder", [], (_, __, f, tr) => { trashed(f); return { set: "trashed_at = null, parent_id = ?", values: [tr.gone(f.parent_id) ? null : f.parent_id] }; }),
  /** Its client sees the files that are directly in it. */
  "folders.share": folder("share_folder", ["on"], (_, args, f) => { there(f, "sharing"); return { set: "client_visible = ?", values: [yes(args.on)] }; }),
  "folders.purge": folder("purge_folder", [], (ctx, _, f, tr) => {
    trashed(f); const inside = tr.down(f.id), paths = purge(ctx, filesOf(ctx, f.job_id).filter((x) => inside.some((i) => i.id === x.folder_id))); for (const { id } of inside.reverse()) ctx.store.run("delete from job_folders where id = ?", id); return { paths };
  }),
  "jobfiles.rename": file("rename_file", ["name"], (_, args, f) => { const ext = `.${PRO_DOC_FORMATS[f.mime as ProDocMime].ext}`, name = named(args.name, ext.length + 1, 160); if (!name.toLowerCase().endsWith(ext)) refuse("22023", "Invalid name"); const whole = name.slice(0, -ext.length) + ext; return { set: "display_name = ?", values: [whole === f.name ? null : whole] }; }),
  "jobfiles.move": file("move_file", ["targetId"], (_, args, f) => { there(f, "moving"); return { set: "folder_id = ?", values: [args.targetId as string | null] }; }),
  "jobfiles.favorite": file("favorite_file", ["on"], (_, args) => ({ set: "favorite = ?", values: [yes(args.on)] })),
  "jobfiles.trash": file("trash_file", [], (ctx, _, f) => { if (f.trashed_at !== null) refuse("40001", "Already in trash"); return { set: "trashed_at = ?", values: [ctx.now] }; }),
  "jobfiles.restore": file("restore_file", [], (_, __, f, tr) => { trashed(f); return { set: "trashed_at = null, folder_id = ?", values: [tr.gone(f.folder_id) ? null : f.folder_id] }; }),
  "jobfiles.purge": file("purge_file", [], (ctx, _, f) => { trashed(f); return { paths: purge(ctx, [f]) }; }),

  /** What would go for good now, and what already went. */
  "folders.expired": { write: false, route: ["GET", TRASH], run(ctx, args) {
    only(args, ["workId"], "Invalid purge query"); const job = jobFor(ctx, args.workId, "P0002").id, e = expired(ctx, job);
    return { preview: { scope: "work", workId: job, expiredFiles: e.files.length, deletableFiles: e.go.length, keptFiles: e.files.length - e.go.length, bytes: e.bytes, expiredFolders: e.tops.length, today: e.today }, items: ctx.store.all<Purge>("select * from file_purges where job_id = ? order by at desc, id limit 10", job).map(purgeOut) };
  } },
  "folders.purge_expired": { write: true, route: ["POST", TRASH], run(ctx, args) {
    only(args, ["confirm", "workId"], "Invalid purge"); if (args.confirm !== true) refuse("22023", "Invalid purge"); const job = jobFor(ctx, args.workId).id, e = expired(ctx, job), items = [...e.go].sort((a, b) => (a.id < b.id ? -1 : 1)).slice(0, 50).map((f) => ({ name: f.name, sizeBytes: f.size, sha256: f.sha256.slice(0, 12) })), objectPaths = purge(ctx, e.go);
    // The deepest first, and only the empty ones: a folder with something that is kept stays with it.
    let folders = 0; for (let more = true; more; ) { more = false; for (const f of ctx.store.all<Folder>("select * from job_folders d where job_id = ? and trashed_at is not null and not exists(select 1 from job_file_places where folder_id = d.id) and not exists(select 1 from job_folders where parent_id = d.id)", job)) if (e.inside.has(f.id)) { ctx.store.run("delete from job_folders where id = ?", f.id); folders++; more = true; } }
    ctx.store.insert("file_purges", { id: ctx.id, job_id: job, files: e.go.length, folders, kept: e.files.length - e.go.length, bytes: e.bytes, items: JSON.stringify(items), at: ctx.now });
    return { receipt: purgeOut(ctx.store.one<Purge>("select * from file_purges where id = ?", ctx.id)!), objectPaths };
  } },

  // For whoever asked for the job: the folders that the business shows, while it shows its files.
  "bookings.folders": { write: false, route: "client", run(ctx, args) {
    only(args, ["requestId"], "Invalid query"); const { job } = askedBy(ctx, args.requestId); if (!mayShow(ctx, job, "showFiles")) return { folders: [] };
    const tr = tree(ctx, job), files = filesOf(ctx, job).filter((f) => f.ready === 1 && f.trashed_at === null).sort(byName(shownAs));
    return { folders: tr.list.filter((f) => f.client_visible === 1 && !tr.gone(f.id)).sort(byName((f) => f.name)).map((d) => ({ id: d.id, name: d.name, files: files.filter((f) => f.folder_id === d.id).map((f) => ({ id: f.id, name: shownAs(f), mimeType: f.mime, sizeBytes: f.size, sha256: f.sha256, createdAt: iso(f.created_at) })) })) };
  } },
  "bookings.folder_file": { write: false, route: "client", run(ctx, args) {
    only(args, ["fileId", "requestId"], "Invalid query"); const { job } = askedBy(ctx, args.requestId), id = uuid(args.fileId), f = filesOf(ctx, job).find((x) => x.id === id), tr = tree(ctx, job);
    return f && mayShow(ctx, job, "showFiles") && f.ready === 1 && f.trashed_at === null && f.folder_id !== null && tr.all.get(f.folder_id)?.client_visible === 1 && !tr.gone(f.folder_id) ? { ...bytes(f), displayName: shownAs(f) } : refuse("P0002", "File unavailable");
  } },
});
