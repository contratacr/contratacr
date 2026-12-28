import { commands, event, type Args, type Context } from "./command";
import { refuse } from "./errors";
import { DAY } from "./hours";
import { btrim, isPlain, isRevision, only, size, uuid } from "./input";
import { requestOf } from "./requests";
import { dayInCostaRica, iso } from "./store";
import { jobFor } from "./work";

// What a business shows of a job to whoever asked for it: which parts (pro_client_dashboard_*) and which charges (pro_invoice_delivery_* and pro_invoice_lifecycle). It is to be
// seen in the account of the client; whether something was also sent by e-mail is said by the route, which is who sends it.

/** A charge, with what was paid of it. */
export type Shown = { id: string; title: string; receiver: string; preparation: string | null; client_id: string; job_id: string | null; total_cents: number; archived: number; created_at: number; covered: number; status: "sent" | "recalled" | null; sent_at: number | null; viewed_at: number | null };
export const CHARGES = "select c.id, c.title, c.receiver, c.preparation, c.client_id, c.job_id, c.total_cents, c.archived, c.created_at, (select coalesce(sum(amount_cents), 0) from covered where charge_id = c.id) covered, d.status, d.sent_at, d.viewed_at from charges c left join charge_deliveries d on d.charge_id = c.id";
const chargeOf = (ctx: Context, id: unknown) => ctx.store.one<Shown>(`${CHARGES} where c.id = ?`, uuid(id));
/** When a charge is due: the day written in it, plus its days of credit; without one, the day it was made. */
export function dueOf(c: Pick<Shown, "preparation" | "created_at">): string | null {
  const p = c.preparation === null ? null : (JSON.parse(c.preparation) as { plannedDate: string; saleCondition: string; creditDays: number }), made = dayInCostaRica(c.created_at);
  if (!p) return made;
  return p.saleCondition === "credit" ? (p.plannedDate ? new Date(Date.parse(p.plannedDate) + p.creditDays * DAY).toISOString().slice(0, 10) : null) : p.plannedDate || made;
}
/** Where a charge is. Nothing of this is written: it comes from what was paid, the day it is due and whether it was shown. */
export function lifeOf(ctx: Context, c: Shown) {
  const left = c.total_cents - c.covered, dueDate = dueOf(c), today = dayInCostaRica(ctx.now), late = left > 0 && dueDate !== null && dueDate < today;
  const status = c.archived ? "void" : c.total_cents > 0 && left <= 0 ? "paid" : c.status !== "sent" ? "draft" : late ? "overdue" : left < c.total_cents ? "partial" : c.viewed_at !== null ? "viewed" : "sent";
  return { draftId: c.id, status, totalCents: c.total_cents, balanceCents: Math.max(left, 0), dueDate, daysOverdue: status === "overdue" ? (Date.parse(today) - Date.parse(dueDate!)) / DAY : 0, delivered: c.status === "sent", sentAt: c.sent_at === null ? null : iso(c.sent_at), viewedAt: c.viewed_at === null ? null : iso(c.viewed_at) };
}
const note = (ctx: Context, charge: string, action: string, ref: string | null = null) => ctx.store.insert("charge_delivery_events", { id: crypto.randomUUID(), charge_id: charge, action, at: ctx.now, provider_ref: ref });
/** The one that is going to be shown, or taken back. */
function moving(ctx: Context, id: unknown): Shown { const c = chargeOf(ctx, id) ?? refuse("42501", "Charge unavailable"); return c.archived ? refuse("40001", "Restore the charge first") : c; }

// ---- Which parts of the job
/** In the words of the screen, and what each one is when nobody chose: the first three are seen. */
const PARTS = { showUpdates: "updates", showDailyLogs: "daily_logs", showFiles: "files", showAllowances: "allowances", showSelections: "selections", showSchedule: "schedule", showPunchlist: "punchlist", showContracts: "contracts", showMoodBoards: "mood_boards", showFinances: "finances", showPaymentPlan: "payment_plan" } as const;
const NAMES = Object.keys(PARTS) as (keyof typeof PARTS)[], ALWAYS = NAMES.slice(0, 3), SAID = [...ALWAYS, "revision", "welcomeText", "workId"];
type View = Record<(typeof PARTS)[keyof typeof PARTS], number> & { welcome: string | null; revision: number; updated_at: number };
const viewOf = (ctx: Context, job: string) => ctx.store.one<View>("select * from job_views where job_id = ?", job);
const settingsOf = (job: string, v: View | undefined) => ({ workId: job, ...(Object.fromEntries(NAMES.map((n) => [n, v ? v[PARTS[n]] === 1 : ALWAYS.includes(n)])) as Record<keyof typeof PARTS, boolean>), welcomeText: v?.welcome ?? null, revision: v?.revision ?? 0, updatedAt: v ? iso(v.updated_at) : null });
/** Whether the client of this job may see that part now. */
export const mayShow = (ctx: Context, job: string, part: keyof typeof PARTS): boolean => settingsOf(job, viewOf(ctx, job))[part];
/** The request of whoever is asking, once it has a job. */
export function askedBy(ctx: Context, id: unknown): { job: string; agreed: boolean } { const r = requestOf(ctx, uuid(id)); return r?.client === ctx.session.person.id && r.job_id !== null ? { job: r.job_id, agreed: r.status === "confirmed" || r.status === "completed" } : refuse("P0002", "Appointment unavailable"); }

const SHOW = "/api/pro/invoice-delivery", VIEW = "/api/pro/client-dashboard";
export const showing = commands({
  "charges.shown": { write: false, route: ["GET", SHOW], run(ctx, args) {
    only(args, ["id"], "Invalid charge"); const c = chargeOf(ctx, args.id) ?? refuse("P0002", "Charge unavailable"), client = ctx.store.one<{ name: string; email: string }>("select name, email from clients where id = ?", c.client_id)!;
    return { ...lifeOf(ctx, c), title: c.title, workId: c.job_id, hasWork: c.job_id !== null, recipientEmail: btrim(client.email) || null, clientName: client.name, events: ctx.store.all<{ action: string; at: number; provider_ref: string | null }>("select action, at, provider_ref from charge_delivery_events where charge_id = ? order by at desc, n desc limit 30", c.id).map((e) => ({ action: e.action, at: iso(e.at), providerRef: e.provider_ref })) };
  } },
  /** `email`: whether the route sent it also by e-mail, and `emailRef` what came of it. */
  "charges.show": { write: true, route: ["POST", SHOW], run(ctx, args) {
    only(args, ["email", "emailRef", "id"], "Invalid delivery fields"); const c = moving(ctx, args.id), { store, now } = ctx; if (c.job_id === null) return refuse("22023", "Only charges of a job can be shown to the client"); if (c.total_cents <= 0) refuse("22023", "Nothing to show");
    if (store.one("select 1 x from jobs where id = ? and cancelled = 1", c.job_id)) refuse("40001", "Restore the job first"); const { email, emailRef } = args; if (typeof email !== "boolean" || (emailRef !== null && typeof emailRef !== "string")) return refuse("22023", "Invalid delivery fields");
    const again = c.status === "sent"; if (again) store.run("update charge_deliveries set revision = revision + 1, updated_at = ? where charge_id = ?", now, c.id); else store.run("insert into charge_deliveries(charge_id, status, sent_at, updated_at) values(?1, 'sent', ?2, ?2) on conflict(charge_id) do update set status = 'sent', sent_at = excluded.sent_at, viewed_at = null, revision = revision + 1, updated_at = excluded.updated_at", c.id, now);
    note(ctx, c.id, again ? "resend" : "send"); if (email) note(ctx, c.id, emailRef === null ? "email_failed" : "email_sandbox_sent", emailRef === null ? null : [...emailRef].slice(0, 120).join("")); return lifeOf(ctx, chargeOf(ctx, c.id)!);
  } },
  "charges.hide": { write: true, route: ["POST", SHOW], run(ctx, args) {
    only(args, ["id"], "Invalid delivery fields"); const c = moving(ctx, args.id); if (c.status !== "sent") refuse("40001", "The charge was not shown");
    ctx.store.run("update charge_deliveries set status = 'recalled', revision = revision + 1, updated_at = ? where charge_id = ?", ctx.now, c.id); note(ctx, c.id, "recall"); return lifeOf(ctx, chargeOf(ctx, c.id)!);
  } },
  /** For whoever asked for the job: the charges of it that the business shows now. The first look is written down. */
  "bookings.charges": { write: false, route: "client", run(ctx, args) {
    only(args, ["requestId"], "Invalid query"); const { job, agreed } = askedBy(ctx, args.requestId); if (!agreed || !mayShow(ctx, job, "showFinances")) return { visible: false };
    const all = ctx.store.all<Shown>(`${CHARGES} where c.job_id = ? and d.status = 'sent' and c.archived = 0 order by d.sent_at desc, c.id limit 200`, job);
    for (const c of all) if (c.viewed_at === null) { ctx.store.run("update charge_deliveries set viewed_at = ?1, updated_at = ?1 where charge_id = ?2", ctx.now, c.id); note(ctx, c.id, "view"); c.viewed_at = ctx.now; }
    return { visible: true, invoices: all.map((c) => { const { status, totalCents, balanceCents, dueDate, daysOverdue, sentAt } = lifeOf(ctx, c); return { id: c.id, title: c.title, status, totalCents, balanceCents, dueDate, daysOverdue, sentAt }; }) };
  } },

  "views.read": { write: false, route: ["GET", VIEW], run(ctx, args) {
    only(args, ["workId"], "Invalid dashboard query"); const job = jobFor(ctx, args.workId, "P0002").id, r = ctx.store.one<{ id: string; client_name: string }>("select id, client_name from requests where job_id = ? and status in ('confirmed', 'completed') order by updated_at desc, id desc", job);
    const history = ctx.store.all<{ id: string; at: number; before: string | null; after: string }>("select id, at, before, after from events where entity = 'job_view' and entity_id = ? order by n desc limit 20", job).map((e) => ({ actionId: e.id, at: iso(e.at), before: e.before === null ? null : (JSON.parse(e.before) as unknown), after: JSON.parse(e.after) as unknown }));
    return { settings: settingsOf(job, viewOf(ctx, job)), history, recipientName: r?.client_name ?? null, previewRequestId: r?.id ?? null };
  } },
  "views.save": { write: true, route: ["POST", VIEW], run(ctx, args: Args) {
    const bad = () => refuse("22023", "Invalid dashboard fields"), { revision, welcomeText } = args; if (SAID.some((k) => !(k in args)) || Object.keys(args).some((k) => !SAID.includes(k) && !(k in PARTS)) || NAMES.some((n) => n in args && typeof args[n] !== "boolean") || !isRevision(revision) || (welcomeText !== null && !isPlain(welcomeText, 16_000))) return bad();
    const welcome = btrim((welcomeText as string | null) ?? "") || null; if (welcome !== null && size(welcome) > 1000) return bad(); const job = jobFor(ctx, args.workId).id, row = viewOf(ctx, job), before = settingsOf(job, row); if (before.revision !== revision) refuse("40001", "Dashboard changed");
    const next = Object.fromEntries(NAMES.map((n) => [n, (args[n] as boolean | undefined) ?? before[n]])) as Record<keyof typeof PARTS, boolean>; if (row && NAMES.every((n) => next[n] === before[n]) && welcome === before.welcomeText) refuse("22023", "No dashboard changes");
    const said = Object.fromEntries(NAMES.map((n) => [PARTS[n], next[n] ? 1 : 0])), names = Object.keys(said); if (row) ctx.store.run(`update job_views set ${names.map((n) => `${n} = ?, `).join("")}welcome = ?, revision = revision + 1, updated_at = ? where job_id = ?`, ...Object.values(said), welcome, ctx.now, job); else ctx.store.insert("job_views", { job_id: job, ...said, welcome, created_at: ctx.now, updated_at: ctx.now });
    const settings = settingsOf(job, viewOf(ctx, job)); event(ctx, "save", "job_view", job, row ? before : null, settings, ctx.id); return { settings };
  } },
  "bookings.view": { write: false, route: "client", run(ctx, args) { only(args, ["requestId"], "Invalid query"); const { job, agreed } = askedBy(ctx, args.requestId), v = settingsOf(job, viewOf(ctx, job)); return { showUpdates: v.showUpdates, showDailyLogs: v.showDailyLogs, showFiles: v.showFiles, welcomeText: agreed ? v.welcomeText : null }; } },
});
