// The screens of a job, for the comparator: which function of the database answers each command today, and the rows of each side in one shape. Not a test.
import { functions as before, ROUTES as BEFORE, states as beforeStates } from "./_cobros.mjs";

const there = (sql) => `select prueba_there(${sql}) v`;
const detail = (action) => ({ owner, id, args }) => ["select pro_project_details_mutate($1,$2::jsonb)||(select case when exists(select 1 from pro_project_detail_actions where actor_id=$1 and action_id=$3::uuid) then '{\"replayed\":true}'::jsonb else '{}'::jsonb end) v", [owner, { action, actionId: id, ...args }, id]];
/** The database keeps no key of these: a repeated one is done again, and says the same. */
const hub = (action) => ({ owner, args }) => ["select pro_project_hub_mutate($1,$2::jsonb) v", [owner, { action, ...args }]];
export const ROUTES = BEFORE;
export const functions = {
  ...before,
  "jobs.header": ({ owner, args }) => [there("pro_work_header($1,$2)"), [owner, args.workId]],
  "jobs.overview": ({ owner, args }) => [there("pro_work_overview_read($1,$2,$3)"), [owner, args.workId, args.part]],
  "jobdetails.read": ({ owner, args }) => [there("pro_project_details_read($1,$2::jsonb)"), [owner, { view: "detail", ...args }]],
  "jobdetails.catalog": ({ owner, args }) => [there("pro_project_details_read($1,$2::jsonb)"), [owner, { view: "catalog", ...args }]],
  "jobdetails.save": detail("save"), "jobtypes.create": detail("type_create"), "jobtypes.rename": detail("type_rename"), "jobtypes.archive": detail("type_archive"), "jobtypes.restore": detail("type_restore"), "jobtags.rename": detail("tag_rename"), "jobtags.delete": detail("tag_delete"),
  "hub.page": ({ owner, args }) => ["select pro_projects_page_v3($1,$2::text[],$3,$4,$5,$6,$7,$8,$9) v", [owner, args.statuses ?? [], args.q ?? "", args.offset ?? 0, args.typeId ?? null, args.tagId ?? null, args.managerId ?? null, args.sort ?? "default", args.dir ?? "desc"]],
  ...Object.fromEntries(["viewed", "pin", "managers", "status_set", "status_create", "status_rename", "status_delete", "status_reorder"].map((a) => [`hub.${a}`, hub(a)])),
};

const flat = (rows, ...keys) => rows.map((r) => ({ ...r, ...Object.fromEntries(keys.map((k) => [k, typeof r[k] === "string" ? JSON.parse(r[k]) : r[k]])) }));
export const states = {
  async postgres(q, owner) {
    const rows = (text) => q(text, [owner]);
    return {
      ...(await beforeStates.postgres(q, owner)),
      jobDetails: await rows("select work_id job_id,color,type_id::text,code,budget_cents::float8 budget_cents,address,billing_address,shipping_address,default_vat_code vat_code,revision from pro_project_details where owner_id=$1"),
      // The types that the database makes up until one is used are rows in the object.
      jobTypes: await rows("select t->>'id' id,t->>'systemKey' system_key,t->>'name' \"name\",(t->>'archived')::boolean::int archived from jsonb_array_elements(pro_pnd_catalog_json($1)->'types') t"),
      jobTags: await rows("select id::text,name from pro_project_tags where owner_id=$1"), jobTagLinks: await rows("select work_id job_id,tag_id::text,position::int place from pro_project_tag_links where owner_id=$1"),
      jobDetailHistory: await rows("select work_id job_id,action_id::text id,action,before_value before,after_value after from pro_project_detail_history where owner_id=$1"), jobCatalogHistory: await rows("select action from pro_project_catalog_history where owner_id=$1"),
      jobHub: await rows("select work_id job_id,pinned::int pinned,status_id::text,last_viewed_at is not null viewed from pro_project_hub_state where owner_id=$1 and (pinned or status_id is not null or last_viewed_at is not null)"),
      jobStatuses: await rows("select id::text,name,color,position place from pro_project_statuses where owner_id=$1"),
    };
  },
  async object(tables, owner) {
    const t = await tables({
      jobDetails: ["select job_id, color, type_id, code, budget_cents, address, billing_address, shipping_address, vat_code, revision from job_details"], jobTypes: ["select id, system_key, name, archived from job_types"], jobTags: ["select id, name from job_tags"], jobTagLinks: ["select job_id, tag_id, position place from job_tag_links"],
      jobDetailHistory: ["select entity_id job_id, action, before, after from events where entity = 'job_details'"], jobCatalogHistory: ["select action from events where entity = 'job_catalog'"],
      jobHub: ["select job_id, pinned, status_id, viewed_at is not null viewed from job_hub where pinned = 1 or status_id is not null or viewed_at is not null"], jobStatuses: ["select id, name, color, position place from job_statuses"],
    });
    return {
      ...(await beforeStates.object(tables, owner)), ...t, jobHub: t.jobHub.map((r) => ({ ...r, viewed: r.viewed === 1 })),
      jobDetailHistory: flat(t.jobDetailHistory, "before", "after").map(({ after: { actionId: id, ...after }, ...r }) => ({ ...r, id, after })),
    };
  },
};
