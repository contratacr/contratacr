import { given, no, orNull, told, yes, type Json, type Rpc } from "./database-tools";

/** The lists that go across the jobs of a business (lists.ts), as the routes of today ask for them. */
const tasks = (planning: boolean): Rpc => async ({ ask }, p) => told(await ask("tasks.page", { ...given({ status: p.p_status, timing: p.p_timing, q: p.p_query, after: p.p_after, workId: p.p_work, assignee: p.p_assignee }), planning }));
export const LISTS: Record<string, Rpc> = {
  pro_task_center_read: tasks(false),
  pro_task_center_filtered_read: tasks(true),
  pro_task_center_jobs_read: async ({ ask }, p) => told(await ask("tasks.jobs", given({ q: p.p_query, after: p.p_after }))),
  pro_task_center_filter_options: async ({ ask }) => told(await ask("tasks.options")),
  pro_client_pending_work_page: async ({ ask }, p) => orNull(await ask("clients.pending", given({ id: p.p_client, after: p.p_after }))),
  pro_work_invoices_read: async ({ ask }, p) => told(await ask("charges.of_job", { workId: p.p_work })),
  pro_reports_read: async ({ ask }, p) => told(await ask("reports.read", given({ from: p.p_from, to: p.p_to }))),
  // The profile and the logo are of the account, and stay where they are; the view of a client is not in the object yet.
  pro_getting_started_read: async ({ ask, owner, today }) => {
    const [ours, profiles, brand] = await Promise.all([ask("guide.read"), today.from("professionals").select("business_name, call_phone, whatsapp, formatted_address").eq("profile_id", owner), today.from("pro_document_branding").select("owner_id").eq("owner_id", owner).maybeSingle()]);
    if (profiles.error || brand.error) return no();
    const said = (v: unknown) => typeof v === "string" && !!v.trim(), profile = (profiles.data as Json[]).some((r) => said(r.business_name) && (said(r.call_phone) || said(r.whatsapp)) && said(r.formatted_address));
    return told(ours, (v) => { const steps = Object.entries({ profile, branding: !!brand.data, customer: v.customer, quote: v.quote, job: v.job, client_linked: v.client_linked, client_view: false, billing: v.billing, team: v.team }).map(([key, done]) => ({ key, done })); return { steps, done: steps.filter((s) => s.done).length, total: steps.length }; });
  },
  // Who sends the reminders of the appointments reads the old rows: until it asks the object, they are not offered, and nobody turns on something that would not arrive.
  pro_appointment_reminder_preferences_record: async (_, p) => (p.p_input ? { data: null, error: { code: "42501", message: "Reminders are not enabled here" } } : yes({ enabled: false, revision: 0, available: false })),
};
