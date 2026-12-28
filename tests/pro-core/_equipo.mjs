// The team, for the comparator: which function of the database answers each command today, and the rows of each side in one shape. Not a test.
const team = (action, more = () => ({})) => ({ owner, person, id, args, email }) => {
  const own = action === "accept" || action === "leave";
  return ["select pro_company_team_mutate($1,$2::jsonb,$3) v", [own ? person : owner, { action, actionId: id, ...args, ...more({ owner }) }, action === "accept" ? email : null]];
};
const custom = (action) => ({ owner, person, id, args }) => ["select pro_custom_roles_mutate($1,$2,$3::jsonb) v", [person, owner, { action, actionId: id, ...args }]];
export const functions = {
  "team.workspace": ({ person, owner }) => ["select pro_team_workspace_resolve($1,$2) v", [person, owner]],
  "team.authorize": ({ person, owner, args }) => ["select pro_team_route_authorize($1,$2,$3,$4) v", [person, owner, args.method, args.path]],
  // Only whoever administers reads it as the owner; `memberships` (the other businesses of a person) is of the index outside.
  "team.read": ({ person, owner }) => ["select case when pro_role_of($1,$2)='admin' and pro_entitled($2) then pro_company_team_read($2)-'memberships' else pro_role_require(null,$2,'read')::text::jsonb end v", [person, owner]],
  "team.invite": team("invite"), "team.cancel_invite": team("cancel_invite"), "team.accept": team("accept"), "team.set_role": team("set_role"), "team.remove": team("remove"), "team.leave": team("leave", ({ owner }) => ({ ownerId: owner })),
  "roles.read": ({ person, owner }) => ["select pro_custom_roles_read($1,$2) v", [person, owner]],
  "roles.save": custom("save"), "roles.archive": custom("archive"), "roles.restore": custom("restore"), "roles.assign": custom("assign"),
  "permissions.read": ({ person, owner }) => ["select pro_module_permissions_read($1,$2) v", [person, owner]],
  "permissions.save": ({ person, owner, id, args }) => ["select pro_module_permissions_mutate($1,$2,$3::jsonb) v", [person, owner, { action: "save", actionId: id, ...args }]],
};
const list = (rows, ...json) => rows.map((r) => Object.fromEntries(Object.entries(r).map(([k, v]) => [k, json.includes(k) && typeof v === "string" ? JSON.parse(v) : v instanceof Date ? v.toISOString() : v])));
export const states = {
  async postgres(q, owner) {
    return {
      members: list(await q("select id,member_user_id person,member_name name,member_email email,role,active::int active,revision from pro_company_members where owner_id=$1", [owner])),
      invites: list(await q("select id,email,role,token_sha256 code_hash,status,revision,draft_subject subject,draft_body body,to_char(expires_at at time zone 'utc','YYYY-MM-DD\"T\"HH24:MI:SS\"Z\"') expires from pro_company_invites where owner_id=$1", [owner])),
      history: list(await q("select actor_id person,case when exists(select 1 from pro_company_team_activity a where a.owner_id=e.owner_id and a.at=e.at) then '' else actor_name end name,action,coalesce(member_id,invite_id) entity,before_state before,after_state after from pro_company_team_events e where owner_id=$1", [owner])),
      activity: list(await q("select member_user_id person,member_name name,role,capability,method,path from pro_company_team_activity where owner_id=$1", [owner])),
      custom: list(await q("select id,name,base_role,to_jsonb(capabilities) capabilities,archived::int archived,revision from pro_company_custom_roles where owner_id=$1", [owner])),
      given: list(await q("select member_id,custom_role_id role_id from pro_company_member_custom_roles where owner_id=$1", [owner])),
      denies: list(await q("select revision,denies from pro_company_module_permissions where owner_id=$1", [owner])),
    };
  },
  async object(tables, owner) {
    const t = await tables({
      members: ["select id, person, name, email, role, active, revision from members"],
      invites: ["select id, email, role, code_hash, status, revision, subject, body, strftime('%Y-%m-%dT%H:%M:%SZ', expires_at / 1000, 'unixepoch') expires from invites"],
      // A difference that is wanted: the database writes down the owner for what somebody who administers did; the object, that person. The rest of the row is the same.
      history: ["select case when a.n is null then e.person else ? end person, case when a.n is null then e.person_name else '' end name, e.action, e.entity_id entity, e.before, e.after from events e left join activity a on a.at = e.at and a.person = e.person where e.entity = 'team'", owner],
      activity: ["select person, person_name name, role, capability, method, path from activity"],
      custom: ["select id, name, base_role, capabilities, archived, revision from custom_roles"],
      given: ["select member_id, role_id from member_roles"],
      denies: ["select revision, denies from module_denies"],
    });
    return { ...t, history: list(t.history, "before", "after"), custom: list(t.custom, "capabilities"), denies: list(t.denies, "denies") };
  },
};
