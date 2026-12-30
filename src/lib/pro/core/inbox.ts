import { put, type ClientRow } from "./clients";
import { commands, event, type Args, type Context } from "./command";
import { refuse } from "./errors";
import { btrim, day, isId, isObject, isPlain, only, size, uuid } from "./input";
import { createLead, progressOf, setArchived } from "./leads";
import { md5 } from "./md5";
import { canAdvance, catalog, entity, itemOf, kindOf, pageOf, paging, past, sourcesOf, stagesRevision, wentTo, within, type Kind } from "./opportunity";
import { aliases, channels, chosen, originOf, originRows, setOrigin } from "./origins";
import { dayInCostaRica, iso, token } from "./store";

// The list of the screen of requests: what is to be seen now, what was put off until a day and what was put away; how many became a job; and the ones that are brought from
// a file (pro_lead_inbox_*, pro_lead_snooze_* and pro_lead_import_*). Nothing is run when the day of one comes: it is seen again because of the day that it is.

const DAY = 86_400_000;
type Snooze = { kind: Kind; lead_id: string; until: string; note: string; active: number; revision: number; updated_at: number };
const snoozeRow = (ctx: Context, kind: Kind, id: string) => ctx.store.one<Snooze>("select * from lead_snoozes where kind = ? and lead_id = ?", kind, id);
const away = (ctx: Context, s: Snooze | undefined) => !!s && s.active === 1 && s.until > dayInCostaRica(ctx.now);
const snoozeOut = (ctx: Context, s: Snooze | undefined, kind: Kind, id: string) => ({ kind, id, revision: s?.revision ?? 0, active: s?.active === 1, until: s?.active ? s.until : null, note: s?.active ? s.note : "", snoozed: away(ctx, s), updatedAt: s ? iso(s.updated_at) : null });
/** Line ends and tabs may be in a note; what cannot be seen may not. */
const HIDDEN = /[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f-\u009f]/, CONTROL = /[\u0000-\u001f\u007f-\u009f]/;

/** `until` and `note`: only when it is put off. */
function setSnooze(ctx: Context, action: "snooze" | "wake", kind: Kind, args: Args, next: { until: string; note: string } | null) {
  const { store, now } = ctx, item = itemOf(ctx, kind, args.id), { id } = item, s = snoozeRow(ctx, kind, id), before = snoozeOut(ctx, s, kind, id);
  if (before.revision !== args.revision) refuse("40001", "Snooze changed");
  if (next) {
    if (item.kind === "manual" ? item.manual.archived : item.preference.archived) refuse("40001", "Restore before snoozing");
    if (next.until <= dayInCostaRica(now) || next.until > dayInCostaRica(now + 366 * DAY)) refuse("22023", "Snooze date must be after today and within a year");
    store.run("insert into lead_snoozes(kind, lead_id, until, note, active, revision, updated_at) values(?, ?, ?, ?, 1, 1, ?) on conflict(kind, lead_id) do update set until = excluded.until, note = excluded.note, active = 1, revision = revision + 1, updated_at = excluded.updated_at", kind, id, next.until, next.note, now);
  } else {
    if (!before.active) refuse("40001", "Lead is not snoozed");
    store.run("update lead_snoozes set active = 0, revision = revision + 1, updated_at = ? where kind = ? and lead_id = ?", now, kind, id);
  }
  const snooze = snoozeOut(ctx, snoozeRow(ctx, kind, id), kind, id);
  event(ctx, action, entity(kind, "_snooze"), id, before, snooze, ctx.id);
  return { action, snooze, before };
}

/** All of them, put away or not, each with what the filters look at. */
function everyone(ctx: Context, q: unknown) {
  const { store } = ctx, snoozes = new Map(store.all<Snooze>("select * from lead_snoozes").map((s) => [`${s.kind}:${s.lead_id}`, s]));
  const service = new Map<string, string>([
    ...store.all<{ id: string; title: string; project_type: string }>("select id, title, project_type from leads").map((l) => [`manual:${l.id}`, btrim(l.project_type) || btrim(l.title)] as const),
    ...store.all<{ id: string; service: string }>("select id, service from requests").map((r) => [`request:${r.id}`, btrim(r.service)] as const),
  ]);
  const some = (status: "active" | "archived") => sourcesOf(ctx, status, q, null, undefined, true).sources.map((s) => {
    const key = `${s.kind}:${s.id}`, z = snoozes.get(key), snoozed = away(ctx, z);
    return { ...s, key, archived: status === "archived", snoozed, box: status === "archived" ? "archived" : snoozed ? "snoozed" : "active", service: service.get(key) ?? "", day: dayInCostaRica(s.at), snoozeRevision: z?.revision ?? 0 };
  });
  return [...some("active"), ...some("archived")];
}
type Seen = ReturnType<typeof everyone>[number];
const later = (a: Seen, b: Seen) => b.at - a.at || (a.kind < b.kind ? -1 : a.kind > b.kind ? 1 : a.id < b.id ? 1 : -1);
const byStage = (stages: { id: string }[], rows: Seen[]) => stages.map(({ id }) => ({ stageId: id, count: rows.filter((r) => r.stage === id).length }));
function between(from: unknown, to: unknown): { from: string | null; to: string | null } {
  const a = day(from ?? null), b = day(to ?? null);
  return a !== null && b !== null && a > b ? refuse("22023", "Invalid period") : { from: a, to: b };
}

// ---- From a file
const FIELDS = ["address", "channel", "description", "email", "name", "phone", "projectType", "service"] as const, ROWS = 200;
type FileRow = Record<(typeof FIELDS)[number], string>;
type Analysis = { row: number; status: "new" | "existing_client" | "duplicate" | "error"; errors: string[]; name: string; service: string; client: { id: string; name: string; archived: boolean } | null; channel: { id: string; revision: number } | null };
const cut = (v: string) => [...v].slice(0, 160).join(""), digits = (v: string) => v.replace(/[^0-9]/g, "");
/** Without the 506 of Costa Rica, so that the same number written in two ways is one. */
const phoneKey = (v: string) => { const d = digits(v); return d.length === 11 && d.startsWith("506") ? d.slice(3) : d.length >= 8 && d.length <= 15 ? d : ""; };
function fileRows(v: unknown): FileRow[] {
  if (!Array.isArray(v) || v.length < 1 || v.length > ROWS) return refuse("22023", "Invalid import rows");
  return v.map((r) => {
    if (!isObject(r) || Object.keys(r).sort().join() !== FIELDS.join() || Object.values(r).some((x) => typeof x !== "string")) return refuse("22023", "Invalid import row");
    const f = Object.fromEntries(Object.entries(r as FileRow).map(([k, x]) => [k, btrim(x)])) as FileRow; return { ...f, email: f.email.toLowerCase() };
  });
}
/** What each row would do, only against the clients and the requests of this business. */
function analyze(ctx: Context, rows: FileRow[]): Analysis[] {
  const { store } = ctx, emails = new Map<string, Kept>(), phones = new Map<string, Kept>(), seenEmails = new Set<string>(), seenPhones = new Set<string>(), all = channels(ctx).filter((c) => !c.archived).sort((a, b) => Number(b.builtin) - Number(a.builtin));
  type Kept = { id: string; name: string; email: string; phone: string; archived: number };
  for (const c of store.all<Kept>("select id, name, email, phone, archived from clients order by archived, position")) {
    const e = btrim(c.email).toLowerCase(), p = phoneKey(c.phone); if (e && !emails.has(e)) emails.set(e, c); if (p && !phones.has(p)) phones.set(p, c);
  }
  const open = new Set([
    ...store.all<{ client_id: string; title: string }>("select client_id, title from leads where archived = 0").map((l) => `${l.client_id} ${btrim(l.title).toLowerCase()}`),
    ...store.all<{ client: string; service: string }>("select r.client, r.service from requests r left join request_shelf s on s.request_id = r.id where coalesce(s.archived, 0) = 0").map((r) => `reservation-${r.client} ${btrim(r.service).toLowerCase()}`),
  ]);
  return rows.map((r, n) => {
    const errors: string[] = [], wrong = (yes: boolean, code: string) => { if (yes) errors.push(code); };
    if (!r.name) errors.push("name_required"); else wrong(size(r.name) > 160, "name_too_long");
    if (!r.service) errors.push("service_required"); else wrong(size(r.service) > 160, "service_too_long");
    wrong(!r.email && !r.phone, "contact_required");
    const badEmail = !!r.email && (size(r.email) > 254 || !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(r.email)), badPhone = !!r.phone && (size(r.phone) > 30 || !/^[+0-9 ().-]+$/.test(r.phone) || digits(r.phone).length < 8 || digits(r.phone).length > 15);
    wrong(badEmail, "email_invalid"); wrong(badPhone, "phone_invalid"); wrong(size(r.projectType) > 80, "project_type_too_long"); wrong(size(r.address) > 500, "address_too_long"); wrong(size(r.description) > 2000, "description_too_long");
    wrong([r.name, r.email, r.phone, r.service, r.projectType, r.channel, r.address].some((v) => CONTROL.test(v)) || HIDDEN.test(r.description), "invalid_characters");
    const email = badEmail ? "" : r.email, phone = badPhone ? "" : phoneKey(r.phone);
    wrong((!!email && seenEmails.has(email)) || (!!phone && seenPhones.has(phone)), "duplicate_in_file"); if (email) seenEmails.add(email); if (phone) seenPhones.add(phone);
    const channel = r.channel ? all.find((c) => aliases(c.id, c.name, c.customName).includes(r.channel.toLowerCase())) : undefined; wrong(!!r.channel && !channel, "channel_unknown");
    const c = (email && emails.get(email)) || (phone && phones.get(phone)) || null; wrong(c?.archived === 1, "client_archived");
    const status = errors.length ? "error" : !c ? "new" : open.has(`${c.id} ${r.service.toLowerCase()}`) ? "duplicate" : "existing_client";
    return { row: n + 1, status, errors, name: cut(r.name), service: cut(r.service), client: c && { id: c.id, name: c.name, archived: c.archived === 1 }, channel: channel ? { id: channel.id, revision: channel.revision } : null };
  });
}
const summary = (rows: Analysis[]) => { const n = (s: Analysis["status"]) => rows.filter((r) => r.status === s).length; return { total: rows.length, new: n("new"), existingClient: n("existing_client"), duplicate: n("duplicate"), error: n("error") }; };
/** The name of each thing that a file makes, always the same for the same file (pro_lead_import_uuid): by it, undoing knows what was touched later. */
const child = (id: string, what: "client" | "lead" | "parent" | "core" | "archive", row: number) => { const h = md5(`${id}:${what}:${row}`); return `${h.slice(0, 8)}-${h.slice(8, 12)}-4${h.slice(13, 16)}-${"89ab"[parseInt(h.slice(16, 18), 16) % 4]}${h.slice(17, 20)}-${h.slice(20)}`; };
type Import = { id: string; file_name: string; total_rows: number; created_leads: number; created_clients: number; reused_clients: number; skipped_duplicates: number; revision: number; undone_at: number | null; archived_on_undo: number | null; created_at: number };
const importOf = (ctx: Context, id: string) => ctx.store.one<Import>("select * from lead_imports where id = ?", id);
const importOut = (ctx: Context, i: Import) => ({
  id: i.id, fileName: i.file_name, totalRows: i.total_rows, createdLeads: i.created_leads, createdClients: i.created_clients, reusedClients: i.reused_clients, skippedDuplicates: i.skipped_duplicates, revision: i.revision,
  createdAt: iso(i.created_at), undoneAt: i.undone_at === null ? null : iso(i.undone_at), archivedOnUndo: i.archived_on_undo, activeLeads: ctx.store.one<{ n: number }>("select count(*) n from lead_import_rows x join leads l on l.id = x.lead_id where x.import_id = ? and l.archived = 0", i.id)!.n,
});

const READ = ["GET", "/api/pro/lead-inboxes"] as const, WRITE = ["POST", "/api/pro/lead-inboxes"] as const;
export const inbox = commands({
  "inbox.list": { write: false, route: READ, run(ctx, args) {
    within(args, ["box", "stageId", "q", "service", "channelId", "from", "to", "after", "snapshot", "assignee"]);
    const { box = "active", stageId = null, q = "", service = "", channelId = null, after = null, snapshot = null, assignee = null } = args, all = catalog(ctx), { from, to } = between(args.from, args.to);
    if ((box !== "active" && box !== "snoozed" && box !== "archived") || !isPlain(service, 160) || (after === null) !== (snapshot === null) || (stageId !== null && !all.stages.some((s) => s.id === stageId))) return refuse("22023", "Invalid inbox query");
    const known = channels(ctx); if (channelId !== null && channelId !== "unspecified" && !known.some((c) => c.id === channelId)) refuse("22023", "Invalid attribution filter");
    const who = assignee === null || assignee === "unassigned" ? null : uuid(assignee, "Invalid assignee"), wanted = btrim(service).toLowerCase(); paging(after, snapshot);
    const origins = originRows(ctx), given = new Map(ctx.store.all<{ kind: string; lead_id: string; person: string | null; revision: number }>("select kind, lead_id, person, revision from lead_assignments").map((a) => [`${a.kind}:${a.lead_id}`, a])), base = everyone(ctx, q);
    const filtered = base.filter((r) => (!wanted || r.service.toLowerCase() === wanted) && (channelId === null || (origins.get(r.key)?.channel_id ?? "unspecified") === channelId) && (from === null || r.day >= from) && (to === null || r.day <= to) && (assignee === null || (given.get(r.key)?.person ?? null) === who));
    const sources = filtered.filter((r) => r.box === box).sort(later), count = (b: string) => filtered.filter((r) => r.box === b).length;
    const snapshotToken = token([assignee, box, stageId, q, wanted, channelId, from, to, dayInCostaRica(ctx.now), all, known, sources.map((r) => [r.key, r.at, r.stage, r.mark, origins.get(r.key) ?? null, r.snoozeRevision])]);
    const { page, nextCursor } = pageOf(sources.filter((r) => stageId === null || r.stage === stageId), after, snapshot, snapshotToken);
    // One name for each service, whatever its capital letters.
    const services = new Map<string, string>(); for (const { service: s } of base) if (s) { const k = s.toLowerCase(), there = services.get(k); if (there === undefined || s.localeCompare(there, "es") < 0) services.set(k, s); }
    return {
      page: { catalog: all, items: page.map((r) => itemOf(ctx, r.kind, r.id)), counts: byStage(all.stages, sources), nextCursor, snapshotToken },
      stages: page.map((r) => progressOf(ctx, r.kind, r.id)), context: page.map((r) => originOf(ctx, r.kind, r.id)), snoozes: page.map((r) => snoozeOut(ctx, snoozeRow(ctx, r.kind, r.id), r.kind, r.id)),
      assignments: Object.fromEntries(page.map((r) => [r.key, { assigneeId: given.get(r.key)?.person ?? null, revision: given.get(r.key)?.revision ?? 0 }])),
      inboxes: { active: count("active"), snoozed: count("snoozed"), archived: count("archived"), imports: ctx.store.one<{ n: number }>("select count(*) n from lead_imports")!.n, stages: byStage(all.stages, filtered.filter((r) => r.box === "active")) },
      services: [...services.entries()].sort(([a], [b]) => a.localeCompare(b, "es")).slice(0, 100).map(([, name]) => name),
    };
  } },
  "inbox.snooze_read": { write: false, route: READ, run(ctx, all) {
    const { kind, rest } = kindOf(all); only(rest, ["id"], "Invalid lead");
    const { id } = itemOf(ctx, kind, rest.id); return { snooze: snoozeOut(ctx, snoozeRow(ctx, kind, id), kind, id), history: past(ctx, entity(kind, "_snooze"), id, null).items };
  } },
  "inbox.snooze": { write: true, route: WRITE, run(ctx, all) {
    const { kind, rest: args } = kindOf(all); only(args, ["id", "note", "revision", "until"], "Invalid snooze fields");
    if (!isId(args.id) || !canAdvance(args.revision) || typeof args.until !== "string" || !isPlain(args.note, 16_000)) return refuse("22023", "Invalid snooze action");
    const until = day(args.until)!, note = btrim(args.note); if (size(note) > 500 || HIDDEN.test(note)) refuse("22023", "Invalid snooze note");
    return setSnooze(ctx, "snooze", kind, args, { until, note });
  } },
  "inbox.wake": { write: true, route: WRITE, run(ctx, all) {
    const { kind, rest: args } = kindOf(all); only(args, ["id", "revision"], "Invalid snooze fields");
    if (!isId(args.id) || !canAdvance(args.revision)) refuse("22023", "Invalid snooze action");
    return setSnooze(ctx, "wake", kind, args, null);
  } },
  /** How many arrived between two days, and how many of them became a job. */
  "inbox.funnel": { write: false, route: READ, run(ctx, args) {
    only(args, ["from", "to"], "Invalid funnel period");
    const { from, to } = between(args.from, args.to); if (from === null || to === null || Date.parse(to) - Date.parse(from) > 3660 * DAY) return refuse("22023", "Invalid funnel period");
    const all = catalog(ctx), rows = everyone(ctx, "").filter((r) => r.day >= from && r.day <= to), open = rows.filter((r) => !r.archived), received = rows.length;
    const made = (r: Seen) => (r.kind === "manual" ? wentTo(ctx, r.id).made !== null : !!ctx.store.one("select 1 x from requests q join jobs j on j.id = q.job_id where q.id = ? and j.cancelled = 0", r.id)), converted = rows.filter(made).length;
    return {
      from, to, catalog: all, received, manual: rows.filter((r) => r.kind === "manual").length, request: rows.filter((r) => r.kind === "request").length, open: open.length, snoozed: open.filter((r) => r.snoozed).length, archived: received - open.length,
      converted, conversionRate: received ? Math.floor((converted * 2000 + received) / (2 * received)) / 10 : null, stages: byStage(all.stages, open),
    };
  } },

  "inbox.imports": { write: false, route: READ, run(ctx, args) {
    within(args, ["after"]); const { store } = ctx, from = args.after === undefined ? null : store.one<Import>("select * from lead_imports where id = ?", uuid(args.after)) ?? refuse("40001", "Import history changed");
    const rows = store.all<Import>(`select * from lead_imports${from ? " where (created_at, id) < (?, ?)" : ""} order by created_at desc, id desc limit 21`, ...(from ? [from.created_at, from.id] : []));
    return { items: rows.slice(0, 20).map((i) => importOut(ctx, i)), nextCursor: rows.length > 20 ? rows[19].id : null, total: store.one<{ n: number }>("select count(*) n from lead_imports")!.n };
  } },
  "inbox.preview": { write: false, route: WRITE, run(ctx, args) { only(args, ["rows"], "Invalid import rows"); const rows = analyze(ctx, fileRows(args.rows)); return { rows, summary: summary(rows) }; } },
  /** All of the file or nothing. */
  "inbox.import": { write: true, route: WRITE, run(ctx, args) {
    only(args, ["fileName", "rows"], "Invalid import fields");
    const { store, now, id } = ctx, name = typeof args.fileName === "string" ? btrim(args.fileName) : ""; if (!name || size(name) > 160 || CONTROL.test(name)) refuse("22023", "Invalid file name");
    const rows = fileRows(args.rows), analysis = analyze(ctx, rows);
    if (importOf(ctx, id)) refuse("40001", "Import identity used");
    if (analysis.some((a) => a.errors.some((e) => e !== "channel_unknown" && e !== "client_archived"))) refuse("22023", "Import has invalid rows");
    if (analysis.some((a) => a.errors.length)) refuse("40001", "Import data changed; review the preview");
    const made = analysis.filter((a) => a.status === "new").map((a): ClientRow => { const r = rows[a.row - 1]; return { id: child(id, "client", a.row), name: r.name, email: r.email, phone: r.phone, notes: "", archived: false }; });
    if (made.length) put(ctx, made);
    const { existingClient: reused, duplicate: skipped } = summary(analysis);
    store.insert("lead_imports", { id, file_name: name, total_rows: rows.length, created_leads: made.length + reused, created_clients: made.length, reused_clients: reused, skipped_duplicates: skipped, created_at: now });
    const catalogRevision = stagesRevision(ctx);
    for (const a of analysis) {
      const r = rows[a.row - 1], client = a.client?.id ?? child(id, "client", a.row), leadId = a.status === "duplicate" ? null : child(id, "lead", a.row);
      if (leadId) {
        createLead({ ...ctx, id: child(id, "core", a.row) }, { id: leadId, revision: 0, catalogRevision, clientId: client, title: r.service, description: r.description, address: r.address, sourceLabel: "", forecast: { projectType: r.projectType, expectedStart: null, currency: "CRC", revenueCents: null, budgetCents: null, profitCents: null }, stageMode: "automatic", stageId: null });
        if (a.channel) { const c = chosen(ctx, a.channel.id, a.channel.revision); setOrigin({ ...ctx, id: child(id, "parent", a.row) }, "assign", "manual", leadId, 0, () => c.id); }
      }
      store.insert("lead_import_rows", { import_id: id, row_number: a.row, status: a.status === "new" ? "created" : a.status, lead_id: leadId, client_id: client, client_created: a.status === "new" ? 1 : 0 });
    }
    return { action: "import", import: importOut(ctx, importOf(ctx, id)!), summary: summary(analysis) };
  } },
  /** Only what nobody touched is put away, and nothing is deleted: the clients stay. */
  "inbox.undo_import": { write: true, route: WRITE, run(ctx, args) {
    only(args, ["importId", "revision"], "Invalid import fields");
    if (!isId(args.importId) || !canAdvance(args.revision) || args.revision < 1) return refuse("22023", "Invalid undo");
    const { store, now, id } = ctx, i = importOf(ctx, args.importId) ?? refuse("P0002", "Import unavailable"); let archived = 0;
    if (i.revision !== args.revision || i.undone_at !== null) refuse("40001", "Import changed");
    for (const { lead_id, row_number } of store.all<{ lead_id: string; row_number: number }>("select lead_id, row_number from lead_import_rows where import_id = ? and lead_id is not null order by row_number", i.id)) {
      const untouched = store.one(`select 1 x from leads l where l.id = ? and l.archived = 0 and l.revision = 1 and not exists(select 1 from lead_jobs where lead_id = l.id) and not exists(select 1 from lead_followups where kind = 'manual' and lead_id = l.id)
        and not exists(select 1 from lead_snoozes where kind = 'manual' and lead_id = l.id) and not exists(select 1 from events where entity = 'lead_origin' and entity_id = l.id and id <> ?)`, lead_id, child(i.id, "parent", row_number));
      if (untouched) { setArchived({ ...ctx, id: child(id, "archive", row_number) }, { id: lead_id, revision: 1 }, 1); archived++; }
    }
    store.run("update lead_imports set undone_at = ?, undo_action_id = ?, archived_on_undo = ?, revision = revision + 1 where id = ?", now, id, archived, i.id);
    return { action: "undo_import", import: importOut(ctx, importOf(ctx, i.id)!), archived };
  } },
});
