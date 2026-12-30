import { CLOSED, HIDDEN, reach } from "./database-person";
import { change, given, input, orNull, prefixed, told, yes, type Json, type Rpc } from "./database-tools";

/** What each one is told and what the client of a job is shown (notices.ts and showing.ts), as the routes of today ask for them. Whose notices they are is not taken from what arrives: it is whoever is signed in. */
const toClient = (command: string): Rpc => async (work, p) => reach(work, "request", p.p_request as string, HIDDEN, null, (owner) => work.ask(command, { requestId: p.p_request }, { owner }), (r) => orNull(r));
export const NOTICES: Record<string, Rpc> = {
  pro_notifications_unread: async ({ ask }) => told(await ask("notices.count"), (v) => v.unread),
  pro_notifications_read: async ({ ask }, p) => told(await ask("notices.page", { view: p.p_filter, after: p.p_after ?? null })),
  pro_notifications_mutate: change(prefixed("notices", "read", "unread", "read_all", "settings")),
  pro_notification_channels_read: async ({ ask }) => told(await ask("notices.channels")),
  pro_notification_channels_save: async ({ ask }, p) => { const { actionId: id, ...args } = input(p.p_input); return told(await ask("notices.save_channels", args, { id })); },
  pro_notification_extras_read: async ({ ask }) => told(await ask("notices.extras")),
  pro_notification_extras_save: async ({ ask }, p) => told(await ask("notices.save_extras", p.p_input as Json)),

  pro_invoice_delivery_read: async ({ ask }, p) => orNull(await ask("charges.shown", { id: p.p_draft })),
  pro_invoice_delivery_mutate: async ({ ask }, p) => {
    const { action, actionId: id, draftId, email, emailRef } = input(p.p_input);
    return told(await (action === "send" ? ask("charges.show", { id: draftId, email: email ?? false, emailRef: emailRef ?? null }, { id }) : action === "recall" ? ask("charges.hide", { id: draftId }, { id }) : { ok: false as const, code: CLOSED, message: "" }));
  },
  pro_invoice_delivery_client_read: toClient("bookings.charges"),
  pro_client_dashboard_read: async ({ ask }, p) => orNull(await ask("views.read", given({ workId: p.p_work }))),
  pro_client_dashboard_mutate: async ({ ask }, p) => { const { actionId: id, action: _, ...args } = input(p.p_input); return told(await ask("views.save", args, { id })); },
  pro_client_dashboard_client_read: toClient("bookings.view"),
  pro_client_finances_client_read: toClient("bookings.finances"), pro_client_project_overview: toClient("bookings.overview"),
  pro_client_presentation_client: toClient("bookings.cover"), pro_client_presentation_read: async ({ ask }, p) => orNull(await ask("covers.read", { workId: p.p_work })),
  pro_client_presentation_open: toClient("bookings.opened"),
  pro_client_presentation_mutate: async ({ ask }, p) => { const { action, actionId: id, ...args } = input(p.p_input); return told(await ask(action === "save" ? "covers.save" : "covers.hide", args, { id }), (v) => v); },
  pro_client_project_quotes_read: (work, p) => reach(work, "request", p.p_request as string, HIDDEN, null, (owner) => work.ask("bookings.quotes", { requestId: p.p_request }, { owner }), (r) => (!r.ok && r.code === HIDDEN ? yes({ items: [] }) : told(r))),
  pro_client_journal_read: (work, p) => reach(work, "request", p.p_request as string, CLOSED, null, (owner) => work.ask("bookings.journal", { requestId: p.p_request }, { owner }), (r) => told(r)),
  pro_client_journal_photo: async (work, p) => { const r = await NOTICES.pro_client_journal_read(work, p); return r.error ? r : yes(null); },
  pro_work_journal_read: async ({ ask }, p) => orNull(await ask("journal.read", { workId: p.p_work })),
  pro_work_journal_mutate: async ({ ask }, p) => { const { action: _, actionId: id, ...args } = input(p.p_input); return told(await ask("journal.set", args, { id })); },
};
