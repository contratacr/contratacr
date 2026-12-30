import { commands, type Args, type Context } from "./command";
import { refuse } from "./errors";
import { btrim, cents, day, isObject, isPlain, isRevision, isText, omit, only, uuid } from "./input";
import { jobOf } from "./jobs";
import { mayStandAgain } from "./billed";
import { mayRestore } from "./plans";
import { fiscalOf } from "./client-fiscal";
import { accountOf, appliedId, entryOf, FISCAL, lastFirst, markIn, matches, METHODS, MOST_CENTS, owedOf, receivedIn, receiverOf, record, saidOf, say, usedOf, voidOf, type Entry } from "./ledger";
import { within } from "./opportunity";
import { issuerNow, type Issuer } from "./quotes";
import { dayInCostaRica, iso, token, type Store } from "./store";

// What a business asks to be paid (pro_invoice_drafts and its writers, pro_invoice_management_*) and which payment covers it (pro_invoice_payment*). It is a charge between
// the business and its client, never an electronic invoice: exonerations, special taxes and third-party charges are not here, and one that has them is refused.

export type Charge = {
  id: string; client_id: string; kind: "work" | "direct"; source_id: string; job_id: string | null; title: string; notes: string; receiver: string; preparation: string | null; basis: "agreement" | "manual"; lines: string; detail: string | null; source_cents: number | null; source_tax_cents: number | null; total_cents: number; tax_cents: number | null;
  agreed_cents: number | null; paid_cents: number | null; balance_cents: number | null; mark: string; revision: number; paid_revision: number; archived: number; shelf_revision: number; created_at: number; updated_at: number;
};
const chargeOf = (ctx: Context, id: unknown) => ctx.store.one<Charge>("select * from charges where id = ?", uuid(id));
const there = (ctx: Context, id: unknown) => chargeOf(ctx, id) ?? refuse("P0002", "Charge unavailable");
const change = (ctx: Context, id: string, row: Partial<Charge>) => ctx.store.run(`update charges set ${Object.keys(row).map((k) => `${k} = ?`).join(", ")}, revision = revision + 1, updated_at = ? where id = ?`, ...Object.values(row), ctx.now, id);
const coveredOf = (ctx: Context, id: string) => ctx.store.one<{ n: number }>("select coalesce(sum(amount_cents), 0) n from covered where charge_id = ?", id)!.n;

// ---- What each line is worth: five decimals, half of the last one up, line by line
const big = (n: number) => BigInt(n), ONE = big(100_000), HUNDRED = big(100);
const rounded = (n: bigint, by: bigint) => (n + by / big(2)) / by;
function units(v: unknown, most: number): bigint {
  if (typeof v !== "string" || !/^\d{1,9}(?:[.,]\d{1,5})?$/.test(v)) return refuse("22023", "Invalid decimal");
  const [whole, rest = ""] = v.replace(",", ".").split("."), n = BigInt(whole) * ONE + BigInt(rest.padEnd(5, "0"));
  return n > big(most) * ONE ? refuse("22023", "Invalid decimal") : n;
}
const decimal = (n: bigint) => `${n / ONE}.${String(n % ONE).padStart(5, "0")}`.replace(/\.?0+$/, "");
const inCents = (n: bigint) => Number(rounded(n, big(1000)));
const LINE = ["cabys", "description", "discount", "discountReason", "discountType", "kind", "productId", "quantity", "sku", "taxRate", "taxTreatment", "unit", "unitPrice"];
type Detail = { lines: Record<string, unknown>[]; gross: string; discount: string; net: string; tax: string; total: string };
/** The lines that the business writes, and what they add up to. */
function detailIn(args: Args): { detail: string; total_cents: number; tax_cents: number } {
  const { lines, charges = [] } = args, sum = { gross: big(0), discount: big(0), net: big(0), tax: big(0) };
  if (!Array.isArray(lines) || lines.length < 1 || lines.length > 100 || !Array.isArray(charges) || charges.length) return refuse("22023", "Invalid detail");
  const all = lines.map((l: unknown) => {
    if (!isObject(l) || Object.keys(l).filter((k) => k !== "tax" && k !== "specialTaxes").sort().join() !== LINE.join() || (l.tax ?? null) !== null || (l.specialTaxes !== undefined && !(Array.isArray(l.specialTaxes) && !l.specialTaxes.length))) return refuse("22023", "Invalid line");
    if (!["pending", "product", "service"].includes(l.kind as string) || (l.productId !== null && (!isPlain(l.productId, 160) || !l.productId || l.kind !== "product")) || !isPlain(l.sku, 160) || !isPlain(l.description, 200) || !btrim(l.description) || !isPlain(l.unit, 30) || !isPlain(l.discountReason, 160) || typeof l.cabys !== "string" || !/^(\d{13})?$/.test(l.cabys)
      || !["percent", "amount"].includes(l.discountType as string) || !["pending", "vat", "exempt", "not_subject"].includes(l.taxTreatment as string)) return refuse("22023", "Invalid line");
    const quantity = units(l.quantity, 1_000_000), price = units(l.unitPrice, 100_000_000), off = units(l.discount, l.discountType === "percent" ? 100 : 100_000_000), rate = units(l.taxRate, 100), gross = rounded(quantity * price, ONE), discount = l.discountType === "percent" ? rounded(gross * off, HUNDRED * ONE) : off;
    if (quantity === big(0) || discount > gross || (l.taxTreatment !== "vat" && rate !== big(0))) refuse("22023", "Invalid line amounts");
    const net = gross - discount; sum.gross += gross; sum.discount += discount; sum.net += net; sum.tax += rounded(net * rate, HUNDRED * ONE);
    return { ...omit(l, "tax", "specialTaxes"), quantity: decimal(quantity), unitPrice: decimal(price), discount: decimal(off), taxRate: decimal(rate) };
  });
  const total = sum.net + sum.tax; if (total > big(MOST_CENTS) * big(1000)) refuse("22023", "The total is over the limit");
  const detail: Detail = { lines: all, gross: decimal(sum.gross), discount: decimal(sum.discount), net: decimal(sum.net), tax: decimal(sum.tax), total: decimal(total) };
  return { detail: JSON.stringify(detail), total_cents: inCents(total), tax_cents: inCents(sum.tax) };
}

// ---- What a new one starts with
type Settings = { saleCondition: string; creditDays: number; paymentMethod: string; dateMode: string; notes: string };
function settingsNow(ctx: Context): { revision: number; defaults: Settings } {
  const r = ctx.store.one<Settings & { revision: number }>("select revision, sale_condition saleCondition, credit_days creditDays, payment_method paymentMethod, date_mode dateMode, notes from charge_settings");
  return r ? { revision: r.revision, defaults: omit(r, "revision") } : { revision: 0, defaults: { saleCondition: "", creditDays: 0, paymentMethod: "", dateMode: "blank", notes: "" } };
}
const PREPARED = { issuerName: 160, issuerIdType: 20, issuerId: 40, issuerEmail: 254, issuerPhone: 30, issuerAddress: 500, issuerActivity: 12, orderReference: 80 };
/** On credit there is a day and how many days; otherwise there are none. */
const terms = (condition: unknown, days: unknown, dated: boolean) => ["", "cash", "credit"].includes(condition as string) && isRevision(days) && days <= 3650 && (condition === "credit" ? days >= 1 && dated : days === 0);
function preparationIn(v: unknown): string {
  if (!isObject(v) || Object.keys(v).sort().join() !== [...Object.keys(PREPARED), "creditDays", "paymentMethod", "plannedDate", "saleCondition"].sort().join() || Object.entries(PREPARED).some(([k, max]) => !isPlain(v[k], max)) || !["", "individual", "company", "dimex", "nite", "foreign"].includes(v.issuerIdType as string) || !/^[0-9.]*$/.test(v.issuerActivity as string)
    || !["", ...METHODS].includes(v.paymentMethod as string) || (v.plannedDate !== "" && (typeof v.plannedDate !== "string" || day(v.plannedDate) === null)) || !terms(v.saleCondition, v.creditDays, v.plannedDate !== "")) return refuse("22023", "Invalid preparation");
  return JSON.stringify(v);
}
/** Without one, it is made from what the business left written. Its name is the one of its profile when it wrote no other. */
function preparationNow(ctx: Context): string | null {
  const { revision, issuer } = issuerNow(ctx), { revision: set, defaults } = settingsNow(ctx), owner = ctx.session.owner, name = btrim(issuer.issuerName) || [...(btrim(owner?.businessName ?? "") || btrim(owner?.name ?? ""))].slice(0, 160).join("");
  if (!revision && !set && !name) return null;
  const who: Issuer = { ...issuer, issuerName: name };
  return JSON.stringify({ ...who, plannedDate: defaults.dateMode === "today" ? dayInCostaRica(ctx.now) : "", saleCondition: defaults.saleCondition, creditDays: defaults.creditDays, paymentMethod: defaults.paymentMethod, orderReference: "" });
}
const RECEIVER = { name: 160, identification: 40, email: 254, phone: 30, address: 500 }, PLACE = { identificationType: 20, activity: 12, province: 80, canton: 80, district: 80, neighborhood: 100 };
/** To whom. Where it is, by parts, comes whole or not at all; without it, the one that was there stays. */
function receiverIn(v: unknown, before: Record<string, unknown> = {}): string {
  if (!isObject(v)) return refuse("22023", "Invalid receiver");
  const all: Record<string, number> = "identificationType" in v ? { ...RECEIVER, ...PLACE } : RECEIVER; if (Object.keys(v).sort().join() !== Object.keys(all).sort().join() || Object.entries(all).some(([k, max]) => !isPlain(v[k], max)) || !btrim(v.name as string)) return refuse("22023", "Invalid receiver");
  return JSON.stringify({ ...before, ...v });
}
function wordsIn(args: Args): { title: string; notes: string } { const { title, notes } = args; return isPlain(title, 160) && btrim(title) && isPlain(notes, 2000) ? { title, notes } : refuse("22023", "Invalid charge"); }

// ---- The job that a charge is of
type Source = NonNullable<ReturnType<typeof sourceOf>>;
/** A job as it is now, to be charged: what was agreed, or an amount that the business says. None if it cannot be. The quotes of the public tool are not here. */
function sourceOf(ctx: Context, kind: unknown, id: unknown) {
  const j = kind === "work" && isPlain(id, 160) ? jobOf(ctx, id) : undefined; if (!j || j.cancelled || ctx.store.one("select 1 x from clients where id = ? and archived = 1", j.client_id)) return null;
  const a = accountOf(ctx, j.id), v = {
    kind: "work" as const, sourceId: j.id, workId: j.id, quoteId: null, quoteKind: null, quoteOriginKey: null, clientId: j.client_id, receiver: receiverOf(ctx, j.client_id), title: j.service, lines: a.agreed === null ? [] : [single(j.service, a.agreed)], totalCents: a.agreed, taxCents: null,
    agreedCents: a.agreed, paidCents: a.paid, balanceCents: a.agreed === null ? null : a.agreed - a.paid, materialCount: 0, materialCost: 0, materialDigest: "", basis: a.agreed === null ? ("manual" as const) : ("agreement" as const), multipleWorks: false, sharedQuote: false,
  };
  return { ...v, fingerprint: token(v), existingId: ctx.store.one<{ id: string }>("select id from charges where kind = 'work' and source_id = ?", j.id)?.id ?? null };
}
function single(title: string, total: number) { return { description: title, quantity: 1, unitAmount: total / 100, taxRate: null }; }
/** What a charge takes of its job. */
const taken = (s: Source, total: number) => ({ basis: s.basis, lines: JSON.stringify(s.totalCents === null ? [single(s.title, total)] : s.lines), tax_cents: s.taxCents, agreed_cents: s.agreedCents, paid_cents: s.paidCents, balance_cents: s.balanceCents, mark: s.fingerprint });
function insert(ctx: Context, row: Pick<Charge, "id" | "client_id" | "kind" | "source_id" | "title" | "notes" | "receiver" | "basis" | "lines" | "total_cents" | "mark" | "revision"> & Partial<Charge>): { id: string } {
  ctx.store.insert("charges", { job_id: null, preparation: null, detail: null, source_cents: null, source_tax_cents: null, tax_cents: null, agreed_cents: null, paid_cents: null, balance_cents: null, created_at: ctx.now, updated_at: ctx.now, ...row });
  return { id: row.id };
}
/** Another one like it, of no job and with nothing paid. */
export const copyOf = (ctx: Context, c: Charge, patch: Partial<Charge> = {}) => insert(ctx, { ...c, id: ctx.id, kind: "direct", source_id: ctx.id, job_id: null, basis: "manual", agreed_cents: null, paid_cents: null, balance_cents: null, mark: "", revision: 1, paid_revision: 0, archived: 0, shelf_revision: 0, created_at: ctx.now, updated_at: ctx.now, ...patch });
/** The one that is going to change, as whoever asks saw it. */
function going(ctx: Context, args: Args, keys: string[], own = false): Charge {
  within(args, ["id", "revision", ...keys]); const c = chargeOf(ctx, args.id); if (!isRevision(args.revision) || !c || (own && c.kind === "direct")) return refuse("22023", "Charge unavailable");
  if (c.revision !== args.revision) refuse("40001", "Charge changed"); if (c.archived) refuse("22023", "Restore it before editing");
  return c;
}
/** Of no job: the lines that the business writes. */
export function direct(ctx: Context, args: Args, job: string | null = null): { id: string } {
  within(args, ["clientId", "title", "notes", "lines", "charges"]); const words = wordsIn(args), c = isPlain(args.clientId, 160) ? ctx.store.one("select 1 x from clients where id = ? and archived = 0", args.clientId) : undefined; if (!c) return refuse("22023", "Choose an active client");
  const preparation = preparationNow(ctx);
  return insert(ctx, { id: ctx.id, client_id: args.clientId as string, kind: "direct", source_id: ctx.id, job_id: job, ...words, receiver: JSON.stringify(fiscalOf(ctx, args.clientId as string) ?? receiverOf(ctx, args.clientId as string)), basis: "manual", lines: "[]", mark: "", source_cents: 0, source_tax_cents: 0, ...detailIn(args), preparation, revision: preparation ? 3 : 2 });
}
/** A charge is never under what was already paid of it. */
const fits = (ctx: Context, c: Charge, total: number) => { if (total < coveredOf(ctx, c.id)) refuse("22023", "Invoice total is below active applications"); };

function whole(ctx: Context, c: Charge) {
  const now = c.kind === "direct" ? null : sourceOf(ctx, c.kind, c.source_id), d = c.detail === null ? null : (JSON.parse(c.detail) as Detail);
  return {
    id: c.id, clientId: c.client_id, kind: c.kind, sourceId: c.source_id, title: c.title, notes: c.notes, receiver: JSON.parse(c.receiver) as unknown, revision: c.revision, totalCents: c.total_cents, taxCents: c.tax_cents, agreedCents: c.agreed_cents, paidCents: c.paid_cents, balanceCents: c.balance_cents, materialCount: 0, materialCost: 0, basis: c.basis,
    createdAt: iso(c.created_at), updatedAt: iso(c.updated_at), lines: JSON.parse(c.lines) as unknown[], materials: [], nextCursor: null, sourceNeedsAmount: !!now && now.totalCents === null && c.basis !== "manual", sourceAvailable: !!now, sourceChanged: c.kind !== "direct" && now?.fingerprint !== c.mark, currentFingerprint: now?.fingerprint ?? null,
    preparation: c.preparation === null ? null : (JSON.parse(c.preparation) as unknown), editedDetail: d && { sourceTotalCents: c.source_cents, sourceTaxCents: c.source_tax_cents, gross: d.gross, discount: d.discount, net: d.net, tax: d.tax, total: d.total, version: "crc-draft-v1", lines: d.lines },
  };
}
/** The list, by what it says and for whom. */
function page(ctx: Context, q: unknown, after: unknown, archived: boolean | null) {
  const from = markIn(after ?? null); if (!isPlain(q, 160)) return refuse("22023", "Invalid query");
  const all = ctx.store.all<Charge>("select * from charges where ? is null or archived = ?", archived === null ? null : 1, archived ? 1 : 0).map((c) => ({ c, client: ctx.store.one<{ name: string }>("select name from clients where id = ?", c.client_id)!.name, work: c.job_id === null ? null : jobOf(ctx, c.job_id)!.service, receiver: (JSON.parse(c.receiver) as { name: string }).name }));
  const { rows, nextCursor } = lastFirst(all.filter((r) => matches(btrim(q), r.c.title, r.receiver, r.client, r.work)), ({ c }) => ({ at: c.created_at, id: c.id }), from);
  return { nextCursor, rows: rows.map(({ c, client, work, receiver }) => ({ id: c.id, title: c.title, receiver, client, clientId: c.client_id, work, quote: null, totalCents: c.total_cents, revision: c.revision, managementRevision: c.shelf_revision, archived: c.archived === 1, createdAt: iso(c.created_at), updatedAt: iso(c.updated_at) })) };
}
/** One to put away, bring back or copy, as whoever asks saw it. */
function shelved(ctx: Context, args: Args): Charge {
  only(args, ["id", "managementRevision", "revision"], "Invalid charge action"); const c = chargeOf(ctx, args.id) ?? refuse("22023", "Charge unavailable");
  return c.revision === args.revision && c.shelf_revision === args.managementRevision ? c : refuse("40001", "Charge changed");
}
function shelve(ctx: Context, args: Args, archived: 0 | 1) { const c = shelved(ctx, args); if (!archived && c.archived) { mayRestore(ctx, c.id); mayStandAgain(ctx, c.id); } ctx.store.run("update charges set archived = ?, shelf_revision = shelf_revision + 1 where id = ?", archived, c.id); return { id: c.id }; }

// ---- Which payment covers it
/** The payments that can cover a charge: those of its job, or those of its client that are of no job. */
const candidates = (ctx: Context, c: Charge) => ctx.store.all<Entry>("select * from entries e where kind = 'payment' and client_id = ? and job_id is ? and not exists(select 1 from entries v where v.reversal_id = e.id)", c.client_id, c.job_id);
/** The two revisions that whoever applies saw: the one of the charge and the one of its payments. */
function applying(ctx: Context, args: Args, keys: string[]): Charge {
  within(args, ["draftId", "draftRevision", "revision", ...keys]); const c = there(ctx, args.draftId); if (!isRevision(args.revision) || !isRevision(args.draftRevision) || args.draftRevision < 1) refuse("22023", "Invalid revision");
  return args.draftRevision === c.revision && args.revision === c.paid_revision ? c : refuse("40001", "The payments of the charge changed");
}
const applied = (ctx: Context, c: Charge) => { ctx.store.run("update charges set paid_revision = paid_revision + 1 where id = ?", c.id); return { id: c.id, revision: c.paid_revision + 1 }; };

const SEE = ["GET", "/api/pro/invoice-drafts"] as const, WRITE = ["POST", "/api/pro/invoice-drafts"] as const, SHELF = "/api/pro/invoice-management", PAYMENTS = "/api/pro/invoice-payments", SETTINGS = "/api/pro/invoice-document-settings";
export const charges = commands({
  /** A job, to be charged. The charge that it already has, if it has one. */
  "charges.source": { write: false, route: SEE, run(ctx, args) { only(args, ["kind", "sourceId"], "Invalid source"); const s = sourceOf(ctx, args.kind, args.sourceId) ?? refuse("P0002", "Source unavailable"); return { ...s, receiver: { ...FISCAL, ...(fiscalOf(ctx, s.clientId) ?? s.receiver) } }; } },
  "charges.read": { write: false, route: SEE, run(ctx, args) { only(args, ["id"], "Invalid charge"); return whole(ctx, there(ctx, args.id)); } },
  "charges.search": { write: false, route: SEE, run(ctx, args) { within(args, ["q", "after"]); const p = page(ctx, args.q ?? "", args.after, null); return { ...p, rows: p.rows.map((r) => omit(r, "revision", "managementRevision", "archived")) }; } },
  /** Of a job. A job has one: asking for another gives the one that is there. */
  "charges.create": { write: true, route: WRITE, run(ctx, args) {
    within(args, ["kind", "sourceId", "clientId", "fingerprint", "manualTotalCents", "title", "notes", "receiver", "preparation"]);
    const s = sourceOf(ctx, args.kind, args.sourceId) ?? refuse("22023", "Source unavailable"); if (s.existingId) return { id: s.existingId };
    if (s.fingerprint !== args.fingerprint) refuse("40001", "Source changed"); if (s.clientId !== args.clientId) refuse("22023", "Client mismatch");
    const words = wordsIn(args), receiver = receiverIn(args.receiver), total = s.totalCents ?? cents(args.manualTotalCents, MOST_CENTS), said = args.preparation !== undefined;
    return insert(ctx, { id: crypto.randomUUID(), client_id: s.clientId, kind: "work", source_id: s.sourceId, job_id: s.workId, ...words, receiver, total_cents: total, ...taken(s, total), preparation: said ? preparationIn(args.preparation) : preparationNow(ctx), revision: !said && preparationNow(ctx) ? 2 : 1 });
  } },
  "charges.create_direct": { write: true, route: WRITE, run: direct },
  /** Other lines, written by the business. Those of the job are kept, to go back to them. */
  "charges.detail": { write: true, route: WRITE, run(ctx, args) {
    const c = going(ctx, args, ["lines", "charges"]), d = detailIn(args); fits(ctx, c, d.total_cents);
    change(ctx, c.id, { ...d, ...(c.detail === null ? { source_cents: c.total_cents, source_tax_cents: c.tax_cents } : {}) }); return { id: c.id };
  } },
  "charges.reset_detail": { write: true, route: WRITE, run(ctx, args) {
    const c = going(ctx, args, [], true); if (c.source_cents === null) return { id: c.id }; fits(ctx, c, c.source_cents);
    change(ctx, c.id, { total_cents: c.source_cents, tax_cents: c.source_tax_cents, source_cents: null, source_tax_cents: null, detail: null }); return { id: c.id };
  } },
  "charges.update": { write: true, route: WRITE, run(ctx, args) {
    const c = going(ctx, args, ["title", "notes", "receiver", "preparation"]);
    change(ctx, c.id, { ...wordsIn(args), receiver: receiverIn(args.receiver, JSON.parse(c.receiver) as Record<string, unknown>), ...(args.preparation === undefined ? {} : { preparation: preparationIn(args.preparation) }) }); return { id: c.id };
  } },
  /** The job changed: the charge takes what it says now, and keeps the lines that the business wrote. */
  "charges.refresh": { write: true, route: WRITE, run(ctx, args) {
    const c = going(ctx, args, ["fingerprint"], true), s = sourceOf(ctx, c.kind, c.source_id) ?? refuse("22023", "Source unavailable"); if (s.fingerprint !== args.fingerprint) refuse("40001", "Source changed");
    if (s.clientId !== c.client_id || (s.totalCents === null && c.basis !== "manual")) refuse("22023", "The job changed too much");
    const total = s.totalCents ?? c.source_cents ?? c.total_cents, row = taken(s, total); if (c.detail === null) fits(ctx, c, total);
    change(ctx, c.id, c.detail === null ? { ...row, total_cents: total } : { ...omit(row, "tax_cents"), source_cents: total, source_tax_cents: row.tax_cents }); return { id: c.id };
  } },

  "charges.list": { write: false, route: ["GET", SHELF], run(ctx, args) { within(args, ["q", "archived", "after"]); const { archived = false } = args; return typeof archived === "boolean" ? page(ctx, args.q ?? "", args.after, archived) : refuse("22023", "Invalid query"); } },
  "charges.state": { write: false, route: ["GET", SHELF], run(ctx, args) { only(args, ["id"], "Invalid charge"); const c = there(ctx, args.id); return { id: c.id, revision: c.revision, managementRevision: c.shelf_revision, archived: c.archived === 1 }; } },
  "charges.archive": { write: true, route: ["POST", SHELF], run: (ctx, args) => shelve(ctx, args, 1) },
  "charges.restore": { write: true, route: ["POST", SHELF], run: (ctx, args) => shelve(ctx, args, 0) },
  /** A copy is of no job, and nothing was paid of it. */
  "charges.duplicate": { write: true, route: ["POST", SHELF], run(ctx, args) {
    return copyOf(ctx, shelved(ctx, args));
  } },

  "charges.payments": { write: false, route: ["GET", PAYMENTS], run(ctx, args) {
    within(args, ["id", "after", "candidatesAfter"]); const c = there(ctx, args.id), after = markIn(args.after ?? null), from = markIn(args.candidatesAfter ?? null), client = ctx.store.one<{ name: string; archived: number }>("select name, archived from clients where id = ?", c.client_id)!, j = c.job_id === null ? null : jobOf(ctx, c.job_id)!;
    const used = coveredOf(ctx, c.id), owed = j ? accountOf(ctx, j.id) : null, left = owed === null || owed.agreed === null ? null : owed.agreed - owed.paid, rows = ctx.store.all<{ id: string; payment_id: string; amount_cents: number; created_at: number; voided_at: number | null; void_reason: string | null }>("select * from allocations where charge_id = ?", c.id);
    const items = lastFirst(rows, (a) => ({ at: a.created_at, id: a.id }), after), free = lastFirst(candidates(ctx, c).filter((e) => e.amount_cents > usedOf(ctx, e.id)), (e) => ({ at: e.created_at, id: e.id }), from);
    return {
      draft: { id: c.id, title: c.title, clientId: c.client_id, clientName: client.name, workId: c.job_id, workTitle: j?.service ?? null, totalCents: c.total_cents, revision: c.revision, archived: c.archived === 1 }, revision: c.paid_revision,
      summary: { appliedCents: used, creditNotesCents: 0, balanceCents: c.total_cents - used, workBalanceCents: left, canRecord: !c.archived && !client.archived && c.total_cents > used && (!j || (!j.cancelled && (owedOf(ctx, j.id) ?? 0) > 0)) },
      items: items.rows.map((a) => { const e = entryOf(ctx, a.payment_id)!; return { id: a.id, paymentId: e.id, entryId: e.job_id === null ? null : e.id, amountCents: a.amount_cents, paymentAmountCents: e.amount_cents, ...omit(saidOf(ctx, e.id), "revision"), createdAt: iso(a.created_at), voided: a.voided_at !== null, voidReason: a.void_reason, sourceReversed: !!voidOf(ctx, e.id) }; }), nextCursor: items.nextCursor,
      candidates: free.rows.map((e) => { const said = omit(saidOf(ctx, e.id), "revision"); return { id: e.id, entryId: e.job_id === null ? null : e.id, paymentId: appliedId(ctx, e), amountCents: e.amount_cents, availableCents: e.amount_cents - usedOf(ctx, e.id), label: e.job_id === null ? said.reference : e.note, registeredAt: iso(e.created_at), ...said }; }), nextCandidateCursor: free.nextCursor,
    };
  } },
  /** A payment covers this charge, or a part of it: a new one (which is also of its job), or one that was already written and has something left. */
  "charges.apply": { write: true, route: ["POST", PAYMENTS], run(ctx, args) {
    const c = applying(ctx, args, ["source", "candidateId", "amountCents", "receivedOn", "method", "reference"]), { source, candidateId } = args;
    if (c.archived || ctx.store.one("select 1 x from clients where id = ? and archived = 1", c.client_id)) refuse("22023", "Restore it before applying");
    const amount = cents(args.amountCents, MOST_CENTS, 1); if (amount > c.total_cents - coveredOf(ctx, c.id)) refuse("22023", "Over what is left of the charge");
    if (source !== "new" && source !== "existing") refuse("22023", "Invalid payment source"); if ((source === "existing") !== (candidateId !== undefined)) refuse("22023", "Invalid payment");
    let payment = source === "existing" ? (candidates(ctx, c).find((e) => e.id === uuid(candidateId)) ?? refuse("22023", "Invalid payment")) : undefined;
    const said = payment ? saidOf(ctx, payment.id) : null;
    // What was already said of a payment is corrected in its own place, not here.
    if (said?.receivedOn) { if ((["receivedOn", "method", "reference"] as const).some((k) => k in args && args[k] !== said[k])) refuse("22023", "Payment details cannot change here"); }
    const details = said?.receivedOn ? null : receivedIn(ctx, args);
    if (!payment) {
      if (c.job_id !== null) record(ctx, "payment", jobOf(ctx, c.job_id)!, amount, details!.reference);
      else ctx.store.insert("entries", { id: ctx.id, client_id: c.client_id, job_id: null, kind: "payment", amount_cents: amount, note: details!.reference, reversal_id: null, person: ctx.session.person.id, created_at: ctx.now });
      payment = entryOf(ctx, ctx.id)!;
    }
    if (amount > payment.amount_cents - usedOf(ctx, payment.id)) refuse("22023", "The payment does not have that much left");
    if (details) say(ctx, payment.id, payment.id, 0, details, null);
    ctx.store.insert("allocations", { id: ctx.id, charge_id: c.id, payment_id: payment.id, amount_cents: amount, created_at: ctx.now });
    return applied(ctx, c);
  } },
  "charges.unapply": { write: true, route: ["POST", PAYMENTS], run(ctx, args) {
    const c = applying(ctx, args, ["id", "reason"]), a = ctx.store.one<{ id: string; voided_at: number | null }>("select id, voided_at from allocations where id = ? and charge_id = ?", uuid(args.id), c.id); if (!a || a.voided_at !== null || !isPlain(args.reason, 16_000) || !isText(args.reason, 1, 160)) return refuse("22023", "Invalid reversal");
    ctx.store.run("update allocations set voided_at = ?, void_reason = ? where id = ?", ctx.now, btrim(args.reason), a.id);
    return applied(ctx, c);
  } },

  "charges.settings": { write: false, route: ["GET", SETTINGS], run(ctx, args) { only(args, [], "Invalid settings"); return settingsNow(ctx); } },
  "charges.save_settings": { write: true, route: ["POST", SETTINGS], run(ctx, args) {
    only(args, ["defaults", "revision"], "Invalid settings"); const v = args.defaults, { revision } = settingsNow(ctx); if (!isRevision(args.revision) || args.revision !== revision) refuse("40001", "Settings changed");
    if (!isObject(v) || Object.keys(v).sort().join() !== "creditDays,dateMode,notes,paymentMethod,saleCondition" || !["", ...METHODS].includes(v.paymentMethod as string) || !["blank", "today"].includes(v.dateMode as string) || !isPlain(v.notes, 2000) || !terms(v.saleCondition, v.creditDays, v.dateMode === "today")) return refuse("22023", "Invalid settings");
    ctx.store.run("insert into charge_settings values(1, 1, ?, ?, ?, ?, ?, ?) on conflict(one) do update set revision = revision + 1, sale_condition = excluded.sale_condition, credit_days = excluded.credit_days, payment_method = excluded.payment_method, date_mode = excluded.date_mode, notes = excluded.notes, updated_at = excluded.updated_at", v.saleCondition as string, v.creditDays as number, v.paymentMethod as string, v.dateMode as string, v.notes, ctx.now);
    return settingsNow(ctx);
  } },
});
/** After a business arrives from the database (transfer-store.ts): the mark of each job is made here. A charge whose job has other money than when it was made keeps the old one, which says so. */
export function settle(store: Store, owner: string, now: number): void {
  const ctx = { store, owner, now } as Context;
  for (const c of store.all<Charge>("select * from charges where kind = 'work'")) {
    const s = sourceOf(ctx, "work", c.source_id);
    if (s && s.clientId === c.client_id && s.agreedCents === c.agreed_cents && s.paidCents === c.paid_cents && s.balanceCents === c.balance_cents) store.run("update charges set mark = ? where id = ?", s.fingerprint, c.id);
  }
}
