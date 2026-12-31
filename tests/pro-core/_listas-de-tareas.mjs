// What is left to finish in a job and the lists of tasks that are used again, for the comparator: which function of the database answers each command today. Not a test.
import { functions as before, ROUTES as BEFORE, states as beforeStates } from "./_avance.mjs";

export const ROUTES = BEFORE;
const there = (sql) => `select prueba_there(${sql}) v`;
/** The functions answer a repeated change with the same thing and do not say so. */
const again = (table) => `||(select case when n>0 then '{"replayed":true}'::jsonb else '{}'::jsonb end from (select count(*) n from ${table} where actor_id=$1 and action_id=$3::uuid) x)`;
const change = (fn, table, action) => ({ owner, id, args }) => [`select ${fn}($1,$2::jsonb)${again(table)} v`, [owner, { action, actionId: id, ...args }, id]];
const punch = (action) => change("pro_work_punchlist_mutate", "pro_work_punch_actions", action), template = (action, fn = "pro_task_templates_mutate") => change(fn, "pro_task_template_actions", action);
export const functions = {
  ...before,
  "punchlist.read": ({ owner, args }) => [there("pro_work_punchlist_read($1,$2)"), [owner, args.workId]],
  ...Object.fromEntries(["create", "update", "complete", "reopen", "archive", "mark"].map((a) => [`punchlist.${a}`, punch(a)])),
  "punchlist.image": ({ owner, args }) => [there("pro_work_punch_image($1,$2)"), [owner, args.taskId]],
  "bookings.punchlist": ({ person, args }) => [there("pro_work_punchlist_client_read($1,$2)"), [person, args.requestId]],
  "bookings.punch_image": ({ person, args }) => [there("pro_work_punch_image($1,$2,$3)"), [person, args.taskId, args.requestId]],
  "templates.list": ({ owner, args }) => ["select pro_task_templates_read($1,$2,$3,$4) v", [owner, args.status ?? "active", args.q ?? "", args.after ?? null]],
  "templates.read": ({ owner, args }) => [there("pro_task_templates_read($1,'active','',null,$2)"), [owner, args.templateId]],
  "templates.preview": ({ owner, args }) => ["select pro_task_template_preview($1,$2,$3,$4) v", [owner, args.templateId, args.workId, args.startDate]],
  ...Object.fromEntries(["save", "capture", "archive", "restore", "apply"].map((a) => [`templates.${a}`, template(a)])), "templates.append": template("append", "pro_task_template_extend"), "templates.tags": template("tags", "pro_task_template_extend"),
  "templates.apply_mapped": ({ owner, id, args }) => ["select pro_task_template_apply_mapped($1,$2::jsonb) v", [owner, { action: "apply", actionId: id, ...args }]],
};
export const states = {
  async postgres(q, owner) {
    const rows = (text) => q(text, [owner]);
    return {
      ...(await beforeStates.postgres(q, owner)),
      punch: await rows("select task_id::text task,work_id job,photo_file_id::text photo,photo_required::int required,revision from pro_work_punch_items where owner_id=$1"),
      punchHistory: await rows("select task_id::text task,action,before_item before,after_item after from pro_work_punch_history where owner_id=$1"),
      templates: await rows("select id::text id,name,notes,revision,archived::int archived from pro_task_templates where owner_id=$1"),
      templateRows: await rows("select template_id::text template,position::text place,title,details,assignee,due_offset due from pro_task_template_rows where owner_id=$1"),
      templateTags: await rows("select template_id::text template,tag from pro_task_template_tags where owner_id=$1"),
    };
  },
  async object(tables, owner) {
    const t = await tables({
      punch: ["select task_id task, job_id job, photo_file_id photo, photo_required required, revision from punch_items"], punchHistory: ["select entity_id task, action, before, after from events where entity = 'punch_item'"],
      templates: ["select id, name, notes, revision, archived from task_templates"], templateRows: ["select template_id template, cast(position as text) place, title, details, assignee, due_offset due from task_template_rows"], templateTags: ["select template_id template, tag from task_template_tags"],
    });
    return { ...(await beforeStates.object(tables, owner)), ...t, punchHistory: t.punchHistory.map((r) => ({ ...r, before: JSON.parse(r.before ?? "null"), after: JSON.parse(r.after) })) };
  },
};
