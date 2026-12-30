import type { Args, Command, Context } from "./command";
import { refuse } from "./errors";
import { clock, receives } from "./hours";
import { btrim, isPlain, isRevision, uuid } from "./input";
import { jobOf } from "./jobs";
import { clientIdOf, requestOf, span, type Request } from "./requests";
import { iso, token, type Store } from "./store";

// What an opportunity is, whoever started it: the ones that the business writes down (`manual`) and the ones that arrive from ContrataCR (`request`). The commands
// are in leads.ts, pipeline.ts, leadwork.ts and origins.ts. In the database: pro_lead_center_item, _sources, pro_request_pipeline_lead, _auto and _catalog.

export type Kind = "manual" | "request";
/** `kind` is only said when it is a request. */
export function kindOf<T extends Args>(args: T, otherwise?: Kind): { kind: Kind; rest: Args } {
  const { kind = otherwise, ...rest } = args;
  return kind === "manual" || kind === "request" ? { kind, rest } : refuse("22023", "Invalid lead source");
}
/** What the commercial side of a business asks for (pro_request_pipeline_owner): Pro and a public profile. */
export const commercial = <T extends Record<string, Command>>(all: T): T => Object.fromEntries(Object.entries(all).map(([name, c]) => [name, { ...c, run: (ctx: Context, args: Args) => (receives(ctx) ? c.run(ctx, args) : refuse("42501", "Forbidden")) }])) as T;

/**
 * The same commands for the routes that do not ask for a public profile (pro_lead_origin_owner): a business that only writes its own down, and the parts of the screen of
 * requests that ask them for everybody. Each one is judged by the path of its own route.
 */
export const privately = (all: Record<string, Command>, path: string, ...names: string[]): Record<string, Command> => Object.fromEntries(names.map((name) => [`private.${name}`, { ...all[name], route: [(all[name].route as readonly string[])[0], path] as const }]));

// ---- Stages
export const STAGES = ["new", "followed_up", "connected", "meeting_scheduled", "estimate_sent", "won"];
export type Stage = { id: string; name: string | null; position: number; hidden: number; retired: number; reassign_to: string | null };
/** Until a business changes them, the six of the site; nothing is written to read them. */
export function stagesOf(ctx: Context): Stage[] {
  const rows = ctx.store.all<Stage>("select * from stages");
  return rows.length ? rows : STAGES.map((id, position) => ({ id, name: null, position, hidden: 0, retired: 0, reassign_to: null }));
}
export const stagesRevision = (ctx: Context) => Number(ctx.store.meta("stages_revision") ?? 0);
export const catalog = (ctx: Context) => ({
  revision: stagesRevision(ctx),
  stages: stagesOf(ctx).filter((s) => !s.retired).sort((a, b) => a.position - b.position).map((s) => ({ id: s.id, builtin: STAGES.includes(s.id), name: s.name, position: s.position, hidden: s.hidden === 1, reassignToId: s.reassign_to })),
});
export const canAdvance = (v: unknown): v is number => isRevision(v) && v < 2147483647;
export function stagesSeen(ctx: Context, v: unknown): void { if (!canAdvance(v)) refuse("22023", "Invalid catalogue revision"); if (v !== stagesRevision(ctx)) refuse("40001", "Lead stages changed"); }
/** One that can be chosen now. */
export const visible = (ctx: Context, v: unknown): string => stagesOf(ctx).find((s) => s.id === v && !s.hidden && !s.retired)?.id ?? refuse("40001", "Choose a visible stage");
/** Where something is seen: a stage that was hidden sends its own to another. */
export const shown = (stages: Stage[], id: string) => stages.find((s) => s.id === id)?.reassign_to ?? id;
/** For the history: a name of its own may change later, what was written down then does not. */
export const names = (ctx: Context, before: string | null, after: string | null): [string | null, string | null] => { const all = stagesOf(ctx), of = (id: string | null) => all.find((s) => s.id === id)?.name ?? null; return [of(before), of(after)]; };

// ---- The ones that the business writes down
export type Lead = { id: string; client_id: string; title: string; description: string; address: string; source_label: string; project_type: string; expected_start: string | null; currency: string; revenue_cents: number | null; budget_cents: number | null; profit_cents: number | null; stage_id: string | null; revision: number; archived: number; created_at: number; updated_at: number };
export type Joined = Lead & { client_name: string; client_archived: number };
const JOINED = "select l.*, c.name client_name, c.archived client_archived from leads l join clients c on c.id = l.client_id";
export const find = (ctx: Context, id: string) => ctx.store.one<Joined>(`${JOINED} where l.id = ?`, id);
/** Reading one that is not there says so; changing it is not allowed. As in the database. */
export const need = (ctx: Context, id: unknown, code: "P0002" | "42501" = "P0002"): Joined => find(ctx, uuid(id)) ?? refuse(code, "Opportunity unavailable");
export const needRequest = (ctx: Context, id: unknown, code: "P0002" | "42501" = "P0002"): Request => {
  // An invited account is not an opportunity.
  const r = requestOf(ctx, uuid(id)); return r?.origin === "booking" ? r : refuse(code, "Request unavailable");
};
export const manual = (l: Lead) => ({
  id: l.id, clientId: l.client_id, title: l.title, description: l.description, address: l.address, sourceLabel: l.source_label,
  forecast: { projectType: l.project_type, expectedStart: l.expected_start, currency: l.currency, revenueCents: l.revenue_cents, budgetCents: l.budget_cents, profitCents: l.profit_cents },
  stageMode: l.stage_id === null ? "automatic" : "manual", stageId: l.stage_id, revision: l.revision, archived: l.archived === 1, createdAt: iso(l.created_at), updatedAt: iso(l.updated_at),
});
export const manualItem = (l: Joined) => ({ kind: "manual" as const, id: l.id, manual: manual(l), client: { id: l.client_id, name: l.client_name, archived: l.client_archived === 1 } });

// ---- Follow-ups, of the two
export type Followup = { kind: Kind; lead_id: string; due: string | null; note: string; status: "open" | "done"; revision: number; updated_at: number };
export const followupOf = (ctx: Context, kind: Kind, id: string) => ctx.store.one<Followup>("select * from lead_followups where kind = ? and lead_id = ?", kind, id);
export const followupOut = (f: Followup | undefined, kind: Kind, id: string) => ({ [kind === "manual" ? "leadId" : "requestId"]: id, dueDate: f?.due ?? null, note: f?.note ?? "", status: f?.status ?? "open", revision: f?.revision ?? 0, updatedAt: f ? iso(f.updated_at) : null });

// ---- The ones that arrive
type Shelf = { archived: number; revision: number; updated_at: number };
export const shelfOf = (ctx: Context, id: string) => ctx.store.one<Shelf>("select * from request_shelf where request_id = ?", id);
export const preference = (s: Shelf | undefined) => ({ revision: s?.revision ?? 0, archived: s?.archived === 1, updatedAt: s ? iso(s.updated_at) : null });
export const stateOf = (ctx: Context, id: string) => {
  const s = ctx.store.one<{ stage_id: string | null; revision: number; updated_at: number }>("select * from request_stages where request_id = ?", id);
  return { requestId: id, mode: s?.stage_id ? "manual" : "automatic", stageId: s?.stage_id ?? null, revision: s?.revision ?? 0, updatedAt: s ? iso(s.updated_at) : null };
};
/** The stage that follows from what happened, and what proves it. A quote also proves two of them (sent, accepted); they are of the quotes that a person has in their account, which are still outside. */
export function automatic(ctx: Context, r: Request): { stageId: string; evidence: { kind: string; sourceId: string; at: string } } {
  const job = r.job_id === null ? undefined : jobOf(ctx, r.job_id), [from] = span(r, job);
  if ((r.status === "confirmed" || r.status === "completed") && !job?.cancelled && from !== null) return { stageId: "meeting_scheduled", evidence: { kind: "meeting", sourceId: r.id, at: clock(from)! } };
  const did = (person: string, side: string, actions: string) => ctx.store.one<{ position: number; at: number }>(`select position, at from request_events where request_id = ? and person = ? and side = ? and action in (${actions}) order by position desc limit 1`, r.id, person, side);
  const theirs = did(r.client, "client", "'accept', 'reschedule'"); if (theirs) return { stageId: "connected", evidence: { kind: "client_response", sourceId: String(theirs.position), at: iso(theirs.at) } };
  const ours = did(ctx.owner, "provider", "'propose', 'confirm', 'decline'"); if (ours) return { stageId: "followed_up", evidence: { kind: "provider_response", sourceId: String(ours.position), at: iso(ours.at) } };
  return { stageId: "new", evidence: { kind: "new", sourceId: r.id, at: iso(r.created_at) } };
}
export function requestLead(ctx: Context, r: Request) {
  const state = stateOf(ctx, r.id), auto = automatic(ctx, r), job = r.job_id === null ? undefined : jobOf(ctx, r.job_id);
  return {
    requestId: r.id, position: r.position, service: r.service, clientName: r.client_name, publicStatus: r.status, requestRevision: r.revision, createdAt: iso(r.created_at), updatedAt: iso(r.updated_at), start: clock(span(r, job)[0]), workId: r.job_id, workCancelled: job?.cancelled === 1,
    state, effectiveStageId: shown(stagesOf(ctx), state.stageId ?? auto.stageId), automaticStageId: auto.stageId, evidence: auto.evidence, followup: followupOut(followupOf(ctx, "request", r.id), "request", r.id),
  };
}
export const requestItem = (ctx: Context, r: Request) => ({ kind: "request" as const, id: r.id, request: requestLead(ctx, r), preference: preference(shelfOf(ctx, r.id)) });
export type Item = ReturnType<typeof manualItem> | ReturnType<typeof requestItem>;
export const itemOf = (ctx: Context, kind: Kind, id: unknown, code?: "P0002" | "42501"): Item => (kind === "manual" ? manualItem(need(ctx, id, code)) : requestItem(ctx, needRequest(ctx, id, code)));
/** Whether its commercial side can still be changed. Whoever asked may be a client that the business put away. */
export function canWrite(ctx: Context, item: Item): boolean {
  if (item.kind === "manual") return !item.manual.archived && !item.client.archived;
  return !item.preference.archived && !ctx.store.one("select 1 x from clients where id = ? and archived = 1", clientIdOf(requestOf(ctx, item.id)!));
}

// ---- Pages
const PAGE = 20;
/** The events of each kind do not mix, even with the same id. */
export const entity = (kind: Kind, what: "" | "_followup" | "_assignment" | "_origin" | "_stage" | "_shelf" | "_snooze") => (kind === "manual" ? `lead${what}` : `request${what}`);
/** What came from the database counts the hours finer than the rows of here, and the screens compare the two. */
const read = (text: string): unknown => JSON.parse(text.replace(/"(createdAt|updatedAt|completedAt)": ?"(\d{4}-\d\d-\d\dT[\d:.]+(?:Z|[+-]\d\d:\d\d))"/g, (_, key, at) => `"${key}":"${iso(Date.parse(at))}"`));
/** One page of what happened to one thing, the last first; `after` is the id of the last one that was seen. */
export function past(ctx: Context, name: string, id: string, after: unknown, named = false) {
  const from = after === undefined || after === null ? null : ctx.store.one<{ n: number }>("select n from events where entity = ? and entity_id = ? and id = ?", name, id, uuid(after)) ?? refuse("40001", "History cursor changed");
  const rows = ctx.store.all<{ id: string; at: number; action: string; before: string | null; after: string; names: string | null }>(`select id, at, action, before, after, names from events where entity = ? and entity_id = ? and n < ? order by n desc limit ${PAGE + 1}`, name, id, from?.n ?? Number.MAX_SAFE_INTEGER);
  return {
    items: rows.slice(0, PAGE).map((e) => { const [beforeName, afterName] = JSON.parse(e.names ?? "[null,null]") as (string | null)[]; return { actionId: e.id, action: e.action, at: iso(e.at), before: e.before === null ? null : read(e.before), after: read(e.after), ...(named ? { beforeName, afterName } : {}) }; }),
    nextCursor: rows.length > PAGE ? rows[PAGE - 1].id : null,
  };
}
export const historyOf = (ctx: Context, kind: Kind, id: string, after?: unknown) => past(ctx, kind === "manual" ? "lead" : "request_shelf", id, after, true);
/** A page after the first only follows if nothing of the list changed meanwhile. */
export const paging = (after: unknown, snapshot: unknown) => { if ((after !== null && (typeof after !== "string" || !/^(manual|request):[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/.test(after))) || (snapshot !== null && (typeof snapshot !== "string" || !/^[0-9a-f]{32}$/.test(snapshot)))) refuse("22023", "Invalid cursor"); };
export function pageOf<T extends { kind: Kind; id: string }>(rows: T[], after: unknown, snapshot: unknown, mark: string) {
  const at = after === null ? -1 : rows.findIndex((r) => `${r.kind}:${r.id}` === after);
  if (after !== null && (snapshot !== mark || at < 0)) refuse("40001", "The list changed; refresh before continuing");
  const page = rows.slice(at + 1, at + 1 + PAGE), last = page[PAGE - 1];
  return { page, nextCursor: rows.length > at + 1 + PAGE ? `${last.kind}:${last.id}` : null };
}
export const within = (args: Args, keys: string[]) => { if (Object.keys(args).some((k) => !keys.includes(k))) refuse("22023", "Invalid query"); };

type Source = { kind: Kind; id: string; at: number; stage: string; mark: unknown };
/** Where one of its own goes by itself: a quote that was shared sends it to "estimate_sent", and the job that came out of it, to "won". */
export function wentTo(ctx: Context, id: string): { stage: string; made: { action_id: string; job_id: string; created_at: number } | null; shared: string | null } {
  const made = ctx.store.one<{ action_id: string; job_id: string; created_at: number }>("select l.action_id, l.job_id, l.created_at from lead_jobs l join jobs j on j.id = l.job_id where l.lead_id = ? and j.client_id = l.client_id and j.booking_person is null", id) ?? null;
  const shared = made ? null : (ctx.store.one<{ mark: string }>("select v.id || v.status mark from quotes q join quote_versions v on v.quote_id = q.id where q.source_kind = 'manual' and q.source_id = ? and q.archived = 0 and v.status in ('awaiting_claim', 'shared', 'changes_requested', 'accepted', 'declined') order by v.created_at desc, v.id desc limit 1", id)?.mark ?? null);
  return { stage: made ? "won" : shared !== null ? "estimate_sent" : "new", made, shared };
}
/** The two together, the last that arrived first. `keep`: what a list of another module looks at besides. `progress`: with the stage where its own go by themselves. */
export function sourcesOf(ctx: Context, status: unknown, q: unknown, stageId: unknown, keep: (kind: Kind, id: string) => boolean = () => true, progress = false) {
  const { store } = ctx, all = catalog(ctx), stages = stagesOf(ctx);
  if ((status !== "active" && status !== "archived") || !isPlain(q, 100) || (stageId !== null && !all.stages.some((s) => s.id === stageId))) return refuse("22023", "Invalid lead query");
  const text = btrim(q).toLowerCase(), away = status === "archived" ? 1 : 0, has = (v: string) => !text || v.toLowerCase().includes(text);
  const own = (l: Joined): Source => { const went = progress ? wentTo(ctx, l.id) : null; return { kind: "manual", id: l.id, at: l.created_at, stage: shown(stages, l.stage_id ?? went?.stage ?? "new"), mark: [l.revision, l.client_id, l.client_name, l.client_archived, went] }; };
  const sources: Source[] = [
    ...store.all<Joined>(`${JOINED} where l.archived = ?`, away).filter((l) => has(`${l.title} ${l.client_name} ${l.source_label}`)).map(own),
    ...store.all<Request>("select r.* from requests r left join request_shelf s on s.request_id = r.id where r.origin = 'booking' and coalesce(s.archived, 0) = ?", away).filter((r) => has(`${r.service} ${r.client_name}`)).map((r) => { const lead = requestLead(ctx, r); return { kind: "request" as const, id: r.id, at: r.created_at, stage: lead.effectiveStageId, mark: [lead, shelfOf(ctx, r.id)?.revision ?? 0] }; }),
  ].filter((s) => keep(s.kind, s.id)).sort((a, b) => b.at - a.at || (a.kind < b.kind ? -1 : a.kind > b.kind ? 1 : a.id < b.id ? 1 : -1));
  return { all, sources };
}
/** `also`: what else changes the list. */
export function listLeads(ctx: Context, args: Args, keep?: (kind: Kind, id: string) => boolean, also: unknown = null, progress = false) {
  const { status = "active", stageId = null, q = "", after = null, snapshot = null } = args, { all, sources } = sourcesOf(ctx, status, q, stageId, keep, progress);
  paging(after, snapshot);
  const snapshotToken = token([status, stageId, q, all, also, sources]), { page, nextCursor } = pageOf(sources.filter((s) => stageId === null || s.stage === stageId), after, snapshot, snapshotToken);
  return { catalog: all, items: page.map((s) => itemOf(ctx, s.kind, s.id)), counts: all.stages.map(({ id }) => ({ stageId: id, count: sources.filter((s) => s.stage === id).length })), nextCursor, snapshotToken };
}

// ---- Its end
/** What hangs from one that goes away for good. Its files are outside, and whoever is there deletes them. */
export function dropLead(store: Store, now: number, kind: Kind, id: string): void {
  for (const table of ["lead_followups", "lead_assignments", "lead_notes", "lead_tags", "lead_tasks", "lead_origins", "lead_snoozes"]) store.run(`delete from ${table} where kind = ? and lead_id = ?`, kind, id);
  for (const f of store.all<{ object_key: string }>("select object_key from files where entity = ? and entity_id = ?", entity(kind, ""), id)) store.insert("outbox", { topic: "file", key: f.object_key, value: "null", at: now });
  store.run("delete from files where entity = ? and entity_id = ?", entity(kind, ""), id);
  if (kind === "manual") store.run("delete from lead_import_rows where lead_id = ?", id);
  store.run("delete from events where entity_id = ? and entity in (?, ?, ?, ?, ?, ?, ?)", id, ...(["", "_followup", "_assignment", "_origin", "_stage", "_shelf", "_snooze"] as const).map((w) => entity(kind, w)));
}
