import { commands, type Args, type Context } from "./command";
import { refuse } from "./errors";
import { btrim, ids, isPlain, only, size, uuid } from "./input";
import { FILES, type File } from "./jobfiles";
import { md5 } from "./md5";
import { iso } from "./store";

// What is said about a task, with who is mentioned, and the files of its job that go with it (pro_task_center_detail_read, _comment_add, _comment_change, _file_link). A
// comment is never erased: what it said before stays written, and one that was taken back is shown without its words. Only who wrote it and the owner may touch it.

const SHOWN = 30, FILES_OF_ONE = 20, SEE = ["GET", "/api/pro/task-center-detail"] as const, PUT = ["POST", "/api/pro/task-center-detail"] as const;
type Comment = { id: string; job_id: string; task_id: string; author: string; author_name: string; body: string; mentions: string; created_at: number; edited_at: number | null; deleted_at: number | null };
type Person = { key: string; personId: string; name: string; role: string };
const me = (ctx: Context) => ctx.session.person.id;
/** The id that the database gives to something that is born of an action (pro_ops_uuid). */
export function bornOf(seed: string): string { const h = md5(seed); return `${h.slice(0, 8)}-${h.slice(8, 12)}-4${h.slice(13, 16)}-${"89ab"[parseInt(h.slice(16, 18), 16) % 4]}${h.slice(17, 20)}-${h.slice(20)}`; }
/** Who works here, with the owner first. */
function people(ctx: Context): Person[] {
  const cut = (v: string) => [...v].slice(0, 160).join(""), as = (personId: string, name: string, role: string) => ({ key: `person:${personId}`, personId, name, role });
  return [as(ctx.owner, cut(btrim(ctx.session.owner?.name ?? "")) || "Propietario", "owner"), ...ctx.store.all<{ person: string; name: string; email: string; role: string }>("select person, name, email, role from members where active = 1 order by lower(name), id").map((m) => as(m.person, cut(btrim(m.name) || m.email || "Integrante"), m.role))];
}
const nameHere = (ctx: Context) => people(ctx).find((p) => p.personId === me(ctx))?.name ?? "Integrante";
function taskIn(ctx: Context, args: Args): { job: string; task: string } {
  const task = uuid(args.taskId), job = typeof args.workId === "string" ? args.workId : refuse("22023", "Invalid task");
  return ctx.store.one("select 1 x from job_tasks where id = ? and job_id = ? and archived = 0", task, job) ? { job, task } : refuse("22023", "Task not found");
}
const said = (v: unknown): string => { const text = isPlain(v, 5000) ? btrim(v) : ""; return size(text) >= 1 && size(text) <= 1000 && !/[\u0001-\u0008\u000b\u000c\u000e-\u001f]/.test(text) ? text : refuse("22023", "Invalid comment"); };
const fileOut = (f: File) => ({ fileId: f.id, name: f.name, mimeType: f.mime, sizeBytes: f.size });

function touch(ctx: Context, args: Args, kind: "edit" | "delete", words: string | null) {
  const { job, task } = taskOf(args), id = uuid(args.commentId), c = ctx.store.one<Comment>("select * from task_comments where id = ? and task_id = ? and job_id = ?", id, task, job) ?? refuse("22023", "Comment not found");
  if (c.author !== me(ctx) && !ctx.who!.owner) refuse("42501", "Forbidden"); if (c.deleted_at !== null) refuse("40001", "Comment changed"); if (words === c.body) refuse("22023", "Nothing to change");
  ctx.store.run("insert into task_comment_versions(comment_id, rev, kind, body, person, at) select ?1, coalesce(max(rev), 0) + 1, ?2, ?3, ?4, ?5 from task_comment_versions where comment_id = ?1", id, kind, c.body, me(ctx), ctx.now);
  if (words === null) ctx.store.run("update task_comments set deleted_at = ?, deleted_by = ? where id = ?", ctx.now, me(ctx), id); else ctx.store.run("update task_comments set body = ?, edited_at = ? where id = ?", words, ctx.now, id);
  return { action: kind, commentId: id, taskId: task };
}
/** The task of a comment that is already there: it may have been put away since. */
const taskOf = (args: Args) => ({ task: uuid(args.taskId), job: typeof args.workId === "string" ? args.workId : refuse("22023", "Invalid comment") });

export const taskdetail = commands({
  "task_detail.read": { write: false, route: SEE, run(ctx, args) {
    only(args, ["taskId", "workId"], "Invalid task query"); const { job, task } = taskIn(ctx, args), { store } = ctx, linked = store.all<{ file_id: string; name: string; at: number }>("select file_id, linked_by_name name, linked_at at from task_files where task_id = ? and unlinked_at is null", task), files = new Map(store.all<File>(`${FILES} where f.entity = 'job' and f.entity_id = ? order by f.created_at desc, f.id`, job).map((f) => [f.id, f]));
    return {
      workId: job, taskId: task, people: people(ctx),
      comments: store.all<Comment>("select * from task_comments where task_id = ? order by created_at desc, id desc limit ?", task, SHOWN).map((c) => { const gone = c.deleted_at !== null; return { id: c.id, authorName: c.author_name, body: gone ? "" : c.body, mentions: gone ? [] : JSON.parse(c.mentions), at: iso(c.created_at), edited: c.edited_at !== null, deleted: gone, canManage: !gone && (c.author === me(ctx) || ctx.who!.owner) }; }),
      files: linked.sort((a, b) => b.at - a.at || (a.file_id < b.file_id ? -1 : 1)).flatMap((l) => { const f = files.get(l.file_id); return f ? [{ ...fileOut(f), linkedByName: l.name, linkedAt: iso(l.at) }] : []; }),
      available: [...files.values()].filter((f) => f.ready === 1 && !linked.some((l) => l.file_id === f.id)).slice(0, FILES_OF_ONE).map(fileOut),
    };
  } },
  "task_detail.comment": { write: true, route: PUT, run(ctx, args) {
    only(args, ["mentions", "taskId", "text", "workId"], "Invalid comment"); const body = said(args.text); if (!Array.isArray(args.mentions) || args.mentions.length > 5) refuse("22023", "Invalid comment");
    const { job, task } = taskIn(ctx, args), all = people(ctx), who = args.mentions as unknown[], called = (who.length ? ids(who, 5) : []).map((id) => { const p = all.find((x) => x.personId === id) ?? refuse("22023", "Invalid mention"); return { personId: id, name: p.name }; }); if (new Set(called.map((m) => m.personId)).size !== who.length) refuse("22023", "Invalid mention");
    const id = bornOf(`${ctx.id}:comment`), author = nameHere(ctx); ctx.store.insert("task_comments", { id, job_id: job, task_id: task, author: me(ctx), author_name: author, body, mentions: JSON.stringify(called), created_at: ctx.now });
    // It is told as a task of theirs: what each one chose about those is respected.
    for (const { personId } of called) if (personId !== me(ctx)) ctx.store.insert("notices", { id: crypto.randomUUID(), person: personId, event: "task_assigned", source_key: `mention:${id}`, title: [...`${author} lo mencionó en una tarea`].slice(0, 200).join(""), body: [...body].slice(0, 400).join(""), link: JSON.stringify({ tab: "pro_agenda", cita: job, vistaTrabajo: "tasks" }), created_at: ctx.now });
    return { comment: { id, authorName: author, body, mentions: called, at: iso(ctx.now) } };
  } },
  "task_detail.edit": { write: true, route: PUT, run(ctx, args) { only(args, ["commentId", "taskId", "text", "workId"], "Invalid comment"); return touch(ctx, args, "edit", said(args.text)); } },
  "task_detail.delete": { write: true, route: PUT, run(ctx, args) { only(args, ["commentId", "taskId", "workId"], "Invalid comment"); return touch(ctx, args, "delete", null); } },
  /** The file is not copied: it is the one of the job. */
  "task_detail.link": { write: true, route: PUT, run(ctx, args) {
    only(args, ["fileId", "taskId", "workId"], "Invalid link"); const fileId = uuid(args.fileId), { job, task } = taskIn(ctx, args), { store } = ctx;
    if (!store.one("select 1 x from files f join job_files j on j.file_id = f.id where f.id = ? and f.entity = 'job' and f.entity_id = ? and j.ready = 1", fileId, job)) refuse("22023", "File not available");
    if (store.one<{ n: number }>("select count(*) n from task_files where task_id = ? and unlinked_at is null", task)!.n >= FILES_OF_ONE) refuse("54000", "Too many files");
    store.run("insert into task_files(task_id, file_id, job_id, linked_by, linked_by_name, linked_at) values(?, ?, ?, ?, ?, ?) on conflict(task_id, file_id) do update set unlinked_at = null, unlinked_by = null, linked_by = excluded.linked_by, linked_by_name = excluded.linked_by_name, linked_at = excluded.linked_at where unlinked_at is not null", task, fileId, job, me(ctx), nameHere(ctx), ctx.now);
    return { action: "link", taskId: task, fileId };
  } },
  "task_detail.unlink": { write: true, route: PUT, run(ctx, args) {
    only(args, ["fileId", "taskId", "workId"], "Invalid link"); const fileId = uuid(args.fileId), { task } = taskIn(ctx, args); if (!ctx.store.one("select 1 x from task_files where task_id = ? and file_id = ? and unlinked_at is null", task, fileId)) refuse("40001", "Link changed");
    ctx.store.run("update task_files set unlinked_at = ?, unlinked_by = ? where task_id = ? and file_id = ?", ctx.now, me(ctx), task, fileId); return { action: "unlink", taskId: task, fileId };
  } },
});
