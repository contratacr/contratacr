import { commands, event, type Args, type Context } from "./command";
import { internal } from "./costs";
import { refuse } from "./errors";
import { btrim, day, isObject, isPlain, isRevision, omit, only, size, uuid } from "./input";
import { jobOf, type Job } from "./jobs";
import { find, past, within } from "./opportunity";
import { iso, token } from "./store";
import { pageOf } from "./work";

// The quotes of a business while it writes them (pro_private_estimate_*), and who sells, as the documents say it (pro_invoice_issuer_*). What is shared of one, and
// what is answered to it, is in quote-versions.ts; the job that comes out of it, in quote-jobs.ts. The quotes of the public tool of the site are others, and are not here.

const MOST = 9_000_000_000_000, MOST_LINES = 100, BYTES = 300_000, MARK = /^[a-f0-9]{32}$/;
export type Line = { id: string; description: string; unit: string; qtyMilli: number; unitPriceCents: number; discountBps: number; taxBps: number; catalogProductId: string | null; unitCostCents?: number; group?: string };
export type Quote = {
  id: string; client_id: string; client: string; source_kind: "manual" | "work" | null; source_id: string | null; source: string | null; issuer: string; title: string; notes: string; currency: string; valid_until: string | null; lines: string;
  subtotal_cents: number; discount_cents: number; tax_cents: number; total_cents: number; revision: number; archived: number; recipient: string | null; recipient_client: string | null; recipient_request: string | null; created_at: number; updated_at: number;
};
export type Snapshot = { id: string; name: string; email: string; phone: string; identification: string | null; address: string | null; tradeName: string | null };
export const quoteOf = (ctx: Context, id: string) => ctx.store.one<Quote>("select * from quotes where id = ?", id);
/** Whether it changed since whoever asks saw it: the client, or the job. */
export const jobMark = (j: Job) => token(j);

/** What a line costs the business is not told to whoever only works there. Every role that writes quotes sees it, so nobody erases what they do not see. */
const lineOut = (ctx: Context, l: Line): Line => (internal(ctx) ? l : omit(l, "unitCostCents"));
export type Full = ReturnType<typeof whole>;
export function whole(ctx: Context, q: Quote) {
  const client = JSON.parse(q.client) as Snapshot;
  return {
    kind: "private_estimate", id: q.id, ownerId: ctx.owner, revision: q.revision, status: q.archived ? "archived" : "draft", clientId: q.client_id, client, clientFingerprint: token(client), source: q.source === null ? null : (JSON.parse(q.source) as Record<string, unknown>),
    issuer: JSON.parse(q.issuer) as Issuer, title: q.title, notes: q.notes, currency: q.currency, validUntil: q.valid_until, lines: JSON.parse(q.lines) as Line[], createdAt: iso(q.created_at), updatedAt: iso(q.updated_at),
    subtotalCents: q.subtotal_cents, discountCents: q.discount_cents, taxCents: q.tax_cents, totalCents: q.total_cents,
  };
}
export const shown = (ctx: Context, q: Full): Full => ({ ...q, lines: q.lines.map((l) => lineOut(ctx, l)) });

// ---- Who sells
export type Issuer = Record<"issuerName" | "issuerIdType" | "issuerId" | "issuerEmail" | "issuerPhone" | "issuerAddress" | "issuerActivity", string>;
const ISSUER = { issuerName: 160, issuerId: 40, issuerEmail: 254, issuerPhone: 30, issuerAddress: 500, issuerActivity: 12, issuerIdType: 20 }, ID_TYPES = ["", "individual", "company", "dimex", "nite", "foreign"];
const NOBODY: Issuer = { issuerName: "", issuerIdType: "", issuerId: "", issuerEmail: "", issuerPhone: "", issuerAddress: "", issuerActivity: "" };
function issuerIn(v: unknown): Issuer {
  if (!isObject(v) || Object.keys(v).sort().join() !== Object.keys(ISSUER).sort().join() || Object.entries(ISSUER).some(([k, max]) => !isPlain(v[k], max)) || !btrim(v.issuerName as string) || !ID_TYPES.includes(v.issuerIdType as string)) return refuse("22023", "Invalid issuer");
  return v as Issuer;
}
export function issuerNow(ctx: Context): { revision: number; issuer: Issuer } {
  const r = ctx.store.one<Record<string, string> & { revision: number }>("select revision, name issuerName, id_type issuerIdType, identification issuerId, email issuerEmail, phone issuerPhone, address issuerAddress, activity issuerActivity from issuer");
  if (!r) return { revision: 0, issuer: NOBODY };
  const { revision, ...issuer } = r; return { revision, issuer: issuer as Issuer };
}

// ---- What one says
const between = (v: unknown, min: number, max: number) => Number.isSafeInteger(v) && (v as number) >= min && (v as number) <= max;
const LINE = ["catalogProductId", "description", "discountBps", "id", "qtyMilli", "taxBps", "unit", "unitPriceCents"];
function linesIn(v: unknown): Line[] {
  if (!Array.isArray(v) || v.length < 1 || v.length > MOST_LINES) return refuse("22023", "Invalid lines");
  for (const l of v as unknown[]) {
    if (!isObject(l) || Object.keys(l).filter((k) => k !== "unitCostCents" && k !== "group").sort().join() !== LINE.join()) return refuse("22023", "Invalid line fields");
    uuid(l.id);
    if (!isPlain(l.description, 16_000) || !btrim(l.description) || size(btrim(l.description)) > 2000 || !isPlain(l.unit, 30) || (l.catalogProductId !== null && !isPlain(l.catalogProductId, 160)) || ("group" in l && (!isPlain(l.group, 80) || !l.group || btrim(l.group) !== l.group))) refuse("22023", "Invalid line text");
    if (!between(l.qtyMilli, 1, 100_000_000) || !between(l.unitPriceCents, 0, 10_000_000_000) || !between(l.discountBps, 0, 10_000) || !between(l.taxBps, 0, 10_000) || ("unitCostCents" in l && !between(l.unitCostCents, 0, 10_000_000_000))) refuse("22023", "Invalid line money");
  }
  const lines = v as Line[];
  if (new Set(lines.map((l) => l.id)).size !== lines.length) refuse("22023", "Duplicate line");
  // One row of the object holds it all, and the history holds it twice.
  return new TextEncoder().encode(JSON.stringify(lines)).length > BYTES ? refuse("22023", "The quote is too long") : lines;
}
/** Whole cents, half a cent up, line by line (pro_private_estimate_totals and calculatePrivateEstimate). */
function totalsOf(lines: Line[]) {
  const part = (a: bigint, b: number, of: number) => (a * BigInt(b) + BigInt(of / 2)) / BigInt(of), none = BigInt(0), sum = { subtotal: none, discount: none, tax: none, total: none };
  for (const l of lines) {
    const base = part(BigInt(l.qtyMilli), l.unitPriceCents, 1000), off = part(base, l.discountBps, 10_000), tax = part(base - off, l.taxBps, 10_000);
    sum.subtotal += base; sum.discount += off; sum.tax += tax; sum.total += base - off + tax;
  }
  if (Object.values(sum).some((n) => n > BigInt(MOST))) refuse("22023", "Estimate overflow");
  return { subtotal_cents: Number(sum.subtotal), discount_cents: Number(sum.discount), tax_cents: Number(sum.tax), total_cents: Number(sum.total) };
}

/** What a new one starts from: for whom, and the opportunity or the job that it is of. */
export function contextOf(ctx: Context, clientId: unknown, kind: unknown = null, id: unknown = null) {
  let client = clientId, title = "", source: Record<string, unknown> | null = null;
  if (kind === "manual") {
    const l = find(ctx, uuid(id)); if (!l || l.archived) return refuse("40001", "Opportunity changed");
    client = l.client_id; title = l.title; source = { kind, id: l.id, revision: l.revision };
  } else if (kind === "work") {
    const j = isPlain(id, 160) ? jobOf(ctx, id) : undefined; if (!j || j.cancelled) return refuse("40001", "Work changed");
    client = j.client_id; title = j.service; source = { kind, id: j.id, fingerprint: jobMark(j) };
  } else if (kind !== null || id !== null) refuse("22023", "Invalid source");
  const c = isPlain(client, 160) ? ctx.store.one<Snapshot & { archived: number }>("select id, name, email, phone, identification, address, trade_name tradeName, archived from clients where id = ?", client) : undefined;
  if (!c || c.archived) return refuse("40001", "Choose an active customer");
  const snapshot: Snapshot = omit(c, "archived"), { revision, issuer } = issuerNow(ctx);
  return { client: snapshot, clientFingerprint: token(snapshot), source, issuer, issuerRevision: revision, title, currency: "CRC" };
}
const same = (a: unknown, b: unknown) => token(a) === token(b);

function saved(ctx: Context, action: string, id: string, before: Full | null) {
  const after = whole(ctx, quoteOf(ctx, id)!);
  event(ctx, action, "quote", id, before, after, ctx.id);
  return { action, estimate: shown(ctx, after) };
}
const IDENTITY = ["estimateId", "revision"];
/** The one that is going to change, as whoever asks saw it; none, if it is new. */
function seen(ctx: Context, args: Args, keys: string[]): Quote | undefined {
  only(args, [...IDENTITY, ...keys], "Invalid quote fields");
  const id = uuid(args.estimateId); if (!isRevision(args.revision) || args.revision > 2147483646) refuse("22023", "Invalid quote identity");
  const q = quoteOf(ctx, id);
  return (q?.revision ?? 0) === args.revision ? q : refuse("40001", "Estimate changed");
}
const there = (q: Quote | undefined): Quote => q ?? refuse("40001", "Estimate changed");
/** What the business wrote down as accepted outside is what the client said yes to: that quote does not change any more. */
const loose = (ctx: Context, q: Quote | undefined) => { if (q && ctx.store.one("select 1 x from quote_jobs where quote_id = ? and recorded is not null", q.id)) refuse("40001", "Accepted version is immutable"); };
function setArchived(ctx: Context, args: Args, archived: 0 | 1) {
  const q = there(seen(ctx, args, [])); if (q.archived === archived) refuse("40001", "Estimate status changed"); loose(ctx, q);
  ctx.store.run("update quotes set archived = ?, revision = revision + 1, updated_at = ? where id = ?", archived, ctx.now, q.id);
  return saved(ctx, archived ? "archive" : "restore", q.id, whole(ctx, q));
}

const SEE = ["GET", "/api/pro/private-estimates"] as const, WRITE = ["POST", "/api/pro/private-estimates"] as const;
const SHOWN = `select q.id, q.client_id, q.title, json_extract(q.client, '$.name') client_name, q.source, q.source_kind, q.source_id, q.currency, q.valid_until, q.subtotal_cents, q.discount_cents, q.tax_cents, q.total_cents, q.revision, q.archived, q.created_at, q.updated_at from quotes q`;
type Row = Omit<Quote, "client" | "issuer" | "notes" | "lines"> & { client_name: string };
const STATUS = ["all", "draft", "sent", "accepted", "declined", "withdrawn", "archived"];
const SOLD: Record<string, string> = { awaiting_claim: "sent", shared: "sent", changes_requested: "sent", superseded: "withdrawn" };
type Sale = Row & { version_id: string | null; version: number; quote_revision: number; version_revision: number; status: string; hash: string; shared_at: number; shared_client: string; shared_title: string; shared_name: string; shared_currency: string; shared_total: number };

export const quotes = commands({
  "quotes.context": { write: false, route: SEE, run(ctx, args) {
    within(args, ["clientId", "sourceKind", "sourceId"]);
    return contextOf(ctx, args.clientId ?? null, args.sourceKind ?? null, args.sourceId ?? null);
  } },
  "quotes.list": { write: false, route: SEE, run(ctx, args) {
    within(args, ["status", "q", "clientId", "currency", "after", "sourceKind", "sourceId"]);
    const { status = "draft", q = "", clientId = null, currency = null, after = null, sourceKind = null, sourceId = null } = args;
    if (!["draft", "archived", "all"].includes(status as string) || !isPlain(q, 100) || (currency !== null && currency !== "CRC" && currency !== "USD") || (sourceKind === null) !== (sourceId === null) || (sourceKind !== null && sourceKind !== "manual" && sourceKind !== "work")) return refuse("22023", "Invalid query");
    const all = ctx.store.all<Row>(`${SHOWN} order by q.created_at desc, q.id desc`).filter((r) => (status === "all" || r.archived === (status === "archived" ? 1 : 0)) && (clientId === null || r.client_id === clientId) && (currency === null || r.currency === currency)
      && (sourceKind === null || (r.source_kind === sourceKind && r.source_id === sourceId)) && `${r.title} ${r.client_name}`.toLowerCase().includes(q.toLowerCase()));
    const at = after === null ? -1 : all.findIndex((r) => r.id === uuid(after)); if (after !== null && at < 0) refuse("40001", "Cursor changed");
    const { rows, nextCursor } = pageOf(all.slice(at + 1));
    return { items: rows.map((r) => ({
      id: r.id, ownerId: ctx.owner, revision: r.revision, status: r.archived ? "archived" : "draft", clientId: r.client_id, clientName: r.client_name, source: r.source === null ? null : (JSON.parse(r.source) as unknown), title: r.title, currency: r.currency, validUntil: r.valid_until,
      subtotalCents: r.subtotal_cents, discountCents: r.discount_cents, taxCents: r.tax_cents, totalCents: r.total_cents, createdAt: iso(r.created_at), updatedAt: iso(r.updated_at),
    })), nextCursor };
  } },
  "quotes.read": { write: false, route: SEE, run(ctx, args) {
    within(args, ["estimateId", "after"]);
    const q = quoteOf(ctx, uuid(args.estimateId)) ?? refuse("P0002", "Quote unavailable"), { items, nextCursor } = past(ctx, "quote", q.id, args.after);
    return { estimate: shown(ctx, whole(ctx, q)), history: items.map(({ actionId, action, at, before, after }) => ({ actionId, action, at, before: before && shown(ctx, before as Full), after: shown(ctx, after as Full) })), nextCursor };
  } },
  /** Each quote once, with the last version that was shared of it. Those of the public tool of the site are added by whoever asks: they are not here. */
  "quotes.sales": { write: false, route: SEE, run(ctx, args) {
    within(args, ["status", "q", "clientId", "after"]);
    const { status = "all", q = "", clientId = null, after = null } = args, a = isObject(after) ? after : null;
    if (!STATUS.includes(status as string) || !isPlain(q, 100) || (after !== null && (!a || Object.keys(a).sort().join() !== "at,key" || typeof a.at !== "string" || typeof a.key !== "string"))) return refuse("22023", "Invalid sales query");
    const all = ctx.store.all<Sale>(`${SHOWN.replace(" from quotes q", `, v.id version_id, v.version, v.quote_revision, v.revision version_revision, v.status, v.hash, v.created_at shared_at, v.client_id shared_client, json_extract(v.content, '$.title') shared_title, json_extract(v.content, '$.customer.name') shared_name,
      json_extract(v.content, '$.currency') shared_currency, json_extract(v.content, '$.totalCents') shared_total from quotes q left join quote_versions v on v.quote_id = q.id and v.version = (select max(version) from quote_versions where quote_id = q.id)`)}`)
      .filter((r) => !r.archived || status === "archived").map((r) => {
        const v = r.version_id !== null;
        return {
          kind: "private_estimate", id: r.id, key: `private_estimate:${r.id}`, title: v ? r.shared_title : r.title, client: v ? r.shared_name : r.client_name, clientId: v ? r.shared_client : r.client_id, status: r.archived ? "archived" : v ? (SOLD[r.status] ?? r.status) : "draft",
          currency: v ? r.shared_currency : r.currency, totalCents: v ? r.shared_total : r.total_cents, at: iso(v ? r.shared_at : r.created_at),
          publication: v ? { publicationId: r.version_id, version: r.version, estimateRevision: r.quote_revision, revision: r.version_revision, status: r.status, contentHash: r.hash, createdAt: iso(r.shared_at) } : null, draft: { revision: r.revision, status: r.archived ? "archived" : "draft" },
        };
      }).filter((r) => (status === "all" || r.status === status) && (clientId === null || r.clientId === clientId) && `${r.title} ${r.client}`.toLowerCase().includes(q.toLowerCase())).sort((x, y) => (x.at < y.at ? 1 : x.at > y.at ? -1 : x.key < y.key ? -1 : 1));
    const from = a ? all.findIndex((r) => r.at === a.at && r.key === a.key) : -1; if (a && from < 0) refuse("40001", "Sales cursor changed");
    const { rows, nextCursor } = pageOf(all.slice(from + 1)), last = rows[rows.length - 1];
    return { items: rows, nextCursor: nextCursor === null ? null : { at: last.at, key: last.key } };
  } },
  "quotes.save": { write: true, route: WRITE, run(ctx, args) {
    const before = seen(ctx, args, ["clientFingerprint", "clientId", "currency", "issuer", "lines", "notes", "refreshClient", "source", "title", "validUntil"]), { store, now } = ctx, id = args.estimateId as string, { clientId, clientFingerprint, title, notes, currency, refreshClient } = args, source = args.source ?? null;
    if (before?.archived) refuse("40001", "Restore before editing");
    const lines = linesIn(args.lines);
    if (!isPlain(title, 16_000) || !btrim(title) || size(btrim(title)) > 160 || !isPlain(notes, 2000) || (currency !== "CRC" && currency !== "USD") || typeof refreshClient !== "boolean" || (args.validUntil !== null && typeof args.validUntil !== "string")) return refuse("22023", "Invalid estimate content");
    const issuer = issuerIn(args.issuer); if (!isPlain(clientId, 160) || !clientId || typeof clientFingerprint !== "string" || !MARK.test(clientFingerprint)) return refuse("22023", "Invalid client snapshot");
    if (source !== null && (!isObject(source) || !["manual", "work"].includes(source.kind as string) || Object.keys(source).sort().join() !== (source.kind === "manual" ? "id,kind,revision" : "fingerprint,id,kind"))) return refuse("22023", "Invalid source fields");
    let client: Snapshot;
    if (!before) {
      const from = contextOf(ctx, clientId, isObject(source) ? source.kind : null, isObject(source) ? source.id : null);
      if (!same(from.source, source) || from.client.id !== clientId) refuse("40001", "Source changed");
      client = from.client;
    } else {
      if (before.source !== null && clientId !== before.client_id) refuse("22023", "Source-bound customer is immutable");
      if (!same(before.source === null ? null : JSON.parse(before.source), source)) refuse("22023", "Origin is immutable");
      client = clientId === before.client_id && !refreshClient ? (JSON.parse(before.client) as Snapshot) : contextOf(ctx, clientId).client;
    }
    if (token(client) !== clientFingerprint) refuse("40001", "Customer snapshot changed");
    const row = { client_id: clientId, client: JSON.stringify(client), issuer: JSON.stringify(issuer), title: btrim(title), notes, currency, valid_until: day(args.validUntil), lines: JSON.stringify(lines), ...totalsOf(lines), updated_at: now };
    loose(ctx, before);
    if (before) store.run(`update quotes set ${Object.keys(row).map((k) => `${k} = ?`).join(", ")}, revision = revision + 1 where id = ?`, ...Object.values(row), id);
    else store.insert("quotes", { id, ...row, source_kind: source === null ? null : (source.kind as string), source_id: source === null ? null : (source.id as string), source: source === null ? null : JSON.stringify(source), revision: 1, created_at: now });
    return saved(ctx, "save", id, before ? whole(ctx, before) : null);
  } },
  "quotes.duplicate": { write: true, route: WRITE, run(ctx, args) {
    const q = there(seen(ctx, args, ["targetEstimateId"])), id = uuid(args.targetEstimateId); if (quoteOf(ctx, id)) refuse("40001", "Duplicate target exists");
    ctx.store.insert("quotes", { ...q, id, revision: 1, archived: 0, recipient: null, recipient_client: null, recipient_request: null, created_at: ctx.now, updated_at: ctx.now });
    return saved(ctx, "duplicate", id, whole(ctx, q));
  } },
  "quotes.archive": { write: true, route: WRITE, run: (ctx, args) => setArchived(ctx, args, 1) },
  "quotes.restore": { write: true, route: WRITE, run: (ctx, args) => setArchived(ctx, args, 0) },

  "issuer.read": { write: false, route: ["GET", "/api/pro/invoice-issuer"], run(ctx, args) { only(args, [], "Invalid issuer"); return issuerNow(ctx); } },
  "issuer.save": { write: true, route: ["POST", "/api/pro/invoice-issuer"], run(ctx, args) {
    only(args, ["issuer", "revision"], "Invalid issuer"); const i = issuerIn(args.issuer), { revision } = issuerNow(ctx);
    if (i.issuerActivity && !/^[0-9.]{1,12}$/.test(i.issuerActivity)) refuse("22023", "Invalid issuer");
    if (args.revision !== revision) refuse("40001", "Issuer settings changed");
    const row = { revision: revision + 1, name: i.issuerName, id_type: i.issuerIdType, identification: i.issuerId, email: i.issuerEmail, phone: i.issuerPhone, address: i.issuerAddress, activity: i.issuerActivity, updated_at: ctx.now };
    if (revision) ctx.store.run(`update issuer set ${Object.keys(row).map((k) => `${k} = ?`).join(", ")}`, ...Object.values(row)); else ctx.store.insert("issuer", { one: 1, ...row });
    return issuerNow(ctx);
  } },
});
