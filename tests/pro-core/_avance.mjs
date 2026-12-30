// What is charged of a job by parts, for the comparator: which function of the database answers each command today. Not a test.
import { functions as spending } from "./_gastos.mjs";
import { functions as before, ROUTES as BEFORE, states as beforeStates } from "./_presupuesto.mjs";

export const ROUTES = BEFORE;
const there = (sql) => `select prueba_there(${sql}) v`;
/** The function answers with the charge alone, and a repeated change with the same one without saying so. */
const made = "select jsonb_build_object('id',pro_invoice_billing_create($1,$2::jsonb))||(select case when n>0 then '{\"replayed\":true}'::jsonb else '{}'::jsonb end from (select count(*) n from pro_invoice_billing_requests where user_id=$1 and request_id=$3::uuid) x) v";
export const functions = {
  ...before, ...Object.fromEntries(Object.entries(spending).filter(([name]) => /^(costs|expenses|suppliers)\./.test(name))),
  "billing.read": ({ owner, args }) => [there("pro_invoice_billing_sources($1,$2)"), [owner, args.workId]],
  "billing.create": ({ owner, id, args }) => [made, [owner, { action: "create_billing", requestId: id, ...args }, id]],
};
export const states = {
  async postgres(q, owner) {
    return { ...(await beforeStates.postgres(q, owner)), billed: await q("select draft_id::text charge,item_number n,work_id job,source_type type,source_key source,percent_bps bps,amount_cents::int amount,description,active from pro_invoice_billing_items where user_id=$1 and source_type<>'installment'", [owner]) };
  },
  async object(tables, owner) {
    const { billed } = await tables({ billed: ["select i.charge_id charge, i.n, i.job_id job, i.type, i.source_key source, i.percent_bps bps, i.amount_cents amount, i.description, c.archived = 0 active from charge_items i join charges c on c.id = i.charge_id"] });
    return { ...(await beforeStates.object(tables, owner)), billed: billed.map((r) => ({ ...r, active: r.active === 1 })) };
  },
};
