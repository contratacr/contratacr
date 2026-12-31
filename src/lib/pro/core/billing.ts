import { billedBps, billedCents, billedIn, mayBill, type Billed } from "./billed";
import { direct } from "./charges";
import { commands, type Context } from "./command";
import { liveLine, over } from "./costs";
import { refuse } from "./errors";
import { btrim, isObject, isPlain, isRevision, only, size } from "./input";
import { jobOf } from "./jobs";
import { accountOf } from "./ledger";
import { iso, token } from "./store";

// To charge a job by parts (pro_invoice_billing_sources, _create): the lines of the quote that its client accepted, whole or a percentage of each; a percentage of what was
// agreed; and its hours and expenses that are to be charged. Each part becomes a line of a charge like any other (charges.ts), and what was asked for is not asked again.

type Line = { key: string; description: string; unit: string | null; qtyMilli: number; unitPriceCents: number; discountBps: number; taxBps: number; totalCents: number; billedBps: number };
type Hours = { id: string; date: string; minutes: number; rateCents: number; amountCents: number; activityName: string | null; personName: string | null; note: string; invoicedDraftId: string | null };
type Spent = { id: string; date: string; concept: string; supplierName: string; amountCents: number; vatRateBps: number | null; netCents: number | null; invoicedDraftId: string | null };
type Tax = { t: "vat" | "exempt" | "not_subject"; r: string };
const SHOWN = 200, TAX: Record<string, Tax> = { "01": { t: "vat", r: "0" }, "02": { t: "vat", r: "1" }, "03": { t: "vat", r: "2" }, "04": { t: "vat", r: "4" }, "08": { t: "vat", r: "13" }, "09": { t: "vat", r: "0.5" }, "10": { t: "exempt", r: "0" }, "11": { t: "not_subject", r: "0" } };
const big = (n: number) => BigInt(n), TWO = big(2);
/** `n / by`, half up, without a decimal on the way. */
const part = (n: bigint, by: bigint) => (n * TWO + by) / (by * TWO);
const share = (cents: number, bps: number) => Number(part(big(cents) * big(bps), big(10_000)));
/** A whole number of hundred-thousandths, as a line of a charge writes it. */
const decimal = (n: bigint) => { const t = String(n).padStart(6, "0"); return `${t.slice(0, -5)}.${t.slice(-5)}`.replace(/\.?0+$/, ""); };
const money = (cents: number) => decimal(big(cents) * big(1000)), percent = (bps: number) => decimal(big(bps) * big(1000));
const cut = (v: string, most: number) => [...v].slice(0, most).join("");
const together = (...texts: (string | null)[]) => texts.filter((t) => t !== null).join(" · ");

function sourcesOf(ctx: Context, id: unknown) {
  if (!isPlain(id, 160) || !id) return refuse("22023", "Invalid job"); const { store } = ctx, job = jobOf(ctx, id); if (!job) return null;
  const a = accountOf(ctx, id), quote = a.source === "estimate" ? store.one<{ id: string; content: string }>("select v.id, v.content from quote_jobs q join quote_versions v on v.id = q.version_id where q.job_id = ?", id)! : null;
  const lines = quote === null ? [] : (JSON.parse(quote.content) as { lines: (Omit<Line, "key" | "totalCents" | "billedBps"> & { id: string })[] }).lines.map((l): Line => {
    const gross = part(big(l.qtyMilli) * big(l.unitPriceCents), big(1000)), net = gross - part(gross * big(l.discountBps), big(10_000)), key = `${quote.id}:${l.id}`;
    return { key, description: l.description, unit: l.unit ?? null, qtyMilli: l.qtyMilli, unitPriceCents: l.unitPriceCents, discountBps: l.discountBps, taxBps: l.taxBps, totalCents: Number(net + part(net * big(l.taxBps), big(10_000))), billedBps: billedBps(ctx, "estimate_line", key) };
  });
  const newest = <T extends { id: string; date: string }>(rows: T[]) => rows.sort((x, y) => (x.date < y.date ? 1 : x.date > y.date ? -1 : x.id < y.id ? -1 : 1)).slice(0, SHOWN);
  const time = newest(store.all<{ id: string; day: string; rate_cents: number; line_id: string; note: string; person_name: string; activity: string | null }>("select e.*, a.name activity from time_entries e left join activities a on a.id = e.activity_id where e.job_id = ? and e.billable = 1 and e.rate_cents > 0", id).flatMap((e): Hours[] => {
    const line = liveLine(ctx, e.line_id); return line ? [{ id: e.id, date: e.day, minutes: line.minutes!, rateCents: e.rate_cents, amountCents: over(line.minutes!, e.rate_cents), activityName: e.activity, personName: e.person_name || null, note: e.note, invoicedDraftId: billedIn(ctx, "time", e.id) }] : [];
  }));
  const expenses = newest(store.all<{ id: string; day: string; concept: string; supplier_name: string; amount_cents: number; vat: number | null }>("select x.*, d.vat_rate_bps vat from expenses x join expense_details d on d.expense_id = x.id and d.billable = 1 where x.job_id = ?", id).map((x): Spent => ({
    id: x.id, date: x.day, concept: x.concept, supplierName: x.supplier_name, amountCents: x.amount_cents, vatRateBps: x.vat, netCents: x.vat === null ? null : Number(part(big(x.amount_cents) * big(10_000), big(10_000 + x.vat))), invoicedDraftId: billedIn(ctx, "expense", x.id),
  })));
  const v = {
    workId: id, clientId: job.client_id, title: job.service, cancelled: job.cancelled === 1, clientArchived: !!store.one("select 1 x from clients where id = ? and archived = 1", job.client_id),
    agreedCents: a.agreed, agreedSource: a.source, customerBalanceCents: a.agreed === null ? null : Math.max(a.agreed - a.paid, 0), paidCents: a.paid, billedContractCents: billedCents(ctx, id), lines,
    agreement: quote === null && a.agreed !== null ? { key: id, totalCents: a.agreed, source: a.source, billedBps: billedBps(ctx, "agreement", id) } : null, time, expenses, defaultVat: TAX[store.one<{ vat_code: string | null }>("select vat_code from job_details where job_id = ?", id)?.vat_code ?? ""] ?? null,
  };
  return { ...v, fingerprint: token(v), drafts: store.all<{ id: string; title: string; total_cents: number; archived: number; created_at: number }>("select id, title, total_cents, archived, created_at from charges c where job_id = ?1 and (exists(select 1 from charge_items where charge_id = c.id) or exists(select 1 from plan_charges where charge_id = c.id)) order by created_at desc, id", id).map((c) => ({ id: c.id, title: c.title, totalCents: c.total_cents, archived: c.archived === 1, createdAt: iso(c.created_at) })) };
}
/** What was chosen of a list, each one once. */
function chosen(v: unknown): string[] { return Array.isArray(v) && v.every((x) => typeof x === "string") && new Set(v).size === v.length ? (v as string[]) : refuse("22023", "Invalid selection"); }
const gone = (): never => refuse("40001", "Already billed or unavailable");
/** How much of what is left of it. */
const bpsIn = (v: unknown, billed: number): number => { if (!isRevision(v) || v > 99_999) return refuse("22023", "Invalid percentage"); return v < 1 || v > 10_000 - billed ? gone() : v; };

export const billing = commands({
  "billing.read": { write: false, route: ["GET", "/api/pro/work-billing"], run(ctx, args) { only(args, ["workId"], "Invalid job"); return sourcesOf(ctx, args.workId) ?? refuse("P0002", "Work unavailable"); } },
  "billing.create": { write: true, route: ["POST", "/api/pro/work-billing"], run(ctx, args) {
    only(args, ["agreementBps", "expenseIds", "fingerprint", "lines", "notes", "timeIds", "title", "workId"], "Invalid billing request"); const { title, notes, lines, agreementBps } = args;
    if (!isPlain(title, 16_000) || size(btrim(title)) < 1 || size(btrim(title)) > 160 || !isPlain(notes, 2000) || !Array.isArray(lines) || !Array.isArray(args.timeIds) || !Array.isArray(args.expenseIds) || (agreementBps !== null && typeof agreementBps !== "number")) return refuse("22023", "Invalid billing request");
    const s = sourcesOf(ctx, args.workId) ?? refuse("42501", "Forbidden"); if (s.cancelled || s.clientArchived) refuse("22023", "Inactive job"); if (s.fingerprint !== args.fingerprint) refuse("40001", "Billing sources changed");
    const said: Record<string, unknown>[] = [], items: { type: Billed; source_key: string; percent_bps: number | null; amount_cents: number; description: string }[] = [], vat = { taxTreatment: s.defaultVat?.t ?? "pending", taxRate: s.defaultVat?.r ?? "0" };
    const add = (type: Billed, key: string, bps: number | null, amount: number, of: string, line: Record<string, unknown> & { description: string }) => {
      said.push({ kind: "service", productId: null, sku: "", unit: "Sp", cabys: "", quantity: "1", discountType: "percent", discount: "0", discountReason: "", ...line, description: cut(line.description, 200) }); items.push({ type, source_key: key, percent_bps: bps, amount_cents: amount, description: cut(of, 200) });
    };
    const keys = lines.map((x: unknown) => (isObject(x) && Object.keys(x).sort().join() === "bps,key" && typeof x.key === "string" ? x.key : refuse("22023", "Invalid line")));
    for (const [n, key] of chosen(keys).entries()) {
      const l = s.lines.find((x) => x.key === key), bps = bpsIn((lines[n] as { bps: unknown }).bps, l?.billedBps ?? 0); if (!l) return gone();
      add("estimate_line", key, bps, share(l.totalCents, bps), l.description, { description: `${l.description}${bps < 10_000 ? ` (${percent(bps)} %)` : ""}`, unit: cut(l.unit ?? "", 30) || "Sp", quantity: decimal(big(l.qtyMilli) * big(100)), unitPrice: decimal(part(big(l.unitPriceCents) * big(bps), big(10))), discount: percent(l.discountBps), taxTreatment: l.taxBps > 0 ? "vat" : "pending", taxRate: percent(l.taxBps) });
    }
    if (agreementBps !== null) {
      // What was agreed already has its tax: the line goes without it, and the tax of the charge brings it back to the part that was agreed.
      const g = s.agreement, bps = bpsIn(agreementBps, g?.billedBps ?? 0), rate = s.defaultVat?.t === "vat" ? Number(s.defaultVat.r) * 10 : 0; if (!g) return gone();
      add("agreement", g.key, bps, share(g.totalCents, bps), s.title, { description: `${cut(s.title, 170)} — ${percent(bps)} %`, unitPrice: decimal(part(big(g.totalCents) * big(bps) * big(100), big(1000 + rate))), ...vat });
    }
    for (const id of chosen(args.timeIds)) {
      const t = s.time.find((x) => x.id === id); if (!t || t.invoicedDraftId) return gone(); const name = t.activityName ?? "Horas";
      add("time", id, null, t.amountCents, `${name} · ${t.date}`, { description: together(name, t.personName, t.date, `${Math.floor(t.minutes / 60)} h ${String(t.minutes % 60).padStart(2, "0")} min`, t.note || null), unit: "h", unitPrice: money(t.amountCents), ...vat });
    }
    for (const id of chosen(args.expenseIds)) {
      const x = s.expenses.find((e) => e.id === id); if (!x || x.invoicedDraftId) return gone();
      add("expense", id, null, x.amountCents, x.concept, { description: together(x.concept, x.supplierName, x.date), unitPrice: money(x.netCents ?? x.amountCents), taxTreatment: x.vatRateBps === null ? "pending" : "vat", taxRate: percent(x.vatRateBps ?? 0) });
    }
    if (!said.length || said.length > 100) refuse("22023", "Choose what to bill");
    const { id } = direct(ctx, { clientId: s.clientId, title: btrim(title), notes, lines: said }, s.workId);
    for (const [n, it] of items.entries()) { mayBill(ctx, { ...it, job_id: s.workId }); ctx.store.insert("charge_items", { charge_id: id, n: n + 1, job_id: s.workId, ...it }); }
    return { id };
  } },
});
