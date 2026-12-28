import { given, input, no, orNull, told, yes, type Json, type Rpc } from "./database-tools";
import { HIDDEN, reach } from "./database-person";
import { canonical } from "./store";

/** The budget of a job (budget.ts, budget-extras.ts), as its three routes ask for it. */
const CHANGES = ["save_group", "save_item", "archive", "restore", "assign"], EXTRAS = ["price", "share", "revoke", "apply_library"];
const LIBRARY = "id,kind,code,title,parentId:parent_id,vatCode:vat_code,markupBp:markup_bp,archived";

export const BUDGETS: Record<string, Rpc> = {
  pro_work_budget_read: async ({ ask }, p) => {
    const view = p.p_view as string;
    if (view === "overview") return told(await ask("budget.overview", { workId: p.p_work }));
    if (!["codes", "code", "costs", "cost", "history"].includes(view)) return no();
    return told(await ask(`budget.${view}`, given({ workId: p.p_work, status: p.p_status, q: p.p_query, code: p.p_code, kind: p.p_kind, after: p.p_after, revision: p.p_revision, fingerprint: p.p_fingerprint })));
  },
  pro_work_budget_action_read: async ({ ask }, p) => told(await ask("budget.action", { actionId: p.p_action })),
  pro_work_budget_mutate: async ({ ask }, p) => { const { action, actionId: id, ...args } = input(p.p_input); return CHANGES.includes(action) ? told(await ask(`budget.${action}`, args, { id })) : no(); },
  // The codes of the library are of the account: here only their names are put in.
  pro_cost_code_forecast_read: async ({ ask, owner, today }, p) => {
    const r = await ask("budget.forecast", { workId: p.p_work }); if (!r.ok) return told(r);
    const value = r.value as { rows: { libraryId: string | null; libraryCode: string | null }[] }, wanted = [...new Set(value.rows.flatMap((x) => (x.libraryId ? [x.libraryId] : [])))];
    if (wanted.length) {
      const found = await today.from("pro_cost_code_library").select("id,code").eq("owner_id", owner).in("id", wanted); if (found.error) return no();
      const code = new Map(((found.data ?? []) as { id: string; code: string }[]).map((l) => [l.id, l.code]));
      for (const row of value.rows) row.libraryCode = (row.libraryId && code.get(row.libraryId)) || null;
    }
    return yes(value);
  },
  pro_cost_code_extras_mutate: async ({ ask, owner, today }, p) => {
    const asked = input(p.p_input), { action, actionId: id, ...args } = asked; if (!EXTRAS.includes(action)) return no();
    if (action !== "apply_library") return told(await ask(`budget.${action}`, args, { id }));
    // A repeated one is answered without reading the library again, which may have changed since.
    const before = await ask("budget.extra_done", { actionId: id }); if (!before.ok) return told(before);
    const { done } = before.value as { done: { input: Json; result: Json } | null };
    if (done) return canonical(done.input) === canonical(asked) ? yes(done.result) : { data: null, error: { code: "40001", message: "Budget extras action reused" } };
    const all = await today.from("pro_cost_code_library").select(LIBRARY).eq("owner_id", owner).limit(1000); if (all.error) return no();
    const library = (all.data ?? []) as unknown as { id: string; parentId: string | null }[], chosen = new Set(Array.isArray(args.libraryIds) ? args.libraryIds : []);
    for (const l of library) if (chosen.has(l.id) && l.parentId) chosen.add(l.parentId);
    return told(await ask("budget.apply_library", { ...args, library: library.filter((l) => chosen.has(l.id)) }, { id }));
  },
  pro_cost_code_client_read: async (work, p) => { const args = { requestId: p.p_request }; return reach(work, "request", p.p_request as string, HIDDEN, null, (owner) => work.ask("bookings.budget", args, { owner }), (r) => orNull(r)); },
  pro_work_budget_sync_read: async ({ ask }, p) => told(await ask("budget.sync_read", { workId: p.p_work })),
  pro_work_budget_sync_apply: async ({ ask }, p) => { const { action, actionId: id, ...args } = input(p.p_input); return action === "apply" ? told(await ask("budget.sync_apply", args, { id })) : no(); },
};
