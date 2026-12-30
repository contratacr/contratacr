// The installment plans and their reminders, for the comparator: which function of the database answers each command today. Not a test.
import { functions as before, ROUTES as BEFORE, states as beforeStates } from "./_invitaciones.mjs";

/** The clock of this Postgres counts whole milliseconds and the reminders of one request go by it: here each one is a little after the one before, as they are written. */
export const ROUTES = `${BEFORE}
  create sequence prueba_reminder;
  create function prueba_reminder_at() returns trigger language plpgsql as $f$begin new.created_at := clock_timestamp() + (nextval('prueba_reminder') % 1000) * interval '1 microsecond'; return new; end$f$;
  create trigger prueba_reminder_at before insert on pro_payment_plan_reminders for each row execute function prueba_reminder_at();`;
const there = (sql) => `select prueba_there(${sql}) v`;
const today = () => new Date(Date.now() - 6 * 3_600_000).toISOString().slice(0, 10);
/** The function answers a repeated change with the same thing and does not say so. */
const again = "||(select case when n>0 then '{\"replayed\":true}'::jsonb else '{}'::jsonb end from (select count(*) n from pro_payment_plan_actions where actor_id=$1 and action_id=$3::uuid) x)";
const change = (action) => ({ owner, id, args }) => [`select pro_payment_plan_mutate($1,$2::jsonb)${again} v`, [owner, { action, actionId: id, ...args }, id]];
export const functions = {
  ...before,
  "plans.read": ({ owner, args }) => [there("pro_payment_plan_read($1,$2)"), [owner, args.workId]],
  "plans.notices": ({ owner, args }) => [there("pro_payment_plan_notices($1,$2)"), [owner, args.workId]],
  "plans.create": change("create"), "plans.edit": change("edit"), "plans.cancel": change("cancel"), "plans.invoice": change("invoice"),
  "bookings.plan": ({ person, args }) => [there("pro_payment_plan_client_read($1,$2)"), [person, args.requestId]],
  "bookings.accept_plan": ({ person, id, args }) => [`select pro_payment_plan_client_mutate($1,$2::jsonb)${again} v`, [person, { action: "accept", actionId: id, ...args }, id]],
  "plan_reminders.read": ({ owner, args }) => [there("pro_payment_plan_mora_read($1,$2::jsonb)"), [owner, args]],
  "plan_reminders.prepare": ({ owner, args }) => ["select pro_payment_plan_reminders_prepare($1,$2::jsonb) v", [owner, args]],
  "plan_reminders.queue": ({ owner }) => ["select pro_payment_plan_reminders_queue($1) v", [owner]],
  "plan_reminders.mark": ({ owner, args }) => ["select pro_payment_plan_reminders_mark($1,$2::jsonb) v", [owner, args]],
  "plan_reminders.tell_clients": ({ owner }) => ["select pro_client_installment_reminders_run($1,$2::date) v", [owner, today()]],
};
export const states = {
  async postgres(q, owner) {
    const rows = (text) => q(text, [owner]);
    return {
      ...(await beforeStates.postgres(q, owner)),
      plans: await rows("select id::text id,work_id job,status,revision,base_paid_cents::int paid,cancel_reason reason from pro_payment_plans where owner_id=$1"),
      planRevisions: await rows("select plan_id::text plan,revision,total_cents::int total,down_payment_cents::int down,frequency,fee_cents::int fee,late_fee_cents::int late,terms from pro_payment_plan_revisions where owner_id=$1"),
      planItems: await rows("select plan_id::text plan,revision,seq,kind,amount_cents::int amount,due_date::text due,milestone_id::text milestone,task_id::text task from pro_payment_plan_items where owner_id=$1"),
      planAccepted: await rows("select plan_id::text plan,revision,client_user_id::text client,request_id::text request from pro_payment_plan_acceptances where owner_id=$1"),
      planHistory: await rows("select plan_id::text plan,work_id job,actor_id::text actor,action,revision from pro_payment_plan_history where owner_id=$1"),
      planReminders: await rows("select plan_id::text plan,revision,seq,work_id job,kind,channel,status,due_date::text due,pending_cents::int pending,days_overdue days from pro_payment_plan_reminders where owner_id=$1"),
      planTold: await rows("select plan_id::text plan,plan_revision revision,seq,due_date::text due,action,recipient_id::text client,request_id::text request from pro_client_installment_notices where owner_id=$1"),
      planCharges: await rows("select draft_id::text charge,work_id job,source_key source,amount_cents::int amount,description,active from pro_invoice_billing_items where user_id=$1 and source_type='installment'"),
    };
  },
  async object(tables, owner) {
    const t = await tables({
      plans: ["select id, job_id job, status, revision, base_paid_cents paid, cancel_reason reason from plans"],
      planRevisions: ["select plan_id plan, revision, total_cents total, down_payment_cents down, frequency, fee_cents fee, late_fee_cents late, terms from plan_revisions"],
      planItems: ["select plan_id plan, revision, seq, kind, amount_cents amount, due, milestone_id milestone, task_id task from plan_items"],
      planAccepted: ["select plan_id plan, revision, client, request_id request from plan_acceptances"],
      planHistory: ["select plan_id plan, job_id job, actor, action, revision from plan_history"],
      planReminders: ["select plan_id plan, revision, seq, job_id job, kind, channel, status, due, pending_cents pending, days_overdue days from plan_reminders"],
      planTold: ["select plan_id plan, revision, seq, due, action, client, request_id request from plan_client_notices"],
      planCharges: ["select p.charge_id charge, p.job_id job, p.source_key source, p.amount_cents amount, p.description, c.archived = 0 active from plan_charges p join charges c on c.id = p.charge_id"],
    });
    return { ...(await beforeStates.object(tables, owner)), ...t, planCharges: t.planCharges.map((r) => ({ ...r, active: r.active === 1 })) };
  },
};
