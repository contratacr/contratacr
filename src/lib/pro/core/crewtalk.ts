import { commands, nameOf, type Args, type Command, type Context } from "./command";
import { acting, crewTaskOut, liveTask, pageAfter, sharedOut, type Crew } from "./crew";
import { refuse } from "./errors";
import { btrim, isId, isObject, isPlain, isRevision, only, size, uuid } from "./input";
import { bytes, type File } from "./jobfiles";
import { jobOf } from "./jobs";
import { within } from "./opportunity";
import { entitled } from "./permissions";
import { iso } from "./store";
import type { Task } from "./work";

// What is said about one task between the business and the people of only that job (pro_team_task_*): comments with who is mentioned, its files and the notices of being
// mentioned. A comment is not changed. The files are only of the task: they are not those of the job, and their bytes are in a store of their own.

const TALK = "/api/pro/team-task-discussion", CALL = "/api/pro/team-task-mentions", BYTES = 20_971_520, MOST = 100, HASH = /^[a-f0-9]{64}$/;
type Comment = { id: string; task_id: string; person: string; person_name: string; body: string; at: number };
type Notice = { id: string; person: string; comment_id: string; job_id: string; task_id: string; actor: string; actor_name: string; crew_id: string | null; invite_id: string | null; open_crew_id: string; task_title: string; service: string; created_at: number; read_at: number | null };
type Kept = Omit<File, "client" | "service" | "shared_at"> & { job_id: string; person: string; person_name: string; crew_id: string; invite_id: string; shown_name: string | null; trashed_at: number | null; revision: number };
const FILES = "select f.id, f.entity_id, f.name, f.mime, f.size, f.sha256, f.object_key, f.created_at, c.* from files f join crew_files c on c.file_id = f.id";
const me = (ctx: Context) => ctx.session.person.id;
const commentOut = (ctx: Context, c: Comment) => ({ id: c.id, actorId: c.person, actorName: c.person_name, text: c.body, at: iso(c.at), mentions: ctx.store.all<{ userId: string; name: string }>("select person userId, name from crew_mentions where comment_id = ? order by person", c.id) });
const fileOut = (f: Kept) => ({ id: f.id, taskId: f.entity_id, name: f.name, mimeType: f.mime, sizeBytes: f.size, sha256: f.sha256, ready: f.ready === 1, actorId: f.person, actorName: f.person_name, createdAt: iso(f.created_at), displayName: f.shown_name ?? f.name, trashed: f.trashed_at !== null, metaRevision: f.revision });
const noticeOut = (ctx: Context, n: Notice) => ({ id: n.id, ownerId: ctx.owner, workId: n.job_id, taskId: n.task_id, commentId: n.comment_id, actorId: n.actor, actorName: n.actor_name, taskTitle: n.task_title, service: n.service, createdAt: iso(n.created_at), readAt: n.read_at === null ? null : iso(n.read_at) });

/** Of whom it is and about what: the task has to be there. */
function about(ctx: Context, args: Args, write: boolean, path = TALK): { g: Crew; own: boolean; t: Task } { uuid(args.taskId); const a = acting(ctx, args.grantId, path, write); return { ...a, t: liveTask(ctx, a.g.job_id, args.taskId) }; }
const still = (ctx: Context, args: Args) => { about(ctx, args, true); };
const fileIn = (ctx: Context, t: Task, id: unknown) => ctx.store.one<Kept>(`${FILES} where f.id = ? and f.entity = 'crew' and f.entity_id = ?`, uuid(id), t.id);
/** An invitation that ended leaves what was half way: another one does not go on with it. */
const mine = (ctx: Context, f: Kept, g: Crew, own: boolean) => { if (f.person !== me(ctx) || f.crew_id !== g.id || (!own && f.invite_id !== g.invite_id)) refuse("42501", "Access changed"); };

/** One of its own notices, while whoever it is for is still there and the task too. */
function allowed(ctx: Context, n: Notice): boolean {
  if (n.person !== me(ctx) || !entitled(ctx.session.owner, ctx.now) || !ctx.store.one("select 1 x from job_tasks where id = ? and archived = 0", n.task_id)) return false;
  return n.person === ctx.owner || !!ctx.store.one("select 1 x from crew where id = ? and person = ? and active = 1 and invite_id = ?", n.crew_id, n.person, n.invite_id);
}
const noticeFor = (ctx: Context, id: unknown): Notice => { const n = ctx.store.one<Notice>("select * from crew_notices where id = ?", uuid(id)); return n && allowed(ctx, n) ? n : refuse("42501", "Notice unavailable"); };

function manage(action: "rename" | "trash" | "restore"): Command {
  return { write: true, route: "person", again: still, run(ctx, args) {
    only(args, ["fileId", "grantId", "revision", "taskId", ...(action === "rename" ? ["name"] : [])], "Unexpected file action fields"); if (!isRevision(args.revision) || args.revision > 999_999_999) refuse("22023", "Unexpected file action fields");
    const { own, t } = about(ctx, args, true), f = fileIn(ctx, t, args.fileId); if (!f?.ready) return refuse("P0002", "File unavailable"); if (!own && f.person !== me(ctx)) refuse("42501", "Only the owner or the uploader");
    const name = action === "rename" ? (isPlain(args.name, 1000) ? btrim(args.name) : "") : null; if (name !== null && (size(name) < 1 || size(name) > 160 || /[\u0000-\u001f\u007f-\u009f]/.test(name))) refuse("22023", "Invalid name");
    if (f.revision !== args.revision) refuse("40001", "File changed"); if (action === "trash" ? f.trashed_at !== null : action === "restore" && f.trashed_at === null) refuse("22023", "Nothing to change");
    ctx.store.run("update crew_files set shown_name = ?, trashed_at = ?, revision = revision + 1, changed_at = ? where file_id = ?", name ?? f.shown_name, action === "rename" ? f.trashed_at : action === "trash" ? ctx.now : null, ctx.now, f.id);
    const file = fileOut(fileIn(ctx, t, f.id)!), kept = (v: ReturnType<typeof fileOut>) => ({ displayName: v.displayName, trashed: v.trashed }); ctx.store.insert("crew_file_events", { file_id: f.id, id: ctx.id, person: me(ctx), action: `file_${action}`, before: JSON.stringify(kept(fileOut(f))), after: JSON.stringify(kept(file)), at: ctx.now }); return { action: `file_${action}`, file };
  } };
}

export const crewtalk = commands({
  "crewtalk.read": { write: false, route: "person", run(ctx, args) {
    within(args, ["after", "grantId", "kind", "taskId"]); const { g, t } = about(ctx, args, false), { kind, after } = args, { store } = ctx; if (after != null) uuid(after); let page: { items: object[]; nextCursor: string | null };
    if (kind === "comments") { const { rows, nextCursor } = pageAfter(store.all<Comment>("select * from crew_comments where task_id = ? order by at desc, id desc", t.id), after, "Invalid comment cursor"); page = { items: rows.map((c) => commentOut(ctx, c)), nextCursor }; }
    else if (kind === "files" || kind === "trash") {
      const all = store.all<Kept>(`${FILES} where f.entity = 'crew' and f.entity_id = ? and c.ready = 1 order by f.created_at desc, f.id desc`, t.id), at = after == null ? -1 : all.findIndex((f) => f.id === after); if (after != null && at < 0) refuse("22023", "Invalid file cursor");
      const { rows, nextCursor } = pageAfter(all.slice(at + 1).filter((f) => (f.trashed_at !== null) === (kind === "trash")), null, ""); page = { items: rows.map(fileOut), nextCursor };
    } else return refuse("22023", "Invalid discussion view");
    return { grant: sharedOut(ctx, g), task: crewTaskOut(ctx, t), ...page };
  } },
  /** Whom a comment may mention: the owner and the people of that job, but whoever asks. */
  "crewtalk.targets": { write: false, route: "person", run(ctx, args) {
    within(args, ["after", "grantId", "taskId"]); const { g } = about(ctx, args, true, CALL); if (args.after != null) uuid(args.after);
    const all = [{ id: ctx.owner, grantId: null as string | null, sourceInviteId: null as string | null, name: [...btrim(ctx.session.owner!.name)].slice(0, 160).join("") }, ...ctx.store.all<Crew>("select * from crew where job_id = ? and active = 1", g.job_id).map((c) => ({ id: c.person, grantId: c.id, sourceInviteId: c.invite_id, name: c.name }))].filter((x) => x.id !== me(ctx)).sort((a, b) => (a.id < b.id ? -1 : 1));
    const { rows, nextCursor } = pageAfter(all, args.after, "Invalid mention target cursor"); return { items: rows.map(({ id, ...x }) => ({ userId: id, ...x })), nextCursor };
  } },
  "crewtalk.comment": { write: true, route: "person", again: still, run(ctx, args) {
    only(args, ["grantId", "taskId", "text", ...("mentions" in args ? ["mentions"] : [])], "Invalid mention comment fields"); const mentions = args.mentions ?? [], body = isPlain(args.text, 16_000) ? btrim(args.text) : ""; if (!Array.isArray(mentions) || mentions.length > 5) return refuse("22023", "Invalid mentions");
    const { g, t } = about(ctx, args, true), { store } = ctx, name = nameOf(ctx), service = jobOf(ctx, g.job_id)!.service, seen = new Set<string>(); if (size(body) < 1 || size(body) > 1000) refuse("22023", "Invalid comment identity");
    store.insert("crew_comments", { id: ctx.id, task_id: t.id, person: me(ctx), person_name: name, body, at: ctx.now });
    for (const m of mentions as unknown[]) {
      if (!isObject(m)) return refuse("22023", "Invalid mention target"); only(m, ["grantId", "sourceInviteId", "userId"], "Invalid mention target"); const { userId, grantId, sourceInviteId } = m;
      if (!isId(userId) || userId === me(ctx) || seen.has(userId) || ![grantId, sourceInviteId].every((v) => v === null || isId(v))) return refuse("22023", "Invalid mention identity"); seen.add(userId);
      const to = userId === ctx.owner ? null : store.one<Crew>("select * from crew where id = ? and job_id = ? and person = ? and active = 1 and invite_id = ?", grantId as string, g.job_id, userId, sourceInviteId as string) ?? refuse("40001", "Mention target changed"); if (!to && (grantId !== null || sourceInviteId !== null)) refuse("40001", "Mention target changed");
      const crew = { crew_id: to?.id ?? null, invite_id: to?.invite_id ?? null }; store.insert("crew_mentions", { comment_id: ctx.id, person: userId, name: to ? to.name : [...btrim(ctx.session.owner!.name)].slice(0, 160).join(""), ...crew });
      store.insert("crew_notices", { id: crypto.randomUUID(), person: userId, comment_id: ctx.id, job_id: g.job_id, task_id: t.id, actor: me(ctx), actor_name: name, ...crew, open_crew_id: to?.id ?? g.id, task_title: t.title, service, created_at: ctx.now });
    }
    return { comment: commentOut(ctx, store.one<Comment>("select * from crew_comments where id = ?", ctx.id)!) };
  } },
  /** Whether a comment was written, for a screen that lost the answer. */
  "crewtalk.proof": { write: false, route: "person", run(ctx, args) {
    only(args, ["actionId", "grantId", "taskId"], "Invalid comment"); about(ctx, args, true); const r = ctx.store.one<{ args: string; result: string }>("select args, result from receipts where person = ? and id = ? and command = 'crewtalk.comment'", me(ctx), uuid(args.actionId)), said = r && (JSON.parse(r.args) as Args);
    return r && said!.grantId === args.grantId && said!.taskId === args.taskId ? (JSON.parse(r.result) as object) : refuse("P0002", "Comment unavailable");
  } },
  "crewtalk.file": { write: false, route: "person", run(ctx, args) {
    only(args, ["fileId", "grantId", "open", "proof", "taskId"], "Invalid file query"); const { g, own, t } = about(ctx, args, args.proof === true), f = fileIn(ctx, t, args.fileId); if (!f) return refuse("P0002", "File unavailable");
    if (args.proof === true) mine(ctx, f, g, own); if (!f.ready && (args.open === true || args.proof !== true)) refuse("P0002", "File unavailable"); return args.open === true ? bytes(f as unknown as File) : { file: fileOut(f) };
  } },
  "crewtalk.reserve": { write: true, route: "person", again: still, run(ctx, args) {
    only(args, ["fileId", "grantId", "mimeType", "name", "rawSha256", "sha256", "sizeBytes", "sourceName", "taskId"], "Invalid upload fields"); const { mimeType: mime, name, sourceName, rawSha256, sha256, sizeBytes } = args, id = uuid(args.fileId), ext = mime === "application/pdf" ? "pdf" : "jpg", { store } = ctx;
    const named = (v: unknown): v is string => isPlain(v, 160) && v.length > 0 && !/[\u0000-\u001f\u007f-\u009f/\\]/.test(v); if ((mime !== "image/jpeg" && mime !== "application/pdf") || ![rawSha256, sha256].every((v) => typeof v === "string" && HASH.test(v)) || !isRevision(sizeBytes) || sizeBytes < 1 || sizeBytes > BYTES || !named(name) || !named(sourceName) || !name.endsWith(`.${ext}`)) return refuse("22023", "Invalid upload metadata");
    const { g, own, t } = about(ctx, args, true), before = fileIn(ctx, t, id);
    if (before) { if (before.person !== me(ctx)) refuse("42501", "Upload identity unavailable"); if (before.name !== name || before.source_name !== sourceName || before.mime !== mime || before.raw_sha256 !== rawSha256 || before.sha256 !== sha256 || before.size !== sizeBytes || before.crew_id !== g.id) refuse("22023", "Upload identity reused"); mine(ctx, before, g, own); return { file: fileOut(before), objectPath: before.object_key }; }
    if (store.one("select 1 x from files where id = ?", id)) refuse("42501", "Upload identity unavailable"); if (store.one<{ n: number }>("select count(*) n from files where entity = 'crew' and entity_id = ?", t.id)!.n >= MOST) refuse("54000", "Task file limit reached");
    store.insert("files", { id, entity: "crew", entity_id: t.id, name, mime, size: sizeBytes, sha256: sha256 as string, object_key: `${ctx.owner}/${id}.${ext}`, created_at: ctx.now });
    store.insert("crew_files", { file_id: id, job_id: g.job_id, person: me(ctx), person_name: nameOf(ctx), crew_id: g.id, invite_id: g.invite_id, source_name: sourceName, raw_sha256: rawSha256 as string }); const f = fileIn(ctx, t, id)!; return { file: fileOut(f), objectPath: f.object_key };
  } },
  "crewtalk.ready": { write: true, route: "person", again: still, run(ctx, args) {
    only(args, ["fileId", "grantId", "sha256", "taskId"], "Invalid upload"); const { g, own, t } = about(ctx, args, true), f = fileIn(ctx, t, args.fileId) ?? refuse("42501", "Access changed"); mine(ctx, f, g, own); if (f.sha256 !== args.sha256) refuse("22023", "Upload hash changed");
    ctx.store.run("update crew_files set ready = 1 where file_id = ?", f.id); return { file: fileOut(fileIn(ctx, t, f.id)!) };
  } },
  "crewtalk.file_rename": manage("rename"), "crewtalk.file_trash": manage("trash"), "crewtalk.file_restore": manage("restore"),

  /** The notices of whoever asks in this business, the last first; the list of all of them is made outside (database-crew.ts). */
  "crewtalk.inbox": { write: false, route: "question", run(ctx, args) {
    only(args, ["status"], "Invalid inbox"); if (args.status !== "all" && args.status !== "unread") refuse("22023", "Invalid inbox status"); const all = !ctx.store.opened() || ctx.session.person.disabled ? [] : ctx.store.all<Notice>("select * from crew_notices where person = ? order by created_at desc, id desc", me(ctx)).filter((n) => allowed(ctx, n)), unread = all.filter((n) => n.read_at === null);
    return { items: (args.status === "all" ? all : unread).map((n) => noticeOut(ctx, n)), unreadCount: unread.length };
  } },
  "crewtalk.open": { write: false, route: "person", run(ctx, args) { only(args, ["noticeId"], "Invalid notice"); const n = noticeFor(ctx, args.noticeId); about(ctx, { grantId: n.open_crew_id, taskId: n.task_id }, false); return { grantId: n.open_crew_id, taskId: n.task_id }; } },
  "crewtalk.mark_read": { write: true, route: "person", again(ctx, args) { noticeFor(ctx, args.noticeId); }, run(ctx, args) {
    only(args, ["noticeId"], "Invalid notice action"); const n = noticeFor(ctx, args.noticeId); ctx.store.run("update crew_notices set read_at = coalesce(read_at, ?) where id = ?", ctx.now, n.id); return { noticeId: n.id, readAt: iso(n.read_at ?? ctx.now) };
  } },
  /** `null`: that change was not of this business. */
  "crewtalk.marked": { write: false, route: "question", run(ctx, args) {
    only(args, ["actionId"], "Invalid notice action"); if (!ctx.store.opened()) return null; const r = ctx.store.one<{ args: string; result: string }>("select args, result from receipts where person = ? and id = ? and command = 'crewtalk.mark_read'", me(ctx), uuid(args.actionId)); if (!r) return null; noticeFor(ctx, (JSON.parse(r.args) as Args).noticeId); return JSON.parse(r.result) as object;
  } },
});
export const dropCrew = (ctx: Pick<Context, "store" | "now">, person: string) => {
  const { store } = ctx; for (const { id } of store.all<{ id: string }>("select id from crew where person = ?", person)) store.insert("outbox", { topic: "crew", key: id, value: "null", at: ctx.now });
  store.run("update crew set active = 0, revision = revision + 1, updated_at = ? where person = ? and active = 1", ctx.now, person); for (const t of ["crew_notices", "file_mention_notices"]) store.run(`delete from ${t} where person = ?`, person); store.run("update crew_invites set accepted_by = null where accepted_by = ?", person);
};
