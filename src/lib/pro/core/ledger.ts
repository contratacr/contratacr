import { advance, plain, seen, workspaceRevision } from "./clients";
import { fiscalOf } from "./client-fiscal";
import { commands, type Args, type Context } from "./command";
import { refuse } from "./errors";
import { btrim, cents, day, isId, isObject, isPlain, isRevision, isText, omit, only, uuid } from "./input";
import { jobOf, type Job } from "./jobs";
import { within } from "./opportunity";
import { issuerNow } from "./quotes";
import { dayInCostaRica, iso, token } from "./store";

// The money of each job and of each client: what was agreed, what came in and what is still owed (pro_work_account, pro_record_client_operation, pro_client_statement_page,
// pro_payment_overview_*, pro_payment_metadata_*), and the receipt of each payment (pro_payment_receipt*). Nothing here moves money: it is what the business writes down.
// What it asks to be paid is in charges.ts. The materials of the stock, the credits and the electronic invoice are not here.

export const PAGE = 20, MOST_CENTS = 10_000_000_000, METHODS = ["cash", "card", "transfer", "sinpe", "other"];
export type Entry = { position: number; id: string; client_id: string; job_id: string | null; kind: "agreement" | "payment" | "payment_void"; amount_cents: number; note: string; reversal_id: string | null; person: string; created_at: number };
type Detail = { id: string; payment_id: string; revision: number; received: string; method: string; reference: string; reason: string | null; person: string; at: number };

// ---- What a job owes
export type Account = { agreed: number | null; source: "agreement" | "estimate" | null; tax: number | null; paid: number };
/** What was agreed for a job: what the business wrote last, or else the quote that its client accepted, in colones. And what came in. */
export function accountOf(ctx: Context, job: string): Account {
  const { store } = ctx, hand = store.one<{ amount_cents: number }>("select amount_cents from entries where job_id = ? and kind = 'agreement' order by position desc limit 1", job);
  const paid = store.one<{ n: number }>("select coalesce(sum(case kind when 'payment' then amount_cents when 'payment_void' then -amount_cents else 0 end), 0) n from entries where job_id = ?", job)!.n;
  if (hand) return { agreed: hand.amount_cents, source: "agreement", tax: null, paid };
  const q = store.one<{ total: number; tax: number }>("select a.total_cents total, json_extract(v.content, '$.taxCents') tax from quote_jobs a join quote_versions v on v.id = a.version_id where a.job_id = ? and a.currency = 'CRC'", job);
  return { agreed: q?.total ?? null, source: q ? "estimate" : null, tax: q?.tax ?? null, paid };
}
/** What the client still owes of a job; null, nothing was agreed. */
export const owedOf = (ctx: Context, job: string): number | null => { const a = accountOf(ctx, job); return a.agreed === null ? null : Math.max(a.agreed - a.paid, 0); };
export const hasEntries = (ctx: Context, job: string) => !!ctx.store.one("select 1 x from entries where job_id = ?", job);
function accountOut(ctx: Context, j: Job) {
  const a = accountOf(ctx, j.id);
  return {
    id: j.id, service: j.service, stage: j.stage, cancelled: j.cancelled === 1, start: j.starts, quoteId: null, externalQuoteId: null, agreedCents: a.agreed, paidCents: a.paid, balanceCents: (a.agreed ?? 0) - a.paid, materialCount: 0, materialCost: 0,
    agreedSource: a.source, agreedTaxCents: a.tax, creditNotesCents: 0, customerBalanceCents: a.agreed === null ? null : Math.max(a.agreed - a.paid, 0),
  };
}
const jobsOf = (ctx: Context, client: string) => ctx.store.all<{ id: string }>("select id from jobs where client_id = ?", client).map((r) => jobOf(ctx, r.id)!);
const sum = <T>(all: T[], of: (v: T) => number | null) => all.reduce((n, v) => n + (of(v) ?? 0), 0);

// ---- Lists that go from the last to the first
export type Mark = { at: number; id: string };
export function markIn(v: unknown): Mark | null {
  if (v === null) return null;
  const at = isObject(v) && Object.keys(v).sort().join() === "at,id" && typeof v.at === "string" && v.at.length <= 40 && /^\d{4}-\d{2}-\d{2}T/.test(v.at) ? Date.parse(v.at) : NaN;
  return Number.isNaN(at) || !isId((v as Record<string, unknown>).id) ? refuse("22023", "Invalid cursor") : { at, id: (v as { id: string }).id };
}
/** One page after `after`, and where the next one starts. */
export function lastFirst<T>(rows: T[], markOf: (v: T) => Mark, after: Mark | null): { rows: T[]; nextCursor: { at: string; id: string } | null } {
  const of = (a: Mark, b: Mark) => b.at - a.at || (a.id < b.id ? 1 : a.id > b.id ? -1 : 0);
  const all = rows.map((v) => ({ v, m: markOf(v) })).sort((a, b) => of(a.m, b.m)).filter(({ m }) => !after || of(after, m) < 0), page = all.slice(0, PAGE);
  return { rows: page.map((r) => r.v), nextCursor: all.length > PAGE ? { at: iso(page[PAGE - 1].m.at), id: page[PAGE - 1].m.id } : null };
}
export const matches = (q: string, ...texts: (string | null)[]) => plain(texts.filter((t) => t !== null).join(" ")).includes(plain(q));

// ---- Payments
export const entryOf = (ctx: Context, id: string) => ctx.store.one<Entry>("select * from entries where id = ?", id);
export const voidOf = (ctx: Context, id: string) => ctx.store.one<Entry>("select * from entries where reversal_id = ?", id);
const detailOf = (ctx: Context, id: string) => ctx.store.one<Detail>("select * from payment_details where payment_id = ? order by revision desc limit 1", id);
export function saidOf(ctx: Context, id: string) { const d = detailOf(ctx, id); return { receivedOn: d?.received ?? null, method: d?.method ?? null, reference: d?.reference ?? null, revision: d?.revision ?? 0 }; }
/** What of a payment already covers charges. One that was taken back covers nothing. */
export const usedOf = (ctx: Context, payment: string) => ctx.store.one<{ n: number }>("select coalesce(sum(amount_cents), 0) n from covered where payment_id = ?", payment)!.n;
/** Its number as a payment of a charge: it has one once it was applied to some, or when it was written with it. */
export const appliedId = (ctx: Context, e: Entry) => (e.job_id === null || ctx.store.one("select 1 x from allocations where payment_id = ?", e.id) ? e.id : null);
/** When and how it came in, as whoever writes it says: a day until today. */
export function receivedIn(ctx: Context, args: Args): { received: string; method: string; reference: string } {
  const { receivedOn, method, reference } = args, on = typeof receivedOn === "string" ? day(receivedOn) : null;
  if (on === null || on > dayInCostaRica(ctx.now) || typeof method !== "string" || !METHODS.includes(method) || !isPlain(reference, 160)) return refuse("22023", "Invalid payment details");
  return { received: on, method, reference };
}
export function say(ctx: Context, payment: string, id: string, revision: number, v: { received: string; method: string; reference: string }, reason: string | null): void {
  ctx.store.insert("payment_details", { id, payment_id: payment, revision, ...v, reason, person: ctx.session.person.id, at: ctx.now });
}
const nameOfClient = (ctx: Context, id: string) => ctx.store.one<{ name: string }>("select name from clients where id = ?", id)!.name;
function paymentOut(ctx: Context, e: Entry) {
  const said = saidOf(ctx, e.id), used = usedOf(ctx, e.id), reversed = !!voidOf(ctx, e.id), direct = e.job_id === null;
  return {
    id: e.id, entryId: direct ? null : e.id, paymentId: appliedId(ctx, e), clientId: e.client_id, clientName: nameOfClient(ctx, e.client_id), workId: e.job_id, workTitle: direct ? null : jobOf(ctx, e.job_id!)!.service, amountCents: e.amount_cents, appliedCents: used,
    availableCents: reversed ? 0 : e.amount_cents - used, receivedOn: said.receivedOn, method: said.method, reference: said.reference, label: direct ? (said.reference ?? "") : e.note, registeredAt: iso(e.created_at), reversed,
  };
}
const paymentOf = (ctx: Context, id: unknown, client = ""): Entry => { const e = entryOf(ctx, uuid(id)); return e?.kind === "payment" && (client === "" || e.client_id === client) ? e : refuse("P0002", "Payment unavailable"); };

/** Writes a line of a job, once everything about it is right. */
export function record(ctx: Context, kind: Entry["kind"], job: Job, amount: number, note: string, reversal: string | null = null): number {
  const { store } = ctx;
  if (kind !== "payment_void" && (job.cancelled || store.one("select 1 x from clients where id = ? and archived = 1", job.client_id))) refuse("22023", "Inactive work or customer");
  const a = accountOf(ctx, job.id);
  if (kind === "agreement" && amount < a.paid) refuse("22023", "Below the paid amount");
  if (kind === "payment" && (amount < 1 || a.agreed === null || amount > a.agreed - a.paid)) refuse("22023", "Over what is owed");
  store.insert("entries", { id: ctx.id, client_id: job.client_id, job_id: job.id, kind, amount_cents: amount, note, reversal_id: reversal, person: ctx.session.person.id, created_at: ctx.now });
  return advance(ctx);
}

// ---- Receipts
type Receipt = { payment_id: string; client_name: string; job_title: string; receiver: string; issuer: string; created_at: number };
const receiptOf = (ctx: Context, id: string) => ctx.store.one<Receipt>("select * from payment_receipts where payment_id = ?", id);
function receiptOut(ctx: Context, r: Receipt) {
  const e = entryOf(ctx, r.payment_id)!, v = voidOf(ctx, e.id);
  return {
    id: e.id, entryId: e.id, clientId: e.client_id, workId: e.job_id, clientName: r.client_name, workTitle: r.job_title, receiver: JSON.parse(r.receiver) as Record<string, string>, issuer: JSON.parse(r.issuer) as Record<string, string>, amountCents: e.amount_cents, currency: "CRC",
    paymentRegisteredAt: iso(e.created_at), preparedAt: iso(r.created_at), note: e.note, reversed: !!v, voidedAt: v ? iso(v.created_at) : null, voidReason: v?.note ?? null,
  };
}
/** The client as a document says it. */
export function receiverOf(ctx: Context, client: string) {
  const c = ctx.store.one<{ name: string; identification: string | null; email: string; phone: string; address: string | null }>("select name, identification, email, phone, address from clients where id = ?", client)!;
  return { name: c.name, identification: c.identification ?? "", email: c.email, phone: c.phone, address: c.address ?? "" };
}
export const FISCAL = { identificationType: "", activity: "", province: "", canton: "", district: "", neighborhood: "" };

const OPERATIONS = ["GET", "/api/pro/client-operations"] as const, RECORD = ["POST", "/api/pro/client-operations"] as const, OVERVIEW = ["GET", "/api/pro/payment-overview"] as const, DETAILS = "/api/pro/payment-metadata", RECEIPTS = "/api/pro/payment-receipts";
const clientThere = (ctx: Context, v: unknown) => { if (!isPlain(v, 160) || !v) return refuse("22023", "Invalid client"); return ctx.store.one<{ id: string; name: string; archived: number }>("select id, name, archived from clients where id = ?", v) ?? refuse("P0002", "Customer unavailable"); };
const amountOf = (v: unknown) => cents(v, MOST_CENTS);

export const ledger = commands({
  /** What a client owes, job by job, and the lines of one of them. */
  "ledger.client": { write: false, route: OPERATIONS, run(ctx, args) {
    within(args, ["clientId", "workId", "after", "entriesAfter"]);
    const c = clientThere(ctx, args.clientId), { workId = "", after = null, entriesAfter = null } = args; if (!isPlain(workId, 160)) return refuse("22023", "Invalid work");
    const from = after === null ? null : isObject(after) && typeof after.at === "string" && isPlain(after.id, 160) ? { at: after.at, id: after.id } : refuse("22023", "Invalid cursor"), before = entriesAfter === null ? null : isObject(entriesAfter) && typeof entriesAfter.position === "string" && /^\d{1,15}$/.test(entriesAfter.position) ? Number(entriesAfter.position) : refuse("22023", "Invalid cursor");
    const j = workId === "" ? undefined : jobOf(ctx, workId); if (workId !== "" && j?.client_id !== c.id) return refuse("P0002", "Work unavailable");
    const all = jobsOf(ctx, c.id).map((job) => ({ at: job.starts_at === null ? "" : iso(job.starts_at), a: accountOut(ctx, job) })).sort((x, y) => (x.at < y.at ? 1 : x.at > y.at ? -1 : x.a.id < y.a.id ? -1 : 1)), rest = all.filter((r) => !from || r.at < from.at || (r.at === from.at && r.a.id > from.id));
    const lines = ctx.store.all<Entry>("select * from entries where job_id = ? and (? is null or position < ?) order by position desc limit ?", workId, before, before, PAGE + 1);
    return {
      revision: workspaceRevision(ctx), summary: { agreedCents: sum(all, (r) => r.a.agreedCents), paidCents: sum(all, (r) => r.a.paidCents), balanceCents: sum(all, (r) => r.a.balanceCents), creditNotesCents: 0, customerBalanceCents: sum(all, (r) => r.a.customerBalanceCents), unpriced: all.filter((r) => r.a.agreedCents === null && !r.a.cancelled).length },
      items: rest.slice(0, PAGE).map((r) => r.a), nextCursor: rest.length > PAGE ? { at: rest[PAGE - 1].at, id: rest[PAGE - 1].a.id } : null, work: j ? accountOut(ctx, j) : null,
      entries: lines.slice(0, PAGE).map((e) => ({ id: e.id, kind: e.kind, amountCents: e.amount_cents, quantity: null, label: e.note, at: iso(e.created_at), reversed: !!voidOf(ctx, e.id) })), nextEntryCursor: lines.length > PAGE ? { position: String(lines[PAGE - 1].position) } : null,
    };
  } },
  /** What was agreed, a payment, or a payment that is taken back. */
  "ledger.record": { write: true, route: RECORD, run(ctx, args) {
    const { kind } = args, keys = kind === "agreement" ? ["amountCents"] : kind === "payment" ? ["amountCents", "note"] : kind === "payment_void" ? ["entryId", "note"] : refuse("22023", "Invalid operation");
    only(args, ["clientId", "kind", "revision", "workId", ...keys], "Invalid operation"); if (!isRevision(args.revision)) refuse("22023", "Invalid revision"); seen(ctx, args.revision);
    const job = isPlain(args.workId, 160) ? jobOf(ctx, args.workId) : undefined; if (!job || job.client_id !== args.clientId) return refuse("22023", "Invalid relationship");
    if (kind === "payment_void") {
      const e = entryOf(ctx, uuid(args.entryId)); if (!e || e.job_id !== job.id || e.kind !== "payment" || voidOf(ctx, e.id) || !isText(args.note, 1, 160) || !isPlain(args.note, 160)) return refuse("22023", "Invalid reversal");
      return { revision: record(ctx, "payment_void", job, e.amount_cents, args.note, e.id) };
    }
    const note = kind === "payment" ? (isPlain(args.note, 160) ? args.note : refuse("22023", "Invalid note")) : "";
    return { revision: record(ctx, kind as "agreement" | "payment", job, amountOf(args.amountCents), note) };
  } },
  "ledger.balance": { write: false, route: ["GET", "/api/pro/client-balance"], run(ctx, args) {
    only(args, ["workId"], "Invalid job"); const j = isPlain(args.workId, 160) && args.workId ? jobOf(ctx, args.workId) ?? refuse("P0002", "Job unavailable") : refuse("22023", "Invalid job"), a = accountOut(ctx, j);
    return { workId: j.id, agreedCents: a.agreedCents, agreedSource: a.agreedSource, paidCents: a.paidCents, creditNotesCents: 0, customerBalanceCents: a.customerBalanceCents, creditCents: Math.max(-a.balanceCents, 0) };
  } },
  /** Everything of the money of a client, the last first. */
  "ledger.statement": { write: false, route: ["GET", "/api/pro/client-statement"], run(ctx, args) {
    within(args, ["clientId", "after"]); const c = clientThere(ctx, args.clientId), after = markIn(args.after ?? null), accounts = jobsOf(ctx, c.id).map((j) => accountOut(ctx, j)), all = ctx.store.all<Entry>("select * from entries where client_id = ? order by position", c.id);
    const agreed = new Map<string, number>(), last = new Map(all.filter((e) => e.kind === "agreement").map((e) => [e.job_id, e.id])), taken = new Set(all.map((e) => e.reversal_id));
    const items = all.map((e) => {
      const j = e.job_id === null ? null : jobOf(ctx, e.job_id)!, payment = e.kind === "agreement" ? null : (e.reversal_id ?? e.id), said = payment === null ? null : saidOf(ctx, payment), before = e.kind === "agreement" ? (agreed.get(e.job_id!) ?? null) : null;
      if (e.kind === "agreement") agreed.set(e.job_id!, e.amount_cents);
      return { e, row: {
        id: e.id, kind: j ? e.kind : "direct_payment", workId: e.job_id, workTitle: j?.service ?? null, workCancelled: j?.cancelled === 1, amountCents: e.amount_cents, previousAgreementCents: before,
        balanceDeltaCents: !j ? 0 : e.kind === "agreement" ? e.amount_cents - (before ?? 0) : e.kind === "payment" ? -e.amount_cents : e.amount_cents, at: iso(e.created_at), receivedOn: e.kind === "payment" ? said!.receivedOn : null, method: said?.method ?? null, reference: said?.reference ?? null,
        label: j ? e.note : (said?.reference ?? ""), reversed: taken.has(e.id), superseded: e.kind === "agreement" && last.get(e.job_id) !== e.id, paymentId: payment,
      } };
    });
    const direct = all.filter((e) => e.job_id === null), free = direct.map((e) => ({ id: e.id, applied: usedOf(ctx, e.id) })), page = lastFirst(items, ({ e }) => ({ at: e.created_at, id: e.id }), after);
    return {
      revision: token([c, accounts, items.map((i) => i.row), free]), client: { id: c.id, name: c.name, archived: c.archived === 1 },
      summary: {
        agreedCents: sum(accounts, (a) => a.agreedCents), paidCents: sum(accounts, (a) => a.paidCents), balanceCents: sum(accounts, (a) => Math.max(a.balanceCents, 0)), creditCents: sum(accounts, (a) => Math.max(-a.balanceCents, 0)), creditNotesCents: 0, creditNoteCount: 0,
        unpriced: accounts.filter((a) => a.agreedCents === null && !a.cancelled).length, workCount: accounts.length, standaloneReceivedCents: sum(direct, (e) => e.amount_cents), standaloneAvailableCents: sum(direct, (e) => e.amount_cents) - sum(free, (f) => f.applied),
      },
      items: page.rows.map((i) => i.row), nextCursor: page.nextCursor,
    };
  } },

  /** What came in, of every client. */
  "payments.list": { write: false, route: OVERVIEW, run(ctx, args) {
    within(args, ["q", "status", "clientId", "after", "from", "through"]);
    const { q = "", status = "all", clientId = "" } = args, after = markIn(args.after ?? null), from = day(args.from ?? null), through = day(args.through ?? null);
    if (!isPlain(q, 160) || !["all", "available", "applied", "reversed", "undated"].includes(status as string) || !isPlain(clientId, 160) || (from !== null && through !== null && from > through)) return refuse("22023", "Invalid payment query");
    const all = ctx.store.all<Entry>("select * from entries where kind = 'payment' and (? = '' or client_id = ?)", clientId, clientId).map((e) => ({ e, p: paymentOut(ctx, e) })).filter(({ p }) => {
      if (status === "reversed" ? !p.reversed : status !== "all" && (p.reversed || (status === "available" ? p.availableCents <= 0 : status === "applied" ? p.availableCents !== 0 : p.receivedOn !== null))) return false;
      if (status !== "undated" && (from !== null || through !== null) && (p.receivedOn === null || (from !== null && p.receivedOn < from) || (through !== null && p.receivedOn > through))) return false;
      return matches(q, p.clientName, p.workTitle, p.label, p.reference);
    }), good = all.filter(({ p }) => !p.reversed), page = lastFirst(all, ({ e }) => ({ at: e.created_at, id: e.id }), after);
    return { items: page.rows.map(({ p }) => p), nextCursor: page.nextCursor, summary: { receivedCents: sum(good, ({ p }) => p.amountCents), appliedCents: sum(good, ({ p }) => p.appliedCents), availableCents: sum(good, ({ p }) => p.availableCents), reversedCents: sum(all, ({ p }) => (p.reversed ? p.amountCents : 0)), count: all.length } };
  } },
  /** One, and the charges that it went to. */
  "payments.read": { write: false, route: OVERVIEW, run(ctx, args) {
    within(args, ["id", "clientId", "after"]); const { clientId = "" } = args, after = markIn(args.after ?? null); if (!isPlain(clientId, 160)) return refuse("22023", "Invalid payment client");
    const e = paymentOf(ctx, args.id, clientId), rows = ctx.store.all<{ id: string; charge_id: string; title: string; amount_cents: number; created_at: number; void_reason: string | null; voided_at: number | null; archived: number }>("select a.id, a.charge_id, c.title, a.amount_cents, a.created_at, a.void_reason, a.voided_at, c.archived from allocations a join charges c on c.id = a.charge_id where a.payment_id = ?", e.id);
    const page = lastFirst(rows, (a) => ({ at: a.created_at, id: a.id }), after);
    return { payment: paymentOut(ctx, e), applications: page.rows.map((a) => ({ id: a.id, draftId: a.charge_id, title: a.title, amountCents: a.amount_cents, voided: a.voided_at !== null, voidReason: a.void_reason, draftArchived: a.archived === 1 })), nextCursor: page.nextCursor };
  } },
  /** The corrections of when and how one came in. */
  "payments.corrections": { write: false, route: ["GET", DETAILS], run(ctx, args) {
    within(args, ["id", "after"]); const after = markIn(args.after ?? null), e = paymentOf(ctx, args.id), all = ctx.store.all<Detail>("select * from payment_details where payment_id = ? order by revision", e.id);
    const page = lastFirst(all.map((d, n) => ({ d, was: all[n - 1] })).filter(({ d }) => d.revision > 0), ({ d }) => ({ at: d.at, id: d.id }), after);
    return { payment: paymentOut(ctx, e), revision: all.at(-1)?.revision ?? 0, nextCursor: page.nextCursor, items: page.rows.map(({ d, was }) => ({
      id: d.id, revision: d.revision, receivedOn: d.received, method: d.method, reference: d.reference, previousReceivedOn: was?.received ?? null, previousMethod: was?.method ?? null, previousReference: was?.reference ?? null, reason: d.reason, changedAt: iso(d.at), actorId: d.person,
    })) };
  } },
  "payments.correct": { write: true, route: ["POST", DETAILS], run(ctx, args) {
    only(args, ["id", "method", "reason", "receivedOn", "reference", "revision"], "Invalid correction"); const e = paymentOf(ctx, args.id), was = saidOf(ctx, e.id); if (!isRevision(args.revision)) refuse("22023", "Invalid correction revision");
    if (args.revision !== was.revision) refuse("40001", "Payment details changed"); if (voidOf(ctx, e.id)) refuse("22023", "A payment that was taken back is not corrected");
    const v = receivedIn(ctx, args), { reason } = args; if (!isPlain(reason, 16_000) || !isText(reason, 1, 160)) return refuse("22023", "Invalid correction reason");
    if (was.receivedOn === v.received && was.method === v.method && was.reference === v.reference) refuse("22023", "Nothing changes");
    say(ctx, e.id, ctx.id, was.revision + 1, v, btrim(reason));
    return { id: e.id, revision: was.revision + 1 };
  } },

  "payment_receipts.read": { write: false, route: ["GET", RECEIPTS], run(ctx, args) { only(args, ["id"], "Invalid receipt"); return receiptOut(ctx, receiptOf(ctx, uuid(args.id)) ?? refuse("P0002", "Receipt unavailable")); } },
  "payment_receipts.list": { write: false, route: ["GET", RECEIPTS], run(ctx, args) {
    within(args, ["q", "status", "clientId", "after"]); const { q = "", status = "all", clientId = "" } = args, after = markIn(args.after ?? null); if (!isPlain(q, 160) || !["all", "active", "reversed"].includes(status as string) || !isPlain(clientId, 160)) return refuse("22023", "Invalid receipt query");
    const all = ctx.store.all<Receipt>("select * from payment_receipts order by created_at desc, payment_id").map((r) => ({ at: r.created_at, v: receiptOut(ctx, r) })).filter(({ v }) => (clientId === "" || v.clientId === clientId) && (status === "all" || v.reversed === (status === "reversed")) && matches(q, v.clientName, v.workTitle, v.receiver.name, v.receiver.identification, v.issuer.issuerName, v.note))
      .filter(({ at, v }) => !after || at < after.at || (at === after.at && v.id > after.id)), page = all.slice(0, PAGE);
    return { items: page.map(({ v }) => omit(v, "receiver", "issuer")), nextCursor: all.length > PAGE ? { at: iso(page[PAGE - 1].at), id: page[PAGE - 1].v.id } : null };
  } },
  /** The receipt of a payment of a job. It is one: asking for it again gives the same. */
  "payment_receipts.prepare": { write: true, route: ["POST", RECEIPTS], run(ctx, args) {
    only(args, ["entryId"], "Invalid receipt"); const e = paymentOf(ctx, args.entryId); if (e.job_id === null) return refuse("P0002", "Payment unavailable");
    if (!receiptOf(ctx, e.id)) ctx.store.insert("payment_receipts", { payment_id: e.id, client_name: nameOfClient(ctx, e.client_id), job_title: jobOf(ctx, e.job_id)!.service, receiver: JSON.stringify({ ...FISCAL, ...(fiscalOf(ctx, e.client_id) ?? receiverOf(ctx, e.client_id)) }), issuer: JSON.stringify(issuerNow(ctx).issuer), created_at: ctx.now });
    return receiptOut(ctx, receiptOf(ctx, e.id)!);
  } },
});
