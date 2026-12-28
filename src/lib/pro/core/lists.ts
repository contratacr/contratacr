import type { Client } from "./clients";
import { commands, type Args, type Context } from "./command";
import { internal } from "./costs";
import { refuse } from "./errors";
import { instant, DAY } from "./hours";
import { btrim, day, isObject, isPlain, isRevision, only, uuid } from "./input";
import { COLUMNS, type Job } from "./jobs";
import { within } from "./opportunity";
import { overview } from "./overview";
import { dayInCostaRica, iso, token } from "./store";
import { jobFor, LAST, taskOut, type Task } from "./work";

// What the simple screen of a business reads across its jobs: the tasks of all of them (pro_task_center_*), what is waiting with a client (pro_client_pending_work_page), the
// charges of a job (pro_work_invoices_read), the report (pro_reports_read) and the first steps (pro_getting_started_read). Nothing here writes.

const PAGE = 20, FEW = 6, LISTED = 200;
type Row = { t: Task; j: Job; phase: string | null };
const has = (needle: string, ...texts: (string | null)[]) => !needle || texts.some((t) => t !== null && t.toLowerCase().includes(needle));
const TASKS = ["GET", "/api/pro/task-center"] as const;

/** The tasks that are not put away, with their job, in the order of the day they are due. */
function tasksOf(ctx: Context): Row[] {
  const jobs = new Map(ctx.store.all<Job>(`select ${COLUMNS} from jobs`).map((j) => [j.id, j]));
  return ctx.store.all<Task & { phase: string | null }>(`select t.*, (select f.title from task_plans p join job_phases f on f.job_id = p.job_id and f.id = p.phase_id where p.task_id = t.id and f.archived = 0) phase from job_tasks t where t.archived = 0 order by coalesce(t.due, '${LAST}'), t.id`).map((t) => ({ t, j: jobs.get(t.job_id)!, phase: t.phase }));
}
/** The plan of a task, also when its stage was put away. Nobody is given a single task in the object. */
function planOf(ctx: Context, id: string) {
  const p = ctx.store.one<{ phaseId: string | null; phaseName: string | null; gone: number | null; plannedStart: string | null; plannedEnd: string | null }>("select p.phase_id phaseId, f.title phaseName, f.archived gone, p.starts plannedStart, p.ends plannedEnd from task_plans p left join job_phases f on f.job_id = p.job_id and f.id = p.phase_id where p.task_id = ?", id);
  return { taskId: id, assignment: null, plan: p ? { phaseId: p.phaseId, phaseName: p.phaseName, phaseArchived: p.gone === 1, plannedStart: p.plannedStart, plannedEnd: p.plannedEnd } : null };
}

/** When a charge is due: the day written in it, plus its days of credit; without one, the day it was made. */
type Charge = { id: string; title: string; receiver: string; preparation: string | null; total_cents: number; archived: number; created_at: number; covered: number };
const CHARGES = "select c.id, c.title, c.receiver, c.preparation, c.total_cents, c.archived, c.created_at, (select coalesce(sum(amount_cents), 0) from covered where charge_id = c.id) covered from charges c";
function dueOf(c: Charge): string | null {
  const p = c.preparation === null ? null : (JSON.parse(c.preparation) as { plannedDate: string; saleCondition: string; creditDays: number }), made = dayInCostaRica(c.created_at);
  if (!p) return made;
  return p.saleCondition === "credit" ? (p.plannedDate ? new Date(Date.parse(p.plannedDate) + p.creditDays * DAY).toISOString().slice(0, 10) : null) : p.plannedDate || made;
}

type Waiting = { id: string; key: string; kind: "work" | "request"; title: string; reason: string; at: string; legacy: false; priority: number; sourceRevision: number | null; requestStatus: string | null };
const REASONS = ["plan", "review", "upcoming", "prepare", "response", "schedule", "request", "confirmation", "expired"];
/** What is still to be done with a client. The quotes of the public tool, which this list also shows today, are not in the object. */
function waitingOf(ctx: Context, client: string, now: number): Waiting[] {
  const jobs = ctx.store.all<Job>(`select ${COLUMNS} from jobs where client_id = ? and cancelled = 0 and stage <> 'completed'`, client).map((j): Waiting => {
    const from = instant(j.starts), to = instant(j.ends), plan = (j.stage === "new" || j.stage === "quoting") && !j.starts && !j.ends, reason = plan ? "plan" : to === null || to <= now ? "review" : "upcoming";
    return { id: j.id, key: `work:${j.id}`, kind: "work", title: j.service, reason, at: from === null ? "" : iso(from), legacy: false, priority: reason === "review" ? 0 : 1, sourceRevision: null, requestStatus: null };
  });
  const person = client.startsWith("reservation-") ? client.slice("reservation-".length) : null;
  const asked = person === null ? [] : ctx.store.all<{ id: string; service: string; status: string; at: number | null; revision: number }>("select id, service, status, revision, case status when 'proposed' then proposed_start else requested_start end at from requests where client = ? and status in ('requested', 'proposed') and job_id is null", person)
    .map((r): Waiting => ({ id: r.id, key: `request:${r.id}`, kind: "request", title: r.service, reason: r.status === "requested" ? "request" : "confirmation", at: r.at === null ? "" : iso(r.at), legacy: false, priority: r.status === "requested" ? 0 : 4, sourceRevision: r.revision, requestStatus: r.status }));
  return [...jobs, ...asked].sort(inOrder);
}
type Mark = Pick<Waiting, "priority" | "at" | "key">;
const inOrder = (a: Mark, b: Mark) => a.priority - b.priority || (a.at < b.at ? -1 : a.at > b.at ? 1 : 0) || (a.key < b.key ? -1 : a.key > b.key ? 1 : 0);
/** Where a list goes on, and the hour at which it was begun: what is past does not move between two pages. */
function goesOn(v: unknown): { mark: Mark; now: number } | null {
  if (v === null || v === undefined) return null;
  const at = isObject(v) && Object.keys(v).sort().join() === "asOf,at,key,priority" ? instant(v.asOf) : null, m = v as Mark;
  return at === null || !isRevision(m.priority) || m.priority > 4 || !isPlain(m.at, 40) || !isPlain(m.key, 180) || !m.key ? refuse("22023", "Invalid cursor") : { mark: { priority: m.priority, at: m.at, key: m.key }, now: at };
}
const period = (v: unknown): string | null => { const d = day(v ?? null); if (d !== null && (d < "2000-01-01" || d > "2100-12-31")) refuse("22023", "Invalid report period"); return d; };

export const lists = commands({
  "tasks.page": { write: false, route: TASKS, run(ctx, args: Args) {
    within(args, ["status", "timing", "q", "after", "workId", "assignee", "planning"]);
    const { status = "open", timing = "all", q = "", after = null, workId = null, assignee = null, planning = false } = args, today = dayInCostaRica(ctx.now);
    if (!["open", "done", "all"].includes(status as string) || !["all", "overdue", "today", "upcoming"].includes(timing as string) || !isPlain(q, 100) || (workId !== null && !isPlain(workId, 160)) || (assignee !== null && !isPlain(assignee, 161)) || typeof planning !== "boolean") return refuse("22023", "Invalid task-center query");
    const needle = btrim(q).toLowerCase(), who = assignee === null ? null : btrim(assignee as string).toLowerCase();
    const all = tasksOf(ctx).filter(({ t, j, phase }) => has(needle, t.title, t.details, t.assignee, j.service, j.client_name, planning ? phase : null) && (workId === null || t.job_id === workId) && (who === null || (assignee === "~none" && !btrim(t.assignee)) || btrim(t.assignee).toLowerCase() === who));
    const rows = all.filter(({ t }) => (status === "all" || t.status === status) && (timing === "all" || (t.due !== null && (timing === "overdue" ? t.status === "open" && t.due < today : timing === "today" ? t.due === today : t.due > today))));
    const from = after === null ? 0 : rows.findIndex(({ t }) => t.id === uuid(after)) + 1; if (after !== null && !from) refuse("22023", "Task-center cursor changed; refresh the list");
    const shown = rows.slice(from, from + PAGE), count = (is: (t: Task) => boolean) => all.filter(({ t }) => is(t)).length;
    const page = {
      items: shown.map(({ t, j }) => ({ task: taskOut(t), work: { id: j.id, service: j.service, client: j.client_name, stage: j.stage, cancelled: j.cancelled === 1 } })), nextCursor: rows.length > from + PAGE ? shown[PAGE - 1].t.id : null,
      counts: { open: count((t) => t.status === "open"), done: count((t) => t.status === "done"), overdue: count((t) => t.status === "open" && t.due !== null && t.due < today) },
    };
    return planning ? { page, context: shown.map(({ t }) => planOf(ctx, t.id)) } : page;
  } },
  /** The jobs in which a task can be written. */
  "tasks.jobs": { write: false, route: TASKS, run(ctx, args) {
    within(args, ["q", "after"]); const { q = "", after = null } = args; if (!isPlain(q, 100) || (after !== null && (!isPlain(after, 160) || !after))) return refuse("22023", "Invalid job-picker query");
    const all = ctx.store.all<Job>(`select ${COLUMNS} from jobs where cancelled = 0 order by id`).filter((j) => has(btrim(q).toLowerCase(), j.service, j.client_name)), from = after === null ? 0 : all.findIndex((j) => j.id === after) + 1;
    if (after !== null && !from) refuse("22023", "Job-picker cursor changed; refresh the list"); const shown = all.slice(from, from + PAGE);
    return { items: shown.map((j) => ({ id: j.id, service: j.service, client: j.client_name, start: j.starts, stage: j.stage, cancelled: false })), nextCursor: all.length > from + PAGE ? shown[PAGE - 1].id : null };
  } },
  /** By which jobs and by whose name the list can be made shorter. */
  "tasks.options": { write: false, route: TASKS, run(ctx, args) {
    only(args, [], "Invalid task-center query");
    const names = new Map<string, string>(), said = [...ctx.store.all<{ n: string }>("select distinct trim(assignee) n from job_tasks where archived = 0").map((r) => r.n), ctx.session.owner?.name ?? "", ...ctx.store.all<{ n: string }>("select name n from members where active = 1").map((r) => r.n)];
    for (const n of said.map(btrim).filter(Boolean)) if (!names.has(n.toLowerCase())) names.set(n.toLowerCase(), n);
    return {
      jobs: ctx.store.all("select id, service, client_name client from jobs j where exists(select 1 from job_tasks t where t.job_id = j.id and t.archived = 0) order by service, id limit 300"),
      assignees: [...names].sort(([a], [b]) => (a < b ? -1 : 1)).slice(0, 300).map(([, n]) => n),
    };
  } },

  "clients.pending": { write: false, route: ["GET", "/api/pro/client-pending"], run(ctx, args) {
    within(args, ["id", "after"]); const from = goesOn(args.after), now = from?.now ?? ctx.now; if (!isPlain(args.id, 160) || !args.id) return refuse("22023", "Invalid client");
    if (!ctx.store.one<Pick<Client, "id">>("select id from clients where id = ?", args.id)) refuse("P0002", "Customer unavailable");
    const all = waitingOf(ctx, args.id, now), rest = from ? all.filter((r) => inOrder(r, from.mark) > 0) : all, last = rest[FEW - 1];
    return { asOf: iso(now), fingerprint: token(all), summary: Object.fromEntries(REASONS.map((r) => [r, all.filter((w) => w.reason === r).length])), items: rest.slice(0, FEW), nextCursor: rest.length > FEW ? { priority: last.priority, at: last.at, key: last.key, asOf: iso(now) } : null };
  } },

  /** The charges of a job. Showing one to the client from here is not in the object yet, so none was sent. */
  "charges.of_job": { write: false, route: ["GET", "/api/pro/work-invoices"], run(ctx, args) {
    only(args, ["workId"], "Invalid job"); const j = jobFor(ctx, args.workId, "P0002");
    return { workId: j.id, items: ctx.store.all<Charge>(`${CHARGES} where c.job_id = ? order by c.created_at desc, c.id desc limit 100`, j.id).map((c) => {
      const left = c.total_cents - c.covered, at = iso(c.created_at);
      return { draftId: c.id, id: c.id, title: c.title, receiver: (JSON.parse(c.receiver) as { name: string }).name, createdAt: at, updatedAt: at, status: c.archived ? "void" : c.total_cents > 0 && left <= 0 ? "paid" : "draft", totalCents: c.total_cents, balanceCents: Math.max(left, 0), dueDate: dueOf(c), daysOverdue: 0, delivered: false, sentAt: null, viewedAt: null, linkedDocs: 0 };
    }) };
  } },

  /** What the business charged, received and is owed, and how each job goes. It says what things cost, so it is only for who may see it (costs.ts). */
  "reports.read": { write: false, route: ["GET", "/api/pro/reports"], run(ctx, args) {
    within(args, ["from", "to"]); if (!internal(ctx)) refuse("42501", "Forbidden");
    const from = period(args.from), to = period(args.to), { store } = ctx, today = dayInCostaRica(ctx.now); if (from !== null && to !== null && from > to) refuse("22023", "Invalid report period");
    const inside = (d: string) => (from === null || d >= from) && (to === null || d <= to), charged = store.all<Charge>(`${CHARGES} where c.archived = 0`).map((c) => ({ day: dayInCostaRica(c.created_at), total: c.total_cents, left: Math.max(c.total_cents - c.covered, 0) })).filter((c) => inside(c.day));
    const sum = (all: number[]) => all.reduce((a, b) => a + b, 0), old = (least: number, most: number) => sum(charged.filter((c) => { const n = (Date.parse(today) - Date.parse(c.day)) / DAY; return n >= least && n <= most; }).map((c) => c.left));
    // As today: what was written as a payment of a charge, also when it was taken back later.
    const received = store.all<{ amount: number; day: string }>("select e.amount_cents amount, d.received day from entries e join payment_details d on d.payment_id = e.id and d.revision = (select min(revision) from payment_details where payment_id = e.id) where e.kind = 'payment' and (d.revision = 0 or exists(select 1 from allocations a where a.payment_id = e.id))").filter((p) => inside(p.day));
    const all = store.all<Job>(`select ${COLUMNS} from jobs order by starts desc, id limit ${LISTED}`), short = (v: string) => v.slice(0, 10) || null;
    return {
      today, from, to, invoicedCents: sum(charged.map((c) => c.total)), collectedCents: sum(received.map((p) => p.amount)), outstandingCents: sum(charged.map((c) => c.left)),
      aging: { d0_30: old(-Infinity, 30), d31_60: old(31, 60), d61_90: old(61, 90), d90_plus: old(91, Infinity), openInvoices: charged.filter((c) => c.left > 0).length },
      jobs: all.map((j) => {
        const f = overview["jobs.overview"].run(ctx, { workId: j.id, part: "finance" }) as Record<string, number | string | null>;
        return { workId: j.id, service: j.service, client: j.client_name, stage: j.stage, cancelled: j.cancelled === 1, start: short(j.starts), end: short(j.ends), agreedCents: f.agreedCents, agreedNetCents: f.agreedNetCents, invoicedCents: f.invoicedCents, paidCents: f.paidCents, balanceCents: f.balanceCents, costCents: f.costCents ?? 0, committedCents: f.committedCents ?? 0, resultCents: f.resultCents, resultWithCommittedCents: f.resultWithCommittedCents, resultBasis: f.resultBasis ?? "as_agreed" };
      }),
      truncated: store.one<{ n: number }>("select count(*) n from jobs")!.n > LISTED,
    };
  } },

  /** Which of the first steps are done, of the ones that are of the business; the others are of the account (database.ts). */
  "guide.read": { write: false, route: ["GET", "/api/pro/getting-started"], run(ctx, args) {
    only(args, [], "Invalid query"); const some = (from: string) => !!ctx.store.one(`select 1 x from ${from} limit 1`);
    return { customer: some("clients where archived = 0"), quote: some("quotes"), job: some("jobs where cancelled = 0"), client_linked: some("requests where job_id is not null and status in ('confirmed', 'completed')"), billing: some("charges"), team: some("members") };
  } },
});
