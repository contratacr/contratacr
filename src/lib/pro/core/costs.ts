import { plain } from "./clients";
import { commands, type Args, type Context } from "./command";
import { refuse } from "./errors";
import { btrim, cents, day, isId, isObject, isPlain, isRevision, only, size, uuid } from "./input";
import { jobOf, type Job } from "./jobs";
import { within } from "./opportunity";
import { dayInCostaRica, iso, token } from "./store";

// What a job costs the business (pro_work_costs_*) and what the business buys (pro_expenses_*). It is internal: neither whoever only works there nor the client sees it.
// Hours are written here once, whether they come from the clock, by hand or as a cost.

const PAGE = 20, MOST_CENTS = 10_000_000_000, INTERNAL = ["admin", "manager"] as const;
/** As proInternalFinanceAllowed: only the owner, who administers and who manages know what something costs the business. */
export const internal = (ctx: Context) => ctx.who!.role === "admin" || ctx.who!.role === "manager";
const counter = (ctx: Context, name: "costs" | "expenses") => Number(ctx.store.meta(`${name}_revision`) ?? 0);
function advance(ctx: Context, name: "costs" | "expenses"): number { const next = counter(ctx, name) + 1; ctx.store.setMeta(`${name}_revision`, String(next)); return next; }
/** An amount over sixty minutes, rounded as the database does, without decimals in between. */
export const over = (minutes: number, perHour: number): number => Number((BigInt(minutes) * BigInt(perHour) + BigInt(30)) / BigInt(60));

export type Line = { position: number; id: string; job_id: string; kind: "time" | "time_void" | "expense" | "expense_unlink"; day: string; minutes: number | null; hourly_cents: number | null; amount_cents: number | null; note: string; expense_id: string | null; supplier_name: string | null; reversal_id: string | null; replaces_id: string | null; created_at: number };
type Expense = { id: string; supplier_id: string; supplier_name: string; day: string; due: string | null; concept: string; amount_cents: number; job_id: string | null; line_id: string | null };
type Supplier = { id: string; name: string; identification: string; email: string; phone: string; archived: number };
const lineOf = (ctx: Context, id: string) => ctx.store.one<Line>("select * from job_costs where id = ?", id);
const expenseOf = (ctx: Context, id: string) => ctx.store.one<Expense>("select * from expenses where id = ?", id);
/** The line that counts now for one that was written: itself, or the one that corrected it, or none. */
export function liveLine(ctx: Context, id: string): Line | undefined {
  for (let at: string | undefined = id; at !== undefined;) {
    if (!ctx.store.one("select 1 x from job_costs where reversal_id = ?", at)) return lineOf(ctx, at);
    at = ctx.store.one<{ id: string }>("select id from job_costs where replaces_id = ?", at)?.id;
  }
  return undefined;
}
type NewLine = Pick<Line, "id" | "job_id" | "kind" | "day" | "note"> & Partial<Pick<Line, "minutes" | "hourly_cents" | "amount_cents" | "expense_id" | "supplier_name" | "reversal_id" | "replaces_id">>;
const write = (ctx: Context, line: NewLine) => ctx.store.insert("job_costs", { ...line, created_at: ctx.now });
/** Whether something can still be charged to this job. */
export function active(ctx: Context, job: Job): Job { return job.cancelled || ctx.store.one("select 1 x from clients where id = ? and archived = 1", job.client_id) ? refuse("22023", "Inactive job or client") : job; }

/** Hours of a job, from anywhere: one line, and the costs move on. */
export function addTime(ctx: Context, job: Job, id: string, on: string, minutes: number, hourly: number | null, note: string, replaces: string | null = null): string {
  active(ctx, job);
  write(ctx, { id, job_id: job.id, kind: "time", day: on, minutes, hourly_cents: hourly, amount_cents: hourly === null ? null : over(minutes, hourly), note: [...note].slice(0, 300).join(""), replaces_id: replaces });
  return id;
}
export function voidTime(ctx: Context, line: Line, reason: string, id: string = crypto.randomUUID()): void {
  write(ctx, { id, job_id: line.job_id, kind: "time_void", day: dayInCostaRica(ctx.now), minutes: line.minutes, hourly_cents: line.hourly_cents, amount_cents: line.amount_cents, note: reason, reversal_id: line.id });
}
export const costsMoved = (ctx: Context) => advance(ctx, "costs");

/** A day that already came. */
export function pastDay(ctx: Context, v: unknown): string { const d = day(v); return d !== null && d <= dayInCostaRica(ctx.now) ? d : refuse("22023", "Invalid date"); }
export const minutesOf = (v: unknown): number => cents(v, 1440, 1);
export const noteOf = (v: unknown): string => (isPlain(v, 16_000) && size(btrim(v)) <= 300 ? btrim(v) : refuse("22023", "Invalid note"));
export const reasonOf = (v: unknown): string => noteOf(v) || refuse("22023", "Invalid reason");

const COMMON = ["clientId", "revision", "workId"];
/** The job of the costs that were seen, with nothing changed since. */
function open(ctx: Context, args: Args, keys: string[]): Job {
  only(args, [...COMMON, ...keys], "Invalid operation");
  if (!isPlain(args.workId, 160) || !args.workId || !isPlain(args.clientId, 160) || !isRevision(args.revision)) refuse("22023", "Invalid operation");
  const job = jobOf(ctx, args.workId as string);
  if (!job || job.client_id !== args.clientId) return refuse("P0002", "Invalid work");
  if (counter(ctx, "costs") !== args.revision) refuse("40001", "Costs changed");
  return job;
}
const done = (ctx: Context) => ({ id: ctx.id, revision: advance(ctx, "costs"), expenseRevision: counter(ctx, "expenses") });
/** A line of this job that was not taken back. */
function standingLine(ctx: Context, job: Job, id: unknown, kind: "time" | "expense"): Line {
  const l = lineOf(ctx, uuid(id));
  return l && l.job_id === job.id && l.kind === kind && !ctx.store.one("select 1 x from job_costs where reversal_id = ?", l.id) ? l : refuse("22023", "Invalid entry");
}
const hourlyOf = (v: unknown) => (v === null ? null : cents(v, MOST_CENTS));
/** An expense is a cost of one job at most. */
function link(ctx: Context, job: Job, e: Expense) {
  if (e.job_id !== null) refuse("23505", "The expense is of a job already");
  write(ctx, { id: ctx.id, job_id: job.id, kind: "expense", day: e.day, amount_cents: e.amount_cents, note: e.concept, expense_id: e.id, supplier_name: e.supplier_name });
  ctx.store.run("update expenses set job_id = ?, line_id = ? where id = ?", job.id, ctx.id, e.id);
}
const expensesSeen = (ctx: Context, v: unknown) => { if (!isRevision(v)) refuse("22023", "Invalid expense"); if (counter(ctx, "expenses") !== v) refuse("40001", "Expenses changed"); };

/** What was agreed for a job: the quote that its client accepted, in colones. The materials and what was paid come with the charges. */
export function agreedOf(ctx: Context, job: string): { agreed: number | null; source: string | null; tax: number | null; materials: number; balance: number | null } {
  const q = ctx.store.one<{ total: number; tax: number }>("select a.total_cents total, json_extract(v.content, '$.taxCents') tax from quote_jobs a join quote_versions v on v.id = a.version_id where a.job_id = ? and a.currency = 'CRC'", job);
  return { agreed: q?.total ?? null, source: q ? "estimate" : null, tax: q?.tax ?? null, materials: 0, balance: q?.total ?? null };
}

// ---- What the business buys
const paidOf = (_ctx: Context, _expense: string) => 0;
function expenseOut(ctx: Context, e: Expense) {
  const paid = paidOf(ctx, e.id);
  return { id: e.id, supplierId: e.supplier_id, supplierName: e.supplier_name, date: e.day, dueDate: e.due, currency: "CRC", concept: e.concept, amountCents: e.amount_cents, paidCents: paid, balanceCents: e.amount_cents - paid, status: paid === 0 ? "pending" : paid === e.amount_cents ? "paid" : "partial", workId: e.job_id };
}
const supplierOut = (s: Supplier) => ({ id: s.id, name: s.name, identification: s.identification, email: s.email, phone: s.phone, archived: s.archived === 1 });
function putExpense(ctx: Context, v: { id: string; supplierId: unknown; date: string; dueDate: string | null; concept: unknown; amountCents: unknown }): Expense {
  const { store, now } = ctx, before = expenseOf(ctx, v.id), concept = isPlain(v.concept, 16_000) ? v.concept.trim() : "", amount = cents(v.amountCents, MOST_CENTS, 1), s = store.one<Supplier>("select * from suppliers where id = ?", uuid(v.supplierId));
  if (!concept || size(concept) > 300 || (v.dueDate !== null && v.dueDate < v.date)) refuse("22023", "Invalid expense");
  if (!s || (s.archived && before?.supplier_id !== s.id)) return refuse("22023", "Invalid supplier");
  // The name stays as it was when it was bought.
  const row = { supplier_id: s.id, supplier_name: before?.supplier_id === s.id ? before.supplier_name : s.name, day: v.date, due: v.dueDate, concept, amount_cents: amount };
  if (before) store.run(`update expenses set ${Object.keys(row).map((k) => `${k} = ?`).join(", ")} where id = ?`, ...Object.values(row), v.id);
  else store.insert("expenses", { id: v.id, ...row, created_at: now });
  advance(ctx, "expenses");
  return expenseOf(ctx, v.id)!;
}

const COSTS = ["GET", "/api/pro/work-costs"] as const, COSTED = ["POST", "/api/pro/work-costs"] as const, EXPENSES = ["GET", "/api/pro/expenses"] as const, SPENT = ["POST", "/api/pro/expenses"] as const;
const asked = (args: Args, keys: string[]) => { within(args, keys); const { q = "", after = null } = args; if (!isPlain(q, 160)) return refuse("22023", "Invalid query"); return { q, after }; };

export const costs = commands({
  "costs.read": { write: false, route: COSTS, roles: INTERNAL, run(ctx, args) {
    const { after } = asked(args, ["clientId", "workId", "after"]), { store } = ctx, job = isPlain(args.workId, 160) ? jobOf(ctx, args.workId) : undefined;
    const from = after === null ? null : isObject(after) && Object.keys(after).join() === "position" && typeof after.position === "string" && /^\d{1,15}$/.test(after.position) ? Number(after.position) : refuse("22023", "Invalid cursor");
    if (!job || job.client_id !== args.clientId) return refuse("P0002", "Job unavailable");
    const lines = store.all<Line>("select * from job_costs where job_id = ? order by position desc", job.id), taken = new Set(lines.map((l) => l.reversal_id)), hours = lines.filter((l) => l.kind === "time" && !taken.has(l.id)), spent = new Map(store.all<Expense>("select * from expenses where job_id = ?", job.id).map((e) => [e.line_id, e]));
    const sum = (all: (number | null)[]) => all.reduce<number>((t, n) => t + (n ?? 0), 0), unknown = hours.filter((l) => l.hourly_cents === null), labor = sum(hours.map((l) => l.amount_cents)), expenses = sum([...spent.values()].map((e) => e.amount_cents)), money = agreedOf(ctx, job.id);
    const net = money.agreed === null ? null : money.agreed - (money.tax ?? 0), result = net === null || unknown.length ? null : net - labor - money.materials - expenses;
    // While an expense is of the job, its line says what the expense says now.
    const all = lines.map((l) => { const e = spent.get(l.id); return { position: l.position, row: { id: l.id, kind: l.kind, date: e?.day ?? l.day, minutes: l.minutes, hourlyCostCents: l.hourly_cents, amountCents: e?.amount_cents ?? l.amount_cents, note: e?.concept ?? l.note, expenseId: l.expense_id, supplierName: e?.supplier_name ?? l.supplier_name, reversalId: l.reversal_id, reversed: taken.has(l.id), at: iso(l.created_at) } }; });
    const page = all.filter((l) => from === null || l.position < from), context = { id: job.id, clientId: job.client_id, title: job.service, cancelled: job.cancelled === 1, clientArchived: !!store.one("select 1 x from clients where id = ? and archived = 1", job.client_id) }, revision = counter(ctx, "costs");
    return {
      revision, expenseRevision: counter(ctx, "expenses"), fingerprint: token([context, money, revision, all]), work: context,
      summary: {
        minutes: sum(hours.map((l) => l.minutes)), uncostedMinutes: sum(unknown.map((l) => l.minutes)), uncostedCount: unknown.length, laborCents: labor, materialCents: money.materials, expensesCents: expenses, totalCostCents: labor + money.materials + expenses,
        agreedCents: money.agreed, agreedSource: money.source, agreedTaxCents: money.tax, agreedNetCents: net, resultBasis: money.tax === null ? "as_agreed" : "without_tax", committedCents: 0, resultCents: result, resultWithCommittedCents: result,
      },
      items: page.slice(0, PAGE).map((l) => l.row), nextCursor: page.length > PAGE ? { position: String(page[PAGE - 1].position) } : null,
    };
  } },
  /** The expenses that are of no job yet. */
  "costs.candidates": { write: false, route: COSTS, roles: INTERNAL, run(ctx, args) {
    const { q, after } = asked(args, ["clientId", "workId", "q", "after"]), from = after === null ? "" : isObject(after) && Object.keys(after).join() === "id" ? uuid(after.id) : refuse("22023", "Invalid cursor"), job = isPlain(args.workId, 160) ? jobOf(ctx, args.workId) : undefined;
    if (!job || job.client_id !== args.clientId) return refuse("P0002", "Job unavailable");
    const all = ctx.store.all<Expense>("select * from expenses where job_id is null order by id").filter((e) => plain(`${e.concept} ${e.supplier_name}`).includes(plain(q))), rows = all.filter((e) => e.id > from), revision = counter(ctx, "costs"), expenseRevision = counter(ctx, "expenses");
    return { revision, expenseRevision, fingerprint: token([revision, expenseRevision, all]), items: rows.slice(0, PAGE).map((e) => ({ id: e.id, concept: e.concept, supplierName: e.supplier_name, date: e.day, amountCents: e.amount_cents })), nextCursor: rows.length > PAGE ? { id: rows[PAGE - 1].id } : null };
  } },
  "costs.add_time": { write: true, route: COSTED, run(ctx, args) {
    const job = open(ctx, args, ["date", "hourlyCostCents", "minutes", "note"]);
    addTime(ctx, job, ctx.id, pastDay(ctx, args.date), minutesOf(args.minutes), hourlyOf(args.hourlyCostCents), noteOf(args.note));
    return done(ctx);
  } },
  "costs.edit_time": { write: true, route: COSTED, run(ctx, args) {
    const job = active(ctx, open(ctx, args, ["date", "entryId", "hourlyCostCents", "minutes", "note", "reason"])), on = pastDay(ctx, args.date), minutes = minutesOf(args.minutes), hourly = hourlyOf(args.hourlyCostCents), note = noteOf(args.note), reason = reasonOf(args.reason), l = standingLine(ctx, job, args.entryId, "time");
    voidTime(ctx, l, reason); addTime(ctx, job, ctx.id, on, minutes, hourly, note, l.id);
    return done(ctx);
  } },
  "costs.void_time": { write: true, route: COSTED, run(ctx, args) {
    const job = open(ctx, args, ["entryId", "reason"]), reason = reasonOf(args.reason);
    voidTime(ctx, standingLine(ctx, job, args.entryId, "time"), reason, ctx.id);
    return done(ctx);
  } },
  "costs.link_expense": { write: true, route: COSTED, run(ctx, args) {
    const job = active(ctx, open(ctx, args, ["expenseId", "expenseRevision"]));
    if (!isId(args.expenseId)) return refuse("22023", "Invalid expense");
    expensesSeen(ctx, args.expenseRevision); link(ctx, job, expenseOf(ctx, args.expenseId) ?? refuse("22023", "Invalid expense"));
    return done(ctx);
  } },
  "costs.create_expense": { write: true, route: COSTED, run(ctx, args) {
    const job = active(ctx, open(ctx, args, ["amountCents", "concept", "date", "expenseId", "expenseRevision", "supplierId"])), date = pastDay(ctx, args.date), id = uuid(args.expenseId);
    expensesSeen(ctx, args.expenseRevision);
    if (expenseOf(ctx, id)) refuse("22023", "Invalid new expense");
    link(ctx, job, putExpense(ctx, { id, supplierId: args.supplierId, date, dueDate: null, concept: args.concept, amountCents: args.amountCents }));
    return done(ctx);
  } },
  "costs.unlink_expense": { write: true, route: COSTED, run(ctx, args) {
    const job = open(ctx, args, ["entryId", "reason"]), reason = reasonOf(args.reason), l = standingLine(ctx, job, args.entryId, "expense"), e = expenseOf(ctx, l.expense_id!)!;
    write(ctx, { id: ctx.id, job_id: job.id, kind: "expense_unlink", day: dayInCostaRica(ctx.now), amount_cents: e.amount_cents, note: reason, expense_id: e.id, supplier_name: e.supplier_name, reversal_id: l.id });
    ctx.store.run("update expenses set job_id = null, line_id = null where id = ?", e.id);
    return done(ctx);
  } },

  "suppliers.page": { write: false, route: EXPENSES, roles: INTERNAL, run(ctx, args) {
    const { q, after } = asked(args, ["q", "after", "archived"]), { archived = false } = args; if (typeof archived !== "boolean") refuse("22023", "Invalid query");
    const rows = ctx.store.all<Supplier>("select * from suppliers where archived = ? and id > ? order by id", archived ? 1 : 0, after === null ? "" : uuid(after)).filter((s) => `${s.name} ${s.identification} ${s.email}`.toLowerCase().includes(q.toLowerCase()));
    return { revision: counter(ctx, "expenses"), items: rows.slice(0, PAGE).map(supplierOut), nextCursor: rows.length > PAGE ? rows[PAGE - 1].id : null };
  } },
  "suppliers.save": { write: true, route: SPENT, run(ctx, args) {
    only(args, ["archived", "email", "id", "identification", "name", "phone", "revision"], "Invalid supplier");
    const { email, identification, phone, archived } = args, name = isPlain(args.name, 16_000) ? args.name.trim() : "", id = uuid(args.id);
    if (!name || size(name) > 160 || !isPlain(email, 254) || !isPlain(identification, 40) || !isPlain(phone, 40) || typeof archived !== "boolean") return refuse("22023", "Invalid supplier");
    expensesSeen(ctx, args.revision);
    ctx.store.run("insert into suppliers(id, name, identification, email, phone, archived) values(?, ?, ?, ?, ?, ?) on conflict(id) do update set name = excluded.name, identification = excluded.identification, email = excluded.email, phone = excluded.phone, archived = excluded.archived", id, name, identification, email, phone, archived ? 1 : 0);
    return { id, revision: advance(ctx, "expenses") };
  } },
  "expenses.page": { write: false, route: EXPENSES, roles: INTERNAL, run(ctx, args) {
    const { q, after } = asked(args, ["q", "after"]), rows = ctx.store.all<Expense>("select * from expenses where id > ? order by id", after === null ? "" : uuid(after)).filter((e) => `${e.concept} ${e.supplier_name}`.toLowerCase().includes(q.toLowerCase()));
    return { revision: counter(ctx, "expenses"), items: rows.slice(0, PAGE).map((e) => expenseOut(ctx, e)), nextCursor: rows.length > PAGE ? rows[PAGE - 1].id : null };
  } },
  "expenses.save": { write: true, route: SPENT, run(ctx, args) {
    only(args, ["amountCents", "concept", "date", "dueDate", "id", "revision", "supplierId"], "Invalid expense");
    const id = uuid(args.id), date = day(args.date) ?? refuse("22023", "Invalid date"), dueDate = day(args.dueDate);
    expensesSeen(ctx, args.revision); putExpense(ctx, { id, supplierId: args.supplierId, date, dueDate, concept: args.concept, amountCents: args.amountCents });
    return { id, revision: counter(ctx, "expenses") };
  } },
});
