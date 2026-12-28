// What the simple screen reads across the jobs, for the comparator: which function of the database answers each command today. Not a test.
import { functions as before, ROUTES as BEFORE, states as beforeStates } from "./_pantallas.mjs";

const there = (sql) => `select prueba_there(${sql}) v`;
export const ROUTES = BEFORE, states = beforeStates;
export const functions = {
  ...before,
  "tasks.page": ({ owner, args: a }) => (a.planning ? ["select pro_task_center_filtered_read($1,$2,$3,$4,$5,$6,$7) v", [owner, a.status ?? "open", a.timing ?? "all", a.q ?? "", a.after ?? null, a.workId ?? null, a.assignee ?? null]] : ["select pro_task_center_read($1,$2,$3,$4,$5) v", [owner, a.status ?? "open", a.timing ?? "all", a.q ?? "", a.after ?? null]]),
  "tasks.jobs": ({ owner, args }) => ["select pro_task_center_jobs_read($1,$2,$3) v", [owner, args.q ?? "", args.after ?? null]], "tasks.options": ({ owner }) => ["select pro_task_center_filter_options($1) v", [owner]],
  "clients.pending": ({ owner, args }) => [there("pro_client_pending_work_page($1,$2,$3::jsonb)"), [owner, args.id, args.after ?? null]],
  "charges.of_job": ({ owner, args }) => ["select pro_work_invoices_read($1,$2) v", [owner, args.workId]], "reports.read": ({ owner, args }) => ["select pro_reports_read($1,$2::date,$3::date) v", [owner, args.from ?? null, args.to ?? null]],
};
