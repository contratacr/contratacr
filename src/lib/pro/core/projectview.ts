import { commands, type Context } from "./command";
import { refuse } from "./errors";
import { clock, instant } from "./hours";
import { btrim, only, uuid } from "./input";
import { FILES, type File } from "./jobfiles";
import { OF_JOB } from "./job-quotes";
import { jobOf, type Job } from "./jobs";
import { accountOf, saidOf, voidOf, type Entry } from "./ledger";
import { unread } from "./messages";
import { planShown, tellClients } from "./plans";
import { requestOf } from "./requests";
import { askedBy, mayShow } from "./showing";
import { dayInCostaRica, iso } from "./store";
import { jobFor } from "./work";

// What whoever asked for a job sees of it all together (pro_client_finances_client_read, pro_client_project_quotes_read, pro_client_project_overview and pro_client_journal_read). Only
// of what the business shows, and never a cost, a margin nor a note. What is of the whole mode (contracts, choices, changes of a job, daily logs) is not in the object: a business that
// has any of it stays in the database, so here there is none, as there for whoever has none.

const ANSWERED = "('shared', 'changes_requested', 'accepted', 'declined')";
type Told = { id: string; content: string; version: number; status: string; created_at: number };
/** The last version that this person was given of each quote of the job. `request`: also the ones that were given in it, whatever became of the quote. */
export function quotesOf(ctx: Context, job: Job, request: string | null) {
  const { store } = ctx, me = ctx.session.person.id, all = store.all<{ id: string }>(`select q.id from quotes q where (q.archived = 0 and (${OF_JOB})) or (?2 is not null and q.recipient_request = ?2)`, job.id, request);
  return all.flatMap(({ id }) => store.all<Told>(`select id, content, version, status, created_at from quote_versions where quote_id = ? and recipient = ? and status in ${ANSWERED} order by version desc limit 1`, id, me))
    .sort((a, b) => b.created_at - a.created_at || (a.id < b.id ? -1 : 1)).map((v) => { const c = JSON.parse(v.content) as { title: string; totalCents: number; currency: string }; return { id: v.id, title: c.title, version: v.version, status: v.status, totalCents: c.totalCents, currency: c.currency, sharedAt: iso(v.created_at) }; });
}
function moneyOf(ctx: Context, job: Job) {
  const { store } = ctx, a = accountOf(ctx, job.id), invoices = store.all<{ id: string; title: string; created_at: number; total_cents: number }>("select id, title, created_at, total_cents from charges where job_id = ? and archived = 0 order by created_at desc, id", job.id);
  return {
    invoices, summary: { agreedCents: a.agreed, paidCents: a.paid, creditNotesCents: 0, balanceCents: a.agreed === null ? null : Math.max(a.agreed - a.paid, 0), creditCents: Math.max(a.paid - (a.agreed ?? 0), 0), invoicedCents: invoices.reduce((n, c) => n + c.total_cents, 0) },
  };
}
/** Of the plan of work: what was given days, by phases, and the next date that matters. */
function planned(ctx: Context, job: string, today: string) {
  const { store } = ctx, t = store.one<{ total: number; done: number; last: string | null }>("select count(*) total, coalesce(sum(t.status = 'done'), 0) done, max(p.ends) last from task_plans p join job_tasks t on t.id = p.task_id and t.archived = 0 left join job_phases f on f.job_id = p.job_id and f.id = p.phase_id and f.archived = 0 where p.job_id = ? and (f.id is not null or p.starts is not null)", job)!;
  return { nextMilestone: store.one<{ title: string; date: string }>("select title, day date from job_milestones where job_id = ? and archived = 0 and day >= ? order by day, id limit 1", job, today) ?? null, total: t.total, done: t.done, plannedEnd: t.last };
}
const JOURNAL = "/api/pro/work-journal";

export const projectview = commands({
  "bookings.finances": { write: false, route: "client", run(ctx, args) {
    only(args, ["requestId"], "Invalid query"); const { job: id, agreed } = askedBy(ctx, args.requestId), job = jobOf(ctx, id); if (!agreed || !job || !mayShow(ctx, id, "showFinances")) return { visible: false };
    const { summary, invoices } = moneyOf(ctx, job), payments = ctx.store.all<Entry>("select * from entries where job_id = ? and kind = 'payment' order by created_at desc, id", id);
    return {
      visible: true, workTitle: job.service, summary, quotes: quotesOf(ctx, job, null), invoices: invoices.map((c) => ({ id: c.id, title: c.title, createdAt: iso(c.created_at), totalCents: c.total_cents })),
      payments: payments.map((e) => { const { receivedOn, method } = saidOf(ctx, e.id); return { id: e.id, amountCents: e.amount_cents, receivedOn, method, voided: !!voidOf(ctx, e.id), recordedAt: iso(e.created_at) }; }),
    };
  } },
  "bookings.quotes": { write: false, route: "client", run(ctx, args) {
    only(args, ["requestId"], "Invalid query"); const r = requestOf(ctx, uuid(args.requestId)); if (r?.client !== ctx.session.person.id) return refuse("P0002", "Appointment unavailable");
    const job = r.job_id !== null && (r.status === "confirmed" || r.status === "completed") ? jobOf(ctx, r.job_id) : undefined; return { items: job ? quotesOf(ctx, job, r.id).slice(0, 50).map(({ id, ...q }) => ({ publicationId: id, ...q })) : [] };
  } },
  /** The first thing of the job: what waits for this person, what is next, the money, the last message and the last files. */
  "bookings.overview": { write: false, route: "client", run(ctx, args) {
    only(args, ["requestId"], "Invalid overview query"); const { job: id, agreed } = askedBy(ctx, args.requestId), job = jobOf(ctx, id), r = requestOf(ctx, args.requestId as string)!, { store } = ctx, me = ctx.session.person.id, today = dayInCostaRica(ctx.now); if (!agreed || !job) return { visible: false };
    // Its installments that are late, or about to be due, are told to them now, once each.
    tellClients(ctx, today, me);
    const approvals: object[] = quotesOf(ctx, job, r.id).filter((q) => q.status === "shared").reverse().map((q) => ({ kind: "quote", id: q.id, title: q.title, amountCents: q.totalCents, currency: q.currency, date: q.sharedAt })), plan = mayShow(ctx, id, "showPaymentPlan") ? planShown(ctx, id) : null;
    if (plan?.canAccept) approvals.push({ kind: "payment_plan", id: plan.planId, title: null, amountCents: plan.totalCents, date: plan.revisionCreatedAt });
    const left = (i: { amountCents: number; appliedCents: number }) => i.amountCents - i.appliedCents, late = plan?.items.filter((i) => i.status === "overdue") ?? [], next = plan?.items.filter((i) => i.status !== "paid" && i.dueDate !== null).sort((a, b) => (a.dueDate! < b.dueDate! ? -1 : a.dueDate! > b.dueDate! ? 1 : a.seq - b.seq))[0];
    const { summary: s } = moneyOf(ctx, job), last = store.one<{ side: string; body: string; created_at: number }>("select side, body, created_at from messages where request_id = ? order by n desc limit 1", r.id), files = mayShow(ctx, id, "showFiles") ? store.all<File>(`${FILES} where f.entity = 'job' and f.entity_id = ? and j.ready = 1 and j.shared_at is not null and j.client = ? order by f.created_at desc, f.id desc limit 4`, id, me) : null, visit = instant(job.starts);
    return {
      visible: true, requestId: r.id, today, workTitle: job.service, professionalName: btrim(ctx.session.owner?.businessName ?? "") || btrim(ctx.session.owner?.name ?? ""), stage: job.cancelled ? "cancelled" : job.stage === "completed" || r.status === "completed" ? "completed" : job.stage,
      nextVisit: r.origin !== "project_invite" && !job.cancelled && job.stage === "scheduled" && visit !== null && visit > ctx.now ? clock(visit) : null, approvals,
      finances: mayShow(ctx, id, "showFinances") ? { agreedCents: s.agreedCents, paidCents: s.paidCents, balanceCents: s.balanceCents, invoicedCents: s.invoicedCents } : null,
      installments: plan ? { remainingCents: plan.remainingCents, overdueCount: late.length, overdueCents: late.reduce((n, i) => n + left(i), 0), next: next ? { dueDate: next.dueDate, amountCents: left(next), status: next.status } : null } : null,
      schedule: mayShow(ctx, id, "showSchedule") ? planned(ctx, id, today) : null,
      messages: { unread: unread(ctx, r.id, "client"), last: last ? { side: last.side, body: [...last.body].slice(0, 140).join(""), createdAt: iso(last.created_at) } : null },
      files: files && { items: files.slice(0, 3).map((f) => ({ id: f.id, name: f.name, mimeType: f.mime, publishedAt: iso(f.shared_at!) })), more: files.length > 3 },
    };
  } },

  // The daily logs are of the whole mode: nobody who has one is here. The simple screen and the client ask for them all the same, and there are none.
  "journal.read": { write: false, route: ["GET", JOURNAL], run(ctx, args) { only(args, ["workId"], "Invalid journal query"); return { workId: jobFor(ctx, args.workId, "P0002").id, entries: {}, visibleCount: 0, migratedUpdates: 0 }; } },
  "journal.set": { write: true, route: ["POST", JOURNAL], run: () => refuse("P0002", "Entry unavailable") },
  "bookings.journal": { write: false, route: "client", run(ctx, args) { only(args, ["requestId"], "Invalid query"); const { job, agreed } = askedBy(ctx, args.requestId); return agreed ? { workId: job, items: [] } : refuse("42501", "Forbidden"); } },
});
