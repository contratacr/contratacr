import { byText, change, codesOf, INTERNAL, MOST_CODES, open, placeOf, revisionIn, revisionOfBudget, sourcesOf, sum, type Code, type Place, type Source } from "./budget";
import { commands, type Args, type Context } from "./command";
import { refuse } from "./errors";
import { only, uuid } from "./input";
import { agreementOf } from "./quote-jobs";
import { canonical, iso } from "./store";

// Beside the budget: markup and VAT of each item, what the job is heading to, what its client is shown (pro_cost_code_*, 311) and the codes that come from what was agreed
// (pro_work_budget_sync_*, 380). The library of codes is of the account and stays in the database: what is taken from it arrives with the request. Purchase orders are not
// here yet, so nothing is committed; nor are changes of work, so only an accepted quote is offered.

/** Half away from zero, without decimals in between; nothing here is negative. */
const part = (a: number, b: number, of: number) => Number((BigInt(a) * BigInt(b) + BigInt(of / 2)) / BigInt(of));
/** The same, when what divides may be odd. */
const rounded = (a: number, b: number, of: number) => Number((BigInt(a) * BigInt(b) * BigInt(2) + BigInt(of)) / (BigInt(of) * BigInt(2)));
/** The VAT of each code of Hacienda, in thousandths of one percent. */
const VAT: Record<string, number> = { "02": 1000, "03": 2000, "04": 4000, "08": 13000, "09": 500 };
const VAT_CODES = ["01", "02", "03", "04", "08", "09", "10", "11"], VAT_OF: Record<number, string> = { 1300: "08", 400: "04", 200: "03", 100: "02", 50: "09", 0: "01" };
export function lineFigures(planned: number, markupBp: number | null, vat: string | null) {
  const markup = part(planned, markupBp ?? 0, 10_000), sale = planned + markup;
  return { markup, sale, tax: part(sale, VAT[vat ?? ""] ?? 0, 100_000) };
}
type Setting = { code_id: string; library_id: string | null; markup_bp: number | null; vat_code: string | null };
const settingsOf = (ctx: Context, job: string) => new Map(ctx.store.all<Setting>("select code_id, library_id, markup_bp, vat_code from budget_settings where job_id = ?", job).map((s) => [s.code_id, s]));
/** What is committed to each code by purchase orders, and to none. */
const committedOf = (): { codes: Map<string, number>; loose: number } => ({ codes: new Map(), loose: 0 });

type Figures = { planned: number; markup: number; sale: number; tax: number; committed: number; actual: number; unknown: number; projected: number; eac: number };
const KEYS = ["planned", "markup", "sale", "tax", "committed", "actual", "unknown", "projected", "eac"] as const;
const added = (all: Figures[]) => Object.fromEntries(KEYS.map((k) => [k, sum(all, (f) => f[k])])) as Figures;
const figuresOut = (f: Figures) => ({
  costCents: f.planned, markupCents: f.markup, saleCents: f.sale, taxCents: f.tax, totalCents: f.sale + f.tax, committedCents: f.committed, actualCents: f.actual, unknownCount: f.unknown, projectedCents: f.projected,
  remainingCents: f.eac - f.projected, eacCents: f.eac, varianceCents: f.unknown > 0 ? null : f.planned - f.eac, consumedBp: f.planned > 0 ? Number((BigInt(f.actual) * BigInt(10_000)) / BigInt(f.planned)) : null,
  status: f.unknown > 0 ? "incomplete" : f.planned === 0 && f.eac === 0 ? "idle" : f.eac > f.planned ? "over" : BigInt(f.projected) * BigInt(10) >= BigInt(f.planned) * BigInt(9) ? "watch" : "ok",
});
function itemFigures(c: Code, s: Setting | undefined, sources: Source[], committed: number): Figures {
  const planned = c.planned_cents!, own = sources.filter((x) => x.codeId === c.id), actual = sum(own, (x) => x.amountCents), projected = Math.max(committed, actual);
  return { planned, ...lineFigures(planned, s?.markup_bp ?? null, s?.vat_code ?? null), committed, actual, unknown: own.filter((x) => x.amountCents === null).length, projected, eac: Math.max(planned, projected) };
}

/** Only active groups and sale totals: never cost, markup, committed or actual. */
function snapshot(ctx: Context, p: Place) {
  const codes = codesOf(ctx, p.job.id), settings = settingsOf(ctx, p.job.id), active = new Set(codes.filter((c) => c.kind === "group" && !c.archived).map((c) => c.id));
  const items = codes.filter((c) => c.kind === "item" && !c.archived && (c.parent_id === null || active.has(c.parent_id))).map((c) => ({ parent: c.parent_id, ...lineFigures(c.planned_cents!, settings.get(c.id)?.markup_bp ?? null, settings.get(c.id)?.vat_code ?? null) }));
  const groups = codes.filter((c) => c.kind === "group" && items.some((i) => i.parent === c.id)).map((g) => ({ code: g.code, title: g.title, saleCents: sum(items.filter((i) => i.parent === g.id), (i) => i.sale) })), loose = items.filter((i) => i.parent === null);
  return { title: p.job.service, currency: "CRC", groups, otherSaleCents: loose.length ? sum(loose, (i) => i.sale) : null, lineCount: items.length, saleCents: sum(items, (i) => i.sale), taxCents: sum(items, (i) => i.tax), totalCents: sum(items, (i) => i.sale + i.tax) };
}
type Share = { id: string; snapshot: string; shared_at: number; revoked_at: number | null; revoked_reason: string | null };
const shareOf = (ctx: Context, job: string) => ctx.store.one<Share>("select * from budget_shares where job_id = ? and revoked_at is null", job);
const extraRevision = (ctx: Context, job: string) => ctx.store.one<{ revision: number }>("select revision from budget_extra where job_id = ?", job)?.revision ?? 0;

function forecast(ctx: Context, workId: unknown) {
  const p = placeOf(ctx, workId), job = p.job.id, codes = codesOf(ctx, job), settings = settingsOf(ctx, job), sources = sourcesOf(ctx, job), committed = committedOf();
  const items = codes.filter((c) => c.kind === "item").map((c) => ({ c, f: itemFigures(c, settings.get(c.id), sources, committed.codes.get(c.id) ?? 0), children: null as number | null }));
  const groups = codes.filter((c) => c.kind === "group").map((c) => { const own = items.filter((i) => i.c.parent_id === c.id); return { c, f: added(own.map((i) => i.f)), children: own.length }; });
  const head = (c: Code) => codes.find((g) => g.id === c.parent_id)?.code ?? c.code;
  const rows = [...items, ...groups].sort((a, b) => byText(head(a.c), head(b.c)) || Number(a.c.parent_id !== null) - Number(b.c.parent_id !== null) || byText(a.c.code, b.c.code)).map(({ c, f, children }) => {
    const s = settings.get(c.id);
    return { codeId: c.id, kind: c.kind, code: c.code, title: c.title, parentId: c.parent_id, archived: c.archived === 1, libraryId: s?.library_id ?? null, libraryCode: null as string | null, markupBp: c.kind === "item" ? (s?.markup_bp ?? null) : null, vatCode: c.kind === "item" ? (s?.vat_code ?? null) : null, childCount: children, ...figuresOut(f) };
  });
  const uncoded = sources.filter((s) => s.codeId === null), loose = { committed: committed.loose, actual: sum(uncoded, (s) => s.amountCents), unknown: uncoded.filter((s) => s.amountCents === null).length }, most = Math.max(loose.committed, loose.actual), all = added(items.map((i) => i.f));
  const whole = { ...all, committed: all.committed + loose.committed, actual: all.actual + loose.actual, unknown: all.unknown + loose.unknown, projected: all.projected + most, eac: all.eac + most };
  const priced = items.filter((i) => { const s = settings.get(i.c.id); return !!s && (s.markup_bp !== null || s.vat_code !== null); }).length;
  const now = snapshot(ctx, p), share = shareOf(ctx, job);
  return {
    work: { id: job, clientId: p.context.clientId, title: p.context.title }, currency: "CRC", canWrite: !p.context.cancelled && !p.context.clientArchived, budgetRevision: revisionOfBudget(ctx, job), revision: extraRevision(ctx, job), rows,
    totals: { ...figuresOut(whole), itemCount: items.length, pricedCount: priced, overCount: items.filter((i) => i.f.unknown === 0 && i.f.eac > i.f.planned).length, watchCount: items.filter((i) => i.f.unknown === 0 && i.f.eac <= i.f.planned && i.f.planned > 0 && i.f.projected * 10 >= i.f.planned * 9).length, uncoded: { committedCents: loose.committed, actualCents: loose.actual, unknownCount: loose.unknown, projectedCents: most } },
    clientPreview: now,
    share: share ? { id: share.id, sharedAt: iso(share.shared_at), snapshot: JSON.parse(share.snapshot) as unknown, stale: canonical(JSON.parse(share.snapshot)) !== canonical(now) } : null,
    shareHistory: ctx.store.all<Share>("select * from budget_shares where job_id = ? order by shared_at desc, id limit 10", job).map((s) => ({ id: s.id, sharedAt: iso(s.shared_at), revokedAt: s.revoked_at === null ? null : iso(s.revoked_at), reason: s.revoked_reason, totalCents: (JSON.parse(s.snapshot) as { totalCents: number }).totalCents })),
    customerName: ctx.store.one<{ client_name: string }>("select client_name from requests where job_id = ? and status in ('confirmed', 'completed') order by updated_at desc, id desc", job)?.client_name ?? null,
  };
}

// ---- Markup and VAT, the library, and what the client is shown
type Entry = { id: string; kind: "group" | "item"; code: string; title: string; parentId: string | null; vatCode: string | null; markupBp: number | null; archived: boolean };
const ids = (v: unknown): string[] => {
  if (!Array.isArray(v) || v.some((x) => typeof x !== "string")) return refuse("22023", "Invalid identities");
  const all = v.map((x) => uuid(x)); return all.length >= 1 && all.length <= MOST_CODES && new Set(all).size === all.length ? all : refuse("22023", "Invalid identities");
};
const setting = (ctx: Context, job: string, code: string, markup: number | null, vat: string | null, library: string | null = null) =>
  ctx.store.run("insert into budget_settings(job_id, code_id, library_id, markup_bp, vat_code) values(?, ?, ?, ?, ?)", job, code, library, markup, vat);
function applyLibrary(ctx: Context, p: Place, args: Args) {
  const job = p.job.id, chosen = ids(args.libraryIds), library = (Array.isArray(args.library) ? args.library : []) as Entry[];
  let revision = revisionIn(args.budgetRevision), created = 0, linked = 0, skipped = 0; if (revisionOfBudget(ctx, job) !== revision) refuse("40001", "Budget changed");
  const at = new Map(library.map((l) => [l.id, l])), taken = new Set(chosen), there = (code: string) => codesOf(ctx, job).find((c) => c.code === code);
  if (chosen.some((id) => !at.has(id) || at.get(id)!.archived)) refuse("40001", "Library changed");
  // A chosen item that will be created brings its active group (a linked item keeps its current group).
  for (const id of chosen) { const l = at.get(id)!, group = l.parentId === null ? undefined : at.get(l.parentId); if (group && !group.archived && !there(l.code)) taken.add(group.id); }
  const mapped = new Map<string, string>();
  for (const l of [...taken].map((id) => at.get(id)!).sort((a, b) => Number(a.kind === "item") - Number(b.kind === "item") || byText(a.code, b.code))) {
    const old = there(l.code);
    if (old) {
      if (old.kind !== l.kind || old.archived) { skipped++; continue; }
      // The code of this job with the same code: it keeps what is planned and its price.
      ctx.store.run("insert into budget_settings(job_id, code_id, library_id, markup_bp, vat_code) values(?, ?, ?, ?, ?) on conflict(job_id, code_id) do update set library_id = coalesce(library_id, excluded.library_id)", job, old.id, l.id, l.markupBp, l.vatCode);
      mapped.set(l.id, old.id); linked++; continue;
    }
    const id = crypto.randomUUID(), base = { clientId: p.context.clientId, workId: job, revision, id, code: l.code, title: l.title };
    change(ctx, p, l.kind === "group" ? "save_group" : "save_item", crypto.randomUUID(), l.kind === "group" ? base : { ...base, parentId: (l.parentId && mapped.get(l.parentId)) || null, plannedCents: 0 });
    revision++; setting(ctx, job, id, l.markupBp, l.vatCode, l.id); mapped.set(l.id, id); created++;
  }
  return { created, linked, skipped };
}
const EXTRA_FIELDS: Record<string, string[]> = { price: ["codeIds", "markupBp", "vatCode"], apply_library: ["budgetRevision", "libraryIds"], share: [], revoke: ["shareId"] };
function extra(ctx: Context, action: string, args: Args) {
  const fields = ["workId", "revision", ...EXTRA_FIELDS[action]];
  only(args, action === "apply_library" ? [...fields, "library"] : fields, "Invalid budget extras fields"); if (!fields.every((k) => k in args)) refuse("22023", "Invalid budget extras fields");
  const revision = revisionIn(args.revision), p = open(placeOf(ctx, args.workId)), job = p.job.id, current = extraRevision(ctx, job);
  if (current !== revision) refuse("40001", "Budget extras changed");
  let done = { created: 0, linked: 0, skipped: 0 }, shareId: string | null = null;
  if (action === "price") {
    const chosen = ids(args.codeIds), { markupBp, vatCode } = args as { markupBp: number; vatCode: string | null };
    if (!Number.isInteger(markupBp) || markupBp < 0 || markupBp > 100_000 || (vatCode !== null && !VAT_CODES.includes(vatCode))) refuse("22023", "Invalid markup or VAT");
    const items = new Set(codesOf(ctx, job).filter((c) => c.kind === "item" && !c.archived).map((c) => c.id)); if (chosen.some((id) => !items.has(id))) refuse("40001", "Choose active budget items");
    for (const id of chosen) ctx.store.run("insert into budget_settings(job_id, code_id, markup_bp, vat_code) values(?, ?, ?, ?) on conflict(job_id, code_id) do update set markup_bp = excluded.markup_bp, vat_code = excluded.vat_code", job, id, markupBp, vatCode);
    done.linked = chosen.length;
  } else if (action === "apply_library") done = applyLibrary(ctx, p, args);
  else if (action === "share") {
    const seen = snapshot(ctx, p); if (!seen.lineCount) refuse("40001", "Nothing to share");
    ctx.store.run("update budget_shares set revoked_at = ?, revoked_reason = 'replaced' where job_id = ? and revoked_at is null", ctx.now, job);
    shareId = crypto.randomUUID(); ctx.store.insert("budget_shares", { job_id: job, id: shareId, snapshot: JSON.stringify(seen), shared_at: ctx.now });
  } else {
    const id = uuid(args.shareId), share = shareOf(ctx, job); if (!share || share.id !== id) refuse("40001", "Share changed");
    ctx.store.run("update budget_shares set revoked_at = ?, revoked_reason = 'revoked' where id = ?", ctx.now, id); shareId = id;
  }
  if (!revisionOfBudget(ctx, job)) refuse("40001", "Create budget codes first");
  ctx.store.run("insert into budget_extra(job_id, revision) values(?, 1) on conflict(job_id) do update set revision = revision + 1", job);
  const result = { action, workId: job, revision: revision + 1, budgetRevision: revisionOfBudget(ctx, job), ...done, shareId };
  const { library: _, ...asked } = args;
  ctx.store.insert("budget_extra_actions", { id: ctx.id, job_id: job, input: JSON.stringify({ action, actionId: ctx.id, ...asked }), result: JSON.stringify(result), at: ctx.now });
  return result;
}

// ---- From what was agreed
type AgreedLine = { description?: string; qtyMilli: number; unitPriceCents: number; discountBps: number; taxBps: number; unitCostCents?: number; group?: string };
type Planned = { key: string; code: string; title: string; group: string | null; planned: number; markup: number; vat: string | null };
const clean = (v: string, most: number) => [...v.replace(/[\u0000-\u001f\u007f]/g, " ")].slice(0, most).join("").trim();
/** The lines of the version that was accepted, with their cost if the business wrote it: what the client saw does not carry it. */
function agreedLines(ctx: Context, version: string): AgreedLine[] {
  const v = ctx.store.one<{ quote_id: string; quote_revision: number; content: string }>("select quote_id, quote_revision, content from quote_versions where id = ?", version)!;
  const q = ctx.store.one<{ revision: number; lines: string }>("select revision, lines from quotes where id = ?", v.quote_id)!; if (q.revision === v.quote_revision) return JSON.parse(q.lines) as AgreedLine[];
  for (const e of ctx.store.all<{ after: string }>("select after from events where entity = 'quote' and entity_id = ? order by n desc", v.quote_id)) {
    const then = JSON.parse(e.after) as { revision?: number; lines?: AgreedLine[] }; if (then.revision === v.quote_revision && then.lines) return then.lines;
  }
  return (JSON.parse(v.content) as { lines: AgreedLine[] }).lines;
}
/** The codes that the accepted quote would make. Nothing is written. */
export function planFrom(lines: AgreedLine[]) {
  const groups: { key: string; code: string; title: string }[] = [], items: Planned[] = []; let last: string | null = null;
  lines.forEach((l, n) => {
    const name = l.group?.trim() || null, code = `COT-${String(n + 1).padStart(3, "0")}`;
    if (name !== null && name !== last) groups.push({ key: `g${groups.length + 1}`, code: `COT-G${String(groups.length + 1).padStart(2, "0")}`, title: clean(name, 160) });
    last = name;
    const base = part(l.qtyMilli, l.unitPriceCents, 1000), net = base - part(base, l.discountBps, 10_000), cost = typeof l.unitCostCents === "number" ? part(l.qtyMilli, l.unitCostCents, 1000) : null;
    items.push({ key: `i${n + 1}`, code, title: clean(l.description ?? "", 160) || code, group: name === null ? null : `g${groups.length}`, planned: cost ?? net, markup: cost !== null && cost > 0 && net > cost ? Math.min(100_000, rounded(net - cost, 10_000, cost)) : 0, vat: VAT_OF[l.taxBps] ?? null });
  });
  return { groups, items };
}
type Sync = { source_id: string; applied_at: number; created_codes: number };
const syncOf = (ctx: Context, job: string, id: string) => ctx.store.one<Sync>("select source_id, applied_at, created_codes from budget_syncs where job_id = ? and source_kind = 'estimate' and source_id = ?", job, id);
function syncRead(ctx: Context, workId: unknown) {
  const p = placeOf(ctx, workId), job = p.job.id, a = agreementOf(ctx, job), sources = [];
  if (a) {
    const crc = a.currency === "CRC", plan = crc ? planFrom(agreedLines(ctx, a.version_id)) : { groups: [], items: [] }, done = syncOf(ctx, job, a.version_id);
    sources.push({ kind: "estimate", id: a.version_id, title: a.title, at: iso(a.accepted_at), reason: crc ? null : "currency", groupCount: plan.groups.length, itemCount: plan.items.length, plannedCents: sum(plan.items, (i) => i.planned), saleCents: crc ? a.total_cents : 0, unallocatedCents: 0, applied: !!done, appliedAt: done ? iso(done.applied_at) : null, createdCodes: done?.created_codes ?? null });
  }
  return { work: { id: job, clientId: p.context.clientId, title: p.context.title }, currency: "CRC", canWrite: !p.context.cancelled && !p.context.clientArchived, budgetRevision: revisionOfBudget(ctx, job), sources };
}
function syncApply(ctx: Context, args: Args) {
  const fields = ["workId", "revision", "sourceKind", "sourceId"];
  only(args, fields, "Invalid budget sync"); if (!fields.every((k) => k in args) || (args.sourceKind !== "estimate" && args.sourceKind !== "change") || typeof args.sourceId !== "string" || !args.sourceId || args.sourceId.length > 80) refuse("22023", "Invalid budget sync");
  const revision = revisionIn(args.revision), p = open(placeOf(ctx, args.workId)), job = p.job.id, id = args.sourceId as string;
  let current = revisionOfBudget(ctx, job); if (current !== revision) refuse("40001", "Budget changed");
  const a = agreementOf(ctx, job); if (args.sourceKind !== "estimate" || !a || a.version_id !== id) return refuse("40001", "Source unavailable");
  if (a.currency !== "CRC") refuse("22023", "Only colon budgets can be synchronised");
  const plan = planFrom(agreedLines(ctx, id));
  if (!current) { ctx.store.insert("budget_state", { job_id: job, client_id: p.context.clientId, revision: 1 }); current = 1; }
  if (syncOf(ctx, job, id)) refuse("40001", "Source already applied");
  const used = new Set(codesOf(ctx, job).map((c) => c.code));
  if (used.size + plan.groups.length + plan.items.length > MOST_CODES) refuse("54000", "Budget code capacity reached");
  if ([...plan.groups, ...plan.items].some((c) => used.has(c.code))) refuse("40001", "Budget code already in use");
  const made = new Map<string, string>(), codes: { code: string; codeId: string; plannedCents: number }[] = [];
  const save = (action: string, code: string, title: string, more: Args = {}) => {
    const codeId = crypto.randomUUID(); change(ctx, p, action, crypto.randomUUID(), { clientId: p.context.clientId, workId: job, revision: current++, id: codeId, code, title, ...more }); return codeId;
  };
  for (const g of plan.groups) { const codeId = save("save_group", g.code, g.title); made.set(g.key, codeId); codes.push({ code: g.code, codeId, plannedCents: 0 }); }
  for (const i of plan.items) {
    const codeId = save("save_item", i.code, i.title, { parentId: i.group === null ? null : made.get(i.group)!, plannedCents: i.planned });
    setting(ctx, job, codeId, i.markup, i.vat); codes.push({ code: i.code, codeId, plannedCents: i.planned });
  }
  const total = sum(plan.items, (i) => i.planned);
  ctx.store.insert("budget_syncs", { job_id: job, source_kind: "estimate", source_id: id, action_id: ctx.id, applied_at: ctx.now, created_codes: codes.length, planned_cents: total, unallocated_cents: 0, codes: JSON.stringify(codes) });
  const result = { action: "apply", workId: job, sourceKind: "estimate", sourceId: id, revision: current, created: codes.length, plannedCents: total, unallocatedCents: 0 };
  ctx.store.insert("budget_sync_actions", { id: ctx.id, job_id: job, input: JSON.stringify({ action: "apply", actionId: ctx.id, ...args }), result: JSON.stringify(result), at: ctx.now });
  return result;
}

const FORECAST = "/api/pro/work-budget-forecast", SYNC = "/api/pro/work-budget-sync";
const extras = Object.fromEntries(Object.keys(EXTRA_FIELDS).map((action) => [`budget.${action}`, { write: true, route: ["POST", FORECAST] as const, roles: INTERNAL, run: (ctx: Context, args: Args) => extra(ctx, action, args) }]));
export const budgetExtras = commands({
  "budget.forecast": { write: false, route: ["GET", FORECAST], roles: INTERNAL, run(ctx, args) { only(args, ["workId"], "Invalid forecast query"); return forecast(ctx, args.workId); } },
  /** What a change of these already answered, before the library is read again for it. */
  "budget.extra_done": { write: false, route: ["POST", FORECAST], roles: INTERNAL, run(ctx, args) {
    only(args, ["actionId"], "Invalid forecast query"); const a = ctx.store.one<{ input: string; result: string }>("select input, result from budget_extra_actions where id = ?", uuid(args.actionId));
    return { done: a ? { input: JSON.parse(a.input) as unknown, result: JSON.parse(a.result) as unknown } : null };
  } },
  ...extras,
  "budget.sync_read": { write: false, route: ["GET", SYNC], roles: INTERNAL, run(ctx, args) { only(args, ["workId"], "Invalid sync query"); return syncRead(ctx, args.workId); } },
  "budget.sync_apply": { write: true, route: ["POST", SYNC], roles: INTERNAL, run(ctx, args) { return syncApply(ctx, args); } },
  // For whoever asked for the job: only what the business decided to show.
  "bookings.budget": { write: false, route: "client", run(ctx, args) {
    only(args, ["requestId"], "Invalid budget summary query");
    // Of somebody else, or without a job, it is not there.
    const asked = ctx.store.one<{ job_id: string; status: string }>("select job_id, status from requests where id = ? and client = ? and job_id is not null", uuid(args.requestId), ctx.session.person.id);
    if (!asked) return null;
    const share = asked.status === "confirmed" || asked.status === "completed" ? shareOf(ctx, asked.job_id) : undefined;
    if (!share) return { visible: false };
    const s = JSON.parse(share.snapshot) as ReturnType<typeof snapshot>;
    return { visible: true, sharedAt: iso(share.shared_at), title: s.title, currency: "CRC", groups: s.groups, otherSaleCents: s.otherSaleCents, saleCents: s.saleCents, taxCents: s.taxCents, totalCents: s.totalCents };
  } },
});
