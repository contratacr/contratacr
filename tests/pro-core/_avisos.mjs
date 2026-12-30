// What each one is told and what the client of a job is shown, for the comparator: which function of the database answers each command today. Not a test.
import { functions as before, ROUTES as BEFORE, states as beforeStates } from "./_listas.mjs";

const there = (sql) => `select prueba_there(${sql}) v`, again = (table, who) => `(select case when exists(select 1 from ${table} where ${who}=$1 and action_id=$3::uuid) then '{"replayed":true}'::jsonb else '{}'::jsonb end)`;
const today = () => new Date(Date.now() - 21_600_000).toISOString().slice(0, 10);
const mutate = (action) => ({ owner, person, id, args }) => ["select pro_notifications_mutate($1,$2,$3::jsonb) v", [owner, person, { action, actionId: id, ...args }]];
const show = (action) => ({ owner, id, args: { id: draftId, ...args } }) => [`select pro_invoice_delivery_mutate($1,$2::jsonb)||${again("pro_invoice_delivery_actions", "actor_id")} v`, [owner, { action, actionId: id, draftId, ...args }, id]];
export const ROUTES = BEFORE;
export const functions = {
  ...before,
  "notices.page": ({ owner, person, args }) => ["select pro_notifications_read($1,$2,$3,$4::jsonb,$5::date) v", [owner, person, args.view, args.after, today()]], "notices.count": ({ owner, person }) => ["select jsonb_build_object('unread',pro_notifications_unread($1,$2,$3::date)) v", [owner, person, today()]],
  "notices.read": mutate("read"), "notices.unread": mutate("unread"), "notices.read_all": mutate("read_all"), "notices.settings": mutate("settings"),
  "notices.channels": ({ owner, person }) => ["select pro_notification_channels_read($1,$2) v", [owner, person]], "notices.save_channels": ({ owner, person, id, args }) => ["select pro_notification_channels_save($1,$2,$3::jsonb) v", [owner, person, { actionId: id, ...args }]],
  "notices.extras": ({ owner, person }) => ["select pro_notification_extras_read($1,$2) v", [owner, person]], "notices.save_extras": ({ owner, person, args }) => ["select pro_notification_extras_save($1,$2,$3::jsonb) v", [owner, person, args]],
  "charges.shown": ({ owner, args }) => [there("pro_invoice_delivery_read($1,$2)"), [owner, args.id]], "charges.show": show("send"), "charges.hide": show("recall"), "bookings.charges": ({ person, args }) => [there("pro_invoice_delivery_client_read($1,$2,true)"), [person, args.requestId]],
  "views.read": ({ owner, args }) => [there("pro_client_dashboard_read($1,$2)"), [owner, args.workId]], "views.save": ({ owner, id, args }) => [`select pro_client_dashboard_mutate($1,$2::jsonb)||${again("pro_client_dashboard_actions", "actor_id")} v`, [owner, { actionId: id, ...args }, id]],
  "bookings.view": ({ person, args }) => [there("pro_client_dashboard_client_read($1,$2)"), [person, args.requestId]],
};

const json = (rows, ...keys) => rows.map((r) => ({ ...r, ...Object.fromEntries(keys.map((k) => [k, typeof r[k] === "string" ? JSON.parse(r[k]) : r[k]])) })), PARTS = ["updates", "daily_logs", "files", "allowances", "selections", "schedule", "punchlist", "contracts", "mood_boards", "finances", "payment_plan"];
export const states = {
  async postgres(q, owner) {
    const rows = (text) => q(text, [owner]);
    return {
      ...(await beforeStates.postgres(q, owner)),
      told: await rows("select n.person_id::text person,n.event,n.source_key,n.title,n.body,n.link,(n.read_at is not null)::int seen,(d.notification_id is not null)::int draft from pro_notifications n left join pro_notification_email_drafts d on d.owner_id=n.owner_id and d.person_id=n.person_id and d.notification_id=n.id where n.owner_id=$1"),
      toldSettings: await rows("select person_id::text person,prefs,due_soon_days,overdue_grace_days,revision from pro_notification_settings where owner_id=$1"), toldBefore: await rows("select person_id::text person,before_row before,after_row after from pro_notification_settings_history where owner_id=$1"),
      toldChannels: await rows("select person_id::text person,whatsapp,revision from pro_notification_channel_prefs where owner_id=$1"), toldExtras: await rows("select person_id::text person,digest,push,revision from pro_notification_event_extras where owner_id=$1"),
      shown: await rows("select draft_id::text charge,status,(viewed_at is not null)::int seen,revision from pro_invoice_deliveries where user_id=$1"), shownEvents: await rows("select draft_id::text charge,action,provider_ref from pro_invoice_delivery_events where user_id=$1"),
      views: await rows(`select work_id job,${PARTS.map((p) => `show_${p}::int ${p}`).join(",")},welcome_text welcome,revision from pro_client_dashboards where owner_id=$1`), viewsBefore: await rows("select work_id job,action_id::text id,before_settings before,after_settings after from pro_client_dashboard_history where owner_id=$1"),
    };
  },
  async object(tables, owner) {
    const t = await tables({
      told: ["select person, event, source_key, title, body, link, read_at is not null seen, draft from notices"],
      toldSettings: ["select person, prefs, due_soon_days, overdue_grace_days, revision from notice_settings"], toldBefore: ["select entity_id person, before, after from events where entity = 'notice_settings'"],
      toldChannels: ["select person, whatsapp, revision from notice_channels"], toldExtras: ["select person, digest, push, revision from notice_extras"],
      shown: ["select charge_id charge, status, viewed_at is not null seen, revision from charge_deliveries"], shownEvents: ["select charge_id charge, action, provider_ref from charge_delivery_events"],
      views: [`select job_id job, ${PARTS.join(", ")}, welcome, revision from job_views`], viewsBefore: ["select entity_id job, id, before, after from events where entity = 'job_view'"],
    });
    return { ...(await beforeStates.object(tables, owner)), ...t, told: json(t.told, "link"), toldSettings: json(t.toldSettings, "prefs"), toldBefore: json(t.toldBefore, "before", "after"), toldChannels: json(t.toldChannels, "whatsapp"), toldExtras: json(t.toldExtras, "digest", "push"), viewsBefore: json(t.viewsBefore, "before", "after") };
  },
};
