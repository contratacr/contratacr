import { commands, type Args, type Context } from "./command";
import { refuse } from "./errors";
import { ids, isId, isRevision, only, size, uuid } from "./input";
import { FILES, out, sharing, type File } from "./jobfiles";
import { requestOf } from "./requests";
import { mayShow } from "./showing";
import { dayInCostaRica, iso } from "./store";
import { jobFor } from "./work";

// The versions of a file of a job and what is said about it (pro_work_file_versions_* and pro_work_file_client_*). A family is called by its first file; a file without another
// version is a family of one, which nobody writes down. A version is never changed: going back to an old one adds one more at the end. Nothing here is given to the client: that
// is done by hand (jobfiles.share), and they only see, and only speak about, the versions that they were given.

const PAGE = 20, VERSIONS = 100, COMMENTS = 500, SEE = ["GET", "/api/pro/file-versions"] as const, PUT = ["POST", "/api/pro/file-versions"] as const;
type Family = { id: string; job_id: string; current: number; versions: number; revision: number };
type Version = { family_id: string; n: number; file_id: string; kind: "original" | "upload" | "restore"; restored_from: number | null; note: string | null; created_at: number };
type Comment = { id: string; job_id: string; family_id: string; thread: "team" | "client"; version_no: number | null; author_kind: "owner" | "client"; author: string; author_name: string; body: string; revision: number; edited_at: number | null; archived_at: number | null; created_at: number };
const when = (at: number | null) => (at === null ? null : iso(at)), cut = (v: string | null | undefined) => [...(v ?? "").trim()].slice(0, 160).join("");

/** pro_wfv_text: without what is around it; `null` when there is nothing. */
function words(v: unknown, max: number): string | null {
  if (v === null || v === undefined) return null;
  const text = typeof v === "string" ? v.replace(/^[ \t\r\n]+|[ \t\r\n]+$/g, "") : refuse("22023", "Invalid text");
  return size(text) > max || /[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/.test(text) ? refuse("22023", "Invalid text") : text || null;
}
const bodyOf = (v: unknown) => words(v, 2000) ?? refuse("22023", "Missing text");
const seen = (v: unknown, min = 0): number => (isRevision(v) && v >= min && v < 2147483647 ? v : refuse("22023", "Invalid number"));
const nth = (v: unknown): number => (isRevision(v) && v >= 1 && v <= VERSIONS ? v : refuse("22023", "Invalid number"));

const fileIn = (ctx: Context, job: string, id: string) => ctx.store.one<File>(`${FILES} where f.id = ? and f.entity = 'job' and f.entity_id = ?`, id, job);
/** The family of a file of this job that is already up; without one, itself. */
function rootOf(ctx: Context, job: string, file: string): string | null {
  return fileIn(ctx, job, file)?.ready ? (ctx.store.one<{ family_id: string }>("select family_id from file_family_members where file_id = ?", file)?.family_id ?? file) : null;
}
const familyOf = (ctx: Context, id: string) => ctx.store.one<Family>("select * from file_families where id = ?", id);
const versionsOf = (ctx: Context, id: string) => ctx.store.all<Version>("select * from file_versions where family_id = ? order by n desc", id);
const commentOut = (c: Comment) => ({
  id: c.id, familyId: c.family_id, thread: c.thread, versionNo: c.version_no, authorKind: c.author_kind, authorName: c.author_name, body: c.body, revision: c.revision,
  edited: c.edited_at !== null, editedAt: when(c.edited_at), archived: c.archived_at !== null, archivedAt: when(c.archived_at), createdAt: iso(c.created_at), dayCr: dayInCostaRica(c.created_at),
});
function stateOf(ctx: Context, job: string, root: string) {
  const f = familyOf(ctx, root), files = new Map(ctx.store.all<File>(`${FILES} where f.id = ?1 or f.id in (select file_id from file_family_members where family_id = ?1)`, root).map((x) => [x.id, x]));
  const list: Version[] = f ? versionsOf(ctx, root) : [{ family_id: root, n: 1, file_id: root, kind: "original", restored_from: null, note: null, created_at: files.get(root)!.created_at }];
  const count = (thread: string, archived: boolean) => ctx.store.one<{ n: number }>("select count(*) n from file_comments where family_id = ? and thread = ? and (archived_at is not null) = ?", root, thread, Number(archived))!.n;
  return {
    familyId: root, workId: job, revision: f?.revision ?? 0, currentVersionNo: f?.current ?? 1, currentFileId: f ? list.find((v) => v.n === f.current)!.file_id : root, versionCount: f?.versions ?? 1,
    versions: list.map((v) => { const file = files.get(v.file_id)!; return { versionNo: v.n, fileId: v.file_id, kind: v.kind, restoredFrom: v.restored_from, note: v.note, createdAt: iso(v.created_at), dayCr: dayInCostaRica(v.created_at), shared: file.shared_at !== null, file: out(file) }; }),
    counts: { team: count("team", false), client: count("client", false), teamArchived: count("team", true), clientArchived: count("client", true) }, ...sharing(ctx, job),
  };
}
/** One page, the last first, after the one that `after` says. `which`: the ones that may be seen. */
function pageOf(ctx: Context, root: string, which: string, values: (string | number)[], after: unknown): { rows: Comment[]; nextCursor: string | null } {
  const all = ctx.store.all<Comment>(`select * from file_comments where family_id = ? and ${which} order by created_at desc, id desc`, root, ...values); let from = 0;
  if (after !== undefined && after !== null) { const at = all.findIndex((c) => c.id === uuid(after)); from = at < 0 ? refuse("22023", "Invalid comment cursor") : at + 1; }
  const rows = all.slice(from, from + PAGE); return { rows, nextCursor: all.length > from + PAGE ? rows[PAGE - 1].id : null };
}
/** The one that is shown is found by its family; another of the same job, by itself. */
const threadOf = (v: unknown) => (v === "team" || v === "client" ? v : refuse("22023", "Invalid thread"));
const place = (ctx: Context, args: Args): { job: string; root: string } => { const job = jobFor(ctx, args.workId, "P0002").id; return { job, root: rootOf(ctx, job, uuid(args.fileId)) ?? refuse("P0002", "File unavailable") }; };

/** `by`: the client, or the business, whoever of its team did it (that is in the activity). */
function left(ctx: Context, c: Comment, by: string, action: "create" | "edit" | "archive" | "restore", before: unknown): Comment {
  const now = ctx.store.one<Comment>("select * from file_comments where id = ?", c.id)!;
  ctx.store.insert("file_comment_events", { comment_id: c.id, id: ctx.id, person: by, action, before: before === null ? null : JSON.stringify(before), after: JSON.stringify(commentOut(now)), at: ctx.now }); return now;
}
function write(ctx: Context, row: Pick<Comment, "id" | "job_id" | "family_id" | "thread" | "version_no" | "author_kind" | "author" | "author_name" | "body">): Comment {
  if (ctx.store.one<{ n: number }>("select count(*) n from file_comments where family_id = ?", row.family_id)!.n >= COMMENTS) refuse("54000", "Comment limit reached");
  ctx.store.insert("file_comments", { ...row, created_at: ctx.now, updated_at: ctx.now }); return left(ctx, row as Comment, row.author, "create", null);
}
const newId = (ctx: Context, v: unknown): string => { const id = uuid(v); return ctx.store.one("select 1 x from file_comments where id = ?", id) ? refuse("22023", "Comment identity reused") : id; };
function change(ctx: Context, c: Comment, by: string, action: "edit" | "archive" | "restore", body: string | null): Comment {
  const before = commentOut(c), at = ctx.now;
  if (action === "edit") { if (c.body === body) refuse("22023", "No comment changes"); ctx.store.run("update file_comments set body = ?, edited_at = ?, revision = revision + 1, updated_at = ? where id = ?", body, at, at, c.id); }
  else ctx.store.run("update file_comments set archived_at = ?, revision = revision + 1, updated_at = ? where id = ?", action === "archive" ? at : null, at, c.id);
  return left(ctx, c, by, action, before);
}
/** What the business does with something that was said. What the client wrote is put away, and never changed. */
const touch = (action: "edit" | "archive" | "restore") => ({ write: true, route: PUT, run(ctx: Context, args: Args) {
  only(args, ["commentId", "revision", "workId", ...(action === "edit" ? ["body"] : [])], "Invalid version fields"); const revision = seen(args.revision), body = action === "edit" ? bodyOf(args.body) : null, id = uuid(args.commentId), job = jobFor(ctx, args.workId).id;
  const c = ctx.store.one<Comment>("select * from file_comments where id = ? and job_id = ?", id, job) ?? refuse("42501", "Comment unavailable"); if (c.revision !== revision) refuse("40001", "Comment changed");
  if (action === "edit" && c.author_kind !== "owner") refuse("42501", "Only the author can edit");
  if (action === "restore" ? c.archived_at === null : c.archived_at !== null) refuse("22023", action === "restore" ? "Not archived" : "Archived comment");
  return { comment: commentOut(change(ctx, c, ctx.owner, action, body)) };
} });

/** For whoever asked for the job: the file has to be one that they were given, and the business has to show the files. */
const theirs = (ctx: Context, id: unknown) => { const r = requestOf(ctx, uuid(id)); return r?.client === ctx.session.person.id && r.job_id !== null ? { ...r, job: r.job_id } : null; };
const givenTo = (ctx: Context, job: string, id: string) => { const f = fileIn(ctx, job, id); return f && f.ready && f.shared_at !== null && f.client === ctx.session.person.id ? f : null; };
const versionOf = (ctx: Context, root: string, file: string) => ctx.store.one<{ n: number | null }>("select max(n) n from file_versions where family_id = ? and file_id = ?", root, file)?.n ?? 1;
const theirOut = (c: Comment) => ({ id: c.id, versionNo: c.version_no, mine: true, authorName: c.author_name, fromTeam: false, body: c.body, revision: c.revision, edited: c.edited_at !== null, archived: c.archived_at !== null, createdAt: iso(c.created_at), dayCr: dayInCostaRica(c.created_at) });
function mayTalk(ctx: Context, args: Args) {
  const r = theirs(ctx, args.requestId) ?? refuse("42501", "Forbidden"); if (r.status !== "confirmed" && r.status !== "completed") refuse("42501", "Customer unavailable");
  return mayShow(ctx, r.job, "showFiles") ? r : refuse("42501", "Files hidden in the customer view");
}
const theirChange = (action: "edit" | "archive") => ({ write: true, route: "client" as const, run(ctx: Context, args: Args) {
  only(args, ["commentId", "requestId", "revision", ...(action === "edit" ? ["body"] : [])], "Invalid comment fields"); const id = uuid(args.commentId), revision = seen(args.revision, 1), body = action === "edit" ? bodyOf(args.body) : null, r = mayTalk(ctx, args);
  const c = ctx.store.one<Comment>("select * from file_comments where id = ? and job_id = ? and author_kind = 'client' and author = ?", id, r.job, ctx.session.person.id); if (!c || c.archived_at !== null) return refuse("42501", "Forbidden"); if (c.revision !== revision) refuse("40001", "Comment changed");
  return { comment: theirOut(change(ctx, c, c.author, action, body)) };
} });

export const fileversions = commands({
  "file_versions.read": { write: false, route: SEE, run(ctx, args) { only(args, ["fileId", "workId"], "Invalid version query"); const { job, root } = place(ctx, args); return stateOf(ctx, job, root); } },
  /** For a page of the list of files: only the ones that have versions, or something said about them. */
  "file_versions.index": { write: false, route: SEE, run(ctx, args) {
    only(args, ["files", "workId"], "Invalid version index"); const files = ids(args.files), job = jobFor(ctx, args.workId, "P0002").id;
    const said = (root: string, thread: string) => ctx.store.one<{ n: number }>("select count(*) n from file_comments where family_id = ? and thread = ? and archived_at is null", root, thread)!.n;
    const items = files.sort().flatMap((id) => {
      const root = rootOf(ctx, job, id); if (root === null) return []; const f = familyOf(ctx, root); if (!f && !ctx.store.one("select 1 x from file_comments where family_id = ?", id)) return [];
      return [{ fileId: id, familyId: root, versionNo: versionOf(ctx, root, id), versionCount: f?.versions ?? 1, currentVersionNo: f?.current ?? 1, current: !f || versionsOf(ctx, root).some((v) => v.n === f.current && v.file_id === id), teamComments: said(root, "team"), clientComments: said(root, "client") }];
    });
    return { workId: job, items };
  } },
  "file_versions.comments": { write: false, route: SEE, run(ctx, args) {
    only(args, ["after", "archived", "fileId", "thread", "workId"], "Invalid version query"); if (typeof args.archived !== "boolean") refuse("22023", "Invalid version query"); const thread = threadOf(args.thread), { root } = place(ctx, args);
    const { rows, nextCursor } = pageOf(ctx, root, "thread = ? and (archived_at is not null) = ?", [thread, Number(args.archived)], args.after); return { familyId: root, thread, archived: args.archived, items: rows.map(commentOut), nextCursor };
  } },
  "file_versions.comment": { write: false, route: SEE, run(ctx, args) {
    only(args, ["commentId", "fileId", "workId"], "Invalid version query"); const id = uuid(args.commentId), { root } = place(ctx, args), c = ctx.store.one<Comment>("select * from file_comments where id = ? and family_id = ?", id, root) ?? refuse("P0002", "Comment unavailable");
    return { comment: commentOut(c), history: ctx.store.all<{ id: string; action: string; at: number; before: string | null; after: string }>("select id, action, at, before, after from file_comment_events where comment_id = ? order by at desc, id limit 50", id).map((h) => ({ actionId: h.id, action: h.action, at: iso(h.at), dayCr: dayInCostaRica(h.at), before: h.before === null ? null : (JSON.parse(h.before) as unknown), after: JSON.parse(h.after) as unknown })) };
  } },
  /** Another file of the same job, that is already up, is the next version of this one. */
  "file_versions.add": { write: true, route: PUT, run(ctx, args) {
    only(args, ["fileId", "newFileId", "note", "revision", "workId"], "Invalid version fields"); const revision = seen(args.revision), note = words(args.note, 500), id = uuid(args.fileId), fresh = uuid(args.newFileId), job = jobFor(ctx, args.workId).id, { store } = ctx;
    const root = rootOf(ctx, job, id) ?? refuse("42501", "File unavailable"), f = familyOf(ctx, root); if ((f?.revision ?? 0) !== revision) refuse("40001", "Versions changed"); if (fresh === id || fresh === root) refuse("22023", "Same file");
    const file = fileIn(ctx, job, fresh) ?? refuse("42501", "File unavailable"); if (!file.ready) refuse("22023", "Upload is not ready");
    if (store.one("select 1 x from file_family_members where file_id = ?", fresh)) refuse("22023", "File already belongs to a version list"); if (store.one("select 1 x from file_comments where family_id = ?", fresh)) refuse("22023", "File has its own discussion");
    if (f && f.versions >= VERSIONS) refuse("54000", "Version limit reached");
    const n = (f?.versions ?? 1) + 1, by = ctx.owner;
    if (f) store.run("update file_families set versions = ?1, current = ?1, revision = revision + 1, updated_at = ?2 where id = ?3", n, ctx.now, root);
    else {
      store.insert("file_families", { id: root, job_id: job, current: 2, versions: 2, created_at: ctx.now, updated_at: ctx.now }); store.insert("file_family_members", { file_id: root, family_id: root });
      store.insert("file_versions", { family_id: root, n: 1, file_id: root, kind: "original", restored_from: null, note: null, person: by, created_at: fileIn(ctx, job, root)!.created_at });
    }
    store.insert("file_family_members", { file_id: fresh, family_id: root }); store.insert("file_versions", { family_id: root, n, file_id: fresh, kind: "upload", restored_from: null, note, person: by, created_at: ctx.now });
    return { family: stateOf(ctx, job, root) };
  } },
  "file_versions.restore": { write: true, route: PUT, run(ctx, args) {
    only(args, ["fileId", "note", "revision", "versionNo", "workId"], "Invalid version fields"); const revision = seen(args.revision), note = words(args.note, 500), id = uuid(args.fileId), from = nth(args.versionNo), job = jobFor(ctx, args.workId).id;
    const root = rootOf(ctx, job, id) ?? refuse("42501", "File unavailable"), f = familyOf(ctx, root); if ((f?.revision ?? 0) !== revision) refuse("40001", "Versions changed"); if (!f) return refuse("22023", "Nothing to restore");
    const old = versionsOf(ctx, root).find((v) => v.n === from) ?? refuse("22023", "Version unavailable"); if (from === f.current) refuse("22023", "Version is already current"); if (f.versions >= VERSIONS) refuse("54000", "Version limit reached");
    ctx.store.insert("file_versions", { family_id: root, n: f.versions + 1, file_id: old.file_id, kind: "restore", restored_from: from, note, person: ctx.owner, created_at: ctx.now });
    ctx.store.run("update file_families set versions = versions + 1, current = versions + 1, revision = revision + 1, updated_at = ? where id = ?", ctx.now, root); return { family: stateOf(ctx, job, root) };
  } },
  /** With `client`, whoever was given that version reads it. */
  "file_comments.create": { write: true, route: PUT, run(ctx, args) {
    only(args, ["body", "commentId", "fileId", "thread", "versionNo", "workId"], "Invalid version fields"); const body = bodyOf(args.body), id = uuid(args.fileId), comment = uuid(args.commentId), thread = threadOf(args.thread), n = args.versionNo === null ? null : nth(args.versionNo); if (thread === "client" && n === null) refuse("22023", "Customer comments refer to a shared version");
    const job = jobFor(ctx, args.workId).id, root = rootOf(ctx, job, id) ?? refuse("42501", "File unavailable"), f = familyOf(ctx, root); newId(ctx, comment); if (n !== null && n > (f?.versions ?? 1)) refuse("22023", "Version unavailable");
    if (thread === "client" && fileIn(ctx, job, f ? versionsOf(ctx, root).find((v) => v.n === n)!.file_id : root)!.shared_at === null) refuse("22023", "Customer thread needs a shared version");
    return { comment: commentOut(write(ctx, { id: comment, job_id: job, family_id: root, thread, version_no: n, author_kind: "owner", author: ctx.owner, author_name: cut(ctx.session.owner?.name), body })) };
  } },
  "file_comments.edit": touch("edit"), "file_comments.archive": touch("archive"), "file_comments.restore": touch("restore"),

  "bookings.file_talk": { write: false, route: "client", run(ctx, args) {
    only(args, ["after", "fileId", "requestId"], "Invalid discussion query"); const id = uuid(args.fileId), r = theirs(ctx, args.requestId), me = ctx.session.person.id; if (!r || !mayShow(ctx, r.job, "showFiles") || !givenTo(ctx, r.job, id)) return refuse("P0002", "File unavailable");
    const root = rootOf(ctx, r.job, id)!, files = ctx.store.all<File>(`${FILES} where (f.id = ?1 or f.id in (select file_id from file_family_members where family_id = ?1)) and j.ready = 1 and j.shared_at is not null and j.client = ?2`, root, me);
    const { rows, nextCursor } = pageOf(ctx, root, "thread = 'client' and archived_at is null and (author_kind = 'owner' or author = ?)", [me], args.after);
    return {
      fileId: id, versionNo: versionOf(ctx, root, id), sharedVersions: files.map((f) => ({ versionNo: versionOf(ctx, root, f.id), fileId: f.id, name: f.name, publishedAt: iso(f.shared_at!), dayCr: dayInCostaRica(f.shared_at!) })).sort((a, b) => b.versionNo - a.versionNo),
      items: rows.map((c) => { const own = c.author_kind === "client"; return { id: c.id, versionNo: c.version_no, mine: own, authorName: own ? c.author_name : r.professional_name, fromTeam: !own, body: c.body, revision: c.revision, edited: c.edited_at !== null, createdAt: iso(c.created_at), dayCr: dayInCostaRica(c.created_at) }; }),
      nextCursor, canComment: r.status === "confirmed" || r.status === "completed",
    };
  } },
  "bookings.file_comment": { write: true, route: "client", run(ctx, args) {
    only(args, ["body", "commentId", "fileId", "requestId"], "Invalid comment fields"); if (!isId(args.commentId)) refuse("22023", "Invalid id"); const file = uuid(args.fileId), body = bodyOf(args.body), r = mayTalk(ctx, args); if (!givenTo(ctx, r.job, file)) refuse("42501", "Forbidden");
    const id = newId(ctx, args.commentId), root = rootOf(ctx, r.job, file)!; return { comment: theirOut(write(ctx, { id, job_id: r.job, family_id: root, thread: "client", version_no: versionOf(ctx, root, file), author_kind: "client", author: ctx.session.person.id, author_name: [...r.client_name].slice(0, 160).join(""), body })) };
  } },
  "bookings.file_comment_edit": theirChange("edit"), "bookings.file_comment_archive": theirChange("archive"),
});
