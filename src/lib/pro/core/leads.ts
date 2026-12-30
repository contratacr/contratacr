import { advance } from "./clients";
import { commands, event, nameOf, type Args, type Context } from "./command";
import { refuse } from "./errors";
import { btrim, day, isId, isObject, isPlain, isRevision, only, revision, size, uuid } from "./input";
import { jobOf, putJob } from "./jobs";
import { canAdvance, canWrite, catalog, commercial, dropLead, entity, find, followupOf, followupOut, historyOf, itemOf, kindOf, listLeads, manual, manualItem, names, need, needRequest, pageOf, paging, past, preference, privately, requestItem, shelfOf, shown, stagesOf, stagesRevision, stagesSeen, visible, wentTo, within, type Followup, type Joined, type Kind, type Lead } from "./opportunity";
import { clientIdOf, requestOf } from "./requests";
import { dayInCostaRica, iso, token } from "./store";

// The opportunities that a business writes down, and what it does with those that arrive from ContrataCR (`kind: "request"`) without changing them: pro_lead_center_*,
// pro_lead_followup*, pro_request_followup*, pro_lead_assign* and pro_manual_lead_work_*.

/** The one that is going to change, as whoever asks saw it. */
function seen(ctx: Context, args: Args): Joined {
  if (!isId(args.id) || !canAdvance(args.revision)) refuse("22023", "Invalid opportunity operation");
  if ("catalogRevision" in args) stagesSeen(ctx, args.catalogRevision);
  const l = need(ctx, args.id, "42501");
  return l.revision === args.revision ? l : refuse("40001", "Opportunity changed");
}
const open = (l: Joined): Joined => (l.archived ? refuse("40001", "Restore before editing") : l);
function done(ctx: Context, action: string, id: string, before: Joined | null) {
  const l = find(ctx, id)!, after = manualItem(l), was = before && manualItem(before);
  event(ctx, action, "lead", id, was, after, ctx.id, names(ctx, before?.stage_id ?? null, l.stage_id));
  return { action, item: after, before: was, catalogRevision: stagesRevision(ctx) };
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
/** A request is not put away for whoever asked: only the business stops seeing it. */
export function setArchived(ctx: Context, all: Args, archived: 0 | 1) {
  const { kind, rest: args } = kindOf(all, "manual"), { store, now } = ctx, action = archived ? "archive" : "restore";
  only(args, ["id", "revision"], "Invalid source or fields");
  if (kind === "manual") {
    const l = seen(ctx, args);
    if (l.archived === archived) refuse("40001", "Opportunity archive state changed");
    store.run("update leads set archived = ?, revision = revision + 1, updated_at = ? where id = ?", archived, now, l.id);
    return done(ctx, action, l.id, l);
  }
  if (!isId(args.id) || !canAdvance(args.revision)) refuse("22023", "Invalid opportunity operation");
  const before = requestItem(ctx, needRequest(ctx, args.id, "42501"));
  if (before.preference.revision !== args.revision) refuse("40001", "Opportunity changed");
  if (before.preference.archived === (archived === 1)) refuse("40001", "Opportunity archive state changed");
  store.run("insert into request_shelf(request_id, archived, revision, updated_at) values(?, ?, 1, ?) on conflict(request_id) do update set archived = excluded.archived, revision = revision + 1, updated_at = excluded.updated_at", before.id, archived, now);
  const item = { ...before, preference: preference(shelfOf(ctx, before.id)) };
  event(ctx, action, "request_shelf", before.id, before, item, ctx.id);
  return { action, item, before, catalogRevision: stagesRevision(ctx) };
}

/** The follow-up of an opportunity that is still being worked on. The one of a request can always be written: it is a note of the business. */
function followupFor(ctx: Context, kind: Kind, args: Args): { id: string; f: Followup | undefined } {
  let id: string;
  if (kind === "request") ({ id } = needRequest(ctx, args.leadId, "42501"));
  else {
    const l = need(ctx, args.leadId, "42501"); ({ id } = l);
    if (l.archived || l.client_archived) refuse("40001", "Restore the opportunity before editing its follow-up");
  }
  const f = followupOf(ctx, kind, id);
  return (f?.revision ?? 0) === args.revision ? { id, f } : refuse("40001", "Follow-up changed");
}
function followed(ctx: Context, action: string, kind: Kind, id: string, f: Followup | undefined) {
  const followup = followupOut(followupOf(ctx, kind, id), kind, id);
  event(ctx, action, entity(kind, "_followup"), id, f ? followupOut(f, kind, id) : null, followup, ctx.id);
  return { followup };
}
function closeFollowup(ctx: Context, all: Args, from: "open" | "done") {
  const { kind, rest: args } = kindOf(all, "manual");
  only(args, ["leadId", "revision"], "Invalid follow-up action");
  if (!isId(args.leadId) || !canAdvance(args.revision) || args.revision === 0) refuse("22023", "Invalid follow-up action");
  const { id, f } = followupFor(ctx, kind, args);
  if (f!.status !== from) refuse("22023", "Invalid transition");
  ctx.store.run("update lead_followups set status = ?, revision = revision + 1, updated_at = ? where kind = ? and lead_id = ?", from === "open" ? "done" : "open", ctx.now, kind, id);
  return followed(ctx, from === "open" ? "complete" : "reopen", kind, id, f);
}

const mapping = (ctx: Context, leadId: string) => { const r = ctx.store.one<{ result: string }>("select result from lead_jobs where lead_id = ?", leadId); return r ? (JSON.parse(r.result) as unknown) : null; };
const CENTER = ["GET", "/api/pro/lead-center"] as const, CHANGE = ["POST", "/api/pro/lead-center"] as const;
const FOLLOW = ["GET", "/api/pro/lead-followups"] as const, FOLLOWED = ["POST", "/api/pro/lead-followups"] as const, WORK = ["GET", "/api/pro/manual-lead-work"] as const;

/** An opportunity becomes a job, once. `id`: the key of this change, which can be a part of another one (quote-jobs.ts). */
export function convertLead(ctx: Context, leadId: unknown, leadRevision: unknown, workId: unknown, id: string) {
  const { store, now } = ctx;
  if (!isId(leadId) || !isId(workId) || !isRevision(leadRevision) || leadRevision < 1) return refuse("22023", "Invalid conversion");
  const l = need(ctx, leadId, "42501");
  if (mapping(ctx, l.id)) refuse("40001", "Opportunity already converted");
  if (l.archived || l.revision !== leadRevision) refuse("40001", "Opportunity changed");
  if (store.one("select 1 x from jobs where id = ?", workId)) refuse("40001", "Work identity already exists");
  if (l.client_archived) refuse("40001", "Choose an active private customer");
  advance(ctx);
  putJob(ctx, { id: workId, client_id: l.client_id, client_name: l.client_name, service: l.title, stage: "new", starts: "", ends: "", cancelled: 0, booking_person: null });
  const result = { action: "convert", link: { leadId: l.id, sourceLeadRevision: l.revision, sourceClientId: l.client_id, workId, createdAt: iso(now) }, work: { id: workId, client: l.client_name, service: l.title, stage: "new", start: "", end: "", clientId: l.client_id, cancelled: false } };
  store.insert("lead_jobs", { lead_id: l.id, job_id: workId, action_id: id, lead_revision: l.revision, client_id: l.client_id, snapshot: JSON.stringify(manual(l)), result: JSON.stringify(result), person_name: nameOf(ctx), created_at: now });
  return result;
}
/** The stage of one, and why. */
export function progressOf(ctx: Context, kind: Kind, id: unknown) {
  const item = itemOf(ctx, kind, id);
  if (item.kind === "request") { const r = item.request; return { kind, id: item.id, mode: r.state.mode, automaticStageId: r.automaticStageId, effectiveStageId: r.effectiveStageId, conversion: null }; }
  const { stage: automaticStageId, made } = wentTo(ctx, item.id), { stageMode: mode, stageId } = item.manual;
  return { kind, id: item.id, mode, automaticStageId, effectiveStageId: shown(stagesOf(ctx), stageId ?? automaticStageId), conversion: made ? { actionId: made.action_id, workId: made.job_id, at: iso(made.created_at) } : null };
}

/** One that the business writes down for the first time. */
export function createLead(ctx: Context, args: Args) {
  only(args, [...DETAILS, "catalogRevision", "id", "revision", "stageId", "stageMode"], "Invalid source or fields");
  if (!isId(args.id) || !canAdvance(args.revision)) return refuse("22023", "Invalid opportunity operation");
  stagesSeen(ctx, args.catalogRevision);
  if (args.revision !== 0 || find(ctx, args.id)) refuse("40001", "Opportunity identity used");
  const row = details(ctx, args, null), { stageMode, stageId } = args;
  if ((stageMode !== "automatic" && stageMode !== "manual") || (stageId !== null && typeof stageId !== "string") || (stageMode === "manual") !== (stageId !== null)) refuse("22023", "Invalid initial commercial stage");
  ctx.store.insert("leads", { id: args.id, ...row, stage_id: stageId === null ? null : visible(ctx, stageId), created_at: ctx.now, updated_at: ctx.now });
  return done(ctx, "create", args.id, null);
}

const LEADS = commands({
  "leads.list": { write: false, route: CENTER, run(ctx, args) { within(args, ["status", "stageId", "q", "after", "snapshot"]); return listLeads(ctx, args); } },
  "leads.read": { write: false, route: CENTER, run(ctx, all) {
    const { kind, rest: args } = kindOf(all, "manual"); only(args, ["id"], "Invalid lead query");
    const item = itemOf(ctx, kind, args.id), { items, nextCursor } = historyOf(ctx, kind, item.id);
    return { catalog: catalog(ctx), item, history: items, nextCursor };
  } },
  "leads.history": { write: false, route: CENTER, run(ctx, all) { const { kind, rest: args } = kindOf(all, "manual"); within(args, ["id", "after"]); return historyOf(ctx, kind, itemOf(ctx, kind, args.id).id, args.after); } },

  "leads.create": { write: true, route: CHANGE, run: createLead },
  "leads.update": { write: true, route: CHANGE, run(ctx, args) {
    only(args, [...DETAILS, "id", "revision"], "Invalid source or fields");
    const l = open(seen(ctx, args)), row = details(ctx, args, l), names = Object.keys(row);
    ctx.store.run(`update leads set ${names.map((n) => `${n} = ?`).join(", ")}, revision = revision + 1, updated_at = ? where id = ?`, ...Object.values(row), ctx.now, l.id);
    return done(ctx, "update", l.id, l);
  } },
  "leads.set_stage": { write: true, route: CHANGE, run(ctx, args) {
    only(args, ["catalogRevision", "id", "revision", "stageId"], "Invalid source or fields");
    return setStage(ctx, "set_stage", open(seen(ctx, args)), visible(ctx, args.stageId));
  } },
  "leads.return_auto": { write: true, route: CHANGE, run(ctx, args) {
    only(args, ["catalogRevision", "id", "revision"], "Invalid source or fields");
    return setStage(ctx, "return_auto", open(seen(ctx, args)), null);
  } },
  "leads.archive": { write: true, route: CHANGE, run: (ctx, args) => setArchived(ctx, args, 1) },
  "leads.restore": { write: true, route: CHANGE, run: (ctx, args) => setArchived(ctx, args, 0) },
  /** For good, with its history; one that became a job stays. One that is already gone is fine. */
  "leads.delete": { write: true, route: ["POST", "/api/pro/lead-delete"], run({ store, now }, args) {
    only(args, ["leadId"], "Invalid opportunity");
    const leadId = uuid(args.leadId);
    if (store.one("select 1 x from lead_jobs where lead_id = ?", leadId)) refuse("40001", "Opportunity already converted");
    dropLead(store, now, "manual", leadId);
    store.run("delete from leads where id = ?", leadId);
    return { deleted: true, leadId };
  } },

  "leads.assignees": { write: false, route: CENTER, run({ store, session, owner }) {
    const team = store.all<{ person: string; name: string; email: string; role: string }>("select person, name, email, role from members where active = 1").sort((a, b) => a.name.localeCompare(b.name, "es", { sensitivity: "base" }));
    return [{ userId: owner, name: [...btrim(session.owner!.name)].slice(0, 160).join("") || "Administrador", role: "admin" }, ...team.map((m) => ({ userId: m.person, name: m.name || m.email, role: m.role }))];
  } },
  "leads.assign": { write: true, route: CHANGE, run(ctx, all) {
    const { kind, rest: args } = kindOf(all, "manual"); only(args, ["assigneeId", "id", "revision"], "Invalid assignment");
    const { store } = ctx, wanted = revision(args.revision), who = args.assigneeId === null || args.assigneeId === "" ? null : uuid(args.assigneeId, "Invalid assignment"), { id } = itemOf(ctx, kind, args.id);
    if (who !== null && who !== ctx.owner && !store.one("select 1 x from members where person = ? and active = 1", who)) refuse("22023", "Assignee is not on the team");
    const before = store.one<{ person: string | null; revision: number }>("select person, revision from lead_assignments where kind = ? and lead_id = ?", kind, id);
    if ((before?.revision ?? 0) !== wanted) refuse("40001", "Assignment changed");
    store.run("insert into lead_assignments(kind, lead_id, person, updated_at) values(?, ?, ?, ?) on conflict(kind, lead_id) do update set person = excluded.person, revision = revision + 1, updated_at = excluded.updated_at", kind, id, who, ctx.now);
    event(ctx, "assign", entity(kind, "_assignment"), id, before ? { assigneeId: before.person } : null, { assigneeId: who, revision: wanted + 1 }, ctx.id);
    return { kind, id, assigneeId: who, revision: wanted + 1 };
  } },

  "followups.read": { write: false, route: FOLLOW, run(ctx, all) {
    const { kind, rest: args } = kindOf(all, "manual"); only(args, ["leadId"], "Invalid follow-up");
    const item = itemOf(ctx, kind, args.leadId), { items, nextCursor } = past(ctx, entity(kind, "_followup"), item.id, null);
    return { followup: followupOut(followupOf(ctx, kind, item.id), kind, item.id), canWrite: kind === "request" || canWrite(ctx, item), history: items, nextCursor };
  } },
  "followups.history": { write: false, route: FOLLOW, run(ctx, all) { const { kind, rest: args } = kindOf(all, "manual"); within(args, ["leadId", "after"]); return past(ctx, entity(kind, "_followup"), itemOf(ctx, kind, args.leadId).id, args.after); } },
  /** What has a day and is still to be done, the oldest first. */
  "followups.upcoming": { write: false, route: FOLLOW, run({ store, now }, args) {
    within(args, ["after", "snapshot"]);
    const { after = null, snapshot = null } = args, today = dayInCostaRica(now);
    if ((after === null) !== (snapshot === null)) refuse("22023", "Invalid pagination snapshot");
    paging(after, snapshot);
    type Due = Followup & { id: string; title: string; client_name: string };
    const all = store.all<Due>(`select f.*, l.id as id, l.title as title, c.name as client_name from lead_followups f join leads l on l.id = f.lead_id and l.archived = 0 join clients c on c.id = l.client_id and c.archived = 0 where f.kind = 'manual' and f.status = 'open' and f.due is not null
      union all select f.*, r.id, r.service, r.client_name from lead_followups f join requests r on r.id = f.lead_id left join request_shelf s on s.request_id = r.id left join clients c on c.id = 'reservation-' || r.client where f.kind = 'request' and f.status = 'open' and f.due is not null and coalesce(s.archived, 0) = 0 and coalesce(c.archived, 0) = 0
      order by due, kind, id`);
    const fingerprint = token([today, all.map((f) => [f.kind, f.id, f.due, f.revision, f.title, f.client_name])]), { page, nextCursor } = pageOf(all, after, snapshot, fingerprint);
    return {
      fingerprint, asOfDayCR: today, summary: { open: all.length, overdue: all.filter((f) => f.due! < today).length, today: all.filter((f) => f.due === today).length },
      items: page.map((f) => ({ kind: f.kind, id: f.id, dueDate: f.due, note: f.note, status: f.status, revision: f.revision, updatedAt: iso(f.updated_at), title: f.title, clientName: f.client_name })), nextCursor,
    };
  } },
  "followups.save": { write: true, route: FOLLOWED, run(ctx, all) {
    const { kind, rest: args } = kindOf(all, "manual"); only(args, ["dueDate", "leadId", "note", "revision"], "Invalid follow-up fields");
    if (!isId(args.leadId) || !canAdvance(args.revision) || !isPlain(args.note, 16_000) || size(btrim(args.note)) > 1000) return refuse("22023", "Invalid follow-up");
    const due = day(args.dueDate), note = btrim(args.note), { id, f } = followupFor(ctx, kind, args);
    ctx.store.run("insert into lead_followups(kind, lead_id, due, note, updated_at) values(?, ?, ?, ?, ?) on conflict(kind, lead_id) do update set due = excluded.due, note = excluded.note, revision = revision + 1, updated_at = excluded.updated_at", kind, id, due, note, ctx.now);
    return followed(ctx, "save", kind, id, f);
  } },
  "followups.complete": { write: true, route: FOLLOWED, run: (ctx, args) => closeFollowup(ctx, args, "open") },
  "followups.reopen": { write: true, route: FOLLOWED, run: (ctx, args) => closeFollowup(ctx, args, "done") },

  /** Only those of requests, also of the ones put away, as their panel reads them (pro_request_followups_upcoming). */
  "followups.requests_upcoming": { write: false, route: ["GET", "/api/pro/request-followups"], run({ store }, args) {
    within(args, ["after"]);
    const after = args.after === undefined ? null : uuid(args.after, "Invalid follow-up cursor");
    const from = after === null ? null : store.one<{ due: string }>("select due from lead_followups where kind = 'request' and lead_id = ? and due is not null", after) ?? refuse("22023", "Invalid follow-up cursor");
    const rows = store.all<Followup & { service: string; client_name: string }>(`select f.*, r.service, r.client_name from lead_followups f join requests r on r.id = f.lead_id where f.kind = 'request' and f.status = 'open' and f.due is not null${from ? " and (f.due, f.lead_id) > (?, ?)" : ""} order by f.due, f.lead_id limit 21`, ...(from ? [from.due, after!] : []));
    return { items: rows.slice(0, 20).map((f) => ({ ...followupOut(f, "request", f.lead_id), service: f.service, clientName: f.client_name })), nextCursor: rows.length > 20 ? rows[19].lead_id : null };
  } },

  /** What the screen shows before an opportunity becomes a job; if it already did, which one. */
  "leads.job": { write: false, route: WORK, run(ctx, args) {
    only(args, ["leadId"], "Invalid opportunity");
    const l = need(ctx, args.leadId), made = mapping(ctx, l.id);
    if (!made && (l.archived || l.client_archived)) refuse("40001", "Restore the opportunity and customer before converting");
    return { source: { leadId: l.id, leadRevision: l.revision, clientId: l.client_id }, client: { id: l.client_id, name: l.client_name, archived: l.client_archived === 1 }, service: l.title, mapping: made };
  } },
  "leads.convert": { write: true, route: ["POST", "/api/pro/manual-lead-work"], run(ctx, args) {
    only(args, ["leadId", "leadRevision", "workId"], "Invalid conversion");
    return convertLead(ctx, args.leadId, args.leadRevision, args.workId, ctx.id);
  } },
  /** Where one goes by itself (opportunity.ts), and the job that came out of it. */
  "leads.progress": { write: false, route: ["GET", "/api/pro/lead-commercial-progress"], run(ctx, args) { only(args, ["id", "kind"], "Invalid lead"); return progressOf(ctx, kindOf(args).kind, args.id); } },
  /** Those of one page of the list, each with its day. */
  "followups.many": { write: false, route: FOLLOW, run(ctx, args) {
    only(args, ["ids"], "Invalid opportunities"); const { ids } = args;
    if (!Array.isArray(ids) || ids.length > 20) return refuse("22023", "Invalid opportunities");
    return { items: ids.map((id) => followupOf(ctx, "manual", uuid(id))).filter((f) => f !== undefined).map((f) => ({ leadId: f.lead_id, dueDate: f.due, note: f.note, status: f.status })) };
  } },
});
export const leads = commercial(LEADS);
export const privateLeads = {
  ...privately(LEADS, "/api/pro/lead-private-core", "leads.list", "leads.read", "leads.history", "leads.create", "leads.update", "leads.set_stage", "leads.return_auto", "leads.archive", "leads.restore"),
  ...privately(LEADS, "/api/pro/lead-private-work", "leads.job", "leads.convert"),
};

/**
 * What the screen of requests asks of the quotes of the public tool (pro_private_lead_quote_*). Those quotes are not in the object, and a business that has them waits
 * (transfer.ts): here there are none, and what is said is who may issue one and for whom.
 */
const QUOTED = ["GET", "/api/pro/lead-private-quotes"] as const;
export const leadQuotes = commands({
  "lead_quotes.capability": { write: false, route: QUOTED, run({ session }, args) {
    only(args, [], "Invalid query");
    return session.owner?.professional && !session.owner.banned ? { issuerKind: "professional", canCreateLegacy: true, reason: null } : { issuerKind: null, canCreateLegacy: false, reason: "issuer_required" };
  } },
  "lead_quotes.context": { write: false, route: QUOTED, run(ctx, args) {
    only(args, ["leadId"], "Invalid opportunity");
    const l = need(ctx, args.leadId); if (l.archived) refuse("40001", "Restore the opportunity before creating a quote");
    const c = ctx.store.one<{ email: string; phone: string; identification: string | null; address: string | null; trade_name: string | null }>("select email, phone, identification, address, trade_name from clients where id = ? and archived = 0", l.client_id) ?? refuse("40001", "Choose an active private customer");
    return { source: { leadId: l.id, leadRevision: l.revision, clientId: l.client_id }, client: { id: l.client_id, name: l.client_name, email: c.email, phone: c.phone, identification: c.identification, address: c.address, tradeName: c.trade_name }, title: l.title, currency: "CRC" };
  } },
  "lead_quotes.list": { write: false, route: QUOTED, run(ctx, args) {
    within(args, ["leadId", "after"]); need(ctx, args.leadId);
    return args.after === undefined ? { items: [], nextCursor: null } : refuse("40001", "Quotation cursor changed");
  } },
});

/**
 * What "Cotizar" of an opportunity needs: whose it is and where the quote comes from (pro_lead_quick_quote_context, which does not ask for a public profile). The product of
 * the catalogue that looks most like the service is added by whoever asks: the catalogue stays in the database (database-sales.ts).
 */
export const quickQuote = commands({
  "leads.quick_quote": { write: false, route: ["GET", "/api/pro/lead-quick-quote"], run(ctx, all) {
    const { kind, rest: args } = kindOf(all); only(args, ["id"], "Invalid lead");
    const id = uuid(args.id, "Invalid lead"), person = (clientId: string) => ctx.store.one<{ id: string; name: string; archived: number }>("select id, name, archived from clients where id = ?", clientId);
    let service: string, archived: boolean, client: ReturnType<typeof person>, source: { kind: "manual"; id: string; revision: number } | { kind: "work"; id: string } | null = null;
    if (kind === "manual") {
      const l = need(ctx, id);
      service = btrim(l.project_type) || btrim(l.title); client = person(l.client_id); archived = l.archived === 1; source = { kind: "manual", id: l.id, revision: l.revision };
    } else {
      const r = requestOf(ctx, id) ?? refuse("P0002", "Request unavailable"), job = r.job_id === null ? undefined : jobOf(ctx, r.job_id), live = job && !job.cancelled ? job : null;
      service = btrim(r.service); client = person(live ? live.client_id : clientIdOf(r)); archived = shelfOf(ctx, r.id)?.archived === 1; if (live) source = { kind: "work", id: live.id };
    }
    return { kind, id, service, clientId: client?.id ?? null, clientName: client?.name ?? null, source, blocked: archived ? "archived" : !client ? "no_client" : client.archived === 1 ? "client_archived" : null };
  } },
});
