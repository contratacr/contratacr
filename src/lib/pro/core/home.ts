import { commands, type Context } from "./command";
import { internal } from "./costs";
import { refuse } from "./errors";
import { day, only } from "./input";
import { within } from "./opportunity";
import { dayInCostaRica } from "./store";

// What the home of the business shows besides the lists of its other screens: which first steps are done and what there is to suggest (home-guide-data.ts), and what is still
// to be charged, what came in and its VAT (pro_reports_finance_read). Nothing here writes.

const DAY = 86_400_000, PER_KIND = 5;
const moved = (d: string, days: number) => new Date(Date.parse(`${d}T12:00:00Z`) + days * DAY).toISOString().slice(0, 10), apart = (from: string, to: string) => Math.round((Date.parse(`${to}T12:00:00Z`) - Date.parse(`${from}T12:00:00Z`)) / DAY);
type Suggested = { id: string; name: string; days: number | null };

/** The bill of a job or of a client that is still open: what it is of, without what was already paid. There are no credit notes in the object. */
const OPEN = "max(c.total_cents - coalesce((select sum(a.amount_cents) from covered a where a.charge_id = c.id), 0), 0)";

const SUGGESTED: Record<string, { finance?: true; read: (ctx: Context, today: string) => Suggested[] }> = {
  invoice_overdue: { finance: true, read: ({ store }, today) => store.all<{ id: string; name: string; planned: string; credit: number; archived: number; open: number }>(`select c.id, json_extract(c.receiver, '$.name') name, json_extract(c.preparation, '$.plannedDate') planned, json_extract(c.preparation, '$.creditDays') credit, c.archived, ${OPEN} open from charges c
    where coalesce(json_extract(c.preparation, '$.plannedDate'), '') between '1' and ? order by c.created_at limit 60`, moved(today, -1))
    .filter((c) => !c.archived).map((c) => ({ ...c, days: apart(moved(c.planned, c.credit), today) })).filter((c) => c.days > 0).sort((a, b) => b.days - a.days).slice(0, 12).filter((c) => c.open > 0).map(({ id, name, days }) => ({ id, name, days })) },
  appointment_tomorrow: { read: ({ store }, today) => store.all("select id, client_name name, null days from requests where status in ('requested', 'proposed') and coalesce(proposed_start, requested_start) >= ? and coalesce(proposed_start, requested_start) < ? order by position limit 5", Date.parse(`${moved(today, 1)}T00:00:00-06:00`), Date.parse(`${moved(today, 2)}T00:00:00-06:00`)) },
  quote_accepted: { read: ({ store }) => store.all(`select v.quote_id id, c.name, null days from (select * from quote_versions where status = 'accepted' order by created_at limit 30) v join clients c on c.id = v.client_id where not exists(select 1 from quote_jobs j where j.version_id = v.id) order by v.created_at limit ${PER_KIND}`) },
  quote_waiting: { read: ({ store, now }) => store.all<Suggested & { at: number }>(`select v.quote_id id, c.name, v.created_at at from quote_versions v join clients c on c.id = v.client_id where v.status in ('awaiting_claim', 'shared') and v.created_at <= ? order by v.created_at limit ${PER_KIND}`, now - 3 * DAY).map(({ id, name, at }) => ({ id, name, days: Math.floor((now - at) / DAY) })) },
  project_without_invoice: { finance: true, read: ({ store }) => store.all(`select id, client_name name, null days from (select * from jobs where stage = 'completed' and cancelled = 0 order by position desc limit 30) j where not exists(select 1 from charges where job_id = j.id) order by position desc limit ${PER_KIND}`) },
  customer_without_contact: { read: ({ store }) => store.all(`select id, name, null days from clients where archived = 0 and phone = '' and email = '' order by position desc limit ${PER_KIND}`) },
  expense_without_receipt: { finance: true, read: ({ store }, today) => store.all(`select id, concept name, null days from (select * from expenses where day >= ? order by created_at desc limit 30) e where not exists(select 1 from expense_receipts where expense_id = e.id and archived = 0) order by created_at desc limit ${PER_KIND}`, moved(today, -60)) },
  // Only for who already has clients: a new business completes its first steps before.
  team_invite: { read: ({ store }) => (!store.one("select 1 x from members") && !store.one("select 1 x from invites") && store.all("select 1 x from clients where archived = 0 limit 3").length === 3 ? [{ id: "team", name: "", days: null }] : []) },
};

// ---- The VAT of what is charged, in five decimals, and its cents shared so that each bill adds up exactly
const big = (n: number) => BigInt(n), ONE = big(100_000), rounded = (n: bigint, by: bigint) => (n + by / big(2)) / by;
const units = (v: string) => { const [whole, rest = ""] = v.split("."); return BigInt(whole) * ONE + BigInt(rest.padEnd(5, "0")); };
type Line = { quantity: string; unitPrice: string; discountType: string; discount: string; taxTreatment: string; taxRate: string };
type Rate = { treatment: string; ratePercent: number | null; base: bigint; tax: number; n: number };
const ORDER = ["vat", "exempt", "not_subject", "pending", "source"];
function vatOf(charges: { detail: string | null; total_cents: number; tax_cents: number | null }[]) {
  const all = new Map<string, Rate>(), plain = charges.filter((c) => c.detail === null);
  for (const { detail } of charges) {
    if (detail === null) continue;
    const mine = new Map<string, Rate & { exact: bigint }>();
    for (const l of (JSON.parse(detail) as { lines: Line[] }).lines) {
      const gross = rounded(units(l.quantity) * units(l.unitPrice), ONE), net = gross - (l.discountType === "percent" ? rounded(gross * units(l.discount), big(100) * ONE) : units(l.discount)), vat = l.taxTreatment === "vat", key = vat ? l.taxRate : l.taxTreatment;
      const r = mine.get(key) ?? { treatment: l.taxTreatment, ratePercent: vat ? Number(l.taxRate) : null, base: big(0), exact: big(0), tax: 0, n: 0 }; mine.set(key, r);
      r.base += net; r.n++; if (vat) r.exact += rounded(net * units(l.taxRate), big(100) * ONE);
    }
    const rows = [...mine.values()], cent = big(1000), left = (r: { exact: bigint }) => r.exact % cent, sum = rows.reduce((n, r) => n + r.exact, big(0)); for (const r of rows) r.tax = Number(r.exact / cent);
    const extra = Number(rounded(sum, cent)) - rows.reduce((n, r) => n + r.tax, 0);
    for (const r of [...rows].sort((a, b) => (left(a) === left(b) ? (a.treatment < b.treatment ? -1 : a.treatment > b.treatment ? 1 : (a.ratePercent ?? 0) - (b.ratePercent ?? 0)) : left(a) > left(b) ? -1 : 1)).slice(0, extra)) r.tax++;
    for (const [key, r] of mine) { const t = all.get(key) ?? { treatment: r.treatment, ratePercent: r.ratePercent, base: big(0), tax: 0, n: 0 }; all.set(key, t); t.base += r.base; t.tax += r.tax; t.n += r.n; }
  }
  const vat = [...all.values()].map((r) => ({ treatment: r.treatment, ratePercent: r.ratePercent, baseCents: Number(rounded(r.base, big(1000))), taxCents: r.tax, exoneratedCents: 0, lines: r.n }));
  if (plain.length) vat.push({ treatment: "source", ratePercent: null, baseCents: plain.reduce((n, c) => n + c.total_cents - (c.tax_cents ?? 0), 0), taxCents: plain.reduce((n, c) => n + (c.tax_cents ?? 0), 0), exoneratedCents: 0, lines: plain.length });
  vat.sort((a, b) => ORDER.indexOf(a.treatment) - ORDER.indexOf(b.treatment) || (b.ratePercent ?? 0) - (a.ratePercent ?? 0));
  return { vat, vatTotals: { baseCents: vat.reduce((n, r) => n + r.baseCents, 0), taxCents: vat.reduce((n, r) => n + r.taxCents, 0), exoneratedCents: 0 } };
}

export const home = commands({
  /** Of what is in the business; what is of the account (its profile, its logo, its products) is asked by the route. What only the finances may see is not said to anybody else. */
  "guide.home": { write: false, route: ["GET", "/api/pro/home-guide"], run(ctx, args) {
    only(args, [], "Invalid query"); const { store } = ctx, has = (text: string) => !!store.one(`select 1 x from ${text} limit 1`), today = dayInCostaRica(ctx.now);
    return {
      steps: { customer: has("clients where archived = 0"), quote: has("quotes"), appointment: has("jobs where starts <> ''"), project: has("jobs where starts = '' or coalesce(quote_id, '') <> '' or stage = 'completed'") || has("charges") },
      suggestions: Object.fromEntries(Object.entries(SUGGESTED).map(([kind, s]) => [kind, s.finance && !internal(ctx) ? [] : s.read(ctx, today)])),
    };
  } },
  "reports.finance": { write: false, route: ["GET", "/api/pro/finance-reports"], roles: ["admin", "manager"], run(ctx, args) {
    within(args, ["from", "to"]); const from = day(args.from ?? null), to = day(args.to ?? null), { store } = ctx, today = dayInCostaRica(ctx.now);
    if ([from, to].some((d) => d !== null && d < "2000-01-01") || (from !== null && to !== null && from > to)) refuse("22023", "Invalid report period");
    const within_ = (d: string) => (from === null || d >= from) && (to === null || d <= to);
    const charges = store.all<{ client_id: string; name: string; created_at: number; open: number; detail: string | null; total_cents: number; tax_cents: number | null }>(`select c.client_id, k.name, c.created_at, c.detail, c.total_cents, c.tax_cents, ${OPEN} open from charges c join clients k on k.id = c.client_id where c.archived = 0`).filter((c) => within_(dayInCostaRica(c.created_at)));
    type Owes = { clientId: string; clientName: string; openCents: number; d0_30: number; d31_60: number; d61_90: number; d90_plus: number; openInvoices: number; oldestDays: number | null };
    const owes = new Map<string, Owes>();
    for (const c of charges) if (c.open > 0) {
      const age = apart(dayInCostaRica(c.created_at), today), o = owes.get(c.client_id) ?? { clientId: c.client_id, clientName: c.name, openCents: 0, d0_30: 0, d31_60: 0, d61_90: 0, d90_plus: 0, openInvoices: 0, oldestDays: null }; owes.set(c.client_id, o);
      o.openCents += c.open; o[age <= 30 ? "d0_30" : age <= 60 ? "d31_60" : age <= 90 ? "d61_90" : "d90_plus"] += c.open; o.openInvoices++; o.oldestDays = Math.max(o.oldestDays ?? age, age);
    }
    // Only a payment that was said how it came in, or that covered a bill, is of this list, with what was said then: a later correction is seen in the payment.
    const paid = store.all<{ id: string; receivedOn: string; clientName: string; workTitle: string; method: string; reference: string; amountCents: number; reversed: number }>(`select case d.revision when 0 then d.id else e.id end id, d.received receivedOn, k.name clientName, coalesce(j.service, '') workTitle, d.method, d.reference, e.amount_cents amountCents, exists(select 1 from entries v where v.reversal_id = e.id) reversed
      from entries e join clients k on k.id = e.client_id left join jobs j on j.id = e.job_id join payment_details d on d.payment_id = e.id and d.revision = coalesce((select revision from payment_details where payment_id = e.id and revision = 0), (select max(revision) from payment_details where payment_id = e.id and at <= (select min(created_at) from allocations where payment_id = e.id)))
      where e.kind = 'payment' order by d.received desc, 1`).filter((p) => within_(p.receivedOn)), sum = (reversed: number) => paid.filter((p) => p.reversed === reversed).reduce((n, p) => n + p.amountCents, 0);
    return {
      today, from, to, customers: [...owes.values()].sort((a, b) => b.openCents - a.openCents || a.clientName.localeCompare(b.clientName, "es") || (a.clientId < b.clientId ? -1 : 1)),
      payments: paid.slice(0, 500).map((p) => ({ ...p, reversed: p.reversed === 1 })), paymentTotals: { count: paid.length, collectedCents: sum(0), reversedCents: sum(1), refundedCents: 0 }, ...vatOf(charges), paymentsTruncated: paid.length > 500,
    };
  } },
});
