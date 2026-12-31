import { MOST_NAMES } from "./clients";
import { commands, event, type Args, type Context } from "./command";
import { refuse } from "./errors";
import { btrim, day, isId, isObject, isPlain, isRevision, isText, only, size, uuid } from "./input";
import { COLUMNS, jobOf, type Job } from "./jobs";
import { past, within } from "./opportunity";
import { iso } from "./store";

// What there is to do in a job and when: the list of jobs (pro_projects_page), its tasks (pro_work_tasks_*), the stages, plans and dates of the work (pro_work_schedule_*,
// pro_work_milestones_*) and the days the business works (pro_work_calendar_*). To create a job, move it and give it an hour is of the agenda (jobs.ts).

const PAGE = 20, MOST = 500, MOST_PHASES = 50;
export const LAST = "9999-12-31";
/** The job, or the refusal of the database: to look at one that is not there, it is not there; to write in it, it is not allowed. */
export const jobFor = (ctx: Context, id: unknown, code: "P0002" | "42501" = "42501"): Job => (isPlain(id, 160) && id ? jobOf(ctx, id) ?? refuse(code, "Job unavailable") : refuse("22023", "Invalid job"));
/** The first twenty, and the one to ask the rest from. */
export const pageOf = <T extends { id: string }>(rows: T[]) => ({ rows: rows.slice(0, PAGE), nextCursor: rows.length > PAGE ? rows[PAGE - 1].id : null });

// ---- Tasks
export type Task = { id: string; job_id: string; title: string; details: string; due: string | null; assignee: string; status: string; archived: number; revision: number; created_at: number; updated_at: number };
export const taskOut = (t: Task) => ({ id: t.id, workId: t.job_id, title: t.title, details: t.details, dueDate: t.due, assignee: t.assignee, status: t.status, archived: t.archived === 1, revision: t.revision, createdAt: iso(t.created_at), updatedAt: iso(t.updated_at) });
const taskOf = (ctx: Context, id: string) => ctx.store.one<Task>("select * from job_tasks where id = ?", id);
const text = (v: unknown, max: number): string => (isPlain(v, 16_000) && size(btrim(v)) <= max ? btrim(v) : refuse("22023", "Invalid text"));
export function taskFields(args: Args) {
  const title = text(args.title, 160);
  return title ? { title, details: text(args.details, 2000), due: day(args.dueDate), assignee: text(args.assignee, 160) } : refuse("22023", "Invalid task text");
}
const TASK = ["revision", "taskId", "workId"];
function known(args: Args, more: string[] = []) { only(args, [...TASK, ...more], "Invalid task fields"); uuid(args.taskId); if (!isRevision(args.revision) || args.revision > 2147483646) refuse("22023", "Invalid revision"); }
function saved(ctx: Context, action: string, before: Task | undefined, id: string, key = ctx.id) {
  const task = taskOut(taskOf(ctx, id)!);
  event(ctx, action, "job_task", id, before ? taskOut(before) : null, task, key);
  return { task };
}
/** One change to a task that is there, as whoever asks saw it. `key`: of the change of the task, when it goes inside another one. */
export function changeTask(ctx: Context, args: Args, action: string, may: (t: Task) => boolean, patch: Partial<Task>, key = ctx.id) {
  jobFor(ctx, args.workId);
  const t = taskOf(ctx, args.taskId as string);
  if (!t || t.job_id !== args.workId) return refuse("42501", "Task unavailable");
  if (t.revision !== args.revision) refuse("40001", "Task changed");
  if (!may(t)) refuse("22023", "Invalid task transition");
  // One that is of the last details of the job (punchlist.ts) may need its photo first.
  if (patch.status === "done" && ctx.store.one("select 1 x from punch_items p where p.task_id = ? and p.photo_required = 1 and not exists(select 1 from files f join job_files j on j.file_id = f.id and j.ready = 1 where f.id = p.photo_file_id and f.mime = 'image/jpeg')", t.id)) refuse("22023", "Photo required before completing");
  ctx.store.run(`update job_tasks set ${Object.keys(patch).map((k) => `${k} = ?, `).join("")}revision = revision + 1, updated_at = ? where id = ?`, ...Object.values(patch), ctx.now, t.id);
  return saved(ctx, action, t, t.id, key);
}

/** A new task. `key`: of its change, when it goes inside another one. */
export function createTask(ctx: Context, workId: unknown, id: string, f: ReturnType<typeof taskFields>, key = ctx.id) {
  const job = jobFor(ctx, workId).id, { store, now } = ctx; if (taskOf(ctx, id)) refuse("22023", "Task identity already exists");
  if (store.one<{ n: number }>("select count(*) n from job_tasks where job_id = ?", job)!.n >= MOST) refuse("54000", "Task limit reached");
  store.insert("job_tasks", { id, job_id: job, ...f, created_at: now, updated_at: now });
  return saved(ctx, "create", undefined, id, key);
}

// ---- The plan
type Phase = { id: string; title: string; position: number; archived: number };
type Milestone = { id: string; title: string; day: string; notes: string; archived: number };
type Plan = { phase_id: string | null; starts: string | null; ends: string | null };
const phaseOut = (p: Phase) => ({ id: p.id, title: p.title, position: p.position, archived: p.archived === 1 });
const milestoneOut = (m: Milestone) => ({ id: m.id, title: m.title, date: m.day, notes: m.notes, archived: m.archived === 1 });
const planRevision = (ctx: Context, job: string) => ctx.store.one<{ revision: number }>("select revision from job_plans where job_id = ?", job)?.revision ?? 0;
function planOut(ctx: Context, id: string) {
  const p = ctx.store.one<Plan>("select phase_id, starts, ends from task_plans where task_id = ?", id);
  return { taskId: id, phaseId: p?.phase_id ?? null, plannedStart: p?.starts ?? null, plannedEnd: p?.ends ?? null, dependsOn: ctx.store.all<{ id: string }>("select before_id id from task_waits where task_id = ? order by before_id", id).map((d) => d.id) };
}
function planning(ctx: Context, args: Args, keys: string[]): Job {
  only(args, ["revision", "workId", ...keys], "Invalid schedule fields");
  if (!isRevision(args.revision) || args.revision > 2147483646) refuse("22023", "Invalid revision");
  return jobFor(ctx, args.workId);
}
/** Every change of a plan is over the plan that was seen, whole. */
const current = (ctx: Context, args: Args, job: string) => { if (planRevision(ctx, job) !== args.revision) refuse("40001", "Schedule changed"); };
function planned(ctx: Context, action: string, job: string, subject: string, before: unknown, what: "phase" | "plan" | "milestone", after: unknown) {
  const revision = planRevision(ctx, job) + 1;
  ctx.store.run("insert into job_plans(job_id, revision, updated_at) values(?, ?, ?) on conflict(job_id) do update set revision = excluded.revision, updated_at = excluded.updated_at", job, revision, ctx.now);
  event(ctx, action, `job_${what}`, subject, before, after, ctx.id);
  return { action, workId: job, revision, [what]: after };
}
const phaseOf = (ctx: Context, job: string, id: string) => ctx.store.one<Phase>("select id, title, position, archived from job_phases where job_id = ? and id = ?", job, id);
const milestoneOf = (ctx: Context, job: string, id: string) => ctx.store.one<Milestone>("select id, title, day, notes, archived from job_milestones where job_id = ? and id = ?", job, id);
/** A task that can be planned: of this job, and not put away. */
const alive = (ctx: Context, job: string, id: string) => !!ctx.store.one("select 1 x from job_tasks where id = ? and job_id = ? and archived = 0", id, job);
/** Whether waiting for something ends up waiting for itself. */
const circles = (ctx: Context, id: string) => !!ctx.store.one("with recursive walk(id) as (select before_id from task_waits where task_id = ?1 union select w.before_id from task_waits w join walk on walk.id = w.task_id) select 1 x from walk where id = ?1", id);

function milestoneChange(ctx: Context, args: Args, archived: 0 | 1) {
  uuid(args.milestoneId); const job = planning(ctx, args, ["milestoneId"]).id, id = args.milestoneId as string; current(ctx, args, job);
  const m = milestoneOf(ctx, job, id) ?? refuse("42501", "Milestone unavailable");
  if (m.archived === archived) refuse("40001", "Milestone status changed");
  ctx.store.run("update job_milestones set archived = ? where job_id = ? and id = ?", archived, job, id);
  return planned(ctx, archived ? "milestone_archive" : "milestone_restore", job, id, milestoneOut(m), "milestone", milestoneOut(milestoneOf(ctx, job, id)!));
}

export const statusOf = (j: Job) => (j.cancelled ? "cancelled" : j.stage === "completed" ? "completed" : j.stage === "scheduled" && j.starts ? "in_progress" : "open");
const LIST = ["GET", "/api/pro/projects"] as const, TASKS = ["GET", "/api/pro/work-tasks"] as const, TASKED = ["POST", "/api/pro/work-tasks"] as const, SCHEDULE = ["GET", "/api/pro/work-schedule"] as const, SCHEDULED = ["POST", "/api/pro/work-schedule"] as const;

export const work = commands({
  "jobs.list": { write: false, route: LIST, run(ctx, args) {
    within(args, ["status", "q", "after"]);
    const { status = "active", q = "", after = null } = args, { store } = ctx;
    if (!["active", "open", "in_progress", "completed", "cancelled", "all"].includes(status as string) || !isPlain(q, 160) || (after !== null && (!isRevision(after) || after < 1))) refuse("22023", "Invalid project query");
    const jobs = store.all<Job & { quote_id: string | null }>(`select ${COLUMNS}, quote_id from jobs order by position desc`).map((j) => ({ j, s: statusOf(j) })), needle = btrim(q as string).toLowerCase(), counts: Record<string, number> = { open: 0, in_progress: 0, completed: 0, cancelled: 0, all: jobs.length };
    for (const { s } of jobs) counts[s]++;
    const rows = jobs.filter(({ j, s }) => (after === null || j.position < (after as number)) && (status === "all" || s === status || (status === "active" && (s === "open" || s === "in_progress"))) && (!needle || j.service.toLowerCase().includes(needle) || j.client_name.toLowerCase().includes(needle)));
    return {
      items: rows.slice(0, PAGE).map(({ j, s }) => ({
        id: j.id, name: j.service, client: j.client_name, clientId: j.client_id, status: s, start: j.starts || null, end: j.ends || null, hasQuote: j.quote_id !== null,
        linkedCustomer: !!store.one("select 1 x from requests where job_id = ? and status in ('confirmed', 'completed')", j.id), customView: false,
      })),
      nextCursor: rows.length > PAGE ? rows[PAGE - 1].j.position : null, counts,
    };
  } },

  /** All of them by name, the last first: to know of which one the assistant is told. */
  "jobs.names": { write: false, route: LIST, run(ctx, args) {
    only(args, [], "Invalid project query");
    return { items: ctx.store.all<Job>(`select ${COLUMNS} from jobs order by position desc limit ?`, MOST_NAMES).map((j) => ({ id: j.id, service: j.service, client: j.client_name, clientId: j.client_id, cancelled: j.cancelled === 1, stage: j.stage })) };
  } },

  "jobtasks.list": { write: false, route: TASKS, run(ctx, args) {
    within(args, ["workId", "status", "after", "archived"]);
    const { status = "open", after = null, archived = false } = args, job = jobFor(ctx, args.workId, "P0002").id, { store } = ctx;
    if (!["open", "done", "all"].includes(status as string) || typeof archived !== "boolean") refuse("22023", "Invalid task query");
    // The list follows the plan, and then the day it is due.
    const all = store.all<Task & { k: string }>(`select t.*, coalesce(p.starts, t.due, '${LAST}') k from job_tasks t left join task_plans p on p.task_id = t.id where t.job_id = ? order by k, t.id`, job), from = after === null ? null : all.find((t) => t.id === uuid(after)) ?? refuse("22023", "Invalid task cursor");
    const { rows, nextCursor } = pageOf(all.filter((t) => t.archived === (archived ? 1 : 0) && (status === "all" || t.status === status) && (!from || t.k > from.k || (t.k === from.k && t.id > from.id))));
    const count = (s: string) => all.filter((t) => !t.archived && t.status === s).length;
    return { workId: job, items: rows.map(taskOut), nextCursor, counts: { open: count("open"), done: count("done") } };
  } },
  "jobtasks.read": { write: false, route: TASKS, run(ctx, args) {
    only(args, ["taskId", "workId"], "Invalid task query");
    const job = jobFor(ctx, args.workId, "P0002"), t = taskOf(ctx, uuid(args.taskId));
    return t && t.job_id === job.id ? { task: taskOut(t), history: past(ctx, "job_task", t.id, null).items } : refuse("P0002", "Task unavailable");
  } },
  "jobtasks.create": { write: true, route: TASKED, run(ctx, args) {
    known(args, ["assignee", "details", "dueDate", "title"]);
    const f = taskFields(args); if (args.revision !== 0) refuse("22023", "Task identity already exists"); return createTask(ctx, args.workId, args.taskId as string, f);
  } },
  "jobtasks.update": { write: true, route: TASKED, run(ctx, args) { known(args, ["assignee", "details", "dueDate", "title"]); return changeTask(ctx, args, "update", (t) => !t.archived, taskFields(args)); } },
  "jobtasks.complete": { write: true, route: TASKED, run(ctx, args) { known(args); return changeTask(ctx, args, "complete", (t) => !t.archived && t.status === "open", { status: "done" }); } },
  "jobtasks.reopen": { write: true, route: TASKED, run(ctx, args) { known(args); return changeTask(ctx, args, "reopen", (t) => !t.archived && t.status === "done", { status: "open" }); } },
  "jobtasks.archive": { write: true, route: TASKED, run(ctx, args) { known(args); return changeTask(ctx, args, "archive", (t) => !t.archived, { archived: 1 }); } },
  "jobtasks.restore": { write: true, route: TASKED, run(ctx, args) { known(args); return changeTask(ctx, args, "restore", (t) => !!t.archived, { archived: 0 }); } },

  "schedule.read": { write: false, route: SCHEDULE, run(ctx, args) {
    within(args, ["workId", "after"]);
    const { after = null } = args, job = jobFor(ctx, args.workId).id, { store } = ctx;
    if (after !== null && !alive(ctx, job, uuid(after))) refuse("22023", "Invalid schedule cursor");
    const { rows, nextCursor } = pageOf(store.all<Task>(`select * from job_tasks where job_id = ? and archived = 0 and id > ? order by id limit ${PAGE + 1}`, job, (after as string | null) ?? ""));
    return {
      workId: job, revision: planRevision(ctx, job), phases: store.all<Phase>(`select id, title, position, archived from job_phases where job_id = ? and archived = 0 order by position, id limit ${MOST_PHASES}`, job).map(phaseOut),
      items: rows.map((t) => ({
        task: { id: t.id, title: t.title, status: t.status, dueDate: t.due, revision: t.revision }, plan: planOut(ctx, t.id),
        dependencies: store.all<{ id: string; title: string; status: string; archived: number }>("select t.id, t.title, t.status, t.archived from task_waits w join job_tasks t on t.id = w.before_id where w.task_id = ? order by t.id", t.id).map((d) => ({ taskId: d.id, title: d.archived ? null : d.title, status: d.archived ? null : d.status, available: !d.archived })),
      })), nextCursor,
    };
  } },
  /** The tasks that another one can wait for, by name. */
  "schedule.options": { write: false, route: SCHEDULE, run(ctx, args) {
    within(args, ["workId", "after", "q"]);
    const { after = null, q = "" } = args, job = jobFor(ctx, args.workId).id;
    if (!isPlain(q, 100)) return refuse("22023", "Invalid schedule query");
    if (after !== null && !alive(ctx, job, uuid(after))) refuse("22023", "Invalid schedule cursor");
    const { rows, nextCursor } = pageOf(ctx.store.all<{ id: string; title: string }>("select id, title from job_tasks where job_id = ? and archived = 0 and id > ? order by id", job, (after as string | null) ?? "").filter((t) => t.title.toLowerCase().includes(q.toLowerCase())));
    return { items: rows, nextCursor };
  } },
  "phases.save": { write: true, route: SCHEDULED, run(ctx, args) {
    const title = isPlain(args.title, 16_000) ? btrim(args.title) : "", at = args.position; uuid(args.phaseId);
    if (!title || size(title) > 160 || !isRevision(at) || at > 999) return refuse("22023", "Invalid phase content");
    const job = planning(ctx, args, ["phaseId", "position", "title"]).id, id = args.phaseId as string, { store } = ctx, before = phaseOf(ctx, job, id); current(ctx, args, job);
    if (before?.archived) refuse("22023", "Phase archived");
    if (before) store.run("update job_phases set title = ?, position = ? where job_id = ? and id = ?", title, at, job, id);
    else {
      if (store.one<{ n: number }>("select count(*) n from job_phases where job_id = ? and archived = 0", job)!.n >= MOST_PHASES) refuse("54000", "Phase limit reached");
      store.insert("job_phases", { id, job_id: job, title, position: at });
    }
    return planned(ctx, "phase_save", job, id, before ? phaseOut(before) : null, "phase", phaseOut(phaseOf(ctx, job, id)!));
  } },
  "phases.archive": { write: true, route: SCHEDULED, run(ctx, args) {
    uuid(args.phaseId); const job = planning(ctx, args, ["phaseId"]).id, id = args.phaseId as string; current(ctx, args, job);
    const before = phaseOf(ctx, job, id); if (!before || before.archived) return refuse("22023", "Phase unavailable");
    ctx.store.run("update job_phases set archived = 1 where job_id = ? and id = ?", job, id);
    return planned(ctx, "phase_archive", job, id, phaseOut(before), "phase", phaseOut(phaseOf(ctx, job, id)!));
  } },
  "schedule.plan": { write: true, route: SCHEDULED, run(ctx, args) {
    const { dependsOn, phaseId } = args, starts = day(args.plannedStart), ends = day(args.plannedEnd), { store } = ctx; uuid(args.taskId);
    if (!Array.isArray(dependsOn) || dependsOn.length > 5 || !dependsOn.every(isId) || new Set(dependsOn).size !== dependsOn.length || (phaseId !== null && !isId(phaseId)) || (starts === null) !== (ends === null) || (starts !== null && starts > ends!)) return refuse("22023", "Invalid task plan");
    const job = planning(ctx, args, ["dependsOn", "phaseId", "plannedEnd", "plannedStart", "taskId"]).id, id = args.taskId as string; current(ctx, args, job);
    if (!alive(ctx, job, id)) refuse("42501", "Task unavailable");
    const before = planOut(ctx, id), phase = phaseId === null ? null : phaseOf(ctx, job, phaseId);
    if (phase === undefined || phase?.archived) refuse("40001", "Phase changed");
    if (dependsOn.includes(id)) refuse("22023", "Task cannot depend on itself");
    if (!dependsOn.every((d) => alive(ctx, job, d))) refuse("40001", "Dependency unavailable");
    store.run("insert into task_plans(task_id, job_id, phase_id, starts, ends) values(?, ?, ?, ?, ?) on conflict(task_id) do update set phase_id = excluded.phase_id, starts = excluded.starts, ends = excluded.ends", id, job, phaseId, starts, ends);
    store.run("delete from task_waits where task_id = ?", id);
    for (const d of dependsOn) store.insert("task_waits", { task_id: id, before_id: d });
    if (circles(ctx, id)) refuse("40001", "Dependencies contain a cycle");
    return planned(ctx, "task_plan", job, id, before, "plan", planOut(ctx, id));
  } },
  "schedule.clear": { write: true, route: SCHEDULED, run(ctx, args) {
    uuid(args.taskId); const job = planning(ctx, args, ["taskId"]).id, id = args.taskId as string; current(ctx, args, job);
    if (!alive(ctx, job, id)) refuse("42501", "Task unavailable");
    const before = planOut(ctx, id);
    for (const table of ["task_waits", "task_plans"]) ctx.store.run(`delete from ${table} where task_id = ?`, id);
    return planned(ctx, "task_clear", job, id, before, "plan", planOut(ctx, id));
  } },
  "milestones.list": { write: false, route: SCHEDULE, run(ctx, args) {
    within(args, ["workId", "status", "after"]);
    const { status = "active", after = null } = args, job = jobFor(ctx, args.workId).id, away = status === "archived" ? 1 : 0;
    if (status !== "active" && status !== "archived") refuse("22023", "Invalid milestone status");
    const all = ctx.store.all<Milestone>("select id, title, day, notes, archived from job_milestones where job_id = ? and archived = ? order by day, id", job, away), from = after === null ? null : all.find((m) => m.id === uuid(after)) ?? refuse("22023", "Invalid milestone cursor");
    const { rows, nextCursor } = pageOf(from ? all.slice(all.indexOf(from) + 1) : all);
    return { workId: job, revision: planRevision(ctx, job), items: rows.map(milestoneOut), nextCursor };
  } },
  "milestones.save": { write: true, route: SCHEDULED, run(ctx, args) {
    const title = text(args.title, 160), notes = text(args.notes, 1000), date = day(args.date), id = uuid(args.milestoneId), { store } = ctx;
    if (!title || date === null) return refuse("22023", "Invalid milestone content");
    const job = planning(ctx, args, ["date", "milestoneId", "notes", "title"]).id, before = milestoneOf(ctx, job, id); current(ctx, args, job);
    if (before?.archived) refuse("40001", "Milestone archived");
    if (before) store.run("update job_milestones set title = ?, day = ?, notes = ? where job_id = ? and id = ?", title, date, notes, job, id);
    else {
      if (store.one<{ n: number }>("select count(*) n from job_milestones where job_id = ?", job)!.n >= MOST) refuse("54000", "Milestone limit reached");
      store.insert("job_milestones", { id, job_id: job, title, day: date, notes });
    }
    return planned(ctx, "milestone_save", job, id, before ? milestoneOut(before) : null, "milestone", milestoneOut(milestoneOf(ctx, job, id)!));
  } },
  "milestones.archive": { write: true, route: SCHEDULED, run: (ctx, args) => milestoneChange(ctx, args, 1) },
  "milestones.restore": { write: true, route: SCHEDULED, run: (ctx, args) => milestoneChange(ctx, args, 0) },

  /** The days of the week it works (0 is Sunday), and the ones that are different. */
  "calendar.read": { write: false, route: ["GET", "/api/pro/work-calendar"], run(ctx, args) {
    only(args, [], "Invalid calendar");
    const c = ctx.store.one<{ revision: number; work_days: string; exceptions: string }>("select revision, work_days, exceptions from work_calendar");
    return { revision: c?.revision ?? 0, workDays: JSON.parse(c?.work_days ?? "[1,2,3,4,5]") as number[], exceptions: JSON.parse(c?.exceptions ?? "[]") as unknown[] };
  } },
  "calendar.save": { write: true, route: ["POST", "/api/pro/work-calendar"], run(ctx, args) {
    if (!ctx.who!.owner) refuse("42501", "Only the owner changes the calendar");
    only(args, ["exceptions", "revision", "workDays"], "Invalid calendar");
    const { exceptions, workDays, revision } = args, bad = () => refuse("22023", "Invalid calendar");
    if (!isRevision(revision) || revision > 999_999_999 || !Array.isArray(workDays) || !Array.isArray(exceptions) || workDays.length < 1 || new Set(workDays).size !== workDays.length || !workDays.every((d) => Number.isInteger(d) && d >= 0 && d <= 6) || exceptions.length > 200) return bad();
    for (const e of exceptions as unknown[]) if (!isObject(e) || Object.keys(e).sort().join() !== "day,kind,label" || day(e.day) === null || (e.kind !== "holiday" && e.kind !== "workday") || !isText(e.label, 1, 80)) bad();
    if (new Set((exceptions as { day: string }[]).map((e) => e.day)).size !== exceptions.length) bad();
    const now = ctx.store.one<{ revision: number }>("select revision from work_calendar")?.revision ?? 0;
    if (now !== revision) refuse("40001", "Calendar changed");
    ctx.store.run("insert into work_calendar(one, revision, work_days, exceptions) values(1, ?, ?, ?) on conflict(one) do update set revision = excluded.revision, work_days = excluded.work_days, exceptions = excluded.exceptions", now + 1, JSON.stringify([...(workDays as number[])].sort()), JSON.stringify(exceptions));
    return { revision: now + 1 };
  } },
});
