import { commands, type Args, type Context } from "./command";
import { refuse } from "./errors";
import { btrim, isObject, isPlain, only, size, uuid } from "./input";
import { jobOf, type Job } from "./jobs";
import { within } from "./opportunity";
import { iso, token } from "./store";

// The budget of a job by codes (pro_work_budget_*, 299): groups and items with what is planned, and each real cost assigned to one. It is internal: only the owner, who
// administers and who manages. Money is whole cents. The costs are the hours and the expenses of the job (costs.ts); materials are not in the object.

export const MOST_PLANNED = 9_000_000_000_000, CODE = /^[A-Z0-9][A-Z0-9._-]{0,29}$/, MOST_CODES = 500, INTERNAL = ["admin", "manager"] as const;
const PAGE = 20, HASH = /^[a-f0-9]{32}$/, KINDS = ["material", "time", "expense"];

export type Code = { job_id: string; id: string; kind: "group" | "item"; code: string; title: string; parent_id: string | null; planned_cents: number | null; archived: number };
export type Source = { kind: "time" | "expense"; id: string; fingerprint: string; title: string; date: string; amountCents: number | null; minutes: number | null; unknownMinutes: number; codeId: string | null };
export const codeOut = (c: Code) => ({ id: c.id, kind: c.kind, code: c.code, title: c.title, parentId: c.parent_id, plannedCents: c.planned_cents, archived: c.archived === 1 });
export const codesOf = (ctx: Context, job: string) => ctx.store.all<Code>("select * from budget_codes where job_id = ? order by code, id", job);
const codeAt = (ctx: Context, job: string, id: string) => ctx.store.one<Code>("select * from budget_codes where job_id = ? and id = ?", job, id);
export const revisionOfBudget = (ctx: Context, job: string) => ctx.store.one<{ revision: number }>("select revision from budget_state where job_id = ?", job)?.revision ?? 0;
export const byText = (a: string, b: string) => (a < b ? -1 : a > b ? 1 : 0);
export const sum = <T>(all: T[], of: (one: T) => number | null) => all.reduce((n, one) => n + (of(one) ?? 0), 0);

/** The job of a budget, as whoever owns it sees it (pro_work_budget_context). */
export type Place = { job: Job; context: { id: string; clientId: string; title: string; cancelled: boolean; clientArchived: boolean } };
export function placeOf(ctx: Context, id: unknown): Place {
  const job = isPlain(id, 160) && id ? jobOf(ctx, id) : undefined, client = job && ctx.store.one<{ archived: number }>("select archived from clients where id = ?", job.client_id);
  if (!job || !client) return refuse("42501", "Owned work unavailable");
  const kept = ctx.store.one<{ client_id: string }>("select client_id from budget_state where job_id = ?", job.id);
  if (kept && kept.client_id !== job.client_id) refuse("42501", "Budget customer changed");
  return { job, context: { id: job.id, clientId: job.client_id, title: job.service, cancelled: job.cancelled === 1, clientArchived: client.archived === 1 } };
}
export const open = (p: Place) => (p.context.cancelled || p.context.clientArchived ? refuse("40001", "Restore work or customer before changing budget") : p);

const assignments = (ctx: Context, job: string) => ctx.store.all<{ kind: string; source_id: string; code_id: string | null }>("select kind, source_id, code_id from budget_assignments where job_id = ? order by kind, source_id", job);
/** What the job cost, each with the code that it was given to. An hour whose cost is not known counts as unknown, not as zero. */
export function sourcesOf(ctx: Context, job: string): Source[] {
  const given = new Map(assignments(ctx, job).map((a) => [`${a.kind}:${a.source_id}`, a.code_id]));
  const hours = ctx.store.all<{ id: string; note: string; day: string; amount_cents: number | null; minutes: number; hourly_cents: number | null }>("select id, note, day, amount_cents, minutes, hourly_cents from job_costs c where job_id = ? and kind = 'time' and not exists(select 1 from job_costs r where r.reversal_id = c.id)", job)
    .map((e) => ({ kind: "time" as const, id: e.id, title: e.note, date: e.day, amountCents: e.amount_cents, minutes: e.minutes, unknownMinutes: e.hourly_cents === null ? e.minutes : 0, fact: [e.minutes, e.hourly_cents, e.amount_cents, e.day, e.note] }));
  const bought = ctx.store.all<{ id: string; line_id: string; concept: string; day: string; amount_cents: number; supplier_name: string }>("select id, line_id, concept, day, amount_cents, supplier_name from expenses where job_id = ? and line_id is not null", job)
    .map((e) => ({ kind: "expense" as const, id: e.line_id, title: e.concept, date: e.day, amountCents: e.amount_cents, minutes: null, unknownMinutes: 0, fact: [e.id, e.amount_cents, e.day, e.concept, e.supplier_name] }));
  return [...hours, ...bought].map(({ fact, ...s }) => ({ ...s, fingerprint: token([s.id, s.kind, ...fact]), codeId: given.get(`${s.kind}:${s.id}`) ?? null }));
}
const totals = (planned: number | null, all: Source[]) => {
  const actual = sum(all, (s) => s.amountCents), unknown = all.filter((s) => s.amountCents === null).length;
  return { plannedCents: planned, actualCents: actual, unknownMinutes: sum(all, (s) => s.unknownMinutes), unknownCount: unknown, sourceCount: all.length, varianceCents: planned === null || unknown > 0 ? null : planned - actual };
};
const plannedOf = (all: Code[]) => { const items = all.filter((c) => c.kind === "item"); return items.length ? sum(items, (c) => c.planned_cents) : null; };
const unused = (used: Set<string>, prefix: string) => { let n = 1; while (used.has(prefix + String(n).padStart(3, "0"))) n++; return prefix + String(n).padStart(3, "0"); };
function frame(ctx: Context, p: Place) {
  const job = p.job.id, codes = codesOf(ctx, job), sources = sourcesOf(ctx, job), revision = revisionOfBudget(ctx, job), used = new Set(codes.map((c) => c.code));
  const metadata = token([revision, job, p.context.clientId, [...codes].sort((a, b) => byText(a.id, b.id)).map(codeOut), assignments(ctx, job).map((a) => [a.kind, a.source_id, a.code_id])]);
  const sourced = token([ctx.owner, job, [...sources].sort((a, b) => byText(a.kind, b.kind) || byText(a.id, b.id)).map((s) => [s.kind, s.id, s.fingerprint])]);
  return {
    work: p.context, currency: "CRC", revision, metadataFingerprint: metadata, suggestedItemCode: unused(used, ""), suggestedGroupCode: unused(used, "G"), canWrite: !p.context.cancelled && !p.context.clientArchived, codeCount: codes.length,
    summary: totals(plannedOf(codes), sources), unassigned: totals(null, sources.filter((s) => s.codeId === null)), sourceFingerprint: sourced, fingerprint: token(metadata + sourced),
  };
}

// ---- Reading
type Query = { workId: string; status: string; q: string; code: string | null; kind: string | null; after: string | null; revision: number | null; fingerprint: string | null };
function queryOf(args: Args): Query {
  within(args, ["workId", "status", "q", "code", "kind", "after", "revision", "fingerprint"]);
  const { workId, status = "all", q = "", code = null, kind = null, after = null, revision = null, fingerprint = null } = args as Partial<Query>;
  if (!["all", "active", "archived"].includes(status) || !isPlain(q, 160) || (after !== null && typeof after !== "string")) refuse("22023", "Invalid budget query");
  return { workId: workId as string, status, q: q.toLowerCase(), code, kind, after, revision, fingerprint };
}
/** A page is only asked over what was seen. */
function samePage(q: Query, f: ReturnType<typeof frame>) {
  if (q.after === null ? q.revision !== null || q.fingerprint !== null : q.revision === null || q.fingerprint === null) refuse("22023", "Incomplete page snapshot");
  if (q.after !== null && (q.revision !== f.revision || q.fingerprint !== f.fingerprint)) refuse("40001", "Budget or actual costs changed");
}
function codeRow(all: Code[], sources: Source[], c: Code) {
  const members = all.filter((m) => m.kind === "item" && (m.id === c.id || m.parent_id === c.id)), of = new Set(members.map((m) => m.id)), parent = all.find((g) => g.id === c.parent_id);
  return { code: codeOut(c), parent: parent ? codeOut(parent) : null, totals: totals(members.length ? sum(members, (m) => m.planned_cents) : null, sources.filter((s) => s.codeId !== null && of.has(s.codeId))) };
}
function codePage(ctx: Context, q: Query, one: boolean) {
  const p = placeOf(ctx, q.workId), f = frame(ctx, p); samePage(q, f);
  if (q.kind !== null && q.kind !== "group" && q.kind !== "item") refuse("22023", "Invalid budget query");
  const all = codesOf(ctx, p.job.id), sources = sourcesOf(ctx, p.job.id), head = { workId: p.job.id, revision: f.revision, fingerprint: f.fingerprint };
  const found = all.filter((c) => (q.status === "all" || (c.archived === 1) === (q.status === "archived")) && (q.kind === null || c.kind === q.kind) && (!one || c.id === q.code) && `${c.code} ${c.title}`.toLowerCase().includes(q.q));
  const from = q.after === null ? 0 : found.findIndex((c) => c.id === q.after) + 1; if (q.after !== null && from === 0) refuse("40001", "Code cursor unavailable");
  if (one) return found.length === 1 ? { ...head, ...codeRow(all, sources, found[0]) } : refuse("P0002", "Budget code unavailable");
  const rows = found.slice(from, from + PAGE);
  return { ...head, items: rows.map((c) => codeRow(all, sources, c)), nextCursor: found.length > from + PAGE ? rows[PAGE - 1].id : null };
}
const costRow = (all: Code[], s: Source) => { const c = all.find((x) => x.id === s.codeId); return { kind: s.kind, id: s.id, fingerprint: s.fingerprint, title: s.title, date: s.date, amountCents: s.amountCents, minutes: s.minutes, unknownMinutes: s.unknownMinutes, codeId: s.codeId, code: c ? codeOut(c) : null }; };
function costPage(ctx: Context, q: Query) {
  const p = placeOf(ctx, q.workId), f = frame(ctx, p); samePage(q, f);
  if (q.kind !== null && !KINDS.includes(q.kind)) refuse("22023", "Invalid budget query");
  const all = codesOf(ctx, p.job.id);
  if (q.code !== null && q.code !== "unassigned" && !all.some((c) => c.id === q.code)) refuse("40001", "Budget code unavailable");
  const within = q.code === null || q.code === "unassigned" ? null : new Set(all.filter((c) => c.id === q.code || c.parent_id === q.code).map((c) => c.id));
  const found = sourcesOf(ctx, p.job.id).filter((s) => (q.kind === null || s.kind === q.kind) && (q.code !== "unassigned" || s.codeId === null) && (!within || (s.codeId !== null && within.has(s.codeId))) && s.title.toLowerCase().includes(q.q)).sort((a, b) => byText(a.kind, b.kind) || byText(a.id, b.id));
  const from = q.after === null ? 0 : found.findIndex((s) => `${s.kind}:${s.id}` === q.after) + 1; if (q.after !== null && from === 0) refuse("40001", "Cost cursor unavailable");
  const rows = found.slice(from, from + PAGE);
  return { workId: p.job.id, revision: f.revision, fingerprint: f.fingerprint, items: rows.map((s) => costRow(all, s)), nextCursor: found.length > from + PAGE ? `${rows[PAGE - 1].kind}:${rows[PAGE - 1].id}` : null };
}
type Action = { job_id: string; id: string; revision: number; input: string; before: string | null; result: string; context: string | null; at: number };
const read = <T>(v: string | null) => (v === null ? null : (JSON.parse(v) as T));
function historyPage(ctx: Context, q: Query) {
  const job = placeOf(ctx, q.workId).job.id;
  const cursor = q.after === null ? null : (ctx.store.one<{ revision: number }>("select revision from budget_actions where job_id = ? and id = ?", job, q.after) ?? refuse("40001", "History cursor unavailable")).revision;
  const all = ctx.store.all<Action>("select * from budget_actions where job_id = ?1 and (?2 is null or revision < ?2) order by revision desc limit 21", job, cursor);
  return { workId: job, items: all.slice(0, PAGE).map((a) => ({ actionId: a.id, at: iso(a.at), input: read(a.input), before: read(a.before), result: read(a.result), context: read(a.context) })), nextCursor: all.length > PAGE ? all[PAGE - 1].id : null };
}

// ---- Changing
export const revisionIn = (v: unknown): number => (typeof v === "number" && Number.isInteger(v) && v >= 0 && v <= 2_147_483_646 ? v : refuse("22023", "Invalid budget mutation"));
const planned = (v: unknown): number => (typeof v === "number" && Number.isInteger(v) && v >= 0 && v <= MOST_PLANNED ? v : refuse("22023", "Invalid planned amount"));
const FIELDS: Record<string, string[]> = { save_group: ["id", "code", "title"], save_item: ["id", "code", "title", "parentId", "plannedCents"], archive: ["id"], restore: ["id"], assign: ["source", "codeId"] };

/** One change of the budget with its line of history. Also used by what brings codes from the library or from what was agreed. */
export function change(ctx: Context, p: Place, action: string, actionId: string, args: Args) {
  const job = p.job.id, current = revisionOfBudget(ctx, job), revision = revisionIn(args.revision);
  if (args.clientId !== p.context.clientId) refuse("40001", "Work customer changed");
  open(p); if (current !== revision) refuse("40001", "Budget changed");
  if (current === 0) ctx.store.insert("budget_state", { job_id: job, client_id: p.context.clientId, revision: 1 });
  else ctx.store.run("update budget_state set revision = revision + 1 where job_id = ?", job);
  let code: ReturnType<typeof codeOut> | null = null, assignment: { kind: string; id: string; codeId: string | null } | null = null, before: unknown = null, history: unknown = null;
  if (action === "assign") {
    const s = args.source as { kind?: string; id?: string; fingerprint?: string } | null;
    if (!isObject(s) || Object.keys(s).sort().join() !== "fingerprint,id,kind" || typeof s.fingerprint !== "string" || !HASH.test(s.fingerprint) || !KINDS.includes(s.kind!) || (args.codeId !== null && typeof args.codeId !== "string")) refuse("22023", "Invalid cost assignment");
    const id = uuid(s!.id), cid = args.codeId === null ? null : uuid(args.codeId), to = cid === null ? undefined : codeAt(ctx, job, cid);
    if (cid !== null && !(to && to.kind === "item" && !to.archived && (to.parent_id === null || (codeAt(ctx, job, to.parent_id)?.archived === 0)))) refuse("40001", "Choose an active budget item");
    const source = sourcesOf(ctx, job).find((x) => x.kind === s!.kind && x.id === id);
    if (!source || source.fingerprint !== s!.fingerprint) return refuse("40001", "Actual cost changed");
    const from = source.codeId === null ? undefined : codeAt(ctx, job, source.codeId);
    before = { kind: source.kind, id, codeId: source.codeId };
    history = { source: { kind: source.kind, id, title: source.title, date: source.date, amountCents: source.amountCents, minutes: source.minutes }, fromCode: from ? codeOut(from) : null, toCode: to ? codeOut(to) : null };
    ctx.store.run("insert into budget_assignments(job_id, kind, source_id, code_id) values(?, ?, ?, ?) on conflict(job_id, kind, source_id) do update set code_id = excluded.code_id", job, source.kind, id, cid);
    assignment = { kind: source.kind, id, codeId: cid };
  } else {
    const id = uuid(args.id), row = codeAt(ctx, job, id); if (row) before = codeOut(row);
    if (action === "save_group" || action === "save_item") {
      const kind = action === "save_group" ? "group" : "item", title = args.title;
      if (typeof args.code !== "string" || !CODE.test(args.code) || !isPlain(title, 16_000) || !btrim(title) || size(btrim(title)) > 160 || /[\u0000-\u001f\u007f]/.test(title)) return refuse("22023", "Invalid code content");
      if (row && (row.archived || row.kind !== kind)) refuse("40001", "Restore code or retain its kind");
      if (!row && codesOf(ctx, job).length >= MOST_CODES) refuse("54000", "Budget code capacity reached");
      let parent: string | null = null, amount: number | null = null;
      if (kind === "item") {
        if (args.parentId !== null && typeof args.parentId !== "string") refuse("22023", "Invalid planned amount");
        amount = planned(args.plannedCents); parent = args.parentId === null ? null : uuid(args.parentId);
        const group = parent === null ? null : codeAt(ctx, job, parent);
        if (parent !== null && !(group && group.kind === "group" && !group.archived)) refuse("40001", "Choose active parent group");
      }
      if (ctx.store.one("select 1 x from budget_codes where job_id = ? and code = ? and id <> ?", job, args.code, id)) refuse("23505", "Budget code already in use");
      ctx.store.run("insert into budget_codes(job_id, id, kind, code, title, parent_id, planned_cents) values(?, ?, ?, ?, ?, ?, ?) on conflict(job_id, id) do update set code = excluded.code, title = excluded.title, parent_id = excluded.parent_id, planned_cents = excluded.planned_cents", job, id, kind, args.code, btrim(title), parent, amount);
    } else {
      if (!row || (row.archived === 1) === (action === "archive")) return refuse("40001", "Code status changed");
      if (action === "archive" && row.kind === "group" && ctx.store.one("select 1 x from budget_codes where job_id = ? and parent_id = ? and archived = 0", job, id)) refuse("40001", "Archive active children first");
      if (action === "restore" && row.parent_id !== null && codeAt(ctx, job, row.parent_id)?.archived !== 0) refuse("40001", "Restore parent group first");
      ctx.store.run("update budget_codes set archived = ? where job_id = ? and id = ?", action === "archive" ? 1 : 0, job, id);
    }
    code = codeOut(codeAt(ctx, job, id)!);
  }
  const result = { action, workId: job, revision: revision + 1, metadataFingerprint: frame(ctx, p).metadataFingerprint, code, assignment };
  ctx.store.insert("budget_actions", { job_id: job, id: actionId, revision: revision + 1, input: JSON.stringify({ action, actionId, ...args }), before: before === null ? null : JSON.stringify(before), result: JSON.stringify(result), context: history === null ? null : JSON.stringify(history), at: ctx.now });
  return result;
}

const PATH = "/api/pro/work-budget", SEE = ["GET", PATH] as const, PUT = ["POST", PATH] as const;
const changes = Object.fromEntries(Object.entries(FIELDS).map(([action, fields]) => [`budget.${action}`, { write: true, route: PUT, roles: INTERNAL, run(ctx: Context, args: Args) {
  only(args, ["clientId", "workId", "revision", ...fields], "Invalid budget fields");
  if (!["clientId", "workId", "revision", ...fields].every((k) => k in args)) refuse("22023", "Invalid budget fields");
  return change(ctx, placeOf(ctx, args.workId), action, ctx.id, args);
} }]));
export const budgets = commands({
  "budget.overview": { write: false, route: SEE, roles: INTERNAL, run(ctx, args) { only(args, ["workId"], "Invalid budget query"); return frame(ctx, placeOf(ctx, args.workId)); } },
  "budget.codes": { write: false, route: SEE, roles: INTERNAL, run(ctx, args) { return codePage(ctx, queryOf(args), false); } },
  "budget.code": { write: false, route: SEE, roles: INTERNAL, run(ctx, args) { return codePage(ctx, queryOf(args), true); } },
  "budget.costs": { write: false, route: SEE, roles: INTERNAL, run(ctx, args) { return costPage(ctx, queryOf(args)); } },
  "budget.cost": { write: false, route: SEE, roles: INTERNAL, run(ctx, args) {
    const q = queryOf(args), p = placeOf(ctx, q.workId), f = frame(ctx, p); if (q.kind === null || q.code === null) refuse("22023", "Cost identity required");
    const id = uuid(q.code), s = sourcesOf(ctx, p.job.id).find((x) => x.kind === q.kind && x.id === id);
    return { workId: p.job.id, revision: f.revision, fingerprint: f.fingerprint, item: s ? costRow(codesOf(ctx, p.job.id), s) : null };
  } },
  "budget.history": { write: false, route: SEE, roles: INTERNAL, run(ctx, args) { return historyPage(ctx, queryOf(args)); } },
  "budget.action": { write: false, route: SEE, roles: INTERNAL, run(ctx, args) {
    only(args, ["actionId"], "Invalid budget query"); const a = ctx.store.one<Action>("select * from budget_actions where id = ?", uuid(args.actionId));
    if (a) placeOf(ctx, a.job_id);
    return { receipt: a ? { input: read(a.input), result: read(a.result) } : null };
  } },
  ...changes,
});
