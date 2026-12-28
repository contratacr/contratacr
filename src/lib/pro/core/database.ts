import type { createAdminClient } from "@/lib/supabase/admin";
import { askCore, type CoreResult } from "./client";
import type { Needs } from "./session";
import { sessionToday } from "./session-today";

/**
 * The client of the database that the routes of /api/pro have in hand, with the switch on: what each function answers, from the object, in the same words. That way a
 * route checks what arrives and says what happened exactly as today. Whatever is not here is refused: with the switch on, nobody reads or writes the rows that stayed
 * behind. Which routes come here is in routes.ts.
 */
type Db = ReturnType<typeof createAdminClient>;
type Json = Record<string, unknown>;
type Result = { data: unknown; error: { code: string; message: string; hint?: string } | null };
type Ask = (command: string, args?: Json, more?: { id?: string; needs?: Needs; owner?: string }) => Promise<CoreResult>;
type Work = { owner: string; ask: Ask; today: Db };

const no = (message = "Not in the business yet"): Result => ({ data: null, error: { code: "XX000", message } });
const yes = (data: unknown): Result => ({ data, error: null });
const HOURS: Needs = { hours: true };
const HINT: Record<string, string> = { "Storage quota exceeded": "pro_file_quota" };
/** The object says that an answer is a repeated one; most of the functions do not, and their screens do not expect it. */
const quiet = (value: unknown) => { if (!value || typeof value !== "object" || Array.isArray(value)) return value; const { replayed: _, ...rest } = value as Json; return rest; };
function told(r: CoreResult, shape: (v: Json) => unknown = quiet): Result {
  if (r.ok) return yes(shape(r.value as Json));
  if (r.code === "signed_out") return { data: null, error: { code: "42501", message: r.message } };
  return r.code === "unavailable" ? no(r.message) : { data: null, error: { code: r.code, message: r.message, ...(HINT[r.message] ? { hint: HINT[r.message] } : {}) } };
}
/** Where the function answers nothing, and the route says that it is not there. */
const orNull = (r: CoreResult, shape?: (v: Json) => unknown): Result => (!r.ok && r.code === "P0002" ? yes(null) : told(r, shape));
/** What was not said is not sent. */
const given = (args: Json) => Object.fromEntries(Object.entries(args).filter(([, v]) => v !== null && v !== undefined));
const input = (v: unknown) => (v ?? {}) as Json & { action: string; actionId: string };

/** A change whose name is in `action` and whose key is in `actionId`. */
const change = (names: Record<string, string>, needs?: Needs, shape?: (v: Json) => unknown) => async ({ ask }: Work, p: Json): Promise<Result> => {
  const { action, actionId, ...args } = input(p.p_input);
  return Object.hasOwn(names, action) ? told(await ask(names[action], args, { id: actionId, needs }), shape) : no();
};
const prefixed = (prefix: string, ...actions: string[]) => Object.fromEntries(actions.map((a) => [a, `${prefix}.${a}`]));

/**
 * What is of a request, by its number. A business finds its own; for whoever asked it, nothing outside says yet of which business it is (docs/infra/negocio-en-objetos.md,
 * section 6): then it is not known, and it is never said that it is not there.
 */
const ofRequest = (r: CoreResult): Result => (!r.ok && (r.code === "P0002" || r.code === "42501") ? no("It is not known of which business it is") : told(r));

type Rpc = (work: Work, p: Json) => Promise<Result>;
const REVISION = (v: Json) => v.revision;
const RPC: Record<string, Rpc> = {
  // Clients.
  pro_catalog_page: async ({ ask }, p) => (p.p_kind === "clients" ? told(await ask("clients.page", { q: p.p_search, filter: p.p_filter, after: p.p_after }), ({ revision: _, ...v }) => v) : no()),
  pro_client_history: async ({ ask }, p) => told(await ask("clients.jobs", { id: p.p_client }), (v) => ({ ...v, quotes: [], quoteLinks: [] })),
  pro_client_history_page: async ({ ask }, p) => told(await ask("clients.history", given({ id: p.p_client, after: p.p_after }))),
  pro_client_timeline_sources: async ({ ask }, p) => told(await ask("clients.timeline", { id: p.p_client, afterAt: p.p_after_at, afterKey: p.p_after_key, limit: p.p_limit })),
  pro_client_write_record: async ({ ask }, p) => { const v = p.p_input as Json & { rows: unknown[] }; return told(await ask("clients.save", { mode: v.clientWriteMode, revision: v.revision, row: v.rows[0] }, { id: v.clientActionId as string })); },
  pro_mutate_catalog: async ({ ask }, p) => (p.p_kind === "clients" ? told(await ask("clients.save_many", { importing: p.p_importing, revision: p.p_revision, rows: p.p_rows }), REVISION) : no()),

  // The agenda.
  pro_agenda_item: async ({ ask }, p) => orNull(await ask("agenda.item", { id: p.p_id })),
  pro_agenda_page: async ({ ask }, p) => told(await ask("agenda.page", given({ day: p.p_day, month: p.p_month, mode: p.p_mode, q: p.p_search, after: p.p_after }))),
  pro_patch_core: async ({ ask }, p) => {
    const row = p.p_row as Json, revision = p.p_revision;
    if (p.p_section === "work") return told(await ask("agenda.save", { revision, work: row }), REVISION);
    return p.p_section === "availability" ? told(await ask(row.remove ? "agenda.close" : "agenda.open", row.remove ? { revision, start: row.start } : { revision, start: row.start, end: row.end }), REVISION) : no();
  },
  // The quotes of the public tool are not in the object, and a job with one is refused there too.
  pro_legacy_quote_record: async () => yes(null),

  // The appointments.
  pro_appointment_inbox: async ({ ask }, p) => told(await ask("appointments.inbox", given({ status: p.p_status, after: p.p_after }))),
  pro_appointment_preferences_record: async ({ ask }, p) => { if (!p.p_input) return told(await ask("appointments.preferences")); const { actionId, ...args } = input(p.p_input); return told(await ask("appointments.save_preferences", args, { id: actionId })); },
  pro_appointment_page: async ({ ask }, p) => (p.p_side === "provider" ? told(await ask("appointments.list", given({ after: p.p_after, status: p.p_status }))) : no("The list of whoever asks crosses businesses")),
  pro_appointment_detail: async ({ ask }, p) => ofRequest(await ask("appointments.read", given({ id: p.p_id, after: p.p_after }))),
  pro_appointment_mutate: async ({ ask, today }, p) => {
    const { action, actionId: id, ...args } = input(p.p_input);
    if (action === "create") {
      const { professionalId, ...asked } = args, who = await today.from("professionals").select("profile_id").eq("id", professionalId as string).maybeSingle();
      if (who.error) return no();
      return who.data ? told(await ask("bookings.create", asked, { id, needs: HOURS, owner: who.data.profile_id as string })) : { data: null, error: { code: "42501", message: "Forbidden" } };
    }
    return ["propose", "confirm", "decline", "cancel"].includes(action) ? ofRequest(await ask(`appointments.${action}`, args, { id, needs: HOURS })) : ofRequest({ ok: false, code: "P0002", message: "" });
  },
  pro_appointment_reschedule_slots: async ({ ask }, p) => ofRequest(await ask("appointments.move_slots", { requestId: p.p_request, day: p.p_day, durationMinutes: p.p_duration }, { needs: HOURS })),
  pro_appointment_reschedule_page: async ({ ask }, p) => ofRequest(await ask("appointments.moves", given({ requestId: p.p_request, after: p.p_after }), { needs: HOURS })),
  pro_appointment_reschedule_mutate: async ({ ask }, p) => { const { action, actionId: id, ...args } = input(p.p_input), command = { propose: "appointments.propose_move", withdraw: "appointments.withdraw_move" }[action]; return ofRequest(command ? await ask(command, args, { id, needs: HOURS }) : { ok: false, code: "P0002", message: "" }); },
  pro_visit_settings_record: async ({ ask }, p) => { if (!p.p_input) return told(await ask("visits.settings")); const { action: _, actionId: id, ...args } = input(p.p_input); return told(await ask("visits.save_settings", args, { id })); },
  // Whoever asked for the visit is who answers what the business asks.
  pro_visit_preparation_record: async ({ ask }, p) => ofRequest(p.p_input ? { ok: false, code: "P0002", message: "" } : await ask("visits.read", { requestId: p.p_id })),

  // The jobs.
  pro_projects_page: async ({ ask }, p) => told(await ask("jobs.list", given({ status: p.p_status, q: p.p_search, after: p.p_after }))),
  pro_work_tasks_read: async ({ ask }, p) => orNull(await (p.p_task ? ask("jobtasks.read", { workId: p.p_work, taskId: p.p_task }) : ask("jobtasks.list", given({ workId: p.p_work, status: p.p_status, after: p.p_after, archived: p.p_archived })))),
  pro_work_tasks_mutate: change(prefixed("jobtasks", "create", "update", "complete", "reopen", "archive", "restore")),
  // Nobody is given a single job in the object: whoever works in the business works in all of it.
  pro_work_task_assignees: async ({ ask }, p) => orNull(await ask("agenda.item", { id: p.p_work }), () => ({ workId: p.p_work, members: [], others: [], assignments: {} })),
  pro_work_schedule_read: async ({ ask }, p) => { if (p.p_grant) return no(); const args = given({ workId: p.p_work, after: p.p_after }); return orNull(await (p.p_options ? ask("schedule.options", { ...args, q: p.p_query }) : ask("schedule.read", args))); },
  pro_work_milestones_read: async ({ ask }, p) => (p.p_grant ? no() : orNull(await ask("milestones.list", given({ workId: p.p_work, status: p.p_status, after: p.p_after })))),
  pro_work_schedule_mutate: change({ phase_save: "phases.save", phase_archive: "phases.archive", task_plan: "schedule.plan", task_clear: "schedule.clear" }),
  pro_work_milestones_mutate: change({ milestone_save: "milestones.save", milestone_archive: "milestones.archive", milestone_restore: "milestones.restore" }),
  pro_work_schedule_action_v2_read: async ({ ask }, p) => orNull(await ask("receipts.read", { id: p.p_action }), (v) => (/^(phases|schedule|milestones)\./.test(v.command as string) && (v.args as Json).workId === p.p_work ? v.result : null)),
  pro_work_calendar_read: async ({ ask }) => told(await ask("calendar.read")),
  pro_work_calendar_save: async ({ ask }, p) => told(await ask("calendar.save", p.p_input as Json)),
  pro_project_notes_read: async ({ ask }, p) => { const { view, ...args } = p.p_query as Json; return orNull(await ask(`jobnotes.${view}`, args)); },
  pro_project_notes_mutate: change(prefixed("jobnotes", "create", "update", "pin", "unpin", "archive", "restore")),

  // Hours, costs and what is bought.
  pro_time_read: async ({ ask }, p) => orNull(await ask("hours.read", { workId: p.p_work, from: p.p_from, to: p.p_to })),
  pro_time_people: async ({ owner, today }) => {
    const r = await today.from("profiles").select("full_name").eq("id", owner).maybeSingle();
    return r.error ? no() : yes(r.data ? [{ grantId: null, name: (r.data.full_name as string | null)?.trim() || "Propietario", self: true }] : []);
  },
  // The clock of each person is the one of work-timers; the one of before, of the whole account, is not in the object.
  pro_time_mutate_person: async (work, p) => {
    const { personGrantId, ...v } = input(p.p_input);
    return personGrantId ? no() : change({ manual: "hours.add", void: "hours.void", activity_save: "activities.save", activity_archive: "activities.archive", activity_restore: "activities.restore" })(work, { p_input: v });
  },
  pro_time_report_read: async ({ ask }, p) => told(await ask("hours.report", p.p_filters as Json)),
  pro_work_timer_read: async ({ ask }) => told(await ask("timers.read")),
  pro_work_timer_mutate: change(prefixed("timers", "start", "stop", "discard", "save"), undefined, (v) => v),
  pro_work_costs_read: async ({ ask }, p) => { const args = given({ clientId: p.p_client, workId: p.p_work, after: p.p_after }); return orNull(await (p.p_kind === "candidates" ? ask("costs.candidates", { ...args, q: p.p_search }) : ask("costs.read", args))); },
  pro_work_costs_mutate: async ({ ask }, p) => { const { action, requestId, ...args } = p.p_input as Json & { action: string; requestId: string }; return ["add_time", "edit_time", "void_time", "link_expense", "unlink_expense", "create_expense"].includes(action) ? told(await ask(`costs.${action}`, args, { id: requestId })) : no(); },
  pro_work_cost_expense_create: async (work, p) => { const v = plainExpense(p.p_input as Json); return v ? RPC.pro_work_costs_mutate(work, { p_input: v }) : no(); },
  pro_expenses_read: async ({ ask }, p) => {
    const { kind, q, after, id, archived } = p.p_query as Json;
    if (id) return no();
    return told(await (kind === "suppliers" ? ask("suppliers.page", { q, archived: archived === "1", ...(after ? { after } : {}) }) : ask("expenses.page", { q, ...(after ? { after } : {}) })));
  },
  pro_expense_meta_save: async ({ ask }, p) => {
    const v = plainExpense(p.p_input as Json); if (!v) return no();
    const { action, actionId, currency: _, ...args } = input(v);
    return action === "supplier" || action === "expense" ? told(await ask(action === "supplier" ? "suppliers.save" : "expenses.save", args, { id: actionId })) : no();
  },

  // The files of a job; the bytes stay where they are today.
  pro_work_files_read: async ({ ask }, p) => orNull(await (p.p_file ? ask("jobfiles.read", { workId: p.p_work, fileId: p.p_file }) : ask("jobfiles.list", given({ workId: p.p_work, after: p.p_after })))),
  pro_work_file_download: async ({ ask }, p) => ofRequest(await ask("jobfiles.open", { fileId: p.p_file })),
  pro_work_file_reserve: async ({ ask }, p) => told(await ask("jobfiles.reserve", p.p_input as Json)),
  pro_work_file_ready: async ({ ask }, p) => told(await ask("jobfiles.ready", { fileId: p.p_file, sha256: p.p_sha256 })),
  pro_work_file_publish: change({ publish: "jobfiles.share" }),
};
/** An expense without what the object does not keep yet: who pays it, how, its tax and its category. When one of them says something, it is not saved without it. */
function plainExpense(v: Json): Json | null {
  const { billable, paymentMethod, vatRateBps, category, ...rest } = v;
  return billable || paymentMethod || vatRateBps || category ? null : rest;
}

type Asked = { columns: string; where: Json; order: boolean; row?: Json };
/** The tables that the routes read by themselves. */
const TABLES: Record<string, (work: Work, asked: Asked) => Promise<Result>> = {
  pro_workspace_core: async ({ ask }) => told(await ask("clients.page"), ({ revision }) => ({ revision })),
  pro_clients: async ({ ask }, { where }) => (typeof where.id === "string" ? orNull(await ask("clients.read", { id: where.id }), (v) => v.client) : no()),
  pro_work: async ({ ask }, { where }) => (typeof where.id === "string" ? orNull(await ask("agenda.item", { id: where.id }), (v) => v.work) : no()),
  pro_quote_links: async () => yes(null),
  pro_business_prefs: async ({ ask }, { row }) => {
    if (!row) return told(await ask("preferences.read"), (v) => ({ simple_mode: v.simpleMode, whatsapp_templates: v.templates, tracking_statuses: v.trackingStatuses }));
    return told(await ask("preferences.save", { ...("simple_mode" in row ? { simpleMode: row.simple_mode } : {}), ...("whatsapp_templates" in row ? { templates: row.whatsapp_templates } : {}), ...("tracking_statuses" in row ? { trackingStatuses: row.tracking_statuses } : {}) }));
  },
  pro_client_activity: async ({ ask }, { where, row }) => {
    if (row) return told(await ask("contacts.add", { clientId: row.client_id, workId: row.work_id, template: row.template, body: row.body }), (v) => ({ id: v.id, created_at: v.at }));
    return where.kind === "review_request" ? told(await ask("contacts.last_review", { clientId: where.client_id }), ({ at }) => (at === null ? null : { created_at: at })) : no();
  },
};
/** They are of the account and of the public profile, not of the business: they stay where they are. */
const ACCOUNT = new Set(["profiles", "professionals", "pro_memberships"]);

/** One row, by equality: no route asks these tables for more. */
function rows(work: Work, table: string) {
  const asked: Asked = { columns: "*", where: {}, order: false }, go = () => (Object.hasOwn(TABLES, table) ? TABLES[table](work, asked) : Promise.resolve(no(`${table} is not asked any more`)));
  const never = () => { throw new Error(`${table}: the business is not asked this way`); };
  const b: Json = {
    select: (columns = "*") => { asked.columns = columns; return b; }, eq: (k: string, v: unknown) => { asked.where[k] = v; return b; }, order: () => b, limit: () => b,
    insert: (row: Json) => { asked.row = row; return b; }, upsert: (row: Json) => { asked.row = row; return b; }, update: never, delete: never, in: never,
    maybeSingle: go, single: go, then: (ready: (r: Result) => unknown, failed: (e: unknown) => unknown) => go().then(ready, failed),
  };
  return b;
}

/** `today`: the real client, for the accounts and for the bytes of the files. `owner`: the business in which whoever is signed in works now. */
export function businessDatabase(today: Db, owner: string): Db {
  // What a request brings is only data: neither a Date nor something undefined goes in.
  const ask: Ask = (command, args = {}, { id = crypto.randomUUID(), needs, owner: other = owner } = {}) => askCore(sessionToday, { owner: other, command, id, args: JSON.parse(JSON.stringify(args)) }, needs), work: Work = { owner, ask, today };
  return new Proxy(today, { get(target, name) {
    if (name === "rpc") return (fn: string, p: Json = {}) => (Object.hasOwn(RPC, fn) ? RPC[fn](work, p) : Promise.resolve(no(`${fn} is not asked any more`)));
    if (name === "from") return (table: string) => (ACCOUNT.has(table) ? target.from(table) : rows(work, table));
    const value = Reflect.get(target, name, target) as unknown;
    return typeof value === "function" ? value.bind(target) : value;
  } });
}
