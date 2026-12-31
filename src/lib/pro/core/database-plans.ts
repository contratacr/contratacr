import { CLOSED, HIDDEN, reach } from "./database-person";
import { given, input, no, orNull, told, yes, type Json, type Rpc } from "./database-tools";

/** The installment plans (plans.ts), as their three routes ask for them, and what is charged of a job by parts (billing.ts). */
const ID = (v: Json) => v.id;
const OWNER: Record<string, string> = { create: "plans.create", edit: "plans.edit", cancel: "plans.cancel", invoice: "plans.invoice" };
export const PLANS: Record<string, Rpc> = {
  pro_payment_plan_read: async ({ ask }, p) => orNull(await ask("plans.read", { workId: p.p_work })),
  pro_invoice_billing_sources: async ({ ask }, p) => orNull(await ask("billing.read", { workId: p.p_work })),
  pro_invoice_billing_create: async ({ ask }, p) => { const { action, requestId: id, ...args } = input(p.p_input) as Json; return action === "create_billing" ? told(await ask("billing.create", args, { id: id as string }), ID) : no(); },
  pro_payment_plan_notices: async ({ ask }, p) => orNull(await ask("plans.notices", { workId: p.p_work })),
  pro_payment_plan_mutate: async ({ ask }, p) => { const { action, actionId: id, ...args } = input(p.p_input); return Object.hasOwn(OWNER, action) ? told(await ask(OWNER[action], args, { id })) : no(); },
  pro_payment_plan_client_read: async (work, p) => { const args = { requestId: p.p_request }; return reach(work, "request", p.p_request as string, HIDDEN, null, (owner) => work.ask("bookings.plan", args, { owner }), (r) => orNull(r)); },
  pro_payment_plan_client_mutate: async (work, p) => { const { action, actionId: id, ...args } = input(p.p_input); return action === "accept" ? reach(work, "request", args.requestId as string, CLOSED, null, (owner) => work.ask("bookings.accept_plan", args, { id, owner })) : no(); },
  pro_payment_plan_mora_read: async ({ ask }, p) => orNull(await ask("plan_reminders.read", p.p_query as Json)),
  pro_payment_plan_reminders_prepare: async ({ ask }, p) => told(await ask("plan_reminders.prepare", p.p_input as Json)),
  pro_payment_plan_reminders_queue: async ({ ask }) => told(await ask("plan_reminders.queue")),
  pro_payment_plan_reminders_mark: async ({ ask }, p) => told(await ask("plan_reminders.mark", p.p_input as Json)),
  // Only of the business in which the owner is: the screen of a client, which also asks it of another, still waits.
  pro_client_installment_reminders_run: async ({ ask, owner }, p) => (p.p_owner === owner ? told(await ask("plan_reminders.tell_clients", { today: given(p).p_today ?? null })) : yes(0)),
};
