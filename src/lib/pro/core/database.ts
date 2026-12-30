import { askCore } from "./client";
import { INVITES } from "./database-invites";
import { BUDGETS } from "./database-budget";
import { PLANS } from "./database-plans";
import { CREW, planned } from "./database-crew";
import { REPEATED } from "./database-repeated";
import { MORE } from "./database-more";
import { LISTS } from "./database-lists";
import { CONTACTS } from "./database-contacts";
import { NOTICES } from "./database-notices";
import { FILE_VERSIONS, HANDOVERS, TALKS, TALK_TABLES } from "./database-talks";
import { CLOSED, filesOf, HIDDEN, mayAsk, reach, requestsOf } from "./database-person";
import { SALES, SALES_TABLES } from "./database-sales";
import { TEAM } from "./database-team";
import { change, given, HOURS, input, no, orNull, prefixed, REVISION, told, yes, type Ask, type Asked, type Db, type Json, type Result, type Rpc, type Table, type Work } from "./database-tools";
import { md5 } from "./md5";
import { sessionToday } from "./session-today";

/** The changes of the details of a job, of the types and of the tags: what the screen calls each one. */
const DETAILS = { save: "jobdetails.save", type_create: "jobtypes.create", type_rename: "jobtypes.rename", type_archive: "jobtypes.archive", type_restore: "jobtypes.restore", tag_rename: "jobtags.rename", tag_delete: "jobtags.delete" };

/** What the files of a job are put in order with. */
const ORDER = { create_folder: "folders.create", rename_folder: "folders.rename", move_folder: "folders.move", trash_folder: "folders.trash", restore_folder: "folders.restore", share_folder: "folders.share", purge_folder: "folders.purge", rename_file: "jobfiles.rename", move_file: "jobfiles.move", favorite_file: "jobfiles.favorite", trash_file: "jobfiles.trash", restore_file: "jobfiles.restore", purge_file: "jobfiles.purge" };

/**
 * The client of the database that the routes of /api/pro have in hand, with the switch on: what each function answers, from the object, in the same words. That way a
 * route checks what arrives and says what happened exactly as today. Whatever is not here is refused: with the switch on, nobody reads or writes the rows that stayed
 * behind. Which routes come here is in routes.ts.
 */
const RPC: Record<string, Rpc> = {
  ...SALES,
  ...TEAM,
  ...LISTS,
  ...NOTICES, ...CONTACTS, ...TALKS, ...HANDOVERS, ...FILE_VERSIONS, ...INVITES, ...PLANS, ...BUDGETS, ...REPEATED, ...CREW, ...MORE,
  // Clients.
  pro_client_fiscal_read: async ({ ask }, p) => orNull(await ask("client_fiscal.read", { clientId: p.p_client })),
  pro_client_fiscal_save: async ({ ask }, p) => told(await ask("client_fiscal.save", { clientId: p.p_client, revision: p.p_revision, receiver: p.p_receiver })),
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
  pro_appointment_page: async (work, p) => (p.p_side === "provider" ? told(await work.ask("appointments.list", given({ after: p.p_after, status: p.p_status }))) : requestsOf(work, p.p_after as number | null, p.p_status as string | null)),
  pro_appointment_detail: async (work, p) => { const args = given({ id: p.p_id, after: p.p_after }); return reach(work, "request", p.p_id as string, HIDDEN, await work.ask("appointments.read", args), (owner) => work.ask("bookings.read", args, { owner })); },
  pro_appointment_mutate: async (work, p) => {
    const { ask, today } = work;
    const { action, actionId: id, ...args } = input(p.p_input);
    if (action === "create") {
      const { professionalId, ...asked } = args, who = await today.from("professionals").select("profile_id").eq("id", professionalId as string).maybeSingle();
      if (who.error) return no();
      const many = await mayAsk(work, args.id as string); if (many) return many;
      return who.data ? told(await ask("bookings.create", asked, { id, needs: HOURS, owner: who.data.profile_id as string })) : { data: null, error: { code: "42501", message: "Forbidden" } };
    }
    const ours = ["propose", "confirm", "decline", "cancel"].includes(action) ? await ask(`appointments.${action}`, args, { id, needs: HOURS }) : null;
    // Whoever asked may accept what was proposed, or cancel.
    return ["accept", "cancel"].includes(action) ? reach(work, "request", args.id as string, CLOSED, ours, (owner) => ask(`bookings.${action}`, args, { id, needs: HOURS, owner })) : told(ours ?? { ok: false, code: CLOSED, message: "" });
  },
  pro_appointment_reschedule_slots: async (work, p) => { const args = { requestId: p.p_request, day: p.p_day, durationMinutes: p.p_duration }; return reach(work, "request", p.p_request as string, HIDDEN, await work.ask("appointments.move_slots", args, { needs: HOURS }), (owner) => work.ask("bookings.move_slots", args, { needs: HOURS, owner })); },
  pro_appointment_reschedule_page: async (work, p) => { const args = given({ requestId: p.p_request, after: p.p_after }); return reach(work, "request", p.p_request as string, HIDDEN, await work.ask("appointments.moves", args, { needs: HOURS }), (owner) => work.ask("bookings.moves", args, { needs: HOURS, owner }), (r) => orNull(r)); },
  pro_appointment_reschedule_mutate: async (work, p) => {
    const { ask } = work, { action, actionId: id, ...args } = input(p.p_input), command = { propose: "appointments.propose_move", withdraw: "appointments.withdraw_move" }[action];
    if (action === "accept" || action === "decline") return reach(work, "request", args.requestId as string, CLOSED, null, (owner) => ask(`bookings.${action}_move`, args, { id, needs: HOURS, owner }));
    return told(command ? await ask(command, args, { id, needs: HOURS }) : { ok: false, code: CLOSED, message: "" });
  },
  pro_visit_settings_record: async ({ ask }, p) => { if (!p.p_input) return told(await ask("visits.settings")); const { action: _, actionId: id, ...args } = input(p.p_input); return told(await ask("visits.save_settings", args, { id })); },
  // Whoever asked for the visit is who answers what the business asks.
  pro_visit_preparation_record: async (work, p) => {
    const { ask } = work, request = p.p_id as string;
    if (!p.p_input) return reach(work, "request", request, CLOSED, await ask("visits.read", { requestId: request }), (owner) => ask("bookings.preparation", { requestId: request }, { owner }));
    const { action: _, actionId: id, ...args } = input(p.p_input); return reach(work, "request", request, CLOSED, null, (owner) => ask("bookings.answer", args, { id, owner }));
  },

  // The jobs.
  pro_projects_page: async ({ ask }, p) => told(await ask("jobs.list", given({ status: p.p_status, q: p.p_search, after: p.p_after }))),
  pro_work_tasks_read: async ({ ask }, p) => orNull(await (p.p_task ? ask("jobtasks.read", { workId: p.p_work, taskId: p.p_task }) : ask("jobtasks.list", given({ workId: p.p_work, status: p.p_status, after: p.p_after, archived: p.p_archived })))),
  pro_work_tasks_mutate: change(prefixed("jobtasks", "create", "update", "complete", "reopen", "archive", "restore")),
  // Nobody is given a single job in the object: whoever works in the business works in all of it.
  pro_work_schedule_read: async (work, p) => { const { ask } = work; if (p.p_grant) return planned(work, p.p_grant, p.p_options ? "options" : "schedule", given({ after: p.p_after, ...(p.p_options ? { q: p.p_query } : {}) })); const args = given({ workId: p.p_work, after: p.p_after }); return orNull(await (p.p_options ? ask("schedule.options", { ...args, q: p.p_query }) : ask("schedule.read", args))); },
  pro_work_milestones_read: async (work, p) => (p.p_grant ? planned(work, p.p_grant, "milestones", given({ status: p.p_status, after: p.p_after })) : orNull(await work.ask("milestones.list", given({ workId: p.p_work, status: p.p_status, after: p.p_after })))),
  pro_work_schedule_mutate: change({ phase_save: "phases.save", phase_archive: "phases.archive", task_plan: "schedule.plan", task_clear: "schedule.clear" }),
  pro_work_milestones_mutate: change({ milestone_save: "milestones.save", milestone_archive: "milestones.archive", milestone_restore: "milestones.restore" }),
  pro_work_schedule_action_v2_read: async ({ ask }, p) => orNull(await ask("receipts.read", { id: p.p_action }), (v) => (/^(phases|schedule|milestones)\./.test(v.command as string) && (v.args as Json).workId === p.p_work ? v.result : null)),
  pro_work_calendar_read: async ({ ask }) => told(await ask("calendar.read")),
  pro_work_calendar_save: async ({ ask }, p) => told(await ask("calendar.save", p.p_input as Json)),
  pro_project_notes_read: async ({ ask }, p) => { const { view, ...args } = p.p_query as Json; return orNull(await ask(`jobnotes.${view}`, args)); },
  pro_project_notes_mutate: change(prefixed("jobnotes", "create", "update", "pin", "unpin", "archive", "restore")),

  // The screens of a job: its head, its summary, its details and the list with everything.
  pro_work_header: async ({ ask }, p) => orNull(await ask("jobs.header", { workId: p.p_work })),
  pro_work_overview_read: async ({ ask }, p) => orNull(await ask("jobs.overview", { workId: p.p_work, part: p.p_part })),
  pro_project_details_read: async ({ ask }, p) => {
    const { view, ...args } = p.p_query as Json;
    if (view !== "action") return orNull(await ask(view === "catalog" ? "jobdetails.catalog" : "jobdetails.read", args));
    return orNull(await ask("receipts.read", { id: args.actionId }), (v) => (Object.values(DETAILS).includes(v.command as string) ? v.result : null));
  },
  pro_project_details_mutate: change(DETAILS),
  pro_projects_page_v3: async ({ ask }, p) => told(await ask("hub.page", given({ statuses: p.p_statuses, q: p.p_search, offset: p.p_offset, typeId: p.p_type, tagId: p.p_tag, managerId: p.p_manager, sort: p.p_sort, dir: p.p_dir }))),
  pro_project_hub_mutate: change(prefixed("hub", "viewed", "pin", "managers", "status_set", "status_create", "status_rename", "status_delete", "status_reorder")),

  // Hours, costs and what is bought.
  pro_time_read: async ({ ask }, p) => orNull(await ask("hours.read", { workId: p.p_work, from: p.p_from, to: p.p_to })),
  pro_time_people: async ({ ask, owner, today }, p) => {
    const [r, crew] = await Promise.all([today.from("profiles").select("full_name").eq("id", owner).maybeSingle(), ask("crew.people", { workId: p.p_work })]); if (r.error || !crew.ok) return r.error || crew.ok ? no() : told(crew);
    return yes(r.data ? [{ grantId: null, name: (r.data.full_name as string | null)?.trim() || "Propietario", self: true }, ...(crew.value as { people: Json[] }).people] : []);
  },
  // The clock of each person is the one of work-timers; the one of before, of the whole account, is not in the object.
  pro_time_mutate_person: async (work, p) => {
    const { personGrantId, ...v } = input(p.p_input);
    return personGrantId && v.action !== "manual" ? no() : change({ manual: "hours.add", void: "hours.void", activity_save: "activities.save", activity_archive: "activities.archive", activity_restore: "activities.restore" })(work, { p_input: personGrantId ? { ...v, personGrantId } : v });
  },
  pro_time_report_read: async ({ ask }, p) => told(await ask("hours.report", p.p_filters as Json)),
  pro_work_timer_read: async ({ ask }) => told(await ask("timers.read")),
  pro_work_timer_mutate: change(prefixed("timers", "start", "stop", "discard", "save"), undefined, (v) => v),
  pro_work_costs_read: async ({ ask }, p) => { const args = given({ clientId: p.p_client, workId: p.p_work, after: p.p_after }); return orNull(await (p.p_kind === "candidates" ? ask("costs.candidates", { ...args, q: p.p_search }) : ask("costs.read", args))); },
  pro_work_costs_mutate: async ({ ask }, p) => { const { action, requestId, ...args } = p.p_input as Json & { action: string; requestId: string }; return ["add_time", "edit_time", "void_time", "link_expense", "unlink_expense", "create_expense"].includes(action) ? told(await ask(`costs.${action}`, args, { id: requestId })) : no(); },
  pro_work_cost_expense_create: (work, p) => RPC.pro_work_costs_mutate(work, p),
  pro_expenses_read: async ({ ask }, p) => {
    const { kind, q, after, id, archived } = p.p_query as Json;
    if (id && kind !== "suppliers") return told(await ask("expenses.read", { id, ...(after ? { after } : {}) }));
    if (id) return told(await ask("suppliers.read", { id }));
    return told(await (kind === "suppliers" ? ask("suppliers.page", { q, archived: archived === "1", ...(after ? { after } : {}) }) : ask("expenses.page", { q, ...(after ? { after } : {}) })));
  },
  pro_expense_meta_save: async ({ ask }, p) => {
    const { action, actionId, currency: _, ...args } = input(p.p_input), command = { supplier: "suppliers.save", expense: "expenses.save", payment: "expenses.pay", reverse: "expenses.reverse" }[action];
    return command ? told(await ask(command, args, { id: actionId })) : no();
  },

  pro_expense_meta_read: async ({ ask }, p) => told(await ask("expenses.details", { ids: p.p_ids })),
  pro_expense_meta_set: async ({ ask }, p) => told(await ask("expenses.taxable", p.p_input as Json)),
  pro_expense_receipt_download: async ({ ask }, p) => orNull(await ask("expense_receipts.open", { id: p.p_receipt })),
  pro_expense_receipt_mutate: async ({ ask }, p) => { const { action, ...args } = p.p_input as Json; return action === "attach" || action === "remove" ? told(await ask(`expense_receipts.${action}`, args)) : no(); },

  // The files of a job; the bytes stay where they are today.
  pro_work_files_read: async ({ ask }, p) => orNull(await (p.p_file ? ask("jobfiles.read", { workId: p.p_work, fileId: p.p_file }) : ask("jobfiles.list", given({ workId: p.p_work, after: p.p_after })))),
  pro_work_file_download: async (work, p) => { const args = { fileId: p.p_file }; return reach(work, "given", p.p_file as string, HIDDEN, await work.ask("jobfiles.open", args), (owner) => work.ask("bookings.file", args, { owner }), (r) => orNull(r)); },
  pro_work_files_client_read: async (work, p) => filesOf(work, p.p_request as string, p.p_after),
  pro_work_file_organizer_read: async ({ ask }, p) => orNull(await ask("folders.read", given({ workId: p.p_work, view: p.p_view, folderId: p.p_folder, q: p.p_q }))),
  pro_project_estimates_page: async ({ ask }, p) => told(await ask("quotes.of_job", given({ workId: p.p_work, scope: p.p_scope, after: p.p_after }))),
  pro_file_quota_read: async ({ ask }) => told(await ask("folders.quota")),
  pro_work_file_organizer_mutate: change(ORDER, undefined, (v) => v),
  pro_work_file_folders_client_read: async (work, p) => { const args = { requestId: p.p_request }; return reach(work, "request", p.p_request as string, HIDDEN, null, (owner) => work.ask("bookings.folders", args, { owner }), (r) => orNull(r)); },
  pro_work_file_folder_client_download: async (work, p) => { const args = { requestId: p.p_request, fileId: p.p_file }; return reach(work, "request", p.p_request as string, HIDDEN, null, (owner) => work.ask("bookings.folder_file", args, { owner }), (r) => orNull(r)); },
  // Whoever asked for the job sees what is theirs; the business does not see it in their place yet.
  /** One by one, as the database does: each file has its own answer, and the ones that were done are not done again. */
  pro_work_files_bulk: async ({ ask }, p) => {
    const { action, batchId, workId, items, folderId, on } = p.p_input as { action: string; batchId: string; workId: string; items: { fileId: string; revision: number }[]; folderId?: string | null; on?: boolean }, there = await ask("folders.read", { workId, view: "favorites" }), said: Json[] = [], paths: unknown[] = [];
    if (!there.ok) return told(there.code === "P0002" ? { ...there, code: "42501" } : there);
    for (const [n, { fileId, revision }] of items.entries()) {
      const id = md5(`pro-work-bulk:${batchId}:${n + 1}:${fileId}:${action}`).replace(/^(.{8})(.{4})(.{4})(.{4})(.{12})$/, "$1-$2-$3-$4-$5"), r = await ask(`jobfiles.${action}`, { workId, subjectId: fileId, revision, ...(action === "move" && { targetId: folderId ?? null }), ...(action === "favorite" && { on }) }, { id });
      if (r.ok) { said.push({ fileId, ok: true, replayed: r.repeated }); if (action === "purge") paths.push(...((r.value as { objectPaths?: unknown[] }).objectPaths ?? [])); }
      else if (r.code === "unavailable" || r.code === "signed_out") return told(r); else said.push({ fileId, ok: false, error: r.message === "File in use" ? "in_use" : ({ "40001": "conflict", PT409: "conflict", "42501": "forbidden", "22023": "invalid", "23514": "invalid" } as Record<string, string>)[r.code] ?? "error" });
    }
    const ok = said.filter((x) => x.ok).length; return yes({ action, ok, failed: said.length - ok, items: said, objectPaths: paths });
  },
  // The library of the business is not in the object: what is of it stays where it is.
  pro_file_purge_preview: async ({ ask, today }, p) => (p.p_scope === "work" ? orNull(await ask("folders.expired", { workId: p.p_work }), (v) => v.preview) : today.rpc("pro_file_purge_preview", p as never)),
  pro_file_purge_receipts_read: async ({ ask, today }, p) => (p.p_scope === "work" ? told(await ask("folders.expired", { workId: p.p_work }), (v) => ({ items: v.items })) : today.rpc("pro_file_purge_receipts_read", p as never)),
  pro_work_files_purge_expired: change({ purge_expired: "folders.purge_expired" }),
  pro_company_purge: async ({ today }, p) => today.rpc("pro_company_purge", p as never),
  pro_client_preview_actor: async (_, p) => yes(p.p_actor),
  pro_work_file_reserve: async ({ ask }, p) => told(await ask("jobfiles.reserve", p.p_input as Json)),
  pro_work_file_ready: async ({ ask }, p) => told(await ask("jobfiles.ready", { fileId: p.p_file, sha256: p.p_sha256 })),
  pro_work_file_publish: change({ publish: "jobfiles.share" }),
};

/** The tables that the routes read by themselves. */
const TABLES: Record<string, Table> = {
  ...SALES_TABLES, ...TALK_TABLES,
  pro_workspace_core: async ({ ask }) => told(await ask("clients.page"), ({ revision }) => ({ revision })),
  pro_clients: async ({ ask }, { where }) => {
    if (typeof where.identification === "string") return told(await ask("clients.by_identification", { identification: where.identification }), ({ id }) => (id === null ? null : { id }));
    return typeof where.id === "string" ? orNull(await ask("clients.read", { id: where.id }), (v) => v.client) : no();
  },
  pro_work: async ({ ask }, { where }) => (typeof where.id === "string" ? orNull(await ask("agenda.item", { id: where.id }), (v) => v.work) : no()),
  /** Whether a receipt holds these bytes: without an answer, they are not taken away. */
  pro_expense_receipts: async ({ ask }, { where }) => { const id = /\/([0-9a-f-]{36})\.(?:jpg|pdf)$/.exec(String(where.object_path))?.[1]; return id ? orNull(await ask("expense_receipts.open", { id }), (v) => [v]) : no(); },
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
/** They are of the account, of the public profile and of its catalogue, and what each person closed in the home: not of the business, so they stay where they are. */
export const ACCOUNT = new Set(["profiles", "professionals", "pro_memberships", "pro_document_branding", "pro_home_memory"]), ACCOUNT_RPC = new Set(["pro_document_branding_for_print"]);

/** One row, by equality: no route asks these tables for more. */
function rows(work: Work, table: string) {
  const asked: Asked = { columns: "*", where: {}, order: false }, go = () => (Object.hasOwn(TABLES, table) ? TABLES[table](work, asked) : Promise.resolve(no(`${table} is not asked any more`)));
  const never = () => { throw new Error(`${table}: the business is not asked this way`); };
  const b: Json = {
    select: (columns = "*") => { asked.columns = columns; return b; }, eq: (k: string, v: unknown) => { asked.where[k] = v; return b; }, in: (k: string, v: unknown[]) => { asked.where[k] = v; return b; }, is: () => b, order: () => b, limit: () => b,
    insert: (row: Json) => { asked.row = row; return b; }, upsert: (row: Json) => { asked.row = row; return b; }, update: never, delete: never,
    maybeSingle: go, single: go, then: (ready: (r: Result) => unknown, failed: (e: unknown) => unknown) => go().then(ready, failed),
  };
  return b;
}

/** `today`: the real client, for the accounts and for the bytes of the files. `owner`: the business in which whoever is signed in works now. */
/** Without a business: what is of the account goes on, and the rest says that it could not be. */
const NOBODY: Work = { owner: "", ask: async () => ({ ok: false, code: "unavailable", message: "It is not known where the business is" }), today: null as unknown as Db };
export const closedDatabase = (today: Db): Db => face(today, { ...NOBODY, today });
/** `mine` false: the business of whoever is signed in is in the database, so its object is not asked and it is as if it did not have what is looked for; those of others are. */
export function businessDatabase(today: Db, owner: string, mine = true): Db {
  // What a request brings is only data: neither a Date nor something undefined goes in.
  const ask: Ask = (command, args = {}, { id = crypto.randomUUID(), needs, owner: other = owner } = {}) => !mine && other === owner ? Promise.resolve({ ok: false, code: "42501", message: "Forbidden" }) : askCore(sessionToday, { owner: other, command, id, args: JSON.parse(JSON.stringify(args)) }, needs);
  return face(today, { owner, ask, today });
}
function face(today: Db, work: Work): Db {
  return new Proxy(today, { get(target, name) {
    if (name === "rpc") return (fn: string, p: Json = {}) => (ACCOUNT_RPC.has(fn) ? target.rpc(fn, p) : Object.hasOwn(RPC, fn) ? RPC[fn](work, p) : Promise.resolve(no(`${fn} is not asked any more`)));
    if (name === "from") return (table: string) => (ACCOUNT.has(table) ? target.from(table) : rows(work, table));
    const value = Reflect.get(target, name, target) as unknown;
    return typeof value === "function" ? value.bind(target) : value;
  } });
}
