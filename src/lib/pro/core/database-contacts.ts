import { change, input, told, type Json, type Result, type Rpc } from "./database-tools";
import type { CoreResult } from "./client";

/** What a business keeps of its clients (clientbook.ts), as the routes of today ask for it. */
const WHY: Record<string, string> = { "Field capacity reached": "pro_contact_field_capacity", "Field kind in use": "pro_contact_field_kind_in_use", "Option in use": "pro_contact_field_option_in_use", "Check the channel": "pro_contact_channel_invalid", "Repeated channel": "pro_contact_channel_repeated", "Customer to archive has records": "pro_contact_merge_records" };
/** With the mark by which the route says what is wrong. */
function why(r: CoreResult): Result { const v = told(r); if (!v.error) return v; const field = /^Invalid field value (.+)$/.exec(v.error.message)?.[1], hint = field ? `pro_contact_field_value:${field}` : WHY[v.error.message]; return hint ? { data: null, error: { ...v.error, hint } } : v; }
export const CONTACTS: Record<string, Rpc> = {
  pro_contacts_read: async ({ ask }) => told(await ask("clientbook.read")),
  pro_contacts_export: async ({ ask }, p) => told(await ask("clientbook.export", { tag: p.p_tag, group: p.p_group, archived: p.p_archived })),
  pro_contacts_preview: async ({ ask }, p) => told(await ask("clientbook.preview", { rows: p.p_rows })),
  pro_contact_tags_manage: async ({ ask }, p) => { const { action, tag, name } = p.p_input as Json; return told(await (action === "tag_rename" ? ask("clientbook.rename_tag", { tag, name }) : ask("clientbook.delete_tag", { tag }))); },
  pro_contacts_mutate: async (work, p) => {
    const v = input(p.p_input); if (v.action !== "merge") return change({ import: "clientbook.import", tags: "clientbook.tags" })(work, p);
    const { action: _, actionId: id, ...args } = v, r = await work.ask("clientbook.merge", args, { id }), said = why(r); if (said.error?.hint !== "pro_contact_merge_records") return said;
    // What it is that does not let them be joined, for the screen.
    const all = await work.ask("clientbook.blockers", { id: args.mergeId }); return { data: null, error: { ...said.error, details: JSON.stringify(all.ok ? (all.value as { blockers: unknown[] }).blockers : []) } };
  },
  pro_contact_fields_read: async ({ ask }) => told(await ask("clientfields.read")),
  pro_contact_fields_mutate: async ({ ask }, p) => {
    const { action, actionId: id, ...args } = input(p.p_input); if (action === "extras_save") return why(await ask("clientextras.save", args, { id }));
    return why(await ask(`clientfields.${action.replace("field_", "")}`, args, { id }));
  },
  pro_contact_extras_read: async ({ ask }, p) => told(await ask("clientextras.read", { id: p.p_client })),
  pro_contact_extras_export: async ({ ask }) => told(await ask("clientextras.export")),
  pro_contact_extras_preview: async ({ ask }, p) => told(await ask("clientextras.preview", { rows: p.p_rows, extras: p.p_extras })),
  pro_contact_extras_import: async ({ ask }, p) => { const { action: _, actionId: id, ...args } = input(p.p_input); return why(await ask("clientextras.import", args, { id })); },
  pro_contact_channel_promote: async ({ ask }, p) => { const { action: _, actionId: id, ...args } = input(p.p_input); return told(await ask("clientextras.promote", args, { id })); },
};
