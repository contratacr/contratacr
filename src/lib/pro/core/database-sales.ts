import { createHash } from "node:crypto";
import { canonicalPrivateEstimatePublicationInput } from "../private-estimate-publications";
import { answeredQuote, answerQuote, CLOSED, quoteOwner, quotesOf, reach } from "./database-person";
import { change, given, no, orNull, prefixed, receipt, told, yes, type Json, type Rpc, type Table, type Work } from "./database-tools";

// The opportunities, the quotes and what is charged, as database.ts: what each function of the database answers, from the object.

const LEADS = prefixed("leads", "create", "update", "set_stage", "return_auto", "archive", "restore"), FOLLOWUPS = prefixed("followups", "save", "complete", "reopen");
const STAGES = { stage_save: "stages.save", stage_reorder: "stages.reorder", stage_visibility: "stages.show", stage_retire: "stages.retire" }, STATE = prefixed("requests", "set_stage", "return_auto");
const ORIGINS = { channel_create: "origins.create_channel", channel_rename: "origins.rename_channel", channel_archive: "origins.archive_channel", channel_restore: "origins.restore_channel", assign: "origins.assign", clear: "origins.clear" };
const QUOTES = prefixed("quotes", "save", "duplicate", "archive", "restore"), VERSIONS = prefixed("quotes", "publish", "withdraw", "respond_changes"), TO_JOB = { continue: "quotes.to_job" }, CONVERT = { convert: "leads.convert" };
const SNOOZES = prefixed("inbox", "snooze", "wake"), IMPORTS = prefixed("inbox", "import", "undo_import");
/** The same changes, by the routes that do not ask for a public profile. */
const own = (names: Record<string, string>) => Object.fromEntries(Object.entries(names).map(([action, command]) => [action, `private.${command}`]));
const list = (p: Json) => given({ status: p.p_status, stageId: p.p_stage, q: p.p_query, channelId: p.p_channel, from: p.p_from, to: p.p_to, after: p.p_after, snapshot: p.p_snapshot });
const ID = (v: Json) => v.id;

/** A version, once in a request: its route asks for it, for its link and for its answer. */
const seen = new WeakMap<Work, Map<unknown, ReturnType<Work["ask"]>>>();
function version(work: Work, id: unknown) {
  const all = seen.get(work) ?? new Map<unknown, ReturnType<Work["ask"]>>(); seen.set(work, all);
  const asked = all.get(id) ?? work.ask("quotes.version", { publicationId: id }); all.set(id, asked);
  return asked;
}

/** Who issues, with what is missing taken from the public profile (pro_company_fiscal_identity). */
async function identity({ ask, owner, today }: Work) {
  const r = await ask("issuer.read"); if (!r.ok) return told(r);
  const [pro, account] = await Promise.all([
    today.from("professionals").select("business_name,contact_email,call_phone,whatsapp,formatted_address,address").eq("profile_id", owner).order("id").limit(1).maybeSingle(), today.from("profiles").select("full_name").eq("id", owner).maybeSingle(),
  ]);
  if (pro.error || account.error) return no();
  const { revision, issuer: saved } = r.value as { revision: number; issuer: Record<string, string> }, of = (v: unknown) => (typeof v === "string" ? v.trim() : ""), p = (pro.data ?? {}) as Json, email = of(p.contact_email).toLowerCase();
  const phone = of(p.call_phone) || of(p.whatsapp), digits = phone.replace(/[\s().-]/g, "").replace(/^\+/, "").replace(/^00/, ""), local = /^(?:506)?(\d{4})(\d{4})$/.exec(digits);
  const company: Record<string, string> = {
    issuerName: [...(of(p.business_name) || of(account.data?.full_name))].slice(0, 160).join(""), issuerId: "", issuerEmail: /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email) && email.length <= 254 ? email : "",
    issuerPhone: local ? `+506 ${local[1]}-${local[2]}` : phone.slice(0, 30), issuerAddress: [...(of(p.formatted_address) || of(p.address))].slice(0, 500).join(""), issuerActivity: "",
  };
  const issuer: Record<string, string> = Object.fromEntries(Object.keys(company).map((k) => [k, of(saved[k]) || company[k]])); issuer.issuerIdType = of(saved.issuerId) ? (saved.issuerIdType ?? "") : "";
  const sources = Object.fromEntries(Object.keys(company).map((k) => [k, of(saved[k]) ? "saved" : issuer[k] ? "company" : "missing"]));
  return yes({ revision, issuer, sources, complete: !!issuer.issuerName && !!issuer.issuerId && !!(issuer.issuerEmail || issuer.issuerPhone) });
}

export const SALES: Record<string, Rpc> = {
  // The accepted quotes of the public tool, to choose one for an appointment: a business with jobs of theirs waits, so there are none. The rest of that list is not here.
  pro_quotes_page: async (_, p) => (p.p_status === "accepted" && p.p_client ? yes({ items: [], nextCursor: null }) : no()),
  // The opportunities, and what is written down about them.
  pro_lead_center_read: async ({ ask }, p) => told(await ask("leads.list", list(p))),
  pro_lead_center_detail: async ({ ask }, p) => told(await ask("leads.read", { kind: p.p_kind, id: p.p_id })),
  pro_lead_center_history_read: async ({ ask }, p) => told(await ask("leads.history", given({ kind: p.p_kind, id: p.p_id, after: p.p_after }))),
  pro_lead_center_mutate: async (work, p) => { const { kind, ...input } = p.p_input as Json; return change(LEADS)(work, { p_input: kind === "request" ? { ...input, kind } : input }); },
  pro_lead_center_action_read: receipt(LEADS, (input, result) => ({ input: { kind: "manual", ...input }, result })),
  pro_lead_assignees_read: async ({ ask }) => told(await ask("leads.assignees")),
  pro_lead_assign: async ({ ask }, p) => { const { actionId, ...args } = p.p_input as Json; return told(await ask("leads.assign", args, { id: actionId as string })); },
  pro_lead_log_read: async ({ ask }, p) => told(await ask("notes.read", { kind: p.p_kind, leadId: p.p_lead })),
  pro_lead_log_mutate: change({ ...prefixed("notes", "add", "edit", "remove"), tag_add: "tags.add", tag_remove: "tags.remove" }),
  pro_lead_followup_owner: async () => yes(null),
  pro_lead_followup_read: async ({ ask }, p) => told(await ask("followups.read", { leadId: p.p_lead })),
  pro_lead_followup_history_read: async ({ ask }, p) => told(await ask("followups.history", given({ leadId: p.p_lead, after: p.p_after }))),
  pro_lead_followups_upcoming: async ({ ask }, p) => told(await ask("followups.upcoming", given({ after: p.p_after, snapshot: p.p_snapshot }))),
  pro_lead_followup_mutate: change(FOLLOWUPS),
  pro_lead_followup_action_read: receipt(FOLLOWUPS),
  pro_manual_lead_work_context: async ({ ask }, p) => told(await ask("leads.job", { leadId: p.p_lead })),
  // One that was put away and never became a job has no job; the screen of before asks more than that.
  pro_manual_lead_work_mapping_read: async ({ ask }, p) => { const r = await ask("leads.job", { leadId: p.p_lead }); return !r.ok && r.code === "40001" ? yes({ mapping: null }) : told(r, ({ mapping }) => ({ mapping })); },
  pro_manual_lead_work_convert: change(CONVERT),
  pro_manual_lead_work_action_read: receipt(CONVERT),

  // The follow-up of a request, which has functions of its own.
  pro_request_followup_read: async ({ ask }, p) => orNull(await ask("followups.read", { kind: "request", leadId: p.p_request }), ({ followup, history }) => ({ followup, history })),
  pro_request_followups_upcoming: async ({ ask }, p) => told(await ask("followups.requests_upcoming", given({ after: p.p_after }))),
  pro_request_followup_mutate: async (work, p) => { const { requestId, ...v } = p.p_input as Json; return change(FOLLOWUPS)(work, { p_input: { ...v, leadId: requestId, kind: "request" } }); },
  // Cotizar in one step. The products are not in the object: the one that looks most like the service is asked of the database.
  pro_lead_quick_quote_context: async ({ ask, owner, today }, p) => {
    const r = await ask("leads.quick_quote", { kind: p.p_kind, id: p.p_id }); if (!r.ok) return told(r);
    const found = r.value as Json, match = await today.rpc("pro_lead_quick_quote_match", { p_actor: owner, p_service: found.service as string });
    return match.error ? no() : yes({ ...found, match: match.data });
  },

  // Its stages.
  pro_request_pipeline_catalog: async ({ ask }) => told(await ask("stages.read")),
  pro_lead_center_catalog_mutate: change(STAGES),
  pro_request_pipeline_mutate: change(STATE),
  pro_lead_center_catalog_read_action: receipt({ ...STAGES, ...STATE }),
  pro_request_pipeline_detail: async ({ ask }, p) => told(await ask("requests.read", { requestId: p.p_request })),
  pro_request_pipeline_history_read: async ({ ask }, p) => told(await ask("requests.history", given({ requestId: p.p_request, after: p.p_after }))),

  // The same for whoever has no public profile, and what the screen of requests asks them for everybody.
  pro_lead_private_core_read: async ({ ask }, p) => told(await ask("private.leads.list", list(p))),
  pro_lead_private_core_detail: async ({ ask }, p) => told(await ask("private.leads.read", { kind: p.p_kind, id: p.p_id })),
  pro_lead_private_core_history_read: async ({ ask }, p) => told(await ask("private.leads.history", given({ kind: p.p_kind, id: p.p_id, after: p.p_after }))),
  pro_lead_private_core_mutate: async (work, p) => { const { kind, ...input } = p.p_input as Json; return change(own(LEADS))(work, { p_input: kind === "request" ? { ...input, kind } : input }); },
  pro_lead_private_core_action_read: receipt(LEADS, (input, result) => ({ input: { kind: "manual", ...input }, result })),
  pro_lead_origin_stage_catalog: async ({ ask }) => told(await ask("private.stages.read")),
  pro_lead_private_stage_catalog: async ({ ask }) => told(await ask("private.stages.read")),
  pro_lead_private_stage_mutate: change(own(STAGES)),
  pro_lead_private_stage_read_action: receipt(STAGES),
  pro_lead_commercial_work_context: async ({ ask }, p) => told(await ask("private.leads.job", { leadId: p.p_lead })),
  pro_lead_commercial_work_mapping_read: async ({ ask }, p) => { const r = await ask("private.leads.job", { leadId: p.p_lead }); return !r.ok && r.code === "40001" ? yes({ mapping: null }) : told(r, ({ mapping }) => ({ mapping })); },
  pro_lead_commercial_work_convert: change(own(CONVERT)),
  pro_lead_commercial_work_action_read: receipt(CONVERT),
  pro_private_lead_quote_capability: async ({ ask }) => told(await ask("lead_quotes.capability")),
  pro_private_lead_quote_context: async ({ ask }, p) => told(await ask("lead_quotes.context", { leadId: p.p_lead })),
  pro_private_lead_quote_list: async ({ ask }, p) => told(await ask("lead_quotes.list", given({ leadId: p.p_lead, after: p.p_after }))),
  pro_private_lead_quote_action_read: async ({ ask }) => told(await ask("lead_quotes.capability"), () => ({ receipt: null })),

  // The list of the screen, what is put off until a day, and what is brought from a file.
  pro_lead_inbox_read_assigned: async ({ ask }, p) => told(await ask("inbox.list", given({ box: p.p_box, stageId: p.p_stage, q: p.p_query, service: p.p_service, channelId: p.p_channel, from: p.p_from, to: p.p_to, after: p.p_after, snapshot: p.p_snapshot, assignee: p.p_assignee }))),
  pro_lead_snooze_read: async ({ ask }, p) => told(await ask("inbox.snooze_read", { kind: p.p_kind, id: p.p_id })),
  pro_lead_inbox_funnel: async ({ ask }, p) => told(await ask("inbox.funnel", { from: p.p_from, to: p.p_to })),
  pro_lead_imports_read: async ({ ask }, p) => told(await ask("inbox.imports", given({ after: p.p_after }))),
  pro_lead_import_preview: async ({ ask }, p) => told(await ask("inbox.preview", { rows: p.p_rows })),
  pro_lead_inbox_mutate: change(SNOOZES),
  pro_lead_import_mutate: change(IMPORTS),
  pro_lead_inbox_action_read: receipt({ ...SNOOZES, ...IMPORTS }, (input, result) => ({ kind: input.action, input, result })),

  // Where they come from, and how far they went.
  pro_lead_origin_channels_read: async ({ ask }, p) => told(await ask("origins.channels", given({ status: p.p_status, q: p.p_query, after: p.p_after, snapshot: p.p_snapshot }))),
  pro_lead_origin_channel_json: async ({ ask }, p) => told(await ask("origins.channel", { channelId: p.p_id }), (v) => v.channel),
  pro_lead_origin_context: async ({ ask }, p) => told(await ask("origins.read", { kind: p.p_kind, id: p.p_id })),
  pro_lead_origin_history_read: async ({ ask }, p) => told(await ask("origins.history", given({ kind: p.p_kind, id: p.p_id, after: p.p_after }))),
  pro_lead_origin_batch: async ({ ask }, p) => told(await ask("origins.many", { refs: p.p_refs })),
  pro_lead_origin_list: async ({ ask }, p) => told(await ask("origins.list", list(p))),
  pro_lead_origin_metrics: async ({ ask }, p) => told(await ask("origins.metrics", list(p))),
  pro_lead_origin_mutate: change(ORIGINS),
  pro_lead_origin_action_read: receipt(ORIGINS),
  pro_lead_commercial_read: async ({ ask }, p) => told(await ask("progress.list", list(p))),
  pro_lead_commercial_metrics: async ({ ask }, p) => told(await ask("progress.metrics", list(p))),
  pro_lead_commercial_detail: async ({ ask }, p) => {
    const args = { kind: p.p_kind, id: p.p_id }, [detail, stage] = await Promise.all([ask("leads.read", args), ask("leads.progress", args)]);
    return detail.ok && stage.ok ? yes({ detail: detail.value, stage: stage.value }) : told(detail.ok ? stage : detail);
  },
  // One key is enough for the two that the screen sends: the second one is only kept, to give it back.
  pro_lead_origin_create: async ({ ask }, p) => {
    const { actionId, channel, lead } = p.p_input as Json, { action: _, kind: __, actionId: leadActionId, ...args } = lead as Json;
    return told(await ask("origins.create_lead", { channel, lead: args, leadActionId }, { id: actionId as string }));
  },
  pro_lead_origin_create_action_read: receipt({ create_lead: "origins.create_lead" }, ({ leadActionId, lead, ...input }, result) => ({ input: { ...input, lead: { action: "create", kind: "manual", actionId: leadActionId, ...(lead as Json) } }, result })),
  pro_lead_origin_create_current: async ({ ask }, p) => {
    const args = { kind: "manual", id: p.p_lead }, [lead, origin] = await Promise.all([ask("leads.read", args), ask("origins.read", args)]);
    return lead.ok && origin.ok ? yes({ item: (lead.value as Json).item, origin: (origin.value as Json).origin }) : told(lead.ok ? origin : lead);
  },

  // The quotes.
  pro_private_estimate_context: async ({ ask }, p) => told(await ask("quotes.context", given({ clientId: p.p_client, sourceKind: p.p_kind, sourceId: p.p_id }))),
  pro_private_estimate_read: async ({ ask }, p) => (p.p_estimate ? orNull(await ask("quotes.read", given({ estimateId: p.p_estimate, after: p.p_after })))
    : told(await ask("quotes.list", given({ status: p.p_status, q: p.p_query, clientId: p.p_client, currency: p.p_currency, after: p.p_after, sourceKind: p.p_kind, sourceId: p.p_source })))),
  pro_private_estimate_sales_page: async ({ ask }, p) => told(await ask("quotes.sales", given({ status: p.p_status, q: p.p_query, clientId: p.p_client, after: p.p_after }))),
  pro_private_estimate_mutate: change(QUOTES),
  pro_private_estimate_action_read: receipt(QUOTES),
  pro_private_estimate_publication_context: async ({ ask }, p) => orNull(await ask("quotes.sharing", { estimateId: p.p_estimate }), ({ byLink: _, ...v }) => v),
  pro_private_estimate_publication_bindings: async ({ ask }, p) => told(await ask("quotes.recipients", given({ estimateId: p.p_estimate, after: p.p_after }))),
  pro_private_estimate_publication_list: async (work, p) => (p.p_side === "owner" ? told(await work.ask("quotes.versions", given({ estimateId: p.p_estimate, after: p.p_after }))) : quotesOf(work, p.p_after as string | null)),
  // One that this business does not have may be one that another one gave to whoever asks: the index says which.
  pro_private_estimate_publication_history: async (work, p) => { const args = given({ publicationId: p.p_publication, after: p.p_after }); return reach(work, "quote", p.p_publication as string, CLOSED, await work.ask("quotes.version_history", args), (owner) => work.ask("received.history", args, { owner })); },
  pro_private_estimate_publication_read: async (work, p) => reach(work, "quote", p.p_publication as string, CLOSED, await version(work, p.p_publication), (owner) => work.ask("received.read", { publicationId: p.p_publication }, { owner })),
  // What a client answers is asked of the business of the quote. The codes that were claimed are not in the object: the link took their place.
  pro_private_estimate_publication_mutate: async (work, p) => ((p.p_input as { recipient?: Json }).recipient?.kind === "claim" ? no("It is shared by its link") : (answerQuote(work, p.p_input as Json) ?? change(VERSIONS)(work, p))),
  pro_private_estimate_publication_action_read: async (work, p) => {
    const shape = (input: Json, result: Json) => ({ inputHash: createHash("sha256").update(canonicalPrivateEstimatePublicationInput(input)).digest("hex"), result }), own = await receipt(VERSIONS, shape)(work, p);
    // Whoever has no business is refused by theirs, which is not there; what they answered is in the one of the quote.
    if (own.error ? own.error.code !== "42501" : (own.data as { receipt: unknown }).receipt) return own;
    const theirs = await answeredQuote(work, p.p_action as string); return theirs === "lost" ? no("One of the businesses did not answer") : yes({ receipt: theirs && shape(theirs.input, theirs.result) });
  },
  pro_estimate_link_publish: async ({ ask }, p) => told(await ask("quotes.share", { estimateId: p.p_estimate, estimateRevision: p.p_revision, email: p.p_email })),
  pro_estimate_business_answer: async ({ ask }, p) => told(await (p.p_action === "undo" ? ask("quotes.undo", { publicationId: p.p_publication }) : ask("quotes.answer", given({ publicationId: p.p_publication, method: p.p_method })))),
  pro_private_estimate_work_context: async ({ ask }, p) => told(await ask("quotes.job_context", { publicationId: p.p_publication })),
  pro_private_estimate_work_candidates: async ({ ask }, p) => told(await ask("quotes.job_candidates", given({ publicationId: p.p_publication, q: p.p_query, after: p.p_after }))),
  pro_private_estimate_work_mapping: async ({ ask }, p) => told(await ask("quotes.agreement", given({ publicationId: p.p_publication, workId: p.p_work }))),
  pro_private_estimate_work_continue: change(TO_JOB),
  pro_private_estimate_work_action_read: receipt(TO_JOB),
  // Answering only some lines is not in the object.
  pro_quote_recorded_acceptance_read: async ({ ask }, p) => { const query = p.p_query as Json; return "estimateId" in query ? told(await ask("quotes.recorded", query)) : no(); },
  pro_quote_record_acceptance: change({ external: "quotes.record" }),

  // What was agreed and what was paid. Materials take from the stock of products, which is not in the object.
  pro_client_operations_page: async ({ ask }, p) => orNull(await ask("ledger.client", given({ clientId: p.p_client, workId: p.p_work || null, after: p.p_after, entriesAfter: p.p_entries_after }))),
  pro_record_client_operation: async ({ ask }, p) => { const { actionId, ...args } = p.p_input as Json; return String(args.kind).startsWith("material") ? no() : told(await ask("ledger.record", { ...args, revision: p.p_revision }, { id: actionId as string }), (v) => v.revision); },
  pro_client_job_balance: async ({ ask }, p) => orNull(await ask("ledger.balance", { workId: p.p_work })),
  pro_client_statement_page: async ({ ask }, p) => orNull(await ask("ledger.statement", given({ clientId: p.p_client, after: p.p_after }))),
  pro_payment_overview_page: async ({ ask }, p) => told(await ask("payments.list", given({ q: p.p_query, status: p.p_status, clientId: p.p_client || null, after: p.p_after, from: p.p_from, through: p.p_through }))),
  pro_payment_overview_read: async ({ ask }, p) => orNull(await ask("payments.read", given({ id: p.p_id, clientId: p.p_client || null, after: p.p_after }))),
  // There are no credit notes in the object: a business that has one waits for them.
  pro_payment_overview_credit_notes: async () => yes({ creditNotesCents: 0, creditNoteCount: 0 }),
  pro_payment_metadata_read: async ({ ask }, p) => orNull(await ask("payments.corrections", given({ id: p.p_id, after: p.p_after }))),
  pro_payment_metadata_correct: async ({ ask }, p) => { const { requestId, ...args } = p.p_input as Json; return orNull(await ask("payments.correct", args, { id: requestId as string })); },
  pro_payment_receipt_read: async ({ ask }, p) => orNull(await ask("payment_receipts.read", { id: p.p_id })),
  pro_payment_receipts_page: async ({ ask }, p) => told(await ask("payment_receipts.list", given({ q: p.p_query, status: p.p_status, clientId: p.p_client || null, after: p.p_after }))),
  pro_payment_receipt_prepare: async ({ ask }, p) => orNull(await ask("payment_receipts.prepare", { entryId: p.p_entry })),

  // What is charged.
  pro_invoice_extras_read: async ({ ask }, p) => orNull(await ask("charges.read", { id: p.p_id })),
  pro_invoice_draft_page: async ({ ask }, p) => told(await ask("charges.search", given({ q: p.p_search, after: p.p_after }))),
  pro_invoice_fiscal_source: async ({ ask }, p) => orNull(await ask("charges.source", { kind: p.p_kind, sourceId: p.p_id })),
  pro_invoice_extras_save: async ({ ask }, p) => { const { action, requestId, ...args } = p.p_input as Json; return ["create", "create_direct", "detail", "reset_detail", "update", "refresh"].includes(action as string) ? told(await ask(`charges.${action}`, args, requestId ? { id: requestId as string } : {}), ID) : no(); },
  pro_invoice_management_read: async ({ ask }, p) => orNull(await ask("charges.state", { id: p.p_id })),
  pro_invoice_management_page: async ({ ask }, p) => told(await ask("charges.list", given({ q: p.p_search, archived: p.p_archived, after: p.p_after }))),
  pro_invoice_recurrence_read: async ({ ask }, p) => { const { id, q, after } = p.p_query as Json; return told(await ask("recurring.list", given({ id: id || undefined, q, after: after || undefined }))); },
  pro_invoice_recurrence_save: async ({ ask }, p) => { const { action, requestId, ...args } = p.p_input as Json; return told(await ask(action === "template" ? "recurring.save" : "recurring.make", args, { id: requestId as string }), ({ replayed: _, ...v }) => v); },
  pro_invoice_management_save: async ({ ask }, p) => { const { action, requestId, ...args } = p.p_input as Json; return ["archive", "restore", "duplicate"].includes(action as string) ? told(await ask(`charges.${action}`, args, requestId ? { id: requestId as string } : {}), ID) : no(); },
  pro_invoice_payments_read: async ({ ask }, p) => orNull(await ask("charges.payments", given({ id: p.p_id, after: p.p_after, candidatesAfter: p.p_candidates_after }))),
  pro_invoice_payment_mutate: async ({ ask }, p) => { const { action, requestId, ...args } = p.p_input as Json; return action === "apply" || action === "unapply" ? orNull(await ask(`charges.${action}`, args, { id: requestId as string })) : no(); },
  pro_invoice_document_settings_read: async ({ ask }) => told(await ask("charges.settings")),
  pro_invoice_document_settings_save: async ({ ask }, p) => told(await ask("charges.save_settings", { revision: p.p_revision, defaults: p.p_defaults })),
  pro_invoice_issuer_read: async ({ ask }) => told(await ask("issuer.read")),
  pro_invoice_issuer_save: async ({ ask }, p) => told(await ask("issuer.save", { revision: p.p_revision, issuer: p.p_issuer })),
  pro_company_fiscal_identity: identity,
};

type Shared = { publication: Json & { publicationId: string; content: unknown }; recipient: { email: string | null }; answerable: { code: string | null; answer: Json | null } };
export const SALES_TABLES: Record<string, Table> = {
  pro_lead_followups: async ({ ask }, { where }) => (Array.isArray(where.lead_id) ? told(await ask("followups.many", { ids: where.lead_id }), ({ items }) => (items as Json[]).map((f) => ({ lead_id: f.leadId, due_date: f.dueDate, note: f.note, status: f.status }))) : no()),
  // Without a version, only whether there are links; there are.
  pro_estimate_links: async (work, { where }) => (where.publication_id ? orNull(await version(work, where.publication_id), (v) => ({ public_code: (v as Shared).answerable.code, email: (v as Shared).recipient.email })) : yes([])),
  quote_answers: async (work, { where }) => {
    const [id, ...more] = (where.publication_id ?? []) as string[]; if (!id || more.length) return no();
    return told(await version(work, id), (v) => { const { answer } = (v as Shared).answerable; return answer ? [{ publication_id: id, ...answer }] : []; });
  },
  pro_private_estimate_publications: async (work, { where, columns }) => columns === "owner_id" ? quoteOwner(where.id as string) : orNull(await version(work, where.id), (v) => ({ content: (v as Shared).publication.content })),
  pro_quote_recorded_acceptances: async ({ ask }, { where }) => {
    const a = await ask("quotes.agreement", { publicationId: where.publication_id }); if (!a.ok) return told(a);
    const { agreement } = a.value as { agreement: { estimateId: string; workId: string } | null }; if (!agreement || agreement.workId !== where.work_id) return yes(null);
    return told(await ask("quotes.recorded", { estimateId: agreement.estimateId }), ({ recorded }) => ((recorded as Json | null)?.publicationId === where.publication_id ? { publication_id: where.publication_id } : null));
  },
};
