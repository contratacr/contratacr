// The commercial side of what arrives and of what the business writes down, for the comparator: which function of the database answers each command today, and the rows of
// each side in one shape. Not a test.
import { functions as before, ROUTES as BEFORE, states as beforeStates } from "./_citas.mjs";

const again = (table, extra = "") => `(select case when exists(select 1 from ${table} where owner_id=$1 and (action_id=($2::jsonb->>'actionId')::uuid${extra})) then '{"replayed":true}'::jsonb else '{}'::jsonb end)`;
const sends = (name, table, action, extra) => ({ owner, id, args }) => [`select ${name}($1,$2::jsonb)||${again(table, extra)} v`, [owner, { action, actionId: id, ...args }]];
/** With the key inside or without it, as each function has it. */
const stage = (action) => sends("pro_lead_center_catalog_mutate", "pro_lead_center_catalog_actions", action), state = (action) => sends("pro_request_pipeline_mutate", "pro_request_pipeline_actions", action), origin = (action) => sends("pro_lead_origin_mutate", "pro_lead_origin_actions", action);
const log = (action) => sends("pro_lead_log_mutate", "pro_lead_log", action, " or last_action=($2::jsonb->>'actionId')::uuid"), tag = (action) => ({ owner, args }) => ["select pro_lead_log_mutate($1,$2::jsonb) v", [owner, { action, ...args }]];
const task = (action) => ({ owner, args }) => ["select prueba_task($1,$2::jsonb) v", [owner, { action, ...args }]], file = (action) => ({ owner, args }) => ["select prueba_file($1,$2::jsonb) v", [owner, { action, ...args }]];
/** Follow-ups of a request have functions of their own, which do not say whether it can be written nor what page comes next. */
const followup = (command, action) => (call) => (call.args.kind !== "request" ? before[command](call) : (({ owner, id, args: { kind: _, leadId, ...args } }) => [`select pro_request_followup_mutate($1,$2::jsonb)||(select case when exists(select 1 from pro_request_followup_actions where actor_id=$1 and action_id=($2::jsonb->>'actionId')::uuid) then '{"replayed":true}'::jsonb else '{}'::jsonb end) v`, [owner, { action, actionId: id, requestId: leadId, ...args }]])(call));
/** Tasks and files are of their routes (lead-work, lead-files), written here as they have them; the bytes are not of the comparator. */
export const ROUTES = `${BEFORE}
create function prueba_task(o uuid, i jsonb) returns jsonb language plpgsql as $$ declare k text:=i->>'kind'; l uuid:=(i->>'leadId')::uuid; t pro_lead_tasks; a text:=i->>'action'; begin
 perform pro_request_pipeline_owner(o); perform pro_lead_log_check(o,k,l);
 if a<>'read' then select * into t from pro_lead_tasks where owner_id=o and id=(i->>'id')::uuid; end if;
 if a='add' then
  if t.id is not null then if t.title<>i->>'title' or t.due_date is distinct from (i->>'dueDate')::date then raise exception 'x' using errcode='22023'; end if;
  else if (select count(*) from pro_lead_tasks where owner_id=o and lead_id=l)>=200 then raise exception 'x' using errcode='54000'; end if;
   insert into pro_lead_tasks(owner_id,id,kind,lead_id,manual_id,request_id,title,due_date) values(o,(i->>'id')::uuid,k,l,case when k='manual' then l end,case when k='request' then l end,i->>'title',(i->>'dueDate')::date); end if;
 elsif a<>'read' then
  if t.id is null or t.lead_id<>l then raise exception 'x' using errcode='P0002'; end if; if t.revision<>(i->>'revision')::int then raise exception 'x' using errcode='40001'; end if;
  if a='remove' then delete from pro_lead_tasks where owner_id=o and id=t.id;
  elsif a='set_done' then update pro_lead_tasks set done=(i->>'done')::boolean,revision=revision+1 where owner_id=o and id=t.id;
  else update pro_lead_tasks set title=i->>'title',due_date=(i->>'dueDate')::date,revision=revision+1 where owner_id=o and id=t.id; end if;
 end if;
 return jsonb_build_object('kind',k,'leadId',l,'items',coalesce((select jsonb_agg(jsonb_build_object('id',id,'title',title,'dueDate',due_date,'done',done,'revision',revision,'createdAt',created_at) order by created_at,id) from pro_lead_tasks where owner_id=o and lead_id=l),'[]')); end $$;
create function prueba_file(o uuid, i jsonb) returns jsonb language plpgsql as $$ declare k text:=i->>'kind'; l uuid:=(i->>'leadId')::uuid; f uuid:=(i->>'id')::uuid; begin
 perform pro_request_pipeline_owner(o); perform pro_lead_log_check(o,k,l);
 if i->>'action'='add' and not exists(select 1 from pro_lead_files where owner_id=o and id=f) then
  if (select count(*) from pro_lead_files where owner_id=o and lead_id=l)>=300 then raise exception 'x' using errcode='54000'; end if;
  insert into pro_lead_files(owner_id,id,kind,lead_id,manual_id,request_id,purpose,name,mime_type,size_bytes,sha256,object_path) values(o,f,k,l,case when k='manual' then l end,case when k='request' then l end,i->>'purpose',i->>'name',i->>'mimeType',(i->>'sizeBytes')::int,i->>'sha256',o||'/'||l||'/'||f);
 elsif i->>'action'='remove' then delete from pro_lead_files where owner_id=o and lead_id=l and id=f; end if;
 return jsonb_build_object('kind',k,'leadId',l,'items',coalesce((select jsonb_agg(jsonb_build_object('id',id,'purpose',purpose,'name',name,'mimeType',mime_type,'sizeBytes',size_bytes,'createdAt',created_at) order by created_at desc,id desc) from pro_lead_files where owner_id=o and lead_id=l),'[]')); end $$;`;
const metrics = (name) => ({ owner, args }) => [`select ${name}($1,$2,$3,$4,$5,$6,$7,$8) v`, [owner, args.status ?? "active", args.stageId ?? null, args.q ?? "", args.from ?? null, args.to ?? null, args.after ?? null, args.snapshot ?? null]];
const micro = (after) => (after ? { ...after, at: after.at.replace(/(\.\d{3})Z$/, "$1000Z") } : null);
export const functions = {
  ...before,
  "stages.read": ({ owner }) => ["select pro_request_pipeline_catalog($1) v", [owner]], "stages.save": stage("stage_save"), "stages.reorder": stage("stage_reorder"), "stages.show": stage("stage_visibility"), "stages.retire": stage("stage_retire"),
  "requests.read": ({ owner, args }) => ["select pro_request_pipeline_detail($1,$2) v", [owner, args.requestId]], "requests.history": ({ owner, args }) => ["select pro_request_pipeline_history_read($1,$2,$3) v", [owner, args.requestId, args.after ?? null]],
  "requests.set_stage": state("set_stage"), "requests.return_auto": state("return_auto"),
  "followups.read": (call) => (call.args.kind !== "request" ? before["followups.read"](call) : ["select prueba_there(pro_request_followup_read($1,$2))||'{\"canWrite\":true,\"nextCursor\":null}' v", [call.owner, call.args.leadId]]),
  "followups.save": followup("followups.save", "save"), "followups.complete": followup("followups.complete", "complete"), "followups.reopen": followup("followups.reopen", "reopen"),
  "notes.read": ({ owner, args }) => ["select pro_lead_log_read($1,$2,$3) v", [owner, args.kind, args.leadId]], "notes.add": log("add"), "notes.edit": log("edit"), "notes.remove": log("remove"), "tags.add": tag("tag_add"), "tags.remove": tag("tag_remove"),
  "tasks.read": task("read"), "tasks.add": task("add"), "tasks.done": task("set_done"), "tasks.edit": task("edit"), "tasks.remove": task("remove"),
  "leadfiles.list": file("read"), "leadfiles.add": file("add"), "leadfiles.remove": file("remove"),
  "origins.channels": ({ owner, args }) => ["select pro_lead_origin_channels_read($1,$2,$3,$4,$5) v", [owner, args.status ?? "active", args.q ?? "", args.after ?? null, args.snapshot ?? null]],
  "origins.read": ({ owner, args }) => ["select pro_lead_origin_context($1,$2,$3) v", [owner, args.kind, args.id]], "origins.history": ({ owner, args }) => ["select pro_lead_origin_history_read($1,$2,$3,$4) v", [owner, args.kind, args.id, args.after ?? null]],
  "origins.many": ({ owner, args }) => ["select pro_lead_origin_batch($1,$2::jsonb) v", [owner, JSON.stringify(args.refs)]],
  "origins.list": ({ owner, args }) => ["select pro_lead_origin_list($1,$2,$3,$4,$5,$6,$7) v", [owner, args.status ?? "active", args.stageId ?? null, args.q ?? "", args.channelId ?? null, args.after ?? null, args.snapshot ?? null]],
  "origins.channel": ({ owner, args }) => ["select jsonb_build_object('channel',pro_lead_origin_channel_json($1,$2)) v", [owner, args.channelId]], "origins.metrics": metrics("pro_lead_origin_metrics"), "progress.metrics": metrics("pro_lead_commercial_metrics"),
  "progress.list": ({ owner, args }) => ["select pro_lead_commercial_read($1,$2,$3,$4,$5,$6,$7) v", [owner, args.status ?? "active", args.stageId ?? null, args.q ?? "", args.channelId ?? null, args.after ?? null, args.snapshot ?? null]],
  "followups.many": ({ owner, args }) => ["select jsonb_build_object('items',coalesce((select jsonb_agg(jsonb_build_object('leadId',f.lead_id,'dueDate',f.due_date,'note',f.note,'status',f.status) order by n) from jsonb_array_elements_text($2::jsonb) with ordinality i(id,n) join pro_lead_followups f on f.owner_id=$1 and f.lead_id=i.id::uuid),'[]')) v", [owner, JSON.stringify(args.ids)]],
  "origins.create_channel": origin("channel_create"), "origins.rename_channel": origin("channel_rename"), "origins.archive_channel": origin("channel_archive"), "origins.restore_channel": origin("channel_restore"), "origins.assign": origin("assign"), "origins.clear": origin("clear"),
  // The database wants a second key for the opportunity inside; in the object one is enough for the two.
  "origins.create_lead": ({ owner, id, args }) => [`select pro_lead_origin_create($1,$2::jsonb)||${again("pro_lead_origin_creates")} v`, [owner, { action: "create_lead", actionId: id, channel: args.channel, lead: { action: "create", kind: "manual", actionId: `11111111${id.slice(8)}`, ...args.lead } }]],
  "clients.history": ({ owner, args }) => ["select pro_client_history_page($1,$2,$3::jsonb) v", [owner, args.id, micro(args.after)]],
};

const json = (rows, ...keys) => rows.map((r) => ({ ...r, ...Object.fromEntries(keys.map((k) => [k, typeof r[k] === "string" ? JSON.parse(r[k]) : r[k]])) }));
const event = "entity_id lead, id, action, before, after";
export const states = {
  async postgres(q, owner) {
    const rows = (text) => q(text, [owner]), all = await beforeStates.postgres(q, owner), first = (h) => ({ ...h, id: h.id.replace(/^11111111/, "00000000") });
    return {
      ...all, history: all.history.map(first),
      stages: await rows("select id,name,position,hidden::int hidden,retired::int retired,reassign_to_id reassign_to from pro_request_pipeline_stages s where owner_id=$1 and exists(select 1 from pro_request_pipeline_heads where owner_id=$1 and revision>0)"),
      state: await rows("select request_id::text request,stage_id,revision from pro_request_pipeline_states where owner_id=$1"), stated: await rows("select request_id::text lead,action_id::text id,action,before_state before,after_state after from pro_request_pipeline_history where owner_id=$1"),
      called: (await rows("select id::text lead,action_id::text id,before_name,after_name from pro_lead_center_history where owner_id=$1 and coalesce(before_name,after_name) is not null union all select request_id::text,action_id::text,before_name,after_name from pro_request_pipeline_history where owner_id=$1 and coalesce(before_name,after_name) is not null")).map(first),
      shelf: await rows("select id::text request,archived::int archived,revision from pro_lead_center_records where owner_id=$1 and kind='request'"), shelved: await rows("select id::text lead,action_id::text id,action,before_item before,after_item after from pro_lead_center_history where owner_id=$1 and kind='request'"),
      askedFollowups: await rows("select request_id::text lead_id,to_char(due_date,'YYYY-MM-DD') due,note,status,revision from pro_request_followups where owner_id=$1"), askedFollowed: await rows("select request_id::text lead,action_id::text id,action,before_followup before,after_followup after from pro_request_followup_history where owner_id=$1"),
      askedAssignments: await rows("select lead_id::text,assignee_id::text person,revision from pro_lead_assignments where owner_id=$1 and kind='request'"),
      notes: await rows("select id::text,kind,lead_id::text,entry,outcome,body,revision,removed::int removed from pro_lead_log where owner_id=$1"), tags: await rows("select kind,lead_id::text,tag_key key,tag from pro_lead_tags where owner_id=$1"),
      tasks: await rows("select id::text,kind,lead_id::text,title,to_char(due_date,'YYYY-MM-DD') due,done::int done,revision from pro_lead_tasks where owner_id=$1"),
      files: await rows("select id::text,case kind when 'manual' then 'lead' else 'request' end entity,lead_id::text entity_id,purpose,name,mime_type mime,size_bytes size,sha256,object_path object_key from pro_lead_files where owner_id=$1"),
      channels: await rows("select id,name_override name,archived::int archived,revision from pro_lead_origin_channels where owner_id=$1"), origins: await rows("select kind,id::text lead_id,channel_id,revision from pro_lead_origin_assignments where owner_id=$1"),
      placed: await rows("select id::text lead,action_id::text id,action,before_origin before,after_origin after from pro_lead_origin_history where owner_id=$1"),
    };
  },
  async object(tables, owner) {
    const events = (name) => [`select ${event} from events where entity = '${name}'`], t = await tables({
      stages: ["select * from stages where exists(select 1 from meta where key = 'stages_revision')"], state: ["select request_id request, stage_id, revision from request_stages"], stated: events("request_stage"),
      called: ["select entity_id lead, id, names ->> 0 before_name, names ->> 1 after_name from events where names is not null"],
      shelf: ["select request_id request, archived, revision from request_shelf"], shelved: events("request_shelf"), askedFollowups: ["select lead_id, due, note, status, revision from lead_followups where kind = 'request'"], askedFollowed: events("request_followup"), askedAssignments: ["select lead_id, person, revision from lead_assignments where kind = 'request'"],
      notes: ["select id, kind, lead_id, entry, outcome, body, revision, removed from lead_notes"], tags: ["select * from lead_tags"], tasks: ["select id, kind, lead_id, title, due, done, revision from lead_tasks"], files: ["select id, entity, entity_id, purpose, name, mime, size, sha256, object_key from files where entity in ('lead', 'request')"],
      channels: ["select id, name, archived, revision from channels"], origins: ["select kind, lead_id, channel_id, revision from lead_origins"], placed: [`select ${event} from events where entity in ('lead_origin', 'request_origin')`],
    });
    return { ...(await beforeStates.object(tables, owner)), ...t, ...Object.fromEntries(["stated", "shelved", "askedFollowed", "placed"].map((k) => [k, json(t[k], "before", "after")])) };
  },
};
