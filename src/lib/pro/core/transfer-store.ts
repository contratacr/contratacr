import { settle } from "./charges";
import { tellEverything } from "./deliver";
import { MIGRATIONS } from "./migrations";
import type { Row, Store } from "./store";
import type { ObjectTables } from "./transfer";

// The two ends of the transfer inside the object (docs/infra/negocio-en-objetos.md, section 8). Nobody but the site itself calls them: they are methods of the Worker, not commands.

/** Whoever stands on another goes after it; a payment that was taken back, after what it covered. */
const ORDER = ["meta", "modules", "members", "invites", "custom_roles", "member_roles", "module_denies", "activity", "clients", "client_fiscal", "jobs", "job_invites", "openings", "booking_settings", "visit_settings", "requests", "request_events", "reminders", "reschedules", "preparations", "preparation_events", "leads", "request_shelf", "lead_followups", "lead_assignments", "stages", "request_stages", "lead_notes", "lead_tags", "lead_tasks", "files", "channels", "lead_origins", "lead_snoozes", "lead_imports", "lead_import_rows", "lead_jobs", "job_tasks", "job_plans", "job_phases", "task_plans", "task_waits", "job_milestones", "work_calendar", "job_notes", "suppliers", "expenses", "job_costs", "activities", "time_entries", "timers", "job_files", "tracking", "tracking_events", "preferences", "contacts", "issuer", "quotes", "quote_versions", "link_consents", "quote_events", "quote_answers", "quote_jobs", "entries", "payment_details", "payment_receipts", "charge_settings", "charges", "allocations", "plans", "plan_revisions", "plan_items", "plan_acceptances", "plan_history", "plan_reminders", "plan_client_notices", "plan_charges", "charge_items", "punch_items", "task_templates", "task_template_rows", "task_template_tags", "budget_state", "budget_codes", "budget_assignments", "budget_actions", "budget_settings", "budget_extra", "budget_shares", "budget_extra_actions", "budget_syncs", "budget_sync_actions", "job_types", "job_tags", "job_details", "job_tag_links", "job_statuses", "job_hub", "notices", "notice_settings", "notice_channels", "notice_extras", "charge_deliveries", "charge_delivery_events", "job_views", "client_tags", "client_merges", "client_imports", "client_fields", "client_field_values", "client_channels", "client_extras", "expense_details", "expense_payments", "expense_receipts", "messages", "message_reads", "job_folders", "job_file_places", "file_purges", "task_comments", "task_comment_versions", "task_files", "file_families", "file_family_members", "file_versions", "file_comments", "file_comment_events", "crew", "crew_invites", "crew_events", "crew_notes", "task_crew", "crew_comments", "crew_mentions", "crew_notices", "crew_files", "crew_file_events", "file_mentions", "file_mention_notices", "job_managers", "recurring_charges", "recurring_made", "file_notes", "job_covers", "hidden_documents", "job_opens", "lead_answers", "comparisons", "folder_access", "handover_drafts", "handover_photos", "handovers", "events"];
/** What the object writes for itself and nobody brings back. */
export const OWN = ["receipts", "outbox", "counters", "external_refs", "old_links"];
const PLACED: Record<string, string> = { events: "n", activity: "n", tracking_events: "n", charge_delivery_events: "n", messages: "n", plan_history: "n", plan_reminders: "n", clients: "position", jobs: "position", requests: "position", request_events: "position", reschedules: "position", job_costs: "position", entries: "position" };

export type Received = { ok: true; rows: number } | { ok: false; why: "used" | "newer" | "rows"; message: string };
const tablesOf = (store: Store) => store.all<{ name: string }>("select name from sqlite_master where type = 'table' and name not like 'sqlite%' and substr(name, 1, 1) <> '_'").map((t) => t.name);
/** Nobody changed anything here since it arrived, or it never arrived. */
const untouched = (store: Store) => store.meta("used") === null && !store.one("select 1 x from receipts limit 1");

/** The whole business at once. Only where there is nothing, or what came the last time and nobody used. If one row does not fit, none stays. */
export function receive(store: Store, owner: string, tables: ObjectTables, version: number, now: number): Received {
  if (version !== MIGRATIONS.length) return { ok: false, why: "newer", message: "The site and its business are of two versions" };
  const strange = Object.keys(tables).filter((t) => !ORDER.includes(t)); if (strange.length) return { ok: false, why: "rows", message: `Unknown tables: ${strange.join(", ")}` };
  let at = "";
  try {
    return store.transaction(() => {
      if (store.opened()) {
        if (store.meta("received") === null || !untouched(store)) return { ok: false, why: "used", message: "This business already has something of its own" };
        store.run("pragma defer_foreign_keys = on");
        for (const t of tablesOf(store).filter((n) => n !== "meta")) store.run(`delete from ${t}`);
        store.run("delete from meta where key <> 'version'");
        reseed(store);
      }
      store.migrate(); store.run("pragma defer_foreign_keys = on");
      store.setMeta("owner", owner); store.setMeta("received", String(now)); store.setMeta("life", String(now));
      // Those of the business instead of those of the start.
      if (tables.job_types) store.run("delete from job_types");
      let rows = 0; const put = (t: string, list: Row[]) => { at = t; for (const r of list) { store.insert(t, r); rows++; } }, back = (r: Row) => r.kind === "payment_void";
      for (const t of ORDER) if (tables[t]) put(t, t === "entries" ? tables[t].filter((r) => !back(r)) : tables[t]);
      put("entries", (tables.entries ?? []).filter(back));
      at = "charges"; settle(store, owner, now);
      at = "references"; const lost = store.all<{ table: string; parent: string }>("pragma foreign_key_check"); if (lost.length) throw new Error(`${lost.length} rows without what they stand on, the first of ${lost[0].table} without ${lost[0].parent}`);
      tellEverything(store, now);
      return { ok: true, rows };
    });
  } catch (error) { return { ok: false, why: "rows", message: `${at}: ${error instanceof Error ? error.message : "failed"}` }; }
}
/** The types of the start are written by the migration, once: a second arrival puts them again. */
function reseed(store: Store): void { for (const step of MIGRATIONS.flat()) if (step.startsWith("insert into job_types")) store.run(step); }

/** All the rows, in their order, but the ones that are only of the object. `null`: there is no business here. */
export function everything(store: Store): { tables: ObjectTables; used: boolean; receivedAt: number | null } | null {
  if (!store.opened()) return null;
  return { tables: Object.fromEntries(tablesOf(store).filter((t) => !OWN.includes(t)).map((t) => [t, store.all(`select * from ${t}${PLACED[t] ? ` order by ${PLACED[t]}` : ""}`)])), used: !untouched(store), receivedAt: Number(store.meta("received")) || null };
}
