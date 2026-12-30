import { plain } from "./clients";
import { commands, type Args, type Context } from "./command";
import { refuse } from "./errors";
import { btrim, cents, day, isId, isObject, isPlain, isRevision, only, size, uuid } from "./input";
import { jobOf, type Job } from "./jobs";
import { billedIn, expenseNotBilled, lineNotBilled } from "./billed";
import { accountOf } from "./ledger";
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
  lineNotBilled(ctx, line.id);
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

// ---- What the business buys
const PAID_BY = ["cash", "transfer", "card", "sinpe", "check", "other"], RATES = [50, 100, 200, 400, 1300], KINDS = ["materials", "labor", "subcontract", "equipment", "transport", "permits", "other"], SAID = ["billable", "category", "paymentMethod", "vatRateBps"];
type Details = { ref: string; taxable: number; revision: number; billable: number; payment_method: string | null; vat_rate_bps: number | null; category: string | null };
type Payment = { id: string; expense_id: string; kind: "payment" | "reverse"; payment_id: string | null; amount_cents: number; day: string; method: string; reference: string; note: string; created_at: number };
type Receipt = { id: string; expense_id: string; object_key: string; name: string; mime: string; size: number; sha256: string; archived: number; created_at: number };
const paidOf = (ctx: Context, expense: string) => ctx.store.one<{ n: number }>("select coalesce(sum(case kind when 'payment' then amount_cents else -amount_cents end), 0) n from expense_payments where expense_id = ?", expense)!.n;
const detailsOf = (ctx: Context, id: string) => ctx.store.one<Details>("select * from expense_details where expense_id = ?", id);
/** What is said besides, only when it is said: whether the client pays it, how it was paid, its tax and its kind. */
function describe(ctx: Context, id: string, args: Args, whole = false): void {
  if (!SAID.some((k) => k in args)) return; const d = detailsOf(ctx, id)!, old = whole ? { billable: false, paymentMethod: null, vatRateBps: null, category: null } : { billable: d.billable === 1, paymentMethod: d.payment_method, vatRateBps: d.vat_rate_bps, category: d.category }, { billable, paymentMethod, vatRateBps, category } = { ...old, ...Object.fromEntries(SAID.filter((k) => k in args).map((k) => [k, args[k]])) } as Record<string, unknown>;
  const one = (v: unknown, all: unknown[]) => v === null || all.includes(v); if (typeof billable !== "boolean" || !one(paymentMethod, PAID_BY) || !one(vatRateBps, RATES) || !one(category, KINDS)) refuse("22023", "Invalid expense metadata");
  if (billable !== (d.billable === 1) || vatRateBps !== d.vat_rate_bps) expenseNotBilled(ctx, id);
  ctx.store.run("update expense_details set billable = ?, payment_method = ?, vat_rate_bps = ?, category = ? where expense_id = ?", billable ? 1 : 0, paymentMethod as string | null, vatRateBps as number | null, category as string | null, id);
}
const metaOut = (id: string, d: Details) => ({ expenseId: id, ref: d.ref, taxable: d.taxable === 1, revision: d.revision });
function expenseOut(ctx: Context, e: Expense) {
  const paid = paidOf(ctx, e.id), d = detailsOf(ctx, e.id)!, rate = d.vat_rate_bps, net = rate === null ? null : Number((BigInt(e.amount_cents) * BigInt(20_000) + BigInt(10_000 + rate)) / BigInt(2 * (10_000 + rate)));
  const r = ctx.store.one<Receipt>("select * from expense_receipts where expense_id = ? and archived = 0", e.id);
  return { id: e.id, supplierId: e.supplier_id, supplierName: e.supplier_name, date: e.day, dueDate: e.due, currency: "CRC", concept: e.concept, amountCents: e.amount_cents, paidCents: paid, balanceCents: e.amount_cents - paid, status: paid === 0 ? "pending" : paid === e.amount_cents ? "paid" : "partial", workId: e.job_id,
    billable: d.billable === 1, paymentMethod: d.payment_method, vatRateBps: rate, category: d.category, netCents: net, vatCents: net === null ? null : e.amount_cents - net, invoicedDraftId: billedIn(ctx, "expense", e.id), receipt: r ? { id: r.id, name: r.name, mimeType: r.mime, sizeBytes: r.size, createdAt: iso(r.created_at) } : null };
}
const supplierOut = (s: Supplier) => ({ id: s.id, name: s.name, identification: s.identification, email: s.email, phone: s.phone, archived: s.archived === 1 });
function putExpense(ctx: Context, v: { id: string; supplierId: unknown; date: string; dueDate: string | null; concept: unknown; amountCents: unknown }): Expense {
  const { store, now } = ctx, before = expenseOf(ctx, v.id), concept = isPlain(v.concept, 16_000) ? v.concept.trim() : "", amount = cents(v.amountCents, MOST_CENTS, 1), s = store.one<Supplier>("select * from suppliers where id = ?", uuid(v.supplierId));
  if (!concept || size(concept) > 300 || (v.dueDate !== null && v.dueDate < v.date)) refuse("22023", "Invalid expense");
  if (!s || (s.archived && before?.supplier_id !== s.id)) return refuse("22023", "Invalid supplier");
  if (before && (amount < paidOf(ctx, v.id) || store.one("select 1 x from expense_payments where expense_id = ? and day < ?", v.id, v.date))) refuse("22023", "Expense below payments or invalid date");
  // The name stays as it was when it was bought.
  const row = { supplier_id: s.id, supplier_name: before?.supplier_id === s.id ? before.supplier_name : s.name, day: v.date, due: v.dueDate, concept, amount_cents: amount };
  if (before && (before.amount_cents !== amount || before.day !== v.date || before.concept !== concept)) expenseNotBilled(ctx, v.id);
  if (before) store.run(`update expenses set ${Object.keys(row).map((k) => `${k} = ?`).join(", ")} where id = ?`, ...Object.values(row), v.id);
  else {
    store.insert("expenses", { id: v.id, ...row, created_at: now }); const n = Number(store.meta("expense_refs") ?? 0) + 1;
    store.setMeta("expense_refs", String(n)); store.insert("expense_details", { expense_id: v.id, ref: `GA-${String(n).padStart(5, "0")}` });
  }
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
    const sum = (all: (number | null)[]) => all.reduce<number>((t, n) => t + (n ?? 0), 0), unknown = hours.filter((l) => l.hourly_cents === null), labor = sum(hours.map((l) => l.amount_cents)), expenses = sum([...spent.values()].map((e) => e.amount_cents)), money = accountOf(ctx, job.id);
    const net = money.agreed === null ? null : money.agreed - (money.tax ?? 0), result = net === null || unknown.length ? null : net - labor - expenses;
    // While an expense is of the job, its line says what the expense says now.
    const all = lines.map((l) => { const e = spent.get(l.id); return { position: l.position, row: { id: l.id, kind: l.kind, date: e?.day ?? l.day, minutes: l.minutes, hourlyCostCents: l.hourly_cents, amountCents: e?.amount_cents ?? l.amount_cents, note: e?.concept ?? l.note, expenseId: l.expense_id, supplierName: e?.supplier_name ?? l.supplier_name, reversalId: l.reversal_id, reversed: taken.has(l.id), at: iso(l.created_at) } }; });
    const page = all.filter((l) => from === null || l.position < from), context = { id: job.id, clientId: job.client_id, title: job.service, cancelled: job.cancelled === 1, clientArchived: !!store.one("select 1 x from clients where id = ? and archived = 1", job.client_id) }, revision = counter(ctx, "costs");
    return {
      revision, expenseRevision: counter(ctx, "expenses"), fingerprint: token([context, money, revision, all]), work: context,
      summary: {
        minutes: sum(hours.map((l) => l.minutes)), uncostedMinutes: sum(unknown.map((l) => l.minutes)), uncostedCount: unknown.length, laborCents: labor, materialCents: 0, expensesCents: expenses, totalCostCents: labor + expenses,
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
    const job = active(ctx, open(ctx, args, ["amountCents", "concept", "date", "expenseId", "expenseRevision", "supplierId", ...SAID.filter((k) => k in args)])), date = pastDay(ctx, args.date), id = uuid(args.expenseId);
    expensesSeen(ctx, args.expenseRevision);
    if (expenseOf(ctx, id)) refuse("22023", "Invalid new expense");
    link(ctx, job, putExpense(ctx, { id, supplierId: args.supplierId, date, dueDate: null, concept: args.concept, amountCents: args.amountCents })); describe(ctx, id, args, true);
    return done(ctx);
  } },
  "costs.unlink_expense": { write: true, route: COSTED, run(ctx, args) {
    const job = open(ctx, args, ["entryId", "reason"]), reason = reasonOf(args.reason), l = standingLine(ctx, job, args.entryId, "expense"), e = expenseOf(ctx, l.expense_id!)!; expenseNotBilled(ctx, e.id);
    write(ctx, { id: ctx.id, job_id: job.id, kind: "expense_unlink", day: dayInCostaRica(ctx.now), amount_cents: e.amount_cents, note: reason, expense_id: e.id, supplier_name: e.supplier_name, reversal_id: l.id });
    ctx.store.run("update expenses set job_id = null, line_id = null where id = ?", e.id);
    return done(ctx);
  } },

  "suppliers.page": { write: false, route: EXPENSES, roles: INTERNAL, run(ctx, args) {
    const { q, after } = asked(args, ["q", "after", "archived"]), { archived = false } = args; if (typeof archived !== "boolean") refuse("22023", "Invalid query");
    const rows = ctx.store.all<Supplier>("select * from suppliers where archived = ? and id > ? order by id", archived ? 1 : 0, after === null ? "" : uuid(after)).filter((s) => `${s.name} ${s.identification} ${s.email}`.toLowerCase().includes(q.toLowerCase()));
    return { revision: counter(ctx, "expenses"), items: rows.slice(0, PAGE).map(supplierOut), nextCursor: rows.length > PAGE ? rows[PAGE - 1].id : null };
  } },
  "suppliers.read": { write: false, route: EXPENSES, roles: INTERNAL, run(ctx, args) { only(args, ["id"], "Invalid supplier"); return { revision: counter(ctx, "expenses"), items: ctx.store.all<Supplier>("select * from suppliers where id = ?", uuid(args.id)).map(supplierOut), nextCursor: null }; } },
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
    only(args, ["amountCents", "concept", "date", "dueDate", "id", "revision", "supplierId", ...SAID.filter((k) => k in args)], "Invalid expense");
    const id = uuid(args.id), date = day(args.date) ?? refuse("22023", "Invalid date"), dueDate = day(args.dueDate);
    expensesSeen(ctx, args.revision); putExpense(ctx, { id, supplierId: args.supplierId, date, dueDate, concept: args.concept, amountCents: args.amountCents }); describe(ctx, id, args);
    return { id, revision: counter(ctx, "expenses") };
  } },
  /** One expense, with what was paid of it. */
  "expenses.read": { write: false, route: EXPENSES, roles: INTERNAL, run(ctx, args) {
    within(args, ["id", "after"]); const e = expenseOf(ctx, uuid(args.id)), after = (args.after ?? null) === null ? "" : uuid(args.after), rows = ctx.store.all<Payment>("select * from expense_payments where expense_id = ? and id > ? order by id limit ?", uuid(args.id), after, PAGE + 1), back = new Set(ctx.store.all<{ payment_id: string }>("select payment_id from expense_payments where expense_id = ? and kind = 'reverse'", uuid(args.id)).map((p) => p.payment_id));
    return { revision: counter(ctx, "expenses"), items: [], nextCursor: rows.length > PAGE ? rows[PAGE - 1].id : null, expense: e ? expenseOut(ctx, e) : null, payments: rows.slice(0, PAGE).map((p) => ({ id: p.id, kind: p.kind, paymentId: p.payment_id, amountCents: p.amount_cents, date: p.day, method: p.method, reference: p.reference, note: p.note, createdAt: iso(p.created_at), reversed: back.has(p.id) })) };
  } },
  "expenses.pay": { write: true, route: SPENT, run(ctx, args) {
    only(args, ["amountCents", "date", "expenseId", "method", "note", "reference", "revision"], "Invalid payment"); const { method, note, reference } = args, date = day(args.date) ?? refuse("22023", "Invalid date"), amount = cents(args.amountCents, MOST_CENTS, 1); expensesSeen(ctx, args.revision);
    const e = expenseOf(ctx, uuid(args.expenseId)) ?? refuse("22023", "Invalid expense"); if (date < e.day) refuse("22023", "Invalid payment date"); if (!["cash", "transfer", "card", "other"].includes(method as string) || !isPlain(note, 300) || !isPlain(reference, 160)) return refuse("22023", "Invalid payment"); if (amount > e.amount_cents - paidOf(ctx, e.id)) refuse("22023", "Payment exceeds balance");
    ctx.store.insert("expense_payments", { id: ctx.id, expense_id: e.id, kind: "payment", amount_cents: amount, day: date, method: method as string, reference, note, created_at: ctx.now }); return { id: ctx.id, revision: advance(ctx, "expenses") };
  } },
  "expenses.reverse": { write: true, route: SPENT, run(ctx, args) {
    only(args, ["date", "expenseId", "note", "paymentId", "revision"], "Invalid reversal"); const date = day(args.date) ?? refuse("22023", "Invalid date"), note = reasonOf(args.note); expensesSeen(ctx, args.revision); const e = expenseOf(ctx, uuid(args.expenseId)) ?? refuse("22023", "Invalid expense"); if (date < e.day) refuse("22023", "Invalid payment date");
    const p = ctx.store.one<Payment>("select * from expense_payments where expense_id = ? and id = ? and kind = 'payment'", e.id, uuid(args.paymentId)); if (!p || date < p.day) return refuse("22023", "Invalid reversal"); if (ctx.store.one("select 1 x from expense_payments where payment_id = ?", p.id)) refuse("23505", "Reversed already");
    ctx.store.insert("expense_payments", { id: ctx.id, expense_id: e.id, kind: "reverse", payment_id: p.id, amount_cents: p.amount_cents, day: date, method: p.method, reference: p.reference, note, created_at: ctx.now }); return { id: ctx.id, revision: advance(ctx, "expenses") };
  } },
  /** Its number, and whether it has tax. */
  "expenses.details": { write: false, route: ["GET", "/api/pro/expense-meta"], roles: INTERNAL, run(ctx, args) {
    only(args, ["ids"], "Invalid expenses"); if (!Array.isArray(args.ids) || !args.ids.length || args.ids.length > 50) return refuse("22023", "Invalid expenses");
    return Object.fromEntries(args.ids.flatMap((v) => { const id = uuid(v), d = detailsOf(ctx, id); return d ? [[id, metaOut(id, d)]] : []; }));
  } },
  "expenses.taxable": { write: true, route: ["POST", "/api/pro/expense-meta"], roles: INTERNAL, run(ctx, args) {
    only(args, ["expenseId", "revision", "taxable"], "Invalid expense fields"); const id = uuid(args.expenseId); if (!isRevision(args.revision) || typeof args.taxable !== "boolean") return refuse("22023", "Invalid expense fields"); const d = detailsOf(ctx, id) ?? refuse("P0002", "Expense unavailable"); if (d.revision !== args.revision) refuse("40001", "Stale expense data");
    ctx.store.run("update expense_details set taxable = ?, revision = revision + 1 where expense_id = ?", args.taxable ? 1 : 0, id); return metaOut(id, detailsOf(ctx, id)!);
  } },
  /** Its receipt: the bytes are in `<owner>/<receipt>.<extension>`, and a new one puts the other away. */
  "expense_receipts.open": { write: false, route: ["GET", "/api/pro/expense-receipts"], roles: INTERNAL, run(ctx, args) {
    only(args, ["id"], "Invalid receipt"); const r = ctx.store.one<Receipt>("select * from expense_receipts where id = ?", uuid(args.id)) ?? refuse("P0002", "Receipt unavailable"); return { objectPath: r.object_key, name: r.name, mimeType: r.mime, sizeBytes: r.size, sha256: r.sha256 };
  } },
  "expense_receipts.attach": { write: true, route: ["POST", "/api/pro/expense-receipts"], roles: INTERNAL, run(ctx, args) {
    only(args, ["expenseId", "mimeType", "name", "objectPath", "receiptId", "sha256", "sizeBytes"], "Invalid receipt"); const { store } = ctx, id = uuid(args.receiptId), e = expenseOf(ctx, uuid(args.expenseId)) ?? refuse("42501", "Forbidden"), { mimeType: mime, name, objectPath, sha256, sizeBytes } = args, before = store.one<Receipt>("select * from expense_receipts where id = ?", id), out = { expenseId: e.id, receiptId: id };
    if (before) return before.expense_id === e.id && before.sha256 === sha256 ? out : refuse("22023", "Receipt identity reused"); const ext = mime === "application/pdf" ? "pdf" : mime === "image/jpeg" ? "jpg" : null; if (!ext || objectPath !== `${ctx.owner}/${id}.${ext}`) refuse("22023", "Invalid receipt path");
    if (!isPlain(name, 160) || !name || typeof sha256 !== "string" || !/^[a-f0-9]{64}$/.test(sha256) || !isRevision(sizeBytes) || sizeBytes < 1 || sizeBytes > 20_971_520) return refuse("22023", "Invalid receipt");
    store.run("update expense_receipts set archived = 1 where expense_id = ?", e.id); store.insert("expense_receipts", { id, expense_id: e.id, object_key: objectPath as string, name, mime: mime as string, size: sizeBytes, sha256, created_at: ctx.now }); return out;
  } },
  "expense_receipts.remove": { write: true, route: ["POST", "/api/pro/expense-receipts"], roles: INTERNAL, run(ctx, args) {
    only(args, ["expenseId", "receiptId"], "Invalid receipt"); const e = expenseOf(ctx, uuid(args.expenseId)) ?? refuse("42501", "Forbidden"), id = uuid(args.receiptId); if (!ctx.store.one("select 1 x from expense_receipts where id = ? and expense_id = ? and archived = 0", id, e.id)) refuse("40001", "Receipt changed"); ctx.store.run("update expense_receipts set archived = 1 where id = ?", id); return { expenseId: e.id, receiptId: null };
  } },
});
