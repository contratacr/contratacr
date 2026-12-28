// What is charged and what is paid, for the comparator: which function of the database answers each command today, and the rows of each side in one shape. Not a test.
import { functions as before, ROUTES as BEFORE, states as beforeStates } from "./_cotizaciones.mjs";

const again = (table, owner = "user_id", key = "id") => `(select case when exists(select 1 from ${table} where ${owner}=$1 and ${key}=$3::uuid) then '{"replayed":true}'::jsonb else '{}'::jsonb end)`;
const there = (sql) => `select prueba_there(${sql}) v`;
const draft = (action) => ({ owner, args }) => ["select jsonb_build_object('id',pro_invoice_extras_save($1,$2::jsonb)) v", [owner, { action, ...args }]];
const kept = (action, table) => ({ owner, id, args }) => [`select jsonb_build_object('id',pro_invoice_management_save($1,$2::jsonb))||${table ? again(table, "user_id", "request_id") : "case when $3::uuid is null then null else '{}'::jsonb end"} v`, [owner, { action, ...(table && { requestId: id }), ...args }, id]];
const pay = (action) => ({ owner, id, args }) => [`select prueba_there(pro_invoice_payment_mutate($1,$2::jsonb))||${again("pro_invoice_payment_requests", "user_id", "request_id")} v`, [owner, { action, requestId: id, ...args }, id]];
export const ROUTES = BEFORE;
export const functions = {
  ...before,
  "contacts.add": ({ owner, id, args }) => ["insert into pro_client_activity(user_id,id,client_id,work_id,kind,template,body) values($1,$2,$3,$4,case when $5::text='review' then 'review_request' else 'whatsapp' end,$5,$6) returning jsonb_build_object('id',id,'at',created_at) v", [owner, id, args.clientId, args.workId, args.template, args.body]],
  "contacts.last_review": ({ owner, args }) => ["select jsonb_build_object('at',max(created_at)) v from pro_client_activity where user_id=$1 and client_id=$2 and kind='review_request'", [owner, args.clientId]],
  "clients.timeline": ({ owner, args }) => ["select pro_client_timeline_sources($1,$2,$3,$4,$5) v", [owner, args.id, args.afterAt, args.afterKey, args.limit]], "clients.jobs": ({ owner, args }) => ["select jsonb_build_object('work',pro_client_history($1,$2)->'work') v", [owner, args.id]],
  "ledger.client": ({ owner, args }) => [there("pro_client_operations_page($1,$2,$3,$4::jsonb,$5::jsonb)"), [owner, args.clientId, args.workId ?? "", args.after ?? null, args.entriesAfter ?? null]],
  "ledger.record": ({ owner, id, args: { revision, ...input } }) => [`select jsonb_build_object('revision',pro_record_client_operation($1,$2::jsonb,$4::int))||${again("pro_client_entries")} v`, [owner, { ...input, actionId: id }, id, revision]],
  "ledger.balance": ({ owner, args }) => [there("pro_client_job_balance($1,$2)"), [owner, args.workId]],
  "ledger.statement": ({ owner, args }) => [there("pro_client_statement_page($1,$2,$3::jsonb)"), [owner, args.clientId, args.after ?? null]],
  "payments.list": ({ owner, args }) => ["select pro_payment_overview_page($1,$2,$3,$4,$5::jsonb,$6,$7) v", [owner, args.q ?? "", args.status ?? "all", args.clientId ?? "", args.after ?? null, args.from ?? null, args.through ?? null]],
  "payments.read": ({ owner, args }) => [there("pro_payment_overview_read($1,$2,$3,$4::jsonb)"), [owner, args.id, args.clientId ?? "", args.after ?? null]],
  "payments.corrections": ({ owner, args }) => [there("pro_payment_metadata_read($1,$2,$3::jsonb)"), [owner, args.id, args.after ?? null]],
  "payments.correct": ({ owner, id, args }) => [`select prueba_there(pro_payment_metadata_correct($1,$2::jsonb))||${again("pro_payment_metadata_changes")} v`, [owner, { ...args, requestId: id }, id]],
  "payment_receipts.read": ({ owner, args }) => [there("pro_payment_receipt_read($1,$2)"), [owner, args.id]], "payment_receipts.prepare": ({ owner, args }) => [there("pro_payment_receipt_prepare($1,$2)"), [owner, args.entryId]],
  "payment_receipts.list": ({ owner, args }) => ["select pro_payment_receipts_page($1,$2,$3,$4,$5::jsonb) v", [owner, args.q ?? "", args.status ?? "all", args.clientId ?? "", args.after ?? null]],
  "charges.source": ({ owner, args }) => [there("pro_invoice_fiscal_source($1,$2,$3)"), [owner, args.kind, args.sourceId]], "charges.read": ({ owner, args }) => [there("pro_invoice_extras_read($1,$2)"), [owner, args.id]],
  "charges.search": ({ owner, args }) => ["select pro_invoice_draft_page($1,$2,$3::jsonb) v", [owner, args.q ?? "", args.after ?? null]],
  "charges.create": draft("create"), "charges.detail": draft("detail"), "charges.reset_detail": draft("reset_detail"), "charges.update": draft("update"), "charges.refresh": draft("refresh"), "charges.create_direct": ({ owner, id, args }) => [`select jsonb_build_object('id',pro_invoice_extras_save($1,$2::jsonb))||${again("pro_invoice_drafts")} v`, [owner, { action: "create_direct", requestId: id, ...args }, id]],
  "charges.list": ({ owner, args }) => ["select pro_invoice_management_page($1,$2,$3,$4::jsonb) v", [owner, args.q ?? "", args.archived ?? false, args.after ?? null]], "charges.state": ({ owner, args }) => [there("pro_invoice_management_read($1,$2)"), [owner, args.id]],
  "charges.archive": kept("archive"), "charges.restore": kept("restore"), "charges.duplicate": kept("duplicate", "pro_invoice_draft_copies"),
  "charges.payments": ({ owner, args }) => [there("pro_invoice_payments_read($1,$2,$3::jsonb,$4::jsonb)"), [owner, args.id, args.after ?? null, args.candidatesAfter ?? null]], "charges.apply": pay("apply"), "charges.unapply": pay("unapply"),
  "charges.settings": ({ owner }) => ["select pro_invoice_document_settings_read($1) v", [owner]], "charges.save_settings": ({ owner, args }) => ["select pro_invoice_document_settings_save($1,$2,$3::jsonb) v", [owner, args.revision, args.defaults]],
};

const json = (rows, ...keys) => rows.map((r) => ({ ...r, ...Object.fromEntries(keys.map((k) => [k, typeof r[k] === "string" ? JSON.parse(r[k]) : r[k]])) }));
const CENTS = ["total_cents", "tax_cents", "agreed_cents", "paid_cents", "balance_cents"];
export const states = {
  async postgres(q, owner) {
    const rows = (text) => q(text, [owner]);
    return {
      ...(await beforeStates.postgres(q, owner)),
      entries: await rows("select id::text,client_id,work_id job_id,kind,amount_cents::float8 amount_cents,label note,reversal_id::text from pro_client_entries where user_id=$1 union all select id::text,client_id,null,'payment',amount_cents::float8,reference,null from pro_invoice_payments where user_id=$1 and work_id is null"),
      said: await rows("select p.id::text payment,m->>'receivedOn' received,m->>'method' method,m->>'reference' reference,(m->>'revision')::int revision from (select id from pro_client_entries where user_id=$1 and kind='payment' union all select id from pro_invoice_payments where user_id=$1 and work_id is null) p cross join lateral pro_invoice_payment_metadata($1,p.id) m where m->>'receivedOn' is not null"),
      corrections: await rows("select id::text,canonical_id::text payment,revision,received_on::text received,method,reference,reason from pro_payment_metadata_changes where user_id=$1"),
      paymentReceipts: await rows("select id::text payment,client_name,work_title job_title,receiver,issuer from pro_payment_receipts where user_id=$1"),
      charges: await rows(`select d.id::text,d.client_id,source_kind kind,d.source_id,d.work_id job_id,d.title,d.notes,(pro_invoice_fiscal_read($1,d.id))->'receiver' receiver,x->'preparation' preparation,basis,x->'lines' lines,x->'editedDetail'->'lines' detail,h.source_total_cents::float8 source_cents,h.source_tax_cents::float8 source_tax_cents,${CENTS.map((c) => `d.${c}::float8 ${c}`).join(",")},d.revision,coalesce(s.revision,0) paid_revision,coalesce(m.archived,false)::int archived,coalesce(m.revision,0) shelf_revision
        from pro_invoice_drafts d cross join lateral pro_invoice_extras_read($1,d.id) x left join pro_invoice_edited_detail h on h.user_id=$1 and h.draft_id=d.id left join pro_invoice_payment_state s on s.user_id=$1 and s.draft_id=d.id left join pro_invoice_draft_management m on m.user_id=$1 and m.draft_id=d.id where d.user_id=$1`),
      allocations: await rows("select a.id::text,draft_id::text charge,payment_id::text payment,amount_cents::float8 amount_cents,v.reason from pro_invoice_payment_applications a left join pro_invoice_payment_voids v on v.user_id=$1 and v.application_id=a.id where a.user_id=$1"),
      chargeSettings: await rows("select revision,sale_condition,credit_days,payment_method,date_mode,notes from pro_invoice_document_settings where user_id=$1"),
    };
  },
  async object(tables, owner) {
    const t = await tables({
      entries: ["select id, client_id, job_id, kind, amount_cents, note, reversal_id from entries"],
      said: ["select payment_id payment, received, method, reference, revision from payment_details d where revision = (select max(revision) from payment_details where payment_id = d.payment_id)"],
      corrections: ["select id, payment_id payment, revision, received, method, reference, reason from payment_details where revision > 0"],
      paymentReceipts: ["select payment_id payment, client_name, job_title, receiver, issuer from payment_receipts"],
      charges: [`select id, client_id, kind, source_id, job_id, title, notes, receiver, preparation, basis, lines, json_extract(detail, '$.lines') detail, source_cents, source_tax_cents, ${CENTS.join(", ")}, revision, paid_revision, archived, shelf_revision from charges`],
      allocations: ["select id, charge_id charge, payment_id payment, amount_cents, void_reason reason from allocations"],
      chargeSettings: ["select revision, sale_condition, credit_days, payment_method, date_mode, notes from charge_settings"],
    });
    return { ...(await beforeStates.object(tables, owner)), ...t, paymentReceipts: json(t.paymentReceipts, "receiver", "issuer"), charges: json(t.charges, "receiver", "preparation", "lines", "detail") };
  },
};
