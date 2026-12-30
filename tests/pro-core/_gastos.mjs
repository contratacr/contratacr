// What a business says of what it buys, for the comparator: which function of the database answers each command today. Not a test.
import { functions as before, ROUTES as BEFORE, states as beforeStates } from "./_avisos.mjs";

const told = (table, by, key, name) => `case when exists(select 1 from ${table} where ${by}=$1 and ${key}=($2::jsonb->>'${name}')::uuid) then '{"replayed":true}'::jsonb else '{}'::jsonb end`;
const spend = (action, more = {}) => ({ owner, id, args }) => [`select pro_expense_meta_save($1,$2::jsonb)||${told("pro_expense_requests", "user_id", "action_id", "actionId")} v`, [owner, { action, actionId: id, ...more, ...args }]];
const receipt = (action) => ({ owner, args }) => ["select pro_expense_receipt_mutate($1,$2::jsonb) v", [owner, { action, ...args }]];
export const ROUTES = BEFORE;
export const functions = {
  ...before,
  "expenses.save": spend("expense", { currency: "CRC" }), "expenses.pay": spend("payment"), "expenses.reverse": spend("reverse"), "suppliers.read": ({ owner, args }) => ["select pro_expenses_read($1,$2::jsonb) v", [owner, { kind: "suppliers", id: args.id }]],
  "expenses.read": ({ owner, args }) => ["select pro_expenses_read($1,$2::jsonb) v", [owner, { id: args.id, after: args.after ?? null }]],
  "costs.create_expense": ({ owner, id, args }) => [`select pro_work_cost_expense_create($1,$2::jsonb)||${told("pro_work_cost_requests", "user_id", "request_id", "requestId")} v`, [owner, { action: "create_expense", requestId: id, ...args }]],
  "expenses.details": ({ owner, args }) => ["select pro_expense_meta_read($1,$2::uuid[]) v", [owner, args.ids]], "expenses.taxable": ({ owner, args }) => ["select pro_expense_meta_set($1,$2::jsonb) v", [owner, args]],
  "expense_receipts.open": ({ owner, args }) => ["select coalesce(pro_expense_receipt_download($1,$2),prueba_nada()) v", [owner, args.id]], "expense_receipts.attach": receipt("attach"), "expense_receipts.remove": receipt("remove"),
};
/** Where the function says nothing, the object says that it is not there. */
export const NOTHING = "create function prueba_nada() returns jsonb language plpgsql stable as $$ begin raise exception 'Nothing' using errcode='P0002'; end $$;";
export const states = {
  async postgres(q, owner) {
    const rows = (text) => q(text, [owner]);
    return {
      ...(await beforeStates.postgres(q, owner)),
      expenseDetails: await rows("select m.expense_id::text id,ref_number ref,taxable::int taxable,revision,coalesce(billable,false)::int billable,payment_method,vat_rate_bps,category from pro_expense_meta m left join pro_expense_billing b on b.user_id=m.user_id and b.expense_id=m.expense_id where m.user_id=$1"), expenseRefs: await rows("select last_number::int n from pro_expense_ref_counter where user_id=$1"),
      expensePayments: await rows("select id::text,expense_id::text bill,kind,payment_id::text,amount_cents::float8 amount_cents,to_char(paid_on,'YYYY-MM-DD') paid,method,reference,note from pro_expense_payments where user_id=$1"),
      expenseReceipts: await rows("select id::text,expense_id::text bill,object_path place,name,mime_type mime,size_bytes size,sha256,archived::int archived from pro_expense_receipts where user_id=$1"),
    };
  },
  object: async (tables, owner) => ({ ...(await beforeStates.object(tables, owner)), ...(await tables({
    expenseDetails: ["select expense_id id, ref, taxable, revision, billable, payment_method, vat_rate_bps, category from expense_details"], expenseRefs: ["select cast(value as integer) n from meta where key = 'expense_refs'"], expensePayments: ["select id, expense_id bill, kind, payment_id, amount_cents, day paid, method, reference, note from expense_payments"],
    expenseReceipts: ["select id, expense_id bill, object_key place, name, mime, size, sha256, archived from expense_receipts"],
  })) }),
};
