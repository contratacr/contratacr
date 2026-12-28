import { advance } from "./clients";
import { commands, event, nameOf, type Args, type Context } from "./command";
import { refuse } from "./errors";
import { btrim, day, isId, isObject, isPlain, isRevision, only, revision, size, uuid } from "./input";
import { dayInCostaRica, iso, token } from "./store";

// The opportunities that a business writes down (pro_lead_center_*, pro_lead_followup*, pro_lead_assign* and pro_manual_lead_work_*). The requests that
// arrive from ContrataCR (`kind: "request"`) depend on the appointments and come with them, and so do the stages with names of their own.

type Lead = { id: string; client_id: string; title: string; description: string; address: string; source_label: string; project_type: string; expected_start: string | null; currency: string; revenue_cents: number | null; budget_cents: number | null; profit_cents: number | null; stage_id: string | null; revision: number; archived: number; created_at: number; updated_at: number };
type Joined = Lead & { client_name: string; client_archived: number };
type Followup = { lead_id: string; due: string | null; note: string; status: "open" | "done"; revision: number; updated_at: number };

const PAGE = 20, STAGES = ["new", "followed_up", "connected", "meeting_scheduled", "estimate_sent", "won"];
/** The revision is 0 until a business changes its stages. */
const catalog = () => ({ revision: 0, stages: STAGES.map((id, position) => ({ id, builtin: true, name: null, position, hidden: false, reassignToId: null })) });
const JOINED = "select l.*, c.name client_name, c.archived client_archived from leads l join clients c on c.id = l.client_id";
const find = (ctx: Context, id: string) => ctx.store.one<Joined>(`${JOINED} where l.id = ?`, id);
/** Reading one that is not there says so; changing it is not allowed. As in the database. */
const need = (ctx: Context, id: unknown, code: "P0002" | "42501" = "P0002"): Joined => find(ctx, uuid(id)) ?? refuse(code, "Opportunity unavailable");
const manual = (l: Lead) => ({
  id: l.id, clientId: l.client_id, title: l.title, description: l.description, address: l.address, sourceLabel: l.source_label,
  forecast: { projectType: l.project_type, expectedStart: l.expected_start, currency: l.currency, revenueCents: l.revenue_cents, budgetCents: l.budget_cents, profitCents: l.profit_cents },
  stageMode: l.stage_id === null ? "automatic" : "manual", stageId: l.stage_id, revision: l.revision, archived: l.archived === 1, createdAt: iso(l.created_at), updatedAt: iso(l.updated_at),
});
const item = (l: Joined) => ({ kind: "manual", id: l.id, manual: manual(l), client: { id: l.client_id, name: l.client_name, archived: l.client_archived === 1 } });

/** One page of what happened to one thing, the last first; `after` is the id of the last one that was seen. */
function past(ctx: Context, entity: string, id: string, after: unknown) {
  const from = after === undefined || after === null ? null : ctx.store.one<{ n: number }>("select n from events where entity = ? and entity_id = ? and id = ?", entity, id, uuid(after)) ?? refuse("40001", "History cursor changed");
  const rows = ctx.store.all<{ id: string; at: number; action: string; before: string | null; after: string }>(`select id, at, action, before, after from events where entity = ? and entity_id = ? and n < ? order by n desc limit ${PAGE + 1}`, entity, id, from?.n ?? Number.MAX_SAFE_INTEGER);
  return { items: rows.slice(0, PAGE).map((e) => ({ actionId: e.id, action: e.action, at: iso(e.at), before: e.before === null ? null : (JSON.parse(e.before) as unknown), after: JSON.parse(e.after) as unknown })), nextCursor: rows.length > PAGE ? rows[PAGE - 1].id : null };
}
function history(ctx: Context, id: string, after?: unknown) {
  const page = past(ctx, "lead", id, after);
  return { items: page.items.map((e) => ({ ...e, beforeName: null, afterName: null })), nextCursor: page.nextCursor };
}

const canAdvance = (v: unknown): v is number => isRevision(v) && v < 2147483647;
/** The one that is going to change, as whoever asks saw it. */
function seen(ctx: Context, args: Args): Joined {
  if (!isId(args.id) || !canAdvance(args.revision)) refuse("22023", "Invalid opportunity operation");
  if ("catalogRevision" in args) stagesSeen(args.catalogRevision);
  const l = need(ctx, args.id, "42501");
  return l.revision === args.revision ? l : refuse("40001", "Opportunity changed");
}
const open = (l: Joined): Joined => (l.archived ? refuse("40001", "Restore before editing") : l);
const stagesSeen = (v: unknown) => { if (!canAdvance(v)) refuse("22023", "Invalid catalogue revision"); if (v !== catalog().revision) refuse("40001", "Lead stages changed"); };
const visible = (v: unknown): string => (typeof v === "string" && STAGES.includes(v) ? v : refuse("40001", "Choose a visible stage"));
function done(ctx: Context, action: string, id: string, before: Joined | null) {
  const after = item(find(ctx, id)!), was = before && item(before);
  event(ctx, action, "lead", id, was, after, ctx.id);
  return { action, item: after, before: was, catalogRevision: catalog().revision };
}
const DETAILS = ["address", "clientId", "description", "forecast", "sourceLabel", "title"], FORECAST = ["budgetCents", "currency", "expectedStart", "profitCents", "projectType", "revenueCents"];
const money = (v: unknown, min: number): number | null => (v === null || (Number.isSafeInteger(v) && (v as number) >= min && (v as number) <= 1e12) ? (v as number | null) : refuse("22023", "Invalid private money estimate"));
function details(ctx: Context, args: Args, before: Lead | null) {
  const { clientId, title, description, address, sourceLabel, forecast: f } = args;
  if (!isPlain(clientId, 160) || !clientId || !isPlain(title, 16_000) || !btrim(title) || size(btrim(title)) > 160 || !isPlain(description, 2000) || !isPlain(address, 500) || !isPlain(sourceLabel, 80)) return refuse("22023", "Invalid opportunity details");
  const client = ctx.store.one<{ archived: number }>("select archived from clients where id = ?", clientId);
  if (!client || (client.archived && clientId !== before?.client_id)) refuse("40001", "Choose an active owned customer");
  if (!isObject(f) || Object.keys(f).sort().join() !== FORECAST.join() || !isPlain(f.projectType, 80) || (f.currency !== "CRC" && f.currency !== "USD")) return refuse("22023", "Invalid private forecast");
  return {
    client_id: clientId, title: btrim(title), description: btrim(description), address: btrim(address), source_label: btrim(sourceLabel), project_type: btrim(f.projectType), expected_start: day(f.expectedStart), currency: f.currency,
    revenue_cents: money(f.revenueCents, 0), budget_cents: money(f.budgetCents, 0), profit_cents: money(f.profitCents, -1e12),
  };
}
function setStage(ctx: Context, action: string, l: Joined, stage: string | null) {
  ctx.store.run("update leads set stage_id = ?, revision = revision + 1, updated_at = ? where id = ?", stage, ctx.now, l.id);
  return done(ctx, action, l.id, l);
}
function setArchived(ctx: Context, args: Args, archived: 0 | 1) {
  only(args, ["id", "revision"], "Invalid source or fields");
  const l = seen(ctx, args);
  if (l.archived === archived) refuse("40001", "Opportunity archive state changed");
  ctx.store.run("update leads set archived = ?, revision = revision + 1, updated_at = ? where id = ?", archived, ctx.now, l.id);
  return done(ctx, archived ? "archive" : "restore", l.id, l);
}

const followupOf = (ctx: Context, id: string) => ctx.store.one<Followup>("select * from lead_followups where lead_id = ?", id);
const followupOut = (f: Followup | undefined, leadId: string) => ({ leadId, dueDate: f?.due ?? null, note: f?.note ?? "", status: f?.status ?? "open", revision: f?.revision ?? 0, updatedAt: f ? iso(f.updated_at) : null });
/** The follow-up of an opportunity that is still being worked on. */
function followupFor(ctx: Context, args: Args): { id: string; f: Followup | undefined } {
  const l = need(ctx, args.leadId, "42501");
  if (l.archived || l.client_archived) refuse("40001", "Restore the opportunity before editing its follow-up");
  const f = followupOf(ctx, l.id);
  return (f?.revision ?? 0) === args.revision ? { id: l.id, f } : refuse("40001", "Follow-up changed");
}
function followed(ctx: Context, action: string, id: string, f: Followup | undefined) {
  const followup = followupOut(followupOf(ctx, id), id);
  event(ctx, action, "lead_followup", id, f ? followupOut(f, id) : null, followup, ctx.id);
  return { followup };
}
function closeFollowup(ctx: Context, args: Args, from: "open" | "done") {
  only(args, ["leadId", "revision"], "Invalid follow-up action");
  if (!isId(args.leadId) || !canAdvance(args.revision) || args.revision === 0) refuse("22023", "Invalid follow-up action");
  const { id, f } = followupFor(ctx, args);
  if (f!.status !== from) refuse("22023", "Invalid transition");
  ctx.store.run("update lead_followups set status = ?, revision = revision + 1, updated_at = ? where lead_id = ?", from === "open" ? "done" : "open", ctx.now, id);
  return followed(ctx, from === "open" ? "complete" : "reopen", id, f);
}

const mapping = (ctx: Context, leadId: string) => { const r = ctx.store.one<{ result: string }>("select result from lead_jobs where lead_id = ?", leadId); return r ? (JSON.parse(r.result) as unknown) : null; };
/** A page after the first only follows if nothing of the list changed meanwhile. */
const paging = (after: unknown, snapshot: unknown) => { if ((after !== null && (typeof after !== "string" || !/^(manual|request):[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/.test(after))) || (snapshot !== null && (typeof snapshot !== "string" || !/^[0-9a-f]{32}$/.test(snapshot)))) refuse("22023", "Invalid cursor"); };
function pageOf<T extends { id: string }>(rows: T[], after: unknown, snapshot: unknown, mark: string) {
  const at = after === null ? -1 : rows.findIndex((r) => `manual:${r.id}` === after);
  if (after !== null && (snapshot !== mark || at < 0)) refuse("40001", "The list changed; refresh before continuing");
  const page = rows.slice(at + 1, at + 1 + PAGE);
  return { page, nextCursor: rows.length > at + 1 + PAGE ? `manual:${page[PAGE - 1].id}` : null };
}
const within = (args: Args, keys: string[]) => { if (Object.keys(args).some((k) => !keys.includes(k))) refuse("22023", "Invalid query"); };

const CENTER = ["GET", "/api/pro/lead-center"] as const, CHANGE = ["POST", "/api/pro/lead-center"] as const;
const FOLLOW = ["GET", "/api/pro/lead-followups"] as const, FOLLOWED = ["POST", "/api/pro/lead-followups"] as const, WORK = ["GET", "/api/pro/manual-lead-work"] as const;

export const leads = commands({
  "leads.list": { write: false, route: CENTER, run({ store }, args) {
    within(args, ["status", "stageId", "q", "after", "snapshot"]);
    const { status = "active", stageId = null, q = "", after = null, snapshot = null } = args;
    if ((status !== "active" && status !== "archived") || !isPlain(q, 100) || (stageId !== null && !STAGES.includes(stageId as string))) return refuse("22023", "Invalid lead query");
    paging(after, snapshot);
    const text = btrim(q).toLowerCase(), stage = (l: Lead) => l.stage_id ?? "new";
    const all = store.all<Joined>(`${JOINED} where l.archived = ? order by l.created_at desc, l.id desc`, status === "archived" ? 1 : 0).filter((l) => !text || `${l.title} ${l.client_name} ${l.source_label}`.toLowerCase().includes(text));
    const snapshotToken = token([status, stageId, q, all.map((l) => [l.id, l.revision, l.client_id, l.client_name, l.client_archived])]);
    const { page, nextCursor } = pageOf(all.filter((l) => stageId === null || stage(l) === stageId), after, snapshot, snapshotToken);
    return { catalog: catalog(), items: page.map(item), counts: STAGES.map((id) => ({ stageId: id, count: all.filter((l) => stage(l) === id).length })), nextCursor, snapshotToken };
  } },
  "leads.read": { write: false, route: CENTER, run(ctx, args) {
    only(args, ["id"], "Invalid lead query");
    const l = need(ctx, args.id), { items, nextCursor } = history(ctx, l.id);
    return { catalog: catalog(), item: item(l), history: items, nextCursor };
  } },
  "leads.history": { write: false, route: CENTER, run(ctx, args) { within(args, ["id", "after"]); return history(ctx, need(ctx, args.id).id, args.after); } },

  "leads.create": { write: true, route: CHANGE, run(ctx, args) {
    only(args, [...DETAILS, "catalogRevision", "id", "revision", "stageId", "stageMode"], "Invalid source or fields");
    if (!isId(args.id) || !canAdvance(args.revision)) return refuse("22023", "Invalid opportunity operation");
    stagesSeen(args.catalogRevision);
    if (args.revision !== 0 || find(ctx, args.id)) refuse("40001", "Opportunity identity used");
    const row = details(ctx, args, null), { stageMode, stageId } = args;
    if ((stageMode !== "automatic" && stageMode !== "manual") || (stageId !== null && typeof stageId !== "string") || (stageMode === "manual") !== (stageId !== null)) refuse("22023", "Invalid initial commercial stage");
    ctx.store.insert("leads", { id: args.id, ...row, stage_id: stageId === null ? null : visible(stageId), created_at: ctx.now, updated_at: ctx.now });
    return done(ctx, "create", args.id, null);
  } },
  "leads.update": { write: true, route: CHANGE, run(ctx, args) {
    only(args, [...DETAILS, "id", "revision"], "Invalid source or fields");
    const l = open(seen(ctx, args)), row = details(ctx, args, l), names = Object.keys(row);
    ctx.store.run(`update leads set ${names.map((n) => `${n} = ?`).join(", ")}, revision = revision + 1, updated_at = ? where id = ?`, ...Object.values(row), ctx.now, l.id);
    return done(ctx, "update", l.id, l);
  } },
  "leads.set_stage": { write: true, route: CHANGE, run(ctx, args) {
    only(args, ["catalogRevision", "id", "revision", "stageId"], "Invalid source or fields");
    return setStage(ctx, "set_stage", open(seen(ctx, args)), visible(args.stageId));
  } },
  "leads.return_auto": { write: true, route: CHANGE, run(ctx, args) {
    only(args, ["catalogRevision", "id", "revision"], "Invalid source or fields");
    return setStage(ctx, "return_auto", open(seen(ctx, args)), null);
  } },
  "leads.archive": { write: true, route: CHANGE, run: (ctx, args) => setArchived(ctx, args, 1) },
  "leads.restore": { write: true, route: CHANGE, run: (ctx, args) => setArchived(ctx, args, 0) },
  /** For good, with its history; one that became a job stays. One that is already gone is fine. */
  "leads.delete": { write: true, route: ["POST", "/api/pro/lead-delete"], run({ store }, args) {
    only(args, ["leadId"], "Invalid opportunity");
    const leadId = uuid(args.leadId);
    if (store.one("select 1 x from lead_jobs where lead_id = ?", leadId)) refuse("40001", "Opportunity already converted");
    store.run("delete from events where entity in ('lead', 'lead_followup', 'lead_assignment') and entity_id = ?", leadId);
    store.run("delete from leads where id = ?", leadId);
    return { deleted: true, leadId };
  } },

  "leads.assignees": { write: false, route: CENTER, run({ store, session, owner }) {
    const team = store.all<{ person: string; name: string; email: string; role: string }>("select person, name, email, role from members where active = 1").sort((a, b) => a.name.localeCompare(b.name, "es", { sensitivity: "base" }));
    return [{ userId: owner, name: [...btrim(session.owner!.name)].slice(0, 160).join("") || "Administrador", role: "admin" }, ...team.map((m) => ({ userId: m.person, name: m.name || m.email, role: m.role }))];
  } },
  "leads.assign": { write: true, route: CHANGE, run(ctx, args) {
    only(args, ["assigneeId", "id", "revision"], "Invalid assignment");
    const { store } = ctx, wanted = revision(args.revision), who = args.assigneeId === null || args.assigneeId === "" ? null : uuid(args.assigneeId, "Invalid assignment"), { id } = need(ctx, args.id);
    if (who !== null && who !== ctx.owner && !store.one("select 1 x from members where person = ? and active = 1", who)) refuse("22023", "Assignee is not on the team");
    const before = store.one<{ person: string | null; revision: number }>("select person, revision from lead_assignments where lead_id = ?", id);
    if ((before?.revision ?? 0) !== wanted) refuse("40001", "Assignment changed");
    store.run("insert into lead_assignments(lead_id, person, updated_at) values(?, ?, ?) on conflict(lead_id) do update set person = excluded.person, revision = revision + 1, updated_at = excluded.updated_at", id, who, ctx.now);
    event(ctx, "assign", "lead_assignment", id, before ? { assigneeId: before.person } : null, { assigneeId: who, revision: wanted + 1 }, ctx.id);
    return { kind: "manual", id, assigneeId: who, revision: wanted + 1 };
  } },

  "followups.read": { write: false, route: FOLLOW, run(ctx, args) {
    only(args, ["leadId"], "Invalid follow-up");
    const l = need(ctx, args.leadId), { items, nextCursor } = past(ctx, "lead_followup", l.id, null);
    return { followup: followupOut(followupOf(ctx, l.id), l.id), canWrite: !l.archived && !l.client_archived, history: items, nextCursor };
  } },
  "followups.history": { write: false, route: FOLLOW, run(ctx, args) { within(args, ["leadId", "after"]); return past(ctx, "lead_followup", need(ctx, args.leadId).id, args.after); } },
  /** What has a day and is still to be done, the oldest first. */
  "followups.upcoming": { write: false, route: FOLLOW, run({ store, now }, args) {
    within(args, ["after", "snapshot"]);
    const { after = null, snapshot = null } = args, today = dayInCostaRica(now);
    if ((after === null) !== (snapshot === null)) refuse("22023", "Invalid pagination snapshot");
    paging(after, snapshot);
    const all = store.all<Followup & { id: string; title: string; client_name: string }>("select f.*, l.id, l.title, c.name client_name from lead_followups f join leads l on l.id = f.lead_id and l.archived = 0 join clients c on c.id = l.client_id and c.archived = 0 where f.status = 'open' and f.due is not null order by f.due, l.id");
    const fingerprint = token([today, all.map((f) => [f.id, f.due, f.revision, f.title, f.client_name])]), { page, nextCursor } = pageOf(all, after, snapshot, fingerprint);
    return {
      fingerprint, asOfDayCR: today, summary: { open: all.length, overdue: all.filter((f) => f.due! < today).length, today: all.filter((f) => f.due === today).length },
      items: page.map((f) => ({ kind: "manual", id: f.id, dueDate: f.due, note: f.note, status: f.status, revision: f.revision, updatedAt: iso(f.updated_at), title: f.title, clientName: f.client_name })), nextCursor,
    };
  } },
  "followups.save": { write: true, route: FOLLOWED, run(ctx, args) {
    only(args, ["dueDate", "leadId", "note", "revision"], "Invalid follow-up fields");
    if (!isId(args.leadId) || !canAdvance(args.revision) || !isPlain(args.note, 16_000) || size(btrim(args.note)) > 1000) return refuse("22023", "Invalid follow-up");
    const due = day(args.dueDate), note = btrim(args.note), { id, f } = followupFor(ctx, args);
    ctx.store.run("insert into lead_followups(lead_id, due, note, updated_at) values(?, ?, ?, ?) on conflict(lead_id) do update set due = excluded.due, note = excluded.note, revision = revision + 1, updated_at = excluded.updated_at", id, due, note, ctx.now);
    return followed(ctx, "save", id, f);
  } },
  "followups.complete": { write: true, route: FOLLOWED, run: (ctx, args) => closeFollowup(ctx, args, "open") },
  "followups.reopen": { write: true, route: FOLLOWED, run: (ctx, args) => closeFollowup(ctx, args, "done") },

  /** What the screen shows before an opportunity becomes a job; if it already did, which one. */
  "leads.job": { write: false, route: WORK, run(ctx, args) {
    only(args, ["leadId"], "Invalid opportunity");
    const l = need(ctx, args.leadId), made = mapping(ctx, l.id);
    if (!made && (l.archived || l.client_archived)) refuse("40001", "Restore the opportunity and customer before converting");
    return { source: { leadId: l.id, leadRevision: l.revision, clientId: l.client_id }, client: { id: l.client_id, name: l.client_name, archived: l.client_archived === 1 }, service: l.title, mapping: made };
  } },
  "leads.convert": { write: true, route: ["POST", "/api/pro/manual-lead-work"], run(ctx, args) {
    only(args, ["leadId", "leadRevision", "workId"], "Invalid conversion");
    const { store, now } = ctx, { leadRevision, workId } = args;
    if (!isId(args.leadId) || !isId(workId) || !isRevision(leadRevision) || leadRevision < 1) return refuse("22023", "Invalid conversion");
    const l = need(ctx, args.leadId, "42501");
    if (mapping(ctx, l.id)) refuse("40001", "Opportunity already converted");
    if (l.archived || l.revision !== leadRevision) refuse("40001", "Opportunity changed");
    if (store.one("select 1 x from jobs where id = ?", workId)) refuse("40001", "Work identity already exists");
    if (l.client_archived) refuse("40001", "Choose an active private customer");
    const { n, last } = store.one<{ n: number; last: number }>("select count(*) n, coalesce(max(position), 0) last from jobs")!;
    if (n >= 10_000) refuse("22023", "Record limit");
    advance(ctx);
    store.insert("jobs", { id: workId, position: last + 1, client_id: l.client_id, client_name: l.client_name, service: l.title, stage: "new", created_at: now, updated_at: now });
    const result = { action: "convert", link: { leadId: l.id, sourceLeadRevision: l.revision, sourceClientId: l.client_id, workId, createdAt: iso(now) }, work: { id: workId, client: l.client_name, service: l.title, stage: "new", start: "", end: "", clientId: l.client_id, cancelled: false } };
    store.insert("lead_jobs", { lead_id: l.id, job_id: workId, lead_revision: l.revision, client_id: l.client_id, snapshot: JSON.stringify(manual(l)), result: JSON.stringify(result), person_name: nameOf(ctx), created_at: now });
    return result;
  } },
});
