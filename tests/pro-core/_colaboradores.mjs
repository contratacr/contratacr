// The people of only one job and what is said about a task with them, for the comparator: which function of the database answers each command today. Not a test.
import { functions as before, ROUTES as BEFORE, states as beforeStates } from "./_listas-de-tareas.mjs";

export const ROUTES = BEFORE;
const there = (sql) => `select prueba_there(${sql}) v`;
const again = (table, key = "action_id") => `||(select case when n>0 then '{"replayed":true}'::jsonb else '{}'::jsonb end from (select count(*) n from ${table} where actor_id=$1 and ${key}=$3::uuid) x)`;
/** `own`: it is of the business; if not, of the person who asks. */
const change = (fn, table, action, own, more = "") => ({ owner, person, email, id, args }) => [`select ${fn}($1,$2::jsonb${more ? ",$4" : ""})${again(table)} v`, [own ? owner : person, { action, actionId: id, ...args }, id, ...(more ? [email] : [])]];
const team = (action, own) => change("pro_team_mutate", "pro_team_actions", action, own, "email");
const grant = (fn, ...names) => ({ person, args }) => [`select ${fn}($1,${["grantId", ...names].map((_, n) => `$${n + 2}`).join(",")}) v`, [person, args.grantId, ...names.map((n) => args[n] ?? null)]];
const upload = ({ person, args }) => ["select pro_team_task_file_reserve($1,$2::jsonb) v", [person, args]];
export const functions = {
  ...before,
  "crew.jobs": ({ owner, args }) => ["select pro_team_owned_read($1,$2) v", [owner, args.after ?? null]], "crew.read": ({ owner, args }) => ["select pro_team_owner_read($1,$2,$3,$4) v", [owner, args.workId, args.kind ?? "members", args.after ?? null]],
  "crew.audit": ({ owner, args }) => ["select pro_team_audit_read($1,$2,$3) v", [owner, args.workId, args.after ?? null]], "crew.mine": ({ person, owner }) => [`select jsonb_build_object('items',coalesce((select jsonb_agg(x) from jsonb_array_elements(pro_team_shared_read($1)->'items') x where x->>'ownerId'=$2::text),'[]')) v`, [person, owner]],
  "crew.assignees": ({ owner, args }) => [there("pro_work_task_assignees($1,$2,$3::uuid[])"), [owner, args.workId, args.tasks]], "crew.people": ({ owner, args }) => ["select jsonb_build_object('people',pro_time_people($1,$2)-0) v", [owner, args.workId]],
  ...Object.fromEntries(["invite", "cancel_invite", "set_role", "revoke"].map((a) => [`crew.${a}`, team(a, true)])), ...Object.fromEntries(["accept", "comment", "complete", "reopen"].map((a) => [`crew.${a}`, team(a, false)])), "crew.assign": change("pro_team_task_assign", "pro_team_actions", "assign", true),
  "crew.tasks": grant("pro_team_tasks_read", "after"), "crew.notes": grant("pro_team_comments_read", "after"), "crew.action": ({ person, args }) => ["select pro_team_assignment_action_read($1,$2) v", [person, args.actionId]],
  "crew.schedule": ({ person, args }) => ["select pro_work_schedule_read($1,null,$2,$3) v", [person, args.grantId, args.after ?? null]], "crew.options": ({ person, args }) => ["select pro_work_schedule_read($1,null,$2,null,true,$3) v", [person, args.grantId, args.q ?? ""]], "crew.milestones": ({ person, args }) => ["select pro_work_milestones_read($1,null,$2,$3) v", [person, args.grantId, args.status ?? "active"]],
  "crewtalk.read": grant("pro_team_task_discussion_read", "taskId", "kind", "after"), "crewtalk.targets": grant("pro_team_task_mention_targets", "taskId", "after"), "crewtalk.proof": ({ person, args }) => [there("pro_team_task_mention_comment_proof($1,$2,$3,$4)"), [person, args.grantId, args.taskId, args.actionId]],
  "crewtalk.comment": change("pro_team_task_comment_with_mentions", "pro_team_task_comment_actions", "comment", false), "crewtalk.file": ({ person, args }) => [there("pro_team_task_file_read($1,$2,$3,$4,$5,$6)"), [person, args.grantId, args.taskId, args.fileId, args.proof, args.open]],
  "crewtalk.reserve": upload, "crewtalk.ready": ({ person, args }) => ["select pro_team_task_file_ready($1,$2,$3,$4,$5) v", [person, args.grantId, args.taskId, args.fileId, args.sha256]],
  ...Object.fromEntries(["file_rename", "file_trash", "file_restore"].map((a) => [`crewtalk.${a}`, ({ person, id, args }) => ["select pro_team_task_file_manage($1,$2::jsonb) v", [person, { action: a, actionId: id, ...args }]]])),
  "crewtalk.inbox": ({ person, args }) => ["select pro_team_task_notice_inbox($1,$2)-'nextCursor' v", [person, args.status]], "crewtalk.open": ({ person, args }) => ["select pro_team_task_notice_open($1,$2) v", [person, args.noticeId]],
  "crewtalk.mark_read": change("pro_team_task_notice_mark_read", "pro_team_task_notice_actions", "mark_read", false), "crewtalk.marked": ({ person, args }) => ["select pro_team_task_notice_action_read($1,$2) v", [person, args.actionId]],
};
const json = (rows, ...names) => rows.map((r) => ({ ...r, ...Object.fromEntries(names.map((n) => [n, typeof r[n] === "string" ? JSON.parse(r[n]) : r[n]])) }));
export const states = {
  async postgres(q, owner) {
    const rows = (text) => q(text, [owner]);
    return {
      ...(await beforeStates.postgres(q, owner)),
      crew: await rows("select id::text id,work_id job,member_user_id::text person,member_name name,role,active::int active,revision,source_invite_id::text invite from pro_team_grants where owner_id=$1"),
      crewInvites: await rows("select id::text id,work_id job,recipient_email email,role,token_sha256 hash,status,revision,accepted_by::text accepted_by,grant_id::text grant_id,accept_action_id::text accept_id from pro_team_invites where owner_id=$1"),
      crewEvents: await rows("select work_id job,actor_id::text person,actor_name name,action,task_id::text task,title,grant_id::text grant_id,role,before_projected before,after_projected after from pro_team_events where owner_id=$1"),
      crewNotes: await rows("select id::text id,work_id job,actor_id::text person,actor_name name,text body from pro_team_comments where owner_id=$1"), taskCrew: await rows("select task_id::text task,grant_id::text grant_id,source_invite_id::text invite,display_name name from pro_team_task_assignments where owner_id=$1"),
      crewComments: await rows("select id::text id,task_id::text task,actor_id::text person,actor_name name,text body from pro_team_task_comments where owner_id=$1"), crewMentions: await rows("select comment_id::text comment,recipient_id::text person,name,recipient_grant_id::text grant_id from pro_team_task_mentions where owner_id=$1"),
      crewNotices: await rows("select recipient_id::text person,comment_id::text comment,work_id job,task_id::text task,actor_id::text actor,actor_name name,recipient_grant_id::text grant_id,open_grant_id::text open_id,task_title title,service,(read_at is not null)::int seen from pro_team_task_notices where owner_id=$1"),
      crewFiles: await rows("select f.id::text id,task_id::text task,actor_id::text person,actor_name name,grant_id::text grant_id,source_name source,name file,mime_type mime,size_bytes size,ready::int ready,object_path path,m.display_name shown,coalesce(m.trashed,false)::int trashed,coalesce(m.revision,0) revision from pro_team_task_files f left join pro_team_task_file_meta m on m.file_id=f.id where f.owner_id=$1"),
      crewFileEvents: await rows("select file_id::text file,action_id::text id,actor_id::text person,action,before_value before,after_value after from pro_team_task_file_meta_history where owner_id=$1"),
      managers: await rows("select work_id job,member_user_id::text person,member_name name from pro_project_managers where owner_id=$1"), crewHours: await rows("select entry_id::text id,grant_id::text grant_id,name from pro_time_entry_people where owner_id=$1 and grant_id is not null"),
    };
  },
  async object(tables, owner) {
    const t = await tables({
      crew: ["select id, job_id job, person, name, role, active, revision, invite_id invite from crew"], crewInvites: ["select id, job_id job, email, role, code_hash hash, status, revision, accepted_by, crew_id grant_id, accept_id from crew_invites"],
      crewEvents: ["select job_id job, person, person_name name, action, task_id task, title, crew_id grant_id, role, before, after from crew_events"], crewNotes: ["select id, job_id job, person, person_name name, body from crew_notes"], taskCrew: ["select task_id task, crew_id grant_id, invite_id invite, name from task_crew"],
      crewComments: ["select id, task_id task, person, person_name name, body from crew_comments"], crewMentions: ["select comment_id comment, person, name, crew_id grant_id from crew_mentions"],
      crewNotices: ["select person, comment_id comment, job_id job, task_id task, actor, actor_name name, crew_id grant_id, open_crew_id open_id, task_title title, service, read_at is not null seen from crew_notices"],
      crewFiles: ["select f.id, f.entity_id task, person, person_name name, crew_id grant_id, source_name source, f.name file, mime, size, ready, object_key path, shown_name shown, trashed_at is not null trashed, revision from crew_files c join files f on f.id = c.file_id"],
      crewFileEvents: ["select file_id file, id, person, action, before, after from crew_file_events"], managers: ["select job_id job, person, name from job_managers"], crewHours: ["select id, crew_id grant_id, person_name name from time_entries where crew_id is not null"],
    });
    return { ...(await beforeStates.object(tables, owner)), ...t, crewEvents: json(t.crewEvents, "before", "after"), crewFileEvents: json(t.crewFileEvents, "before", "after") };
  },
};
