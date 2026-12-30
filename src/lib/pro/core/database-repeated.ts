import { HIDDEN, reach } from "./database-person";
import { change, given, input, no, orNull, prefixed, receipt, told, type Json, type Rpc } from "./database-tools";

/** What is left to finish in a job (punchlist.ts) and the lists of tasks that are used again (templates.ts), as their routes ask for them. */
const LISTED = prefixed("templates", "save", "capture", "archive", "restore", "append", "tags", "apply"), template = change(LISTED);
const shown = (command: string, args: (p: Json) => Json): Rpc => async (work, p) => reach(work, "request", p.p_request as string, HIDDEN, null, (owner) => work.ask(command, args(p), { owner }), (r) => orNull(r));
const listImage = shown("bookings.punch_image", (p) => ({ requestId: p.p_request, taskId: p.p_task }));
export const REPEATED: Record<string, Rpc> = {
  pro_work_punchlist_read: async ({ ask }, p) => orNull(await ask("punchlist.read", { workId: p.p_work })),
  pro_work_punchlist_mutate: change(prefixed("punchlist", "create", "update", "complete", "reopen", "archive", "mark")),
  pro_work_punchlist_client_read: shown("bookings.punchlist", (p) => ({ requestId: p.p_request })),
  pro_work_punch_image: async (work, p) => (p.p_request ? listImage(work, p) : orNull(await work.ask("punchlist.image", { taskId: p.p_task }))),
  pro_task_templates_read: async ({ ask }, p) => orNull(await (p.p_template ? ask("templates.read", { templateId: p.p_template }) : ask("templates.list", given({ status: p.p_status, q: p.p_query, after: p.p_after })))),
  pro_task_template_preview: async ({ ask }, p) => told(await ask("templates.preview", { templateId: p.p_template, workId: p.p_work, startDate: p.p_start ?? null })),
  pro_task_template_action_read: receipt(LISTED), pro_task_templates_mutate: template, pro_task_template_extend: template,
  pro_task_template_apply_mapped: async ({ ask }, p) => { const { action, actionId: id, ...args } = input(p.p_input); return action === "apply" ? told(await ask("templates.apply_mapped", args, { id }), (v) => v) : no(); },
};
