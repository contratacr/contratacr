import { workOverviewParts, type WorkOverviewPart } from "../work-overview";
import type { Client } from "./clients";
import { inviteAt, linkedTo } from "./jobinvites";
import { commands, type Args, type Context } from "./command";
import { costs, internal } from "./costs";
import { refuse } from "./errors";
import { instant } from "./hours";
import { only } from "./input";
import type { Job } from "./jobs";
import { accountOf } from "./ledger";
import { dayInCostaRica, iso } from "./store";
import { jobFor } from "./work";

// The head and the summary of a job (pro_work_header, pro_work_overview_read). What is not in the object yet (contracts, daily logs, updates,
// extra work, final details, choices, allowances, credit notes, invitations to a job) counts as none: a business that has them waits for them.

const dayOf = (v: string): string | null => { const at = instant(v); return at === null ? null : dayInCostaRica(at); };
function header(ctx: Context, j: Job) {
  const { store } = ctx, today = dayInCostaRica(ctx.now), from = dayOf(j.starts), to = dayOf(j.ends) ?? from;
  const plan = store.one<{ s: string | null; e: string | null }>("select min(p.starts) s, max(p.ends) e from task_plans p join job_tasks t on t.id = p.task_id where p.job_id = ? and t.archived = 0 and p.starts is not null", j.id)!;
  const accepted = !!store.one("select 1 x from quote_jobs where job_id = ?", j.id);
  // One that the client accepted and that nobody carried on into the job yet.
  const waiting = !!store.one("select 1 x from quotes q join quote_versions v on v.quote_id = q.id where q.source_kind = 'work' and q.source_id = ? and v.status = 'accepted' and not exists(select 1 from quote_jobs a where a.version_id = v.id)", j.id);
  const now = (from !== null && from <= today && today <= to!) || (plan.s !== null && plan.s <= today && today <= plan.e!), later = (from !== null && from > today) || (plan.s !== null && plan.s > today);
  return {
    workId: j.id, stage: j.stage, cancelled: j.cancelled === 1, planStart: plan.s, planEnd: plan.e, contractStatus: null, estimateAccepted: accepted, estimateAwaitingContinue: waiting && !accepted,
    phase: j.cancelled ? "cancelled" : j.stage === "completed" ? "completed" : now ? "in_progress" : later ? "scheduled" : accepted ? "estimate_accepted" : j.stage === "quoting" ? "quoting" : j.stage === "scheduled" ? "scheduled" : "new",
  };
}
const TODO = "t.job_id = ? and t.status = 'open' and t.archived = 0";
const PUNCH = "punch_items p join job_tasks t on t.id = p.task_id and t.archived = 0 where p.job_id = ?";
const count = (ctx: Context, text: string, ...values: (string | number)[]) => ctx.store.one<{ n: number }>(`select count(*) n from ${text}`, ...values)!.n;

const PARTS: Record<WorkOverviewPart, (ctx: Context, j: Job, today: string) => Record<string, unknown>> = {
  client(ctx, j) {
    const c = ctx.store.one<Client>("select * from clients where id = ?", j.client_id), linked = linkedTo(ctx, j.id);
        return {
      phase: header(ctx, j).phase, client: c ? { id: c.id, name: c.name, email: c.email || null, phone: c.phone || null, address: c.address || null, archived: c.archived === 1 } : null,
      linked, pendingInvitation: !linked && inviteAt(ctx, j.id),
    };
  },
  schedule(ctx, j, today) {
    const { planStart, planEnd } = header(ctx, j), { store } = ctx;
    const next = store.all<{ id: string; title: string; due: string | null; starts: string | null; ends: string | null; punch: number }>(`select t.id, t.title, t.due, p.starts, p.ends, exists(select 1 from punch_items where task_id = t.id) punch from job_tasks t left join task_plans p on p.task_id = t.id where ${TODO} order by coalesce(t.due, p.ends, '9999-12-31'), t.id limit 5`, j.id);
    return {
      planStart, planEnd, today, openTasks: count(ctx, `job_tasks t where ${TODO}`, j.id),
      nextTasks: next.map((t) => ({ id: t.id, title: t.title, dueDate: t.due, plannedStart: t.starts, plannedEnd: t.ends, overdue: (t.due ?? t.ends ?? today) < today, punch: t.punch === 1 })),
      keyDates: store.all("select id, title, day date from job_milestones where job_id = ? and archived = 0 and day >= ? order by day, id limit 3", j.id, today),
    };
  },
  finance(ctx, j) {
    const a = accountOf(ctx, j.id), charged = ctx.store.one<{ n: number; total: number }>("select count(*) n, coalesce(sum(total_cents), 0) total from charges where job_id = ? and archived = 0", j.id)!;
    const money = { agreedCents: a.agreed, agreedSource: a.source, paidCents: a.paid, creditNotesCents: 0, balanceCents: a.agreed === null ? null : Math.max(a.agreed - a.paid, 0), creditCents: Math.max(a.paid - (a.agreed ?? 0), 0), invoicedCents: charged.total, invoiceCount: charged.n };
    const { summary: s } = costs["costs.read"].run(ctx, { clientId: j.client_id, workId: j.id }) as { summary: Record<string, number | string | null> }, agreed = { agreedTaxCents: s.agreedTaxCents, agreedNetCents: s.agreedNetCents };
    // What it costs is only for who may see it (costs.ts), also here.
    return internal(ctx)
      ? { ...money, ...agreed, costCents: s.totalCostCents, committedCents: s.committedCents, resultCents: s.resultCents, resultWithCommittedCents: s.resultWithCommittedCents, resultBasis: s.resultBasis, uncostedCount: s.uncostedCount }
      : { ...money, ...agreed, costCents: null, committedCents: null, resultCents: null, resultWithCommittedCents: null, resultBasis: null, uncostedCount: 0 };
  },
  activity: (ctx, j) => ({
    items: ctx.store.all<{ id: string; name: string; at: number; shared: number }>("select f.id, f.name, f.created_at at, j.shared_at is not null shared from files f join job_files j on j.file_id = f.id where f.entity = 'job' and f.entity_id = ? and j.ready = 1 order by f.created_at desc, f.id desc limit 4", j.id)
      .map((f) => ({ kind: "file", id: f.id, title: f.name, at: iso(f.at), shared: f.shared === 1 })),
  }),
  open: (ctx, j, today) => ({
    openTasks: count(ctx, `job_tasks t where ${TODO} and not exists(select 1 from punch_items where task_id = t.id)`, j.id), overdueTasks: count(ctx, `job_tasks t where ${TODO} and t.due < ?`, j.id, today), punchOpen: count(ctx, `${PUNCH} and t.status = 'open'`, j.id), punchTotal: count(ctx, PUNCH, j.id), selectionsPending: 0, changesProposed: 0, contractsShared: 0, allowancesPending: 0,
    // The quotes of this job: made from it, carried on into it, of the opportunity it came from, or shared with whoever asked for it.
    quotesWaiting: count(ctx, `quotes q join quote_versions v on v.quote_id = q.id where q.archived = 0 and v.status in ('awaiting_claim', 'shared', 'changes_requested') and ((q.source_kind = 'work' and q.source_id = ?1) or exists(select 1 from quote_jobs a where a.quote_id = q.id and a.job_id = ?1)
      or (q.source_kind = 'manual' and exists(select 1 from lead_jobs l where l.lead_id = q.source_id and l.job_id = ?1)) or exists(select 1 from requests r where r.id = q.recipient_request and r.job_id = ?1))`, j.id),
  }),
};

export const overview = commands({
  "jobs.header": { write: false, route: ["GET", "/api/pro/work-header"], run(ctx, args) { only(args, ["workId"], "Invalid job"); return header(ctx, jobFor(ctx, args.workId, "P0002")); } },
  "jobs.overview": { write: false, route: ["GET", "/api/pro/work-overview"], run(ctx, args: Args) {
    only(args, ["part", "workId"], "Invalid overview query");
    const part = args.part as WorkOverviewPart; if (!workOverviewParts.includes(part)) refuse("22023", "Invalid overview query");
    const j = jobFor(ctx, args.workId, "P0002");
    return { workId: j.id, part, ...PARTS[part](ctx, j, dayInCostaRica(ctx.now)) };
  } },
});
