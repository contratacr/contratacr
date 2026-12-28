// Clients and opportunities, for the comparator: which function of the database answers each command today, and the rows of each side in one shape. Not a test.
import { functions as team, states as teamStates } from "./_equipo.mjs";

/** The database repeats the answer without saying that it is a repeated one; the object says it always. */
const again = (table, who = "owner_id") => `(select case when exists(select 1 from ${table} where ${who}=$1 and action_id=($2::jsonb->>'${table === "pro_client_write_actions" ? "clientActionId" : "actionId"}')::uuid) then '{"replayed":true}'::jsonb else '{}'::jsonb end)`;
const lead = (action) => ({ owner, id, args }) => [`select pro_lead_center_mutate($1,$2::jsonb)||${again("pro_lead_center_actions")} v`, [owner, { action, actionId: id, kind: "manual", ...args }]];
const followup = (action) => ({ owner, id, args }) => [`select pro_lead_followup_mutate($1,$2::jsonb)||${again("pro_lead_followup_actions")} v`, [owner, { action, actionId: id, ...args }]];
/** What a route does by itself, without a function of its own (catalog and lead-delete), written here as the route has it. */
export const ROUTES = `
create function prueba_client(o uuid, i text) returns jsonb language plpgsql as $$ declare v jsonb; begin
 select jsonb_build_object('client',jsonb_strip_nulls(to_jsonb(c)-'user_id'-'position'),'revision',coalesce((select revision from pro_workspace_core where user_id=o),0)) into v from pro_clients c where user_id=o and id=i;
 if v is null then raise exception 'No client' using errcode='P0002'; end if; return v; end $$;
create function prueba_delete(o uuid, i uuid) returns jsonb language plpgsql as $$ begin
 if exists(select 1 from pro_manual_lead_works where owner_id=o and lead_id=i) then raise exception 'Converted' using errcode='40001'; end if;
 delete from pro_lead_center_records where owner_id=o and kind='manual' and id=i; return jsonb_build_object('deleted',true,'leadId',i); end $$;`;
export const functions = {
  ...team,
  "clients.read": ({ owner, args }) => ["select prueba_client($1,$2) v", [owner, args.id]],
  "clients.page": ({ owner, args }) => ["select pro_catalog_page($1,'clients',$2,$3,$4)||jsonb_build_object('revision',coalesce((select revision from pro_workspace_core where user_id=$1),0)) v", [owner, args.q ?? "", args.filter ?? "all", args.after ?? ""]],
  "clients.save": ({ owner, id, args }) => [`select pro_client_write_record($1,$2::jsonb)||${again("pro_client_write_actions", "actor_id")} v`, [owner, { kind: "clients", revision: args.revision, rows: [args.row], movements: [], importing: false, clientActionId: id, clientWriteMode: args.mode }]],
  "clients.save_many": ({ owner, args }) => ["select jsonb_build_object('revision',pro_mutate_catalog($1,'clients',$2::jsonb,$3,'[]',$4)) v", [owner, JSON.stringify(args.rows), args.revision, args.importing]],
  "leads.list": ({ owner, args }) => ["select pro_lead_center_read($1,$2,$3,$4,$5,$6) v", [owner, args.status ?? "active", args.stageId ?? null, args.q ?? "", args.after ?? null, args.snapshot ?? null]],
  "leads.read": ({ owner, args }) => ["select pro_lead_center_detail($1,$3,$2) v", [owner, args.id, args.kind ?? "manual"]],
  "leads.history": ({ owner, args }) => ["select pro_lead_center_history_read($1,$4,$2,$3) v", [owner, args.id, args.after ?? null, args.kind ?? "manual"]],
  "leads.create": lead("create"), "leads.update": lead("update"), "leads.set_stage": lead("set_stage"), "leads.return_auto": lead("return_auto"), "leads.archive": lead("archive"), "leads.restore": lead("restore"),
  "leads.delete": ({ owner, args }) => ["select prueba_delete($1,$2) v", [owner, args.leadId]],
  "leads.assignees": ({ owner }) => ["select pro_lead_assignees_read($1) v", [owner]],
  "leads.assign": ({ owner, id, args }) => ["select pro_lead_assign($1,$2::jsonb) v", [owner, { actionId: id, kind: "manual", ...args }]],
  "leads.job": ({ owner, args }) => ["select pro_manual_lead_work_context($1,$2) v", [owner, args.leadId]],
  "leads.convert": ({ owner, id, args }) => [`select pro_manual_lead_work_convert($1,$2::jsonb)||${again("pro_manual_lead_works")} v`, [owner, { action: "convert", actionId: id, ...args }]],
  "followups.read": ({ owner, args }) => ["select pro_lead_followup_read($1,$2) v", [owner, args.leadId]],
  "followups.history": ({ owner, args }) => ["select pro_lead_followup_history_read($1,$2,$3) v", [owner, args.leadId, args.after ?? null]],
  "followups.upcoming": ({ owner, args }) => ["select pro_lead_followups_upcoming($1,$2,$3) v", [owner, args.after ?? null, args.snapshot ?? null]],
  "followups.save": followup("save"), "followups.complete": followup("complete"), "followups.reopen": followup("reopen"),
};

const parsed = (rows, ...keys) => rows.map((r) => ({ ...r, ...Object.fromEntries(keys.map((k) => [k, typeof r[k] === "string" ? JSON.parse(r[k]) : r[k]])) }));
const LEAD = "title,description,address,source_label,project_type", MONEY = ["revenue_cents", "budget_cents", "profit_cents"];
export const states = {
  async postgres(q, owner) {
    const rows = (text) => q(text, [owner]);
    return {
      activity: (await teamStates.postgres(q, owner)).activity,
      revision: await rows("select revision from pro_workspace_core where user_id=$1"),
      clients: await rows(`select id,(row_number() over(order by position))::int place,name,email,phone,notes,archived::int archived,identification,"tradeName" trade_name,"group" grouping,address from pro_clients where user_id=$1`),
      leads: await rows(`select id::text,client_id,${LEAD},to_char(expected_start,'YYYY-MM-DD') expected_start,currency,${MONEY.map((m) => `${m}::float8 ${m}`).join()},stage_id,revision,archived::int archived from pro_lead_center_records where owner_id=$1 and kind='manual'`),
      history: await rows(`select id::text lead,action_id::text id,action,before_item before,after_item after from pro_lead_center_history where owner_id=$1 and kind='manual'`),
      followups: await rows("select lead_id::text,to_char(due_date,'YYYY-MM-DD') due,note,status,revision from pro_lead_followups where owner_id=$1"),
      followed: await rows("select lead_id::text lead,action_id::text id,action,before_followup before,after_followup after from pro_lead_followup_history where owner_id=$1"),
      assignments: await rows("select lead_id::text,assignee_id::text person,revision from pro_lead_assignments where owner_id=$1 and kind='manual' and exists(select 1 from pro_lead_center_records r where r.owner_id=$1 and r.id=lead_id)"),
      jobs: await rows(`select id,(row_number() over(order by position))::int place,"clientId" client_id,client,service,stage,start,"end",cancelled::int cancelled from pro_work where user_id=$1`),
      made: await rows("select lead_id::text,work_id::text job_id,source_lead_revision revision,source_client_id client_id,source_snapshot snapshot,result from pro_manual_lead_works where owner_id=$1"),
    };
  },
  async object(tables) {
    const t = await tables({
      activity: ["select person, person_name name, role, capability, method, path from activity"],
      revision: ["select cast(value as integer) revision from meta where key = 'revision'"],
      clients: ["select id, row_number() over(order by position) place, name, email, phone, notes, archived, identification, trade_name, grouping, address from clients"],
      leads: [`select id, client_id, ${LEAD}, expected_start, currency, ${MONEY.join()}, stage_id, revision, archived from leads`],
      history: ["select entity_id lead, id, action, before, after from events where entity = 'lead'"],
      followups: ["select lead_id, due, note, status, revision from lead_followups where kind = 'manual'"],
      followed: ["select entity_id lead, id, action, before, after from events where entity = 'lead_followup'"],
      assignments: ["select lead_id, person, revision from lead_assignments where kind = 'manual'"],
      jobs: ["select id, row_number() over(order by position) place, client_id, client_name client, service, stage, starts start, ends \"end\", cancelled from jobs"],
      made: ["select lead_id, job_id, lead_revision revision, client_id, snapshot, result from lead_jobs"],
    });
    return { ...t, history: parsed(t.history, "before", "after"), followed: parsed(t.followed, "before", "after"), made: parsed(t.made, "snapshot", "result") };
  },
};
