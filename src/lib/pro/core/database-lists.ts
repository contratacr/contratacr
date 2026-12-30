import { change, given, input, no, orNull, told, yes, type Db, type Json, type Rpc } from "./database-tools";
import { businessesWith } from "./where-today";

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
  // The profile and the logo are of the account, and stay where they are.
  pro_task_center_detail_read: async ({ ask }, p) => told(await ask("task_detail.read", { workId: p.p_work, taskId: p.p_task })),
  pro_task_center_comment_add: async ({ ask }, p) => { const { actionId, ...args } = input(p.p_input); return told(await ask("task_detail.comment", args, { id: actionId }), (v) => v); },
  pro_task_center_comment_change: change({ edit: "task_detail.edit", delete: "task_detail.delete" }, undefined, (v) => v), pro_task_center_file_link: change({ link: "task_detail.link", unlink: "task_detail.unlink" }, undefined, (v) => v),
  pro_reports_finance_read: async ({ ask }, p) => told(await ask("reports.finance", given({ from: p.p_from, to: p.p_to }))),
  /** What the home asks of the business (home-guide-data.ts); there is no function of the database with this name. */
  pro_home_guide_read: async ({ ask }) => told(await ask("guide.home")),
  // Whoever may not use the business is refused by any of its answers.
  pro_private_work_tools_enabled: async ({ ask }) => { const r = await ask("guide.home"); return r.ok ? yes(true) : r.code === "42501" ? yes(false) : told(r); },
  pro_getting_started_read: async ({ ask, owner, today }) => {
    const [ours, profiles, brand] = await Promise.all([ask("guide.read"), today.from("professionals").select("business_name, call_phone, whatsapp, formatted_address").eq("profile_id", owner), today.from("pro_document_branding").select("owner_id").eq("owner_id", owner).maybeSingle()]);
    if (profiles.error || brand.error) return no();
    const said = (v: unknown) => typeof v === "string" && !!v.trim(), profile = (profiles.data as Json[]).some((r) => said(r.business_name) && (said(r.call_phone) || said(r.whatsapp)) && said(r.formatted_address));
    return told(ours, (v) => { const steps = Object.entries({ profile, branding: !!brand.data, customer: v.customer, quote: v.quote, job: v.job, client_linked: v.client_linked, client_view: v.client_view, billing: v.billing, team: v.team }).map(([key, done]) => ({ key, done })); return { steps, done: steps.filter((s) => s.done).length, total: steps.length }; });
  },
  // What each person chose stays in the database, and its function answers. It only does not see what somebody asked a business that is in its object: the index says which.
  pro_appointment_reminder_preferences_record: async ({ today }, p) => {
    const first = await today.rpc("pro_appointment_reminder_preferences_record", p);
    if (first.error?.code !== "42501" && (first.error || (first.data as Json).available)) return first;
    const asked = await askedOf(today, p.p_actor as string);
    if (asked === null) return no();
    // Without something that was asked of a business that has them allowed, the answer of the database stands.
    return asked ? today.rpc("pro_appointment_reminder_preferences_record", { ...p, p_elsewhere: true }) : first;
  },
};
/** Whether the person asked something of a business that has the reminders allowed and is open. `null`: it is not known. */
async function askedOf(today: Db, person: string): Promise<boolean | null> {
  const found = await businessesWith("request", person, 100);
  if (typeof found === "string") return found === "none" ? false : null;
  const owners = found.rows.map((r) => r.owner); if (!owners.length) return false;
  const [on, people, professionals] = await Promise.all([
    today.from("pro_appointment_reminder_rollout").select("owner_id").eq("enabled", true).in("owner_id", owners),
    today.from("profiles").select("id, is_disabled").in("id", owners),
    today.from("professionals").select("profile_id, is_banned").in("profile_id", owners),
  ]);
  if (on.error || people.error || professionals.error) return null;
  return (on.data as Json[]).some((r) => (people.data as Json[]).some((o) => o.id === r.owner_id && !o.is_disabled) && (professionals.data as Json[]).some((o) => o.profile_id === r.owner_id && !o.is_banned));
}
