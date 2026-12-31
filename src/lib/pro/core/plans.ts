import { byParts } from "./billed";
import { direct } from "./charges";
import { announce, commands, type Args, type Context } from "./command";
import { refuse } from "./errors";
import { DAY } from "./hours";
import { btrim, isObject, isPlain, isRevision, only, size, uuid } from "./input";
import { linkedTo } from "./jobinvites";
import { jobOf, type Job } from "./jobs";
import { accountOf, owedOf } from "./ledger";
import { askedBy, mayShow } from "./showing";
import { dayInCostaRica, iso, token } from "./store";

// The installment plan of a job (pro_payment_plan_*, 304) and its late installments with their reminders (382): the business writes it, its client accepts it, and each
// installment may become a charge (charges.ts). Nothing is lent and no interest is counted. The payments written after the plan started cover the installments, oldest first.
// Nothing leaves from here: the reminders are only written down, and the route is who hands them to whatever sends them.

type Plan = { id: string; job_id: string; status: "active" | "cancelled"; revision: number; base_paid_cents: number; base_entry: string | null; created_at: number; updated_at: number; cancelled_at: number | null; cancel_reason: string | null };
type Revision = { plan_id: string; revision: number; total_cents: number; down_payment_cents: number; frequency: string; fee_cents: number; late_fee_cents: number; terms: string; content_hash: string; action_id: string; created_at: number };
type Item = { seq: number; kind: "down" | "installment"; amount_cents: number; due: string | null; milestone_id: string | null; task_id: string | null };
const MOST = 10_000_000_000, FEE = 1_000_000_000, HASH = /^[a-f0-9]{64}$/, KEYS = ["totalCents", "downPaymentCents", "downPaymentDate", "schedule", "feeCents", "lateFeeCents", "terms"];
const today = (ctx: Context) => dayInCostaRica(ctx.now), later = (day: string, days: number) => new Date(Date.parse(day) + days * DAY).toISOString().slice(0, 10);
const planOf = (ctx: Context, id: string) => ctx.store.one<Plan>("select * from plans where id = ?", id);
const activeOf = (ctx: Context, job: string) => ctx.store.one<Plan>("select * from plans where job_id = ? and status = 'active'", job);
const revisionOf = (ctx: Context, plan: string, n: number) => ctx.store.one<Revision>("select * from plan_revisions where plan_id = ? and revision = ?", plan, n)!;
const itemsOf = (ctx: Context, plan: string, n: number) => ctx.store.all<Item>("select seq, kind, amount_cents, due, milestone_id, task_id from plan_items where plan_id = ? and revision = ? order by seq", plan, n);
/** The charge of an installment that is not put away. */
const billed = (ctx: Context, key: string) => ctx.store.one<{ charge_id: string }>("select p.charge_id from plan_charges p join charges c on c.id = p.charge_id where p.source_key = ? and c.archived = 0", key)?.charge_id ?? null;

/** A charge that was put away comes back only if its installment is still in the plan and nobody charged it meanwhile (pro_payment_plan_billing_guard). */
export function mayRestore(ctx: Context, charge: string): void {
  const c = ctx.store.one<{ job_id: string; source_key: string }>("select job_id, source_key from plan_charges where charge_id = ?", charge); if (!c) return;
  const [plan, n] = c.source_key.split(":"), p = planOf(ctx, plan);
  if (!p || p.job_id !== c.job_id || p.status !== "active" || p.revision !== Number(n)) refuse("23505", "Installment no longer in the current plan");
  if (billed(ctx, c.source_key)) refuse("23505", "Installment already billed"); if (byParts(ctx, c.job_id)) refuse("23505", "Job already billed by another method");
}

/** Payments of a job written after the plan started, without the ones that were taken back. */
function paidSince(ctx: Context, p: Plan): number {
  const base = p.base_entry === null ? 0 : (ctx.store.one<{ position: number }>("select position from entries where id = ?", p.base_entry)?.position ?? 0);
  return ctx.store.one<{ n: number }>("select coalesce(sum(amount_cents), 0) n from entries e where job_id = ?1 and kind = 'payment' and position > ?2 and not exists(select 1 from entries v where v.reversal_id = e.id)", p.job_id, base)!.n;
}
type Link = { kind: "milestone" | "task"; id: string; title: string | null; available: boolean; done: boolean | null };
/** When an item is due: its day, the day of its milestone, or the day its task was done. */
function itemOut(ctx: Context, job: string, i: Item) {
  let due = i.due, link: Link | null = null;
  if (i.milestone_id !== null) {
    const m = ctx.store.one<{ title: string; day: string; archived: number }>("select title, day, archived from job_milestones where job_id = ? and id = ?", job, i.milestone_id), there = !!m && !m.archived;
    due = there ? m.day : null; link = { kind: "milestone", id: i.milestone_id, title: m?.title ?? null, available: there, done: null };
  } else if (i.task_id !== null) {
    const t = ctx.store.one<{ title: string; status: string; archived: number; updated_at: number }>("select title, status, archived, updated_at from job_tasks where job_id = ? and id = ?", job, i.task_id), there = !!t && !t.archived, done = there && t.status === "done";
    due = done ? dayInCostaRica(t.updated_at) : null; link = { kind: "task", id: i.task_id, title: t?.title ?? null, available: there, done };
  }
  return { seq: i.seq, kind: i.kind, amountCents: i.amount_cents, dueDate: due, link };
}
const acceptedOf = (ctx: Context, plan: string, n: number | null) => {
  const a = ctx.store.one<{ revision: number; accepted_at: number }>("select revision, accepted_at from plan_acceptances where plan_id = ?1 and (?2 is null or revision = ?2) order by revision desc limit 1", plan, n);
  return a ? { revision: a.revision, acceptedAt: iso(a.accepted_at) } : null;
};
/** The whole of a plan on a day (pro_payment_plan_state). */
function stateOf(ctx: Context, p: Plan, day = today(ctx)) {
  const r = revisionOf(ctx, p.id, p.revision), applied = Math.min(Math.max(paidSince(ctx, p), 0), r.total_cents), week = later(day, 7);
  const notices = { overdueCount: 0, overdueCents: 0, upcomingCount: 0, upcomingCents: 0, nextDue: null as string | null };
  let left = applied;
  const items = itemsOf(ctx, p.id, p.revision).map((i) => {
    const doc = itemOut(ctx, p.job_id, i), part = Math.min(i.amount_cents, left), due = doc.dueDate; left -= part;
    const status = part >= i.amount_cents ? ("paid" as const) : due !== null && due < day ? ("overdue" as const) : part > 0 ? ("partial" as const) : ("pending" as const);
    if (p.status === "active") {
      if (status === "overdue") { notices.overdueCount++; notices.overdueCents += i.amount_cents - part; }
      if ((status === "pending" || status === "partial") && due !== null && due >= day && due <= week) { notices.upcomingCount++; notices.upcomingCents += i.amount_cents - part; }
      if (status !== "paid" && due !== null && (notices.nextDue === null || due < notices.nextDue)) notices.nextDue = due;
    }
    return { ...doc, appliedCents: part, status, invoiceDraftId: billed(ctx, `${p.id}:${p.revision}:${i.seq}`) };
  });
  return {
    planId: p.id, workId: p.job_id, status: p.status, revision: p.revision, createdAt: iso(p.created_at), updatedAt: iso(p.updated_at), cancelledAt: p.cancelled_at === null ? null : iso(p.cancelled_at), cancelReason: p.cancel_reason,
    totalCents: r.total_cents, downPaymentCents: r.down_payment_cents, frequency: r.frequency, feeCents: r.fee_cents, lateFeeCents: r.late_fee_cents, terms: r.terms, contentHash: r.content_hash, revisionCreatedAt: iso(r.created_at),
    appliedCents: applied, remainingCents: r.total_cents - applied, customerBalanceCents: owedOf(ctx, p.job_id), items, today: day, notices, acceptance: acceptedOf(ctx, p.id, p.revision), lastAcceptance: acceptedOf(ctx, p.id, null),
  };
}
type State = ReturnType<typeof stateOf>;
/** What is said of it at the head of a job (pro_payment_plan_notices). */
export function noticesOf(ctx: Context, job: string) {
  const p = activeOf(ctx, job); if (!p) return { active: false, overdueCount: 0, overdueCents: 0, upcomingCount: 0, upcomingCents: 0, nextDue: null, awaitingAcceptance: false };
  const s = stateOf(ctx, p); return { active: true, ...s.notices, awaitingAcceptance: s.acceptance === null && s.remainingCents > 0 };
}
/** The installments of the plans in force that are not paid, of each job that is not cancelled, on a day: what the notices of the business are made of. */
export function open(ctx: Context, day = today(ctx), job: string | null = null) {
  return ctx.store.all<Plan>("select p.* from plans p join jobs j on j.id = p.job_id where p.status = 'active' and (?1 is null or p.job_id = ?1) order by p.created_at, p.id limit 500", job).map((p) => ({ plan: p, job: jobOf(ctx, p.job_id)!, state: stateOf(ctx, p, day) }));
}

// ---- Writing a revision
const bad = (message: string) => refuse("22023", message);
const amount = (v: unknown, min: number, max: number): number => (Number.isSafeInteger(v) && (v as number) >= min && (v as number) <= max ? (v as number) : bad("Invalid amount"));
function date(v: unknown): string {
  if (typeof v !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(v) || v < "2000-01-01" || v > "2100-12-31") return bad("Invalid date");
  const at = new Date(`${v}T00:00:00Z`); return !Number.isNaN(at.getTime()) && at.toISOString().slice(0, 10) === v ? v : bad("Invalid date");
}
const exactly = (v: unknown, keys: string[]): Args => { if (!isObject(v)) return bad("Invalid payment plan fields"); only(v, keys, "Invalid payment plan fields"); return v; };
/** Month steps keep the day, or take the last one of the month. */
function stepped(first: string, frequency: string, index: number): string {
  if (frequency !== "monthly") return later(first, (frequency === "weekly" ? 7 : 14) * index);
  const [y, m, d] = first.split("-").map(Number), last = new Date(Date.UTC(y, m - 1 + index + 1, 0)).getUTCDate();
  return new Date(Date.UTC(y, m - 1 + index, Math.min(d, last))).toISOString().slice(0, 10);
}
/** Whole colones, equal installments; the last one takes what is left of rounding. */
function split(total: number, down: number, count: number): number[] {
  const remaining = total - down; if (count < 1 || count > 60 || remaining <= 0) return bad("Invalid split");
  const base = Math.floor(remaining / count / 100) * 100; if (base < 100) return bad("Installments below one colon");
  return [...Array<number>(count - 1).fill(base), remaining - base * (count - 1)];
}
type Written = Omit<Revision, "plan_id" | "revision" | "action_id" | "created_at" | "content_hash"> & { items: Item[] };
function written(ctx: Context, job: string, args: Args): Written {
  const total = amount(args.totalCents, 100, MOST), down = amount(args.downPaymentCents, 0, MOST), fee = amount(args.feeCents, 0, FEE), late = amount(args.lateFeeCents, 0, FEE);
  if (down >= total) bad("Down payment must be below the total");
  if (typeof args.terms !== "string" || size(args.terms) > 1000 || args.terms.includes("\0")) return bad("Invalid terms");
  if (!down && args.downPaymentDate !== null) bad("No down payment date without a down payment");
  const downDay = down ? date(args.downPaymentDate) : null, schedule = args.schedule, items: Item[] = [], item = (seq: number, value: number, due: string | null, milestone: string | null = null, task: string | null = null) => items.push({ seq, kind: seq ? "installment" : "down", amount_cents: value, due, milestone_id: milestone, task_id: task });
  if (!isObject(schedule) || typeof schedule.mode !== "string") return bad("Invalid schedule");
  if (down) item(0, down, downDay);
  let frequency: string;
  if (schedule.mode === "auto") {
    const v = exactly(schedule, ["mode", "frequency", "count", "firstDue"]); frequency = v.frequency as string;
    if (!["weekly", "biweekly", "monthly"].includes(frequency) || !Number.isInteger(v.count) || (v.count as number) < 0 || (v.count as number) > 99) return bad("Invalid schedule");
    const first = date(v.firstDue); if (downDay !== null && first < downDay) bad("First installment before the down payment");
    split(total, down, v.count as number).forEach((value, n) => item(n + 1, value, stepped(first, frequency, n)));
  } else if (schedule.mode === "custom") {
    const v = exactly(schedule, ["mode", "items"]); frequency = "custom"; let last = downDay;
    if (!Array.isArray(v.items) || v.items.length < 1 || v.items.length > 60) return bad("Invalid installments");
    v.items.forEach((raw: unknown, n: number) => {
      const i = exactly(raw, ["amountCents", "dueDate", "milestoneId", "taskId"]); if ([i.dueDate, i.milestoneId, i.taskId].filter((x) => x !== null).length !== 1) bad("Each installment needs exactly one date or one milestone or one task");
      const value = amount(i.amountCents, 1, MOST);
      if (i.dueDate !== null) { const due = date(i.dueDate); if (last !== null && due < last) bad("Installment dates must not go backwards"); last = due; item(n + 1, value, due); }
      else if (i.milestoneId !== null) { const id = uuid(i.milestoneId); if (!ctx.store.one("select 1 x from job_milestones where job_id = ? and id = ? and archived = 0", job, id)) bad("Milestone not in this job"); item(n + 1, value, null, id); }
      else { const id = uuid(i.taskId); if (!ctx.store.one("select 1 x from job_tasks where job_id = ? and id = ? and archived = 0", job, id)) bad("Task not in this job"); item(n + 1, value, null, null, id); }
    });
  } else return bad("Invalid schedule mode");
  if (items.reduce((n, i) => n + i.amount_cents, 0) !== total) bad("Installments must add up to the total");
  return { total_cents: total, down_payment_cents: down, frequency, fee_cents: fee, late_fee_cents: late, terms: btrim(args.terms), items };
}
/** What the client accepts: it changes if anything of it does. */
const contentOf = (ctx: Context, p: string, n: number) => { const r = revisionOf(ctx, p, n); return JSON.stringify([r.total_cents, r.down_payment_cents, r.frequency, r.fee_cents, r.late_fee_cents, r.terms, itemsOf(ctx, p, n)]); };
function writeRevision(ctx: Context, job: string, plan: string, n: number, args: Args): void {
  const { items, ...row } = written(ctx, job, args), said = [plan, n, row, items];
  ctx.store.insert("plan_revisions", { plan_id: plan, revision: n, ...row, content_hash: token(said) + token([said]), action_id: ctx.id, created_at: ctx.now });
  for (const i of items) ctx.store.insert("plan_items", { plan_id: plan, revision: n, ...i });
}
const log = (ctx: Context, plan: Plan, action: string, revision: number) => ctx.store.insert("plan_history", { actor: ctx.session.person.id, action_id: ctx.id, plan_id: plan.id, job_id: plan.job_id, action, revision, at: ctx.now });
const active = (ctx: Context, j: Job) => !j.cancelled && !!ctx.store.one("select 1 x from clients where id = ? and archived = 0", j.client_id);
const jobIn = (ctx: Context, id: unknown): Job | undefined => (isPlain(id, 160) && id ? jobOf(ctx, id) : bad("Invalid job"));
/** The plan that is going to change, as whoever asks saw it. */
function going(ctx: Context, args: Args, keys: string[]): { job: Job; plan: Plan } {
  only(args, ["workId", "planId", "revision", ...keys], "Invalid payment plan fields"); if (!isRevision(args.revision)) bad("Invalid revision");
  const job = jobIn(ctx, args.workId) ?? refuse("42501", "Forbidden"), plan = ctx.store.one<Plan>("select * from plans where id = ? and job_id = ?", uuid(args.planId), job.id) ?? refuse("42501", "Forbidden");
  return plan.status === "active" && plan.revision === args.revision ? { job, plan } : refuse("40001", "Plan changed");
}
const notBilled = (ctx: Context, p: Plan) => { if (ctx.store.one("select 1 x from plan_charges p join charges c on c.id = p.charge_id where c.archived = 0 and substr(p.source_key, 1, 36) = ?", p.id)) refuse("22023", "An installment has an active invoice draft"); };
const out = (ctx: Context, id: string) => ({ plan: stateOf(ctx, planOf(ctx, id)!) });

function read(ctx: Context, workId: unknown) {
  const j = jobIn(ctx, workId) ?? refuse("P0002", "Work unavailable"), c = ctx.store.one<{ name: string; archived: number }>("select name, archived from clients where id = ?", j.client_id), a = accountOf(ctx, j.id), p = activeOf(ctx, j.id), link = linkedTo(ctx, j.id);
  return {
    workId: j.id, workTitle: j.service, clientName: c?.name ?? j.client_name, cancelled: j.cancelled === 1, clientArchived: c ? c.archived === 1 : true, today: today(ctx),
    account: { agreedCents: a.agreed, paidCents: a.paid, customerBalanceCents: a.agreed === null ? null : Math.max(a.agreed - a.paid, 0) },
    plan: p ? stateOf(ctx, p) : null,
    revisions: p ? ctx.store.all<{ revision: number; total_cents: number; created_at: number; accepted: number }>("select revision, total_cents, created_at, exists(select 1 from plan_acceptances a where a.plan_id = r.plan_id and a.revision = r.revision) accepted from plan_revisions r where plan_id = ? order by revision desc", p.id).map((r) => ({ revision: r.revision, totalCents: r.total_cents, createdAt: iso(r.created_at), accepted: r.accepted === 1 })) : [],
    history: ctx.store.all<{ action: string; revision: number; at: number; actor: string }>("select action, revision, at, actor from plan_history where job_id = ? order by n desc limit 30", j.id).map((h) => ({ action: h.action, revision: h.revision, at: iso(h.at), byClient: h.actor !== ctx.owner })),
    cancelledPlans: ctx.store.all<Plan & { total_cents: number }>("select p.*, r.total_cents from plans p join plan_revisions r on r.plan_id = p.id and r.revision = p.revision where p.job_id = ? and p.status = 'cancelled' order by p.cancelled_at desc limit 10", j.id).map((x) => ({ planId: x.id, cancelledAt: iso(x.cancelled_at!), reason: x.cancel_reason, revision: x.revision, totalCents: x.total_cents })),
    options: {
      milestones: ctx.store.all<{ id: string; title: string; day: string }>("select id, title, day from job_milestones where job_id = ? and archived = 0 order by day, id limit 100", j.id).map((m) => ({ id: m.id, title: m.title, date: m.day })),
      tasks: ctx.store.all<{ id: string; title: string; status: string; due: string | null }>("select id, title, status, due from job_tasks where job_id = ? and archived = 0 order by due is null, due, id limit 100", j.id).map((t) => ({ id: t.id, title: t.title, status: t.status, dueDate: t.due })),
    },
    linkedClient: link ? { name: link.name } : null, showInClientView: mayShow(ctx, j.id, "showPaymentPlan"),
  };
}

// ---- What the client of the job sees: amounts, days and terms; never what a charge is, nor the name of a task.
const clientJson = (s: State) => ({
  planId: s.planId, revision: s.revision, totalCents: s.totalCents, downPaymentCents: s.downPaymentCents, frequency: s.frequency, feeCents: s.feeCents, lateFeeCents: s.lateFeeCents, terms: s.terms, contentHash: s.contentHash,
  appliedCents: s.appliedCents, remainingCents: s.remainingCents, today: s.today, revisionCreatedAt: s.revisionCreatedAt,
  items: s.items.map((i) => ({ seq: i.seq, kind: i.kind, amountCents: i.amountCents, dueDate: i.dueDate, appliedCents: i.appliedCents, status: i.status, link: i.link && { kind: i.link.kind, title: i.link.kind === "milestone" ? i.link.title : null } })),
  acceptance: s.acceptance, canAccept: s.acceptance === null,
});

/** What the client sees of the plan of a job; null, there is none. */
export const planShown = (ctx: Context, job: string) => { const p = activeOf(ctx, job); return p ? clientJson(stateOf(ctx, p)) : null; };
/** `only`: just to this client. */
export function tellClients(ctx: Context, day: string, only: string | null = null): number {
  const soon = later(day, 3); let told = 0;
  for (const { plan, job, state } of open(ctx, day)) {
    if (!mayShow(ctx, job.id, "showPaymentPlan")) continue;
    for (const r of ctx.store.all<{ id: string; client: string }>("select id, client from requests where job_id = ?1 and client <> ?2 and (?3 is null or client = ?3) and status in ('confirmed', 'completed')", job.id, ctx.owner, only)) for (const i of state.items) {
      const due = i.dueDate, action = i.status === "overdue" ? "installment_overdue" : (i.status === "pending" || i.status === "partial") && due !== null && due >= day && due <= soon ? "installment_due_soon" : null;
      if (!action || due === null || ctx.store.one("select 1 x from plan_client_notices where plan_id = ? and revision = ? and seq = ? and due = ? and action = ? and client = ?", plan.id, plan.revision, i.seq, due, action, r.client)) continue;
      ctx.store.insert("plan_client_notices", { plan_id: plan.id, revision: plan.revision, seq: i.seq, due, action, client: r.client, request_id: r.id, created_at: ctx.now });
      announce(ctx, "notice", r.client, { kind: "installment", action, request: r.id, due }); told++;
    }
  }
  return told;
}

// ---- Late installments and the reminders that are written down
const levelOf = (days: number) => (days <= 0 ? null : days <= 7 ? ("late_light" as const) : days <= 30 ? ("late_moderate" as const) : ("late_severe" as const));
type Client = { name: string; email: string; phone: string };
function late(ctx: Context, job: string | null) {
  const day = today(ctx), soon = later(day, 3);
  return open(ctx, day, job).filter(({ job: j }) => !j.cancelled).flatMap(({ plan, job: j, state }) => {
    const c = ctx.store.one<Client>("select name, email, phone from clients where id = ?", j.client_id), fee = state.lateFeeCents;
    return state.items.flatMap((i) => {
      const due = i.dueDate, pending = i.amountCents - i.appliedCents; if (i.status === "paid" || due === null || pending <= 0 || due > soon) return [];
      const days = Math.max((Date.parse(day) - Date.parse(due)) / DAY, 0);
      return [{ workId: j.id, workTitle: j.service, clientId: j.client_id, clientName: c?.name ?? null, email: btrim(c?.email ?? "") || null, phone: btrim(c?.phone ?? "") || null, planId: plan.id, revision: plan.revision, seq: i.seq, itemKind: i.kind, dueDate: due, daysOverdue: days, pendingCents: pending, lateFeeCents: days > 0 ? fee : 0, kind: levelOf(days) ?? ("upcoming" as const) }];
    });
  });
}
type Reminder = { id: string; job_id: string; plan_id: string; seq: number; kind: string; channel: string; status: string; due: string; pending_cents: number; days_overdue: number; created_at: number; sent_at: number | null; provider_ref: string | null; client_name: string | null };
function mora(ctx: Context, workId: unknown) {
  const job = workId === undefined ? null : (jobIn(ctx, workId) ?? refuse("P0002", "Work unavailable")).id, rows = late(ctx, job), over = rows.filter((r) => r.kind !== "upcoming"), next = rows.filter((r) => r.kind === "upcoming"), worst = Math.max(0, ...rows.map((r) => r.daysOverdue)), sum = (all: typeof rows, of: "pendingCents" | "lateFeeCents") => all.reduce((n, r) => n + r[of], 0);
  rows.sort((a, b) => b.daysOverdue - a.daysOverdue || (a.dueDate < b.dueDate ? -1 : a.dueDate > b.dueDate ? 1 : a.workId < b.workId ? -1 : a.workId > b.workId ? 1 : a.seq - b.seq));
  const reminders = ctx.store.all<Reminder>("select r.*, c.name client_name from plan_reminders r join jobs j on j.id = r.job_id left join clients c on c.id = j.client_id where ?1 is null or r.job_id = ?1 order by r.n desc limit 50", job);
  return {
    today: today(ctx), workId: job,
    summary: { lateCount: over.length, lateCents: sum(over, "pendingCents"), lateFeeCents: sum(rows, "lateFeeCents"), upcomingCount: next.length, upcomingCents: sum(next, "pendingCents"), worstDays: worst, clientCount: new Set(over.map((r) => r.clientId)).size, worstLevel: levelOf(worst) },
    rows: rows.map(({ email, phone, ...r }) => ({ ...r, hasEmail: email !== null, hasPhone: phone !== null })),
    reminders: reminders.map((r) => ({ id: r.id, workId: r.job_id, planId: r.plan_id, seq: r.seq, kind: r.kind, channel: r.channel, status: r.status, dueDate: r.due, pendingCents: r.pending_cents, daysOverdue: r.days_overdue, createdAt: iso(r.created_at), sentAt: r.sent_at === null ? null : iso(r.sent_at), providerRef: r.provider_ref, clientName: r.client_name })),
  };
}

const PATH = "/api/pro/payment-plan", SEE = ["GET", PATH] as const, PUT = ["POST", PATH] as const, LATE = "/api/pro/payment-plan-reminders", WRITE = ["POST", LATE] as const;
export const plans = commands({
  "plans.read": { write: false, route: SEE, run(ctx, args) { only(args, ["workId"], "Invalid job"); return read(ctx, args.workId); } },
  /** For the sheet that is printed. */
  "plans.print": { write: false, route: ["GET", "/api/pro/payment-plan-print"], run(ctx, args) { only(args, ["workId"], "Invalid job"); return read(ctx, args.workId); } },
  "plans.notices": { write: false, route: SEE, run(ctx, args) { only(args, ["workId"], "Invalid job"); return noticesOf(ctx, (jobIn(ctx, args.workId) ?? refuse("P0002", "Work unavailable")).id); } },
  "plans.create": { write: true, route: PUT, run(ctx, args) {
    only(args, ["workId", "planId", ...KEYS], "Invalid payment plan fields"); const id = uuid(args.planId), j = jobIn(ctx, args.workId) ?? refuse("42501", "Forbidden");
    if (!active(ctx, j)) bad("Inactive job"); if (activeOf(ctx, j.id)) refuse("40001", "Job already has a plan"); if (planOf(ctx, id)) bad("Plan identity reused");
    // What was paid until now is not of this plan: it counts from the last line that is written.
    const base = ctx.store.one<{ id: string }>("select id from entries where job_id is not null order by position desc limit 1")?.id ?? null;
    ctx.store.insert("plans", { id, job_id: j.id, revision: 1, base_paid_cents: accountOf(ctx, j.id).paid, base_entry: base, created_at: ctx.now, updated_at: ctx.now });
    writeRevision(ctx, j.id, id, 1, args); log(ctx, planOf(ctx, id)!, "create", 1); return out(ctx, id);
  } },
  "plans.edit": { write: true, route: PUT, run(ctx, args) {
    const { job, plan } = going(ctx, args, KEYS); notBilled(ctx, plan); if (!active(ctx, job)) bad("Inactive job");
    const n = plan.revision + 1; writeRevision(ctx, job.id, plan.id, n, args);
    if (contentOf(ctx, plan.id, n) === contentOf(ctx, plan.id, plan.revision)) bad("No payment plan changes");
    ctx.store.run("update plans set revision = ?, updated_at = ? where id = ?", n, ctx.now, plan.id); log(ctx, plan, "edit", n); return out(ctx, plan.id);
  } },
  "plans.cancel": { write: true, route: PUT, run(ctx, args) {
    const { plan } = going(ctx, args, ["reason"]); notBilled(ctx, plan); const reason = typeof args.reason === "string" ? btrim(args.reason) : ""; if (!reason || size(reason) > 500) bad("Invalid reason");
    ctx.store.run("update plans set status = 'cancelled', cancelled_at = ?1, cancel_reason = ?2, updated_at = ?1 where id = ?3", ctx.now, reason, plan.id); log(ctx, plan, "cancel", plan.revision); return out(ctx, plan.id);
  } },
  /** The charge of one installment. */
  "plans.invoice": { write: true, route: PUT, run(ctx, args) {
    const { job, plan } = going(ctx, args, ["seq", "language"]); if (!active(ctx, job)) bad("Inactive job");
    const { seq, language } = args; if (!isRevision(seq) || seq > 99 || (language !== "es" && language !== "en")) return bad("Invalid installment");
    const items = itemsOf(ctx, plan.id, plan.revision), it = items.find((i) => i.seq === seq) ?? bad("Invalid installment"), key = `${plan.id}:${plan.revision}:${seq}`, en = language === "en";
    if (billed(ctx, key)) refuse("23505", "Installment already billed"); if (byParts(ctx, job.id)) refuse("23505", "Job already billed by another method");
    const due = itemOut(ctx, job.id, it).dueDate, short = (v: string, most: number) => [...v].slice(0, most).join(""), count = items.filter((i) => i.kind === "installment").length;
    const label = `${short(job.service, 120)} — ${it.kind === "down" ? (en ? "Down payment" : "Prima") : `${en ? "Installment" : "Cuota"} ${seq}${en ? " of " : " de "}${count}`}${due === null ? "" : `${en ? " · due " : " · vence "}${due}`}`;
    const price = `${Math.floor(it.amount_cents / 100)}${it.amount_cents % 100 ? `.${String(it.amount_cents % 100).padStart(2, "0").replace(/0$/, "")}` : ""}`;
    const { id } = direct(ctx, { clientId: job.client_id, title: short(label, 160), notes: en ? "Installment of the payment plan agreed with the customer. Internal draft: nothing is issued, sent or charged." : "Cuota del plan de pagos acordado con el cliente. Borrador interno: no se emite, no se envía ni se cobra nada.",
      lines: [{ kind: "service", productId: null, sku: "", description: short(label, 200), unit: "Sp", cabys: "", quantity: "1", unitPrice: price, discountType: "percent", discount: "0", discountReason: "", taxTreatment: "pending", taxRate: "0" }] }, job.id);
    ctx.store.insert("plan_charges", { charge_id: id, job_id: job.id, source_key: key, amount_cents: it.amount_cents, description: short(label, 200) });
    log(ctx, plan, "invoice", plan.revision); return { ...out(ctx, plan.id), draftId: id };
  } },

  // For whoever asked for the job.
  "bookings.plan": { write: false, route: "client", run(ctx, args) {
    only(args, ["requestId"], "Invalid payment plan query"); const { job, agreed } = askedBy(ctx, args.requestId);
    if (!agreed || !mayShow(ctx, job, "showPaymentPlan")) return { visible: false };
    return { visible: true, workTitle: jobOf(ctx, job)!.service, plan: planShown(ctx, job) };
  } },
  "bookings.accept_plan": { write: true, route: "client", run(ctx, args) {
    only(args, ["requestId", "planId", "revision", "contentHash"], "Invalid payment plan fields");
    if (!isRevision(args.revision)) bad("Invalid revision"); if (typeof args.contentHash !== "string" || !HASH.test(args.contentHash)) bad("Invalid hash");
    const r = ctx.store.one<{ job_id: string }>("select job_id from requests where id = ? and client = ? and job_id is not null and status in ('confirmed', 'completed')", uuid(args.requestId), ctx.session.person.id);
    if (!r || !mayShow(ctx, r.job_id, "showPaymentPlan")) return refuse("42501", "Forbidden");
    const p = ctx.store.one<Plan>("select * from plans where id = ? and job_id = ?", uuid(args.planId), r.job_id) ?? refuse("42501", "Forbidden"), rv = revisionOf(ctx, p.id, p.revision);
    if (p.status !== "active" || p.revision !== args.revision || rv.content_hash !== args.contentHash) refuse("40001", "Plan changed");
    if (acceptedOf(ctx, p.id, p.revision)) refuse("40001", "Plan already accepted");
    ctx.store.insert("plan_acceptances", { plan_id: p.id, revision: p.revision, client: ctx.session.person.id, request_id: args.requestId as string, content_hash: rv.content_hash, action_id: ctx.id, accepted_at: ctx.now });
    log(ctx, p, "accept", p.revision); return { plan: clientJson(stateOf(ctx, p)) };
  } },

  "plan_reminders.read": { write: false, route: ["GET", LATE], run(ctx, args) { if (args.workId === undefined) only(args, [], "Invalid mora query"); else only(args, ["workId"], "Invalid mora query"); return mora(ctx, args.workId); } },
  /** Writes down the reminders of this moment, once each. */
  "plan_reminders.prepare": { write: true, route: WRITE, run(ctx, args) {
    if (args.workId === undefined) only(args, [], "Invalid reminder request"); else only(args, ["workId"], "Invalid reminder request");
    const job = args.workId === undefined ? null : (jobIn(ctx, args.workId) ?? refuse("42501", "Owned work unavailable")).id, made = { created: 0, app: 0, email: 0, sms: 0, withoutContact: 0 }, fresh: Record<string, string | number | null>[] = [];
    for (const m of late(ctx, job)) for (const channel of ["app", "email", "sms"] as const) {
      if ((channel === "email" && m.email === null) || (channel === "sms" && m.phone === null)) { made.withoutContact++; continue; }
      if (ctx.store.one("select 1 x from plan_reminders where plan_id = ? and revision = ? and seq = ? and kind = ? and channel = ?", m.planId, m.revision, m.seq, m.kind, channel)) continue;
      fresh.push({ plan_id: m.planId, revision: m.revision, seq: m.seq, job_id: m.workId, kind: m.kind, channel, status: channel === "app" ? "recorded" : "queued", due: m.dueDate, pending_cents: m.pendingCents, days_overdue: m.daysOverdue, created_at: ctx.now });
      made.created++; made[channel]++;
    }
    // Back in the database those of one request have the same millisecond and are listed by their id: the ids go up in the order in which they are made.
    const ids = fresh.map(() => crypto.randomUUID()).sort();
    fresh.forEach((r, i) => ctx.store.insert("plan_reminders", { id: ids[i], ...r }));
    return made;
  } },
  "plan_reminders.queue": { write: false, route: WRITE, run(ctx, args) {
    only(args, [], "Invalid reminder request");
    return ctx.store.all<Reminder & { service: string; email: string | null; phone: string | null }>("select r.*, j.service, c.name client_name, c.email, c.phone from plan_reminders r join jobs j on j.id = r.job_id left join clients c on c.id = j.client_id where r.status = 'queued' order by r.n limit 100")
      .map((r) => ({ id: r.id, channel: r.channel, kind: r.kind, dueDate: r.due, pendingCents: r.pending_cents, daysOverdue: r.days_overdue, workTitle: r.service, clientName: r.client_name, to: btrim((r.channel === "email" ? r.email : r.phone) ?? "") || null }));
  } },
  "plan_reminders.mark": { write: true, route: WRITE, run(ctx, args) {
    only(args, ["id", "status", "providerRef"], "Invalid reminder result"); const id = uuid(args.id), { status, providerRef } = args; if ((status !== "sandbox_sent" && status !== "failed") || (providerRef !== null && typeof providerRef !== "string")) bad("Invalid reminder result");
    if (!ctx.store.one("select 1 x from plan_reminders where id = ? and status = 'queued'", id)) refuse("40001", "Reminder not queued");
    ctx.store.run("update plan_reminders set status = ?, sent_at = ?, provider_ref = ? where id = ?", status as string, ctx.now, providerRef === null ? null : [...(providerRef as string)].slice(0, 120).join(""), id); return { id, status };
  } },
  /**
   * The installments that are about to be due, or late, told to the account of the client in the site, once each (pro_client_installment_reminders_run). It is asked when
   * the owner looks at their notices, as today; without an e-mail and without a push.
   */
  "plan_reminders.tell_clients": { write: false, route: ["GET", "/api/pro/notifications"], run(ctx, args) {
    only(args, ["today"], "Invalid query"); return ctx.who!.owner ? tellClients(ctx, args.today === null ? today(ctx) : date(args.today)) : 0;
  } },
});
