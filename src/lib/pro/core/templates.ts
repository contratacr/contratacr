import { commands, event, type Args, type Context } from "./command";
import { refuse } from "./errors";
import { DAY, receives } from "./hours";
import { btrim, day, isId, isObject, isPlain, isRevision, only, size, uuid } from "./input";
import { jobOf } from "./jobs";
import { within } from "./opportunity";
import { dayInCostaRica } from "./store";
import { bornOf } from "./taskdetail";
import { changeTask, createTask, jobFor, pageOf, type Task } from "./work";

// The lists of tasks that a business uses in one job and another (pro_task_templates_*, pro_task_template_*): written by hand or taken from tasks that are there, put away,
// and applied to a job, where each row becomes a task like any other (work.ts), all of them or none.

type Template = { id: string; name: string; notes: string; revision: number; archived: number };
type Row = { id: string; title: string; details: string; assignee: string; due_offset: number | null };
const MOST = 100, MOST_TASKS = 500;
const templateOf = (ctx: Context, id: string) => ctx.store.one<Template>("select * from task_templates where id = ?", id);
const rowsOf = (ctx: Context, id: string) => ctx.store.all<Row>("select id, title, details, assignee, due_offset from task_template_rows where template_id = ? order by position", id);
const tagsOf = (ctx: Context, id: string) => ctx.store.all<{ tag: string }>("select tag from task_template_tags where template_id = ? order by key", id).map((t) => t.tag);
const summary = (ctx: Context, t: Template) => { const tags = tagsOf(ctx, t.id); return { id: t.id, name: t.name, notes: t.notes, revision: t.revision, archived: t.archived === 1, count: ctx.store.one<{ n: number }>("select count(*) n from task_template_rows where template_id = ?", t.id)!.n, ...(tags.length && { tags }) }; };
const detail = (ctx: Context, t: Template) => ({ ...summary(ctx, t), rows: rowsOf(ctx, t.id).map((r) => ({ id: r.id, title: r.title, details: r.details, assignee: r.assignee, dueOffset: r.due_offset })) });
/** Only a business that has its public profile, as today. */
function open(ctx: Context): void { if (!receives(ctx)) refuse("42501", "Forbidden"); }
const revisionIn = (v: unknown, least: number) => (isRevision(v) && v >= least && v < 2147483647 ? v : refuse("22023", "Invalid template revision"));
const changed = () => refuse("40001", "Template changed");

function saved(ctx: Context, action: string, id: string, before: unknown, more: object = {}) { const t = templateOf(ctx, id)!; event(ctx, action, "task_template", id, before, detail(ctx, t), ctx.id); return { action, template: summary(ctx, t), ...more }; }
/** The one that is changed or made, as whoever asks saw it. */
function toWrite(ctx: Context, id: string, revision: number, makes: boolean): Template | undefined {
  const t = templateOf(ctx, id); if (t ? revision === 0 || t.revision !== revision : false) changed(); if (!t && (revision !== 0 || !makes)) refuse("42501", "Template unavailable"); return t;
}
function put(ctx: Context, id: string, before: Template | undefined, name: string, notes: string, rows: Row[]): void {
  const { store } = ctx; if (before) store.run("update task_templates set name = ?, notes = ?, revision = revision + 1 where id = ?", name, notes, id); else store.insert("task_templates", { id, name, notes });
  store.run("delete from task_template_rows where template_id = ?", id); rows.forEach((r, position) => store.insert("task_template_rows", { template_id: id, position, ...r }));
}
function named(args: Args): { name: string; notes: string } {
  const { name, notes } = args; if (!isPlain(name, 16_000) || !isPlain(notes, 16_000)) return refuse("22023", "Invalid template text"); const v = { name: btrim(name), notes: btrim(notes) }; return size(v.name) >= 1 && size(v.name) <= 80 && size(v.notes) <= 1000 ? v : refuse("22023", "Invalid template text");
}
const once = (seen: Set<string>, id: string, message: string) => { if (seen.has(id)) refuse("22023", message); seen.add(id); return id; };
function written(v: unknown): Row[] {
  if (!Array.isArray(v) || v.length < 1 || v.length > MOST) return refuse("22023", "Invalid template definition"); const seen = new Set<string>();
  return v.map((r: unknown) => {
    if (!isObject(r)) return refuse("22023", "Invalid template row"); only(r, ["assignee", "details", "dueOffset", "id", "title"], "Invalid template row"); const { title, details, assignee, dueOffset } = r;
    if (![title, details, assignee].every((t) => isPlain(t, 16_000)) || (dueOffset !== null && (!Number.isSafeInteger(dueOffset) || Math.abs(dueOffset as number) > 99_999))) return refuse("22023", "Invalid template row");
    return { id: once(seen, uuid(r.id), "Repeated template row"), title: btrim(title as string), details: btrim(details as string), assignee: btrim(assignee as string), due_offset: dueOffset as number | null };
  });
}
const COPIES = ["includeDetails", "includeDueDates", "includeManual"];
/** The day on which a job starts, to count from it when each of its tasks was due. */
function startOf(ctx: Context, job: string): string {
  const { starts } = jobOf(ctx, job)!, at = /^\d{4}-\d{2}-\d{2}T.*(Z|[+-]\d{2}:\d{2})$/.test(starts) && starts.length <= 80 ? Date.parse(starts) : NaN, on = /^\d{4}-\d{2}-\d{2}$/.test(starts) ? starts : Number.isNaN(at) ? refuse("22023", "Source job start date is invalid; disable due dates to copy text only") : dayInCostaRica(at);
  return on >= "1900-01-01" && on <= "2100-12-31" ? on : refuse("22023", "Source job start date outside range");
}
/** Rows from tasks that are there, each one as whoever asks saw it. */
function taken(ctx: Context, args: Args): Row[] {
  const { selected, includeDetails = false, includeManual = false, includeDueDates = true } = args, seen = new Set<string>();
  if (!Array.isArray(selected) || selected.length < 1 || selected.length > MOST || [includeDetails, includeManual, includeDueDates].some((v) => typeof v !== "boolean")) return refuse("22023", "Invalid template selection");
  const refs = selected.map((r: unknown) => {
    if (!isObject(r)) return refuse("22023", "Invalid selected task"); only(r, ["revision", "taskId", "workId"], "Invalid selected task"); const { workId, revision } = r; if (!isPlain(workId, 160) || !workId || !isRevision(revision) || revision < 1) return refuse("22023", "Invalid selected task");
    return { workId, revision, taskId: once(seen, uuid(r.taskId), "Repeated capture task") };
  });
  for (const r of refs) jobFor(ctx, r.workId);
  return refs.map((r) => {
    const t = ctx.store.one<Task>("select * from job_tasks where id = ? and job_id = ? and archived = 0", r.taskId, r.workId) ?? refuse("42501", "Source task unavailable"); if (t.revision !== r.revision) refuse("40001", "Source task changed");
    const offset = includeDueDates && t.due !== null ? (Date.parse(t.due) - Date.parse(startOf(ctx, r.workId))) / DAY : null; if (offset !== null && Math.abs(offset) > 80_000) refuse("22023", "Source date offset outside range");
    return { id: crypto.randomUUID(), title: btrim(t.title), details: includeDetails ? btrim(t.details) : "", assignee: includeManual ? btrim(t.assignee) : "", due_offset: offset };
  });
}
/** What a template would leave in a job: its tasks, with their days. */
function preview(ctx: Context, id: string, workId: unknown, startDate: unknown) {
  if (!isPlain(workId, 160) || !workId) return refuse("42501", "Job unavailable"); const job = jobOf(ctx, workId) ?? refuse("42501", "Job unavailable"); if (job.cancelled) refuse("40001", "Target work cancelled"); const t = templateOf(ctx, id) ?? refuse("42501", "Template unavailable"); if (t.archived) refuse("40001", "Template archived");
  const start = day(startDate ?? null), rows = rowsOf(ctx, id), existing = ctx.store.one<{ n: number }>("select count(*) n from job_tasks where job_id = ?", job.id)!.n; if (existing + rows.length > MOST_TASKS) refuse("40001", "Target task capacity changed");
  const items = rows.map((r) => {
    if (r.due_offset === null) return { ...r, due: null }; if (start === null) return refuse("22023", "Start date required"); const due = new Date(Date.parse(start) + r.due_offset * DAY), text = Number.isNaN(due.getTime()) ? "" : due.toISOString().slice(0, 10);
    return text >= "1900-01-01" && text <= "2100-12-31" && text.length === 10 ? { ...r, due: text } : refuse("22023", "Resulting task date outside range");
  });
  if (!items.length) refuse("22023", "Template rows unavailable"); return { t, job: job.id, start, existing, items };
}
const distinct = (v: unknown): string[] => (Array.isArray(v) && v.length >= 1 && v.length <= MOST && v.every(isId) && new Set(v).size === v.length ? v : refuse("22023", "Invalid task identities"));
/** Each row of a template, a new task of the job. The key of each one was chosen by whoever asks, so that asking again does not repeat them. */
function apply(ctx: Context, args: Args) {
  only(args, ["newTaskIds", "revision", "startDate", "taskActionIds", "templateId", "workId"], "Invalid template application"); const ids = distinct(args.newTaskIds), keys = distinct(args.taskActionIds), id = uuid(args.templateId), revision = revisionIn(args.revision, 1); if (keys.length !== ids.length) refuse("22023", "Invalid task identities");
  jobFor(ctx, args.workId); const now = templateOf(ctx, id) ?? refuse("42501", "Template unavailable"); if (now.revision !== revision || now.archived) changed(); const { t, job, items, existing } = preview(ctx, id, args.workId, args.startDate); if (items.length !== ids.length) refuse("40001", "Template task count changed");
  const used = JSON.stringify([ids, keys]); if (ctx.store.one("select 1 x from job_tasks where id in (select value from json_each(?1, '$[0]')) union all select 1 from events where entity = 'job_task' and id in (select value from json_each(?1, '$[1]')) limit 1", used)) refuse("40001", "Task identity already used");
  items.forEach((r, n) => createTask(ctx, job, ids[n], { title: r.title, details: r.details, assignee: r.assignee, due: r.due }, keys[n])); event(ctx, "apply", "task_template", id, { template: detail(ctx, t), existingCount: existing }, null, ctx.id);
  return { action: "apply", templateId: id, templateRevision: t.revision, workId: job, taskIds: ids };
}

const SEE = ["GET", "/api/pro/task-templates"] as const, PUT = ["POST", "/api/pro/task-templates"] as const, APPLY = ["POST", "/api/pro/task-templates-apply"] as const;
const shelve = (action: "archive" | "restore") => ({ write: true, route: PUT, run(ctx: Context, args: Args) {
  open(ctx); only(args, ["revision", "templateId"], "Invalid template status action"); const id = uuid(args.templateId), t = toWrite(ctx, id, revisionIn(args.revision, 1), false)!, archived = Number(action === "archive"); if (t.archived === archived) refuse("40001", "Template status changed");
  const before = detail(ctx, t); ctx.store.run("update task_templates set archived = ?, revision = revision + 1 where id = ?", archived, id); return saved(ctx, action, id, before);
} });
export const templates = commands({
  "templates.list": { write: false, route: SEE, run(ctx, args) {
    open(ctx); within(args, ["after", "q", "status"]); const { status = "active", q = "", after = null } = args; if ((status !== "active" && status !== "archived") || !isPlain(q, 100)) return refuse("22023", "Invalid template list query"); const words = btrim(q).toLowerCase();
    const all = ctx.store.all<Template>("select * from task_templates where archived = ? order by id", Number(status === "archived")).filter((t) => !words || [t.name, t.notes, ...tagsOf(ctx, t.id)].some((v) => v.toLowerCase().includes(words))), from = after === null ? null : uuid(after); if (from !== null && !all.some((t) => t.id === from)) refuse("22023", "Template cursor changed");
    const { rows, nextCursor } = pageOf(from === null ? all : all.filter((t) => t.id > from)); return { items: rows.map((t) => summary(ctx, t)), nextCursor };
  } },
  "templates.read": { write: false, route: SEE, run(ctx, args) { open(ctx); only(args, ["templateId"], "Invalid template detail query"); return { template: detail(ctx, templateOf(ctx, uuid(args.templateId)) ?? refuse("P0002", "Template unavailable")) }; } },
  "templates.preview": { write: false, route: SEE, run(ctx, args) {
    open(ctx); only(args, ["startDate", "templateId", "workId"], "Invalid template preview"); const { t, job, start, existing, items } = preview(ctx, uuid(args.templateId), args.workId, args.startDate);
    return { template: summary(ctx, t), workId: job, startDate: start, existingCount: existing, rows: items.map((r) => ({ id: r.id, title: r.title, details: r.details, assignee: r.assignee, dueDate: r.due })) };
  } },
  "templates.save": { write: true, route: PUT, run(ctx, args) {
    open(ctx); only(args, ["name", "notes", "revision", "rows", "templateId"], "Invalid template definition"); const id = uuid(args.templateId), revision = revisionIn(args.revision, 0), { name, notes } = named(args), t = toWrite(ctx, id, revision, true); if (t?.archived) changed();
    const before = t ? detail(ctx, t) : null; put(ctx, id, t, name, notes, written(args.rows)); return saved(ctx, "save", id, before);
  } },
  "templates.capture": { write: true, route: PUT, run(ctx, args) {
    open(ctx); within(args, ["name", "notes", "revision", "selected", "templateId", ...COPIES]); const id = uuid(args.templateId); if (args.revision !== 0) refuse("22023", "Invalid template revision"); const { name, notes } = named(args), rows = taken(ctx, args), t = toWrite(ctx, id, 0, true); put(ctx, id, t, name, notes, rows); return saved(ctx, "capture", id, null);
  } },
  "templates.archive": shelve("archive"), "templates.restore": shelve("restore"),
  "templates.append": { write: true, route: PUT, run(ctx, args) {
    open(ctx); within(args, ["revision", "selected", "templateId", ...COPIES]); const id = uuid(args.templateId), revision = revisionIn(args.revision, 1), more = taken(ctx, args), t = templateOf(ctx, id) ?? refuse("42501", "Template unavailable"); if (t.revision !== revision || t.archived) changed(); const before = detail(ctx, t); if (before.rows.length + more.length > MOST) refuse("22023", "Template would exceed 100 tasks");
    more.forEach((r, n) => ctx.store.insert("task_template_rows", { template_id: id, position: before.rows.length + n, ...r })); ctx.store.run("update task_templates set revision = revision + 1 where id = ?", id); return saved(ctx, "append", id, before, { added: more.length });
  } },
  "templates.tags": { write: true, route: PUT, run(ctx, args) {
    open(ctx); only(args, ["revision", "tags", "templateId"], "Invalid template tags"); const { tags } = args, id = uuid(args.templateId), revision = revisionIn(args.revision, 1); if (!Array.isArray(tags) || tags.length > 8) return refuse("22023", "Invalid template tags"); const t = templateOf(ctx, id) ?? refuse("42501", "Template unavailable"); if (t.revision !== revision || t.archived) changed();
    const before = detail(ctx, t), seen = new Set<string>(), all = tags.map((v: unknown) => { const tag = isPlain(v, 1000) ? btrim(v) : ""; if (size(tag) < 1 || size(tag) > 30 || /[\u0000-\u001f\u007f-\u009f]/.test(tag)) refuse("22023", "Invalid tag"); return { tag, key: once(seen, tag.toLowerCase(), "Repeated tag") }; });
    ctx.store.run("delete from task_template_tags where template_id = ?", id); for (const v of all) ctx.store.insert("task_template_tags", { template_id: id, ...v }); ctx.store.run("update task_templates set revision = revision + 1 where id = ?", id); return saved(ctx, "tags", id, before);
  } },
  "templates.apply": { write: true, route: PUT, run(ctx, args) { open(ctx); return apply(ctx, args); } },
  /** The same, with who does each thing in this job instead of the name that the template says. */
  "templates.apply_mapped": { write: true, route: APPLY, run(ctx, args) {
    open(ctx); const { assigneeMap: to, ...rest } = args; if (!isObject(to)) return refuse("22023", "Invalid mapped application"); const names = Object.entries(to); if (names.length > 20 || names.some(([k, v]) => size(k) < 1 || size(k) > 160 || !isPlain(v, 16_000) || size(btrim(v)) > 160)) return refuse("22023", "Invalid assignee mapping");
    const applied = apply(ctx, rest); let mapped = 0;
    for (const id of applied.taskIds) {
      const t = ctx.store.one<Task>("select * from job_tasks where id = ?", id)!, name = btrim(t.assignee), target = name && Object.hasOwn(to, name) ? btrim(to[name] as string) : name;
      if (target !== name) { changeTask(ctx, { workId: t.job_id, taskId: id, revision: t.revision }, "update", () => true, { assignee: target }, bornOf(`pro-task-template-map:${ctx.id}:${id}`)); mapped++; }
    }
    return { action: "apply_mapped", applied, mapped };
  } },
});
