// The budget of a job, for the comparator: which function of the database answers each command today. Not a test.
import { functions as before, ROUTES as BEFORE, states as beforeStates } from "./_planes.mjs";

export const ROUTES = BEFORE;
const read = (view) => ({ owner, args }) => ["select pro_work_budget_read($1,$2,$3,$4,$5,$6,$7,$8,$9,$10) v", [owner, args.workId, view, args.status ?? "all", args.q ?? "", args.code ?? null, args.kind ?? null, args.after ?? null, args.revision ?? null, args.fingerprint ?? null]];
/** The function answers a repeated change with the same thing and does not say so. */
const again = (table, mine) => `||(select case when n>0 then '{"replayed":true}'::jsonb else '{}'::jsonb end from (select count(*) n from ${table} where ${mine}=$1 and action_id=$3::uuid) x)`;
const mutate = (fn, action, kept) => ({ owner, id, args }) => { const { library: _, ...rest } = args; return [`select ${fn}($1,$2::jsonb)${kept ? again(kept, "owner_id") : ""} v`, [owner, { action, actionId: id, ...rest }, ...(kept ? [id] : [])]]; };
export const functions = {
  ...before,
  "budget.overview": read("overview"), "budget.codes": read("codes"), "budget.code": read("code"), "budget.costs": read("costs"), "budget.cost": read("cost"), "budget.history": read("history"),
  "budget.action": ({ owner, args }) => ["select pro_work_budget_action_read($1,$2) v", [owner, args.actionId]],
  ...Object.fromEntries(["save_group", "save_item", "archive", "restore", "assign"].map((a) => [`budget.${a}`, mutate("pro_work_budget_mutate", a, "pro_work_budget_actions")])),
  ...Object.fromEntries(["price", "share", "revoke", "apply_library"].map((a) => [`budget.${a}`, mutate("pro_cost_code_extras_mutate", a)])),
  "budget.forecast": ({ owner, args }) => ["select pro_cost_code_forecast_read($1,$2) v", [owner, args.workId]],
  "budget.sync_read": ({ owner, args }) => ["select pro_work_budget_sync_read($1,$2) v", [owner, args.workId]],
  "budget.sync_apply": mutate("pro_work_budget_sync_apply", "apply", "pro_work_budget_doc_actions"),
  "bookings.budget": ({ person, args }) => ["select pro_cost_code_client_read($1,$2) v", [person, args.requestId]],
};
export const states = {
  async postgres(q, owner) {
    const rows = (text) => q(text, [owner]);
    return {
      ...(await beforeStates.postgres(q, owner)),
      budgets: await rows("select work_id job,client_id client,revision from pro_work_budget_state where owner_id=$1"),
      budgetCodes: await rows("select work_id job,kind,code,title,planned_cents::float8 planned,archived from pro_work_budget_codes where owner_id=$1"),
      budgetAssigned: await rows("select work_id job,kind,source_id::text source from pro_work_budget_assignments where owner_id=$1 and code_id is not null"),
      budgetPrices: await rows("select work_id job,markup_bp markup,vat_code vat from pro_work_budget_line_settings where owner_id=$1"),
      budgetExtra: await rows("select work_id job,revision from pro_work_budget_extra_state where owner_id=$1"),
      budgetShares: await rows("select work_id job,(snapshot->>'totalCents')::float8 total,revoked_reason reason from pro_work_budget_client_shares where owner_id=$1"),
      budgetSyncs: await rows("select work_id job,source_id::text source,created_codes created,planned_cents::float8 planned from pro_work_budget_doc_syncs where owner_id=$1"),
    };
  },
  async object(tables, owner) {
    const t = await tables({
      budgets: ["select job_id job, client_id client, revision from budget_state"],
      budgetCodes: ["select job_id job, kind, code, title, planned_cents planned, archived from budget_codes"],
      budgetAssigned: ["select job_id job, kind, source_id source from budget_assignments where code_id is not null"],
      budgetPrices: ["select job_id job, markup_bp markup, vat_code vat from budget_settings"],
      budgetExtra: ["select job_id job, revision from budget_extra"],
      budgetShares: ["select job_id job, json_extract(snapshot, '$.totalCents') total, revoked_reason reason from budget_shares"],
      budgetSyncs: ["select job_id job, source_id source, created_codes created, planned_cents planned from budget_syncs"],
    });
    return { ...(await beforeStates.object(tables, owner)), ...t, budgetCodes: t.budgetCodes.map((r) => ({ ...r, archived: r.archived === 1 })) };
  },
};
