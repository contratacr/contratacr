import { commands, event, type Args, type Context } from "./command";
import { refuse } from "./errors";
import { isRevision, only, uuid } from "./input";
import { bytes, FILES, type File } from "./jobfiles";
import { md5 } from "./md5";
import { askedBy, mayShow } from "./showing";
import { iso } from "./store";
import { changeTask, createTask, jobFor, taskFields, type Task } from "./work";

// What is left to finish in a job (pro_work_punchlist_*, pro_work_punch_image): tasks of the job like any other (work.ts), with a photo that some of them need before they are
// done, and that whoever asked for the job sees when the business shows it.

type Item = { task_id: string; job_id: string; photo_file_id: string | null; photo_required: number; revision: number; created_at: number; updated_at: number };
type Listed = Item & Pick<Task, "title" | "details" | "assignee" | "due" | "status" | "archived"> & { task_revision: number; task_updated: number; photo: string | null; photo_name: string | null };
const MOST = 500, PHOTO = "select f.id, f.name from files f join job_files j on j.file_id = f.id and j.ready = 1 where f.mime = 'image/jpeg' and f.entity = 'job'";
const LIST = `select p.*, t.title, t.details, t.assignee, t.due, t.status, t.archived, t.revision task_revision, t.updated_at task_updated, f.id photo, f.name photo_name from punch_items p join job_tasks t on t.id = p.task_id left join (${PHOTO}) f on f.id = p.photo_file_id`;
const itemOf = (ctx: Context, job: string, task: string) => ctx.store.one<Listed>(`${LIST} where p.job_id = ? and p.task_id = ?`, job, task);
const listOf = (ctx: Context, job: string) => ctx.store.all<Listed>(`${LIST} where p.job_id = ? and t.archived = 0 order by t.due is null, t.due, p.created_at, p.task_id limit ${MOST}`, job);
const counts = (all: Listed[]) => ({ total: all.length, done: all.filter((i) => i.status === "done").length });
const out = (i: Listed) => ({
  taskId: i.task_id, workId: i.job_id, title: i.title, details: i.details, assignee: i.assignee, dueDate: i.due, status: i.status, archived: i.archived === 1, taskRevision: i.task_revision, revision: i.revision,
  photoRequired: i.photo_required === 1, photoFileId: i.photo, photoName: i.photo_name, createdAt: iso(i.created_at), updatedAt: iso(Math.max(i.updated_at, i.task_updated)),
});
/** The change of the task that goes inside one of these has a key of its own, always the same. */
const inner = (id: string) => { const h = md5(`pro-punch:${id}`); return `${h.slice(0, 8)}-${h.slice(8, 12)}-4${h.slice(13, 16)}-8${h.slice(17, 20)}-${h.slice(20)}`; };
const from1 = (v: unknown) => (isRevision(v) && v > 0 && v < 2147483647 ? v : refuse("22023", "Invalid revision"));

function saved(ctx: Context, action: string, job: string, task: string, before: Listed | null) {
  const item = out(itemOf(ctx, job, task)!); event(ctx, action, "punch_item", task, before && out(before), item, ctx.id); return { item };
}
function photoIn(ctx: Context, args: Args): { photo_file_id: string | null; photo_required: number } {
  const { photoFileId: id, photoRequired } = args; if (typeof photoRequired !== "boolean") return refuse("22023", "Invalid punch photo"); const photo = id === null ? null : uuid(id); jobFor(ctx, args.workId);
  if (photo !== null && !ctx.store.one(`${PHOTO} and f.id = ? and f.entity_id = ?`, photo, args.workId as string)) refuse("22023", "Photo unavailable");
  return { photo_file_id: photo, photo_required: Number(photoRequired) };
}
function room(ctx: Context, job: string): void { if (ctx.store.one<{ n: number }>("select count(*) n from punch_items where job_id = ?", job)!.n >= MOST) refuse("54000", "Punch list limit reached"); }
const there = (ctx: Context, args: Args): Listed => { const job = jobFor(ctx, args.workId).id; return itemOf(ctx, job, args.taskId as string) ?? refuse("42501", "Punch item unavailable"); };

const SEE = ["GET", "/api/pro/work-punchlist"] as const, PUT = ["POST", "/api/pro/work-punchlist"] as const, WORDS = ["assignee", "details", "dueDate", "photoFileId", "photoRequired", "taskId", "title", "workId"];
/** Done, open again or put away: as the task, which is who refuses it. */
const moved = (action: "complete" | "reopen" | "archive", may: (t: Task) => boolean, patch: Partial<Task>) => ({ write: true, route: PUT, run(ctx: Context, args: Args) {
  only(args, ["taskId", "taskRevision", "workId"], "Invalid punch item fields"); uuid(args.taskId); const revision = from1(args.taskRevision), before = there(ctx, args);
  if (action === "complete" && before.photo_required && before.photo === null) refuse("22023", "Photo required before completing");
  changeTask(ctx, { workId: args.workId, taskId: args.taskId, revision }, action, may, patch, inner(ctx.id)); return saved(ctx, action, before.job_id, before.task_id, before);
} });
export const punchlist = commands({
  "punchlist.read": { write: false, route: SEE, run(ctx, args) {
    only(args, ["workId"], "Invalid punch list query"); const job = jobFor(ctx, args.workId, "P0002").id, all = listOf(ctx, job);
    // Open tasks that may be moved here.
    const candidates = ctx.store.all<{ id: string; title: string }>("select id, title from job_tasks t where job_id = ? and archived = 0 and status = 'open' and not exists(select 1 from punch_items where task_id = t.id) order by title, id limit 50", job);
    return { workId: job, items: all.map(out), counts: counts(all), candidates, showPunchlist: mayShow(ctx, job, "showPunchlist") };
  } },
  "punchlist.create": { write: true, route: PUT, run(ctx, args) {
    only(args, WORDS, "Invalid punch item fields"); uuid(args.taskId); const photo = photoIn(ctx, args), job = args.workId as string, task = args.taskId as string; room(ctx, job);
    createTask(ctx, job, task, taskFields(args), inner(ctx.id)); ctx.store.insert("punch_items", { task_id: task, job_id: job, ...photo, created_at: ctx.now, updated_at: ctx.now }); return saved(ctx, "create", job, task, null);
  } },
  "punchlist.update": { write: true, route: PUT, run(ctx, args) {
    only(args, [...WORDS, "revision", "taskRevision"], "Invalid punch item fields"); uuid(args.taskId); const revision = from1(args.taskRevision), own = from1(args.revision), photo = photoIn(ctx, args), before = there(ctx, args); if (before.revision !== own) refuse("40001", "Punch item changed");
    changeTask(ctx, { workId: args.workId, taskId: args.taskId, revision }, "update", (t) => !t.archived, taskFields(args), inner(ctx.id));
    ctx.store.run("update punch_items set photo_file_id = ?, photo_required = ?, revision = revision + 1, updated_at = ? where task_id = ?", photo.photo_file_id, photo.photo_required, ctx.now, before.task_id); return saved(ctx, "update", before.job_id, before.task_id, before);
  } },
  "punchlist.complete": moved("complete", (t) => !t.archived && t.status === "open", { status: "done" }),
  "punchlist.reopen": moved("reopen", (t) => !t.archived && t.status === "done", { status: "open" }),
  "punchlist.archive": moved("archive", (t) => !t.archived, { archived: 1 }),
  /** A task that is there already, moved to this list. */
  "punchlist.mark": { write: true, route: PUT, run(ctx, args) {
    only(args, ["taskId", "workId"], "Invalid punch item fields"); const task = uuid(args.taskId), job = jobFor(ctx, args.workId).id, t = ctx.store.one<Task>("select * from job_tasks where id = ? and job_id = ?", task, job) ?? refuse("42501", "Task unavailable");
    if (t.archived) refuse("22023", "Restore task first"); if (itemOf(ctx, job, task)) refuse("40001", "Already in punch list"); room(ctx, job);
    ctx.store.insert("punch_items", { task_id: task, job_id: job, created_at: ctx.now, updated_at: ctx.now }); return saved(ctx, "mark", job, task, null);
  } },
  "punchlist.image": { write: false, route: SEE, run(ctx, args) { only(args, ["taskId"], "Invalid image query"); return picture(ctx, uuid(args.taskId), null); } },

  // For whoever asked for the job: only while the business shows it.
  "bookings.punchlist": { write: false, route: "client", run(ctx, args) {
    only(args, ["requestId"], "Invalid punch list query"); const { job, agreed } = askedBy(ctx, args.requestId); if (!agreed || !mayShow(ctx, job, "showPunchlist")) return { visible: false };
    const all = listOf(ctx, job); return { visible: true, items: all.map((i) => ({ id: i.task_id, title: i.title, status: i.status, dueDate: i.due, hasPhoto: i.photo !== null })), counts: counts(all) };
  } },
  "bookings.punch_image": { write: false, route: "client", run(ctx, args) {
    only(args, ["requestId", "taskId"], "Invalid image query"); const task = uuid(args.taskId), { job, agreed } = askedBy(ctx, args.requestId); return agreed && mayShow(ctx, job, "showPunchlist") ? picture(ctx, task, job) : refuse("P0002", "Image unavailable");
  } },
});
function picture(ctx: Context, task: string, job: string | null) {
  const p = ctx.store.one<Item>("select p.* from punch_items p join job_tasks t on t.id = p.task_id and t.archived = 0 where p.task_id = ?", task), f = p?.photo_file_id && (job === null || p.job_id === job) ? ctx.store.one<File>(`${FILES} where f.id = ? and j.ready = 1 and f.mime = 'image/jpeg'`, p.photo_file_id) : undefined;
  if (!f) return refuse("P0002", "Image unavailable"); const { objectPath, mimeType, sizeBytes, sha256 } = bytes(f); return { objectPath, mimeType, sizeBytes, sha256 };
}
