import { proTeamInvite as en } from "../../../../messages/en.json";
import { proTeamInvite as es } from "../../../../messages/es.json";
import { announce, commands, event, history, nameOf, type Context } from "./command";
import { endCrew } from "./crew";
import { refuse } from "./errors";
import { btrim, isObject, isRevision, isText, only, revision, size, uuid } from "./input";
import { ACTIONS, authorize, CAPABILITIES, denies, isRole, matrix, MODULES, roleAllows, type Capability, type Denies, type Role } from "./permissions";
import { iso } from "./store";

// The people of a business: pro_company_team_*, pro_custom_roles_* and pro_module_permissions_* (307, 312, 404, 929 and 930).

type Member = { id: string; person: string; name: string; email: string; account_email: string; role: Role; active: number; revision: number; created_at: number };
type Invite = { id: string; email: string; role: Role; code_hash: string; status: string; revision: number; subject: string; body: string; expires_at: number; created_at: number };
type CustomRole = { id: string; name: string; base_role: Role; capabilities: string; archived: number; revision: number };

const INVITE_MS = 72 * 3_600_000, HASH = /^[a-f0-9]{64}$/, EMAIL = /^[^\s@]+@[^\s@]+[.][^\s@]+$/;
/** The words of the invitation. By name, so that the Worker carries only these and not the whole file. */
const WORDS = { es, en };
/** By name, as a person would look for it: an accent does not send a name to the end. */
const byName = (a: string, b: string) => a.localeCompare(b, "es", { sensitivity: "base" });

const memberOut = (m: Member) => ({ id: m.id, userId: m.person, name: m.name, email: m.email, role: m.role, active: m.active === 1, revision: m.revision, since: iso(m.created_at) });
const inviteOut = (i: Invite, now: number) => ({ id: i.id, email: i.email, role: i.role, status: i.status === "pending" && i.expires_at <= now ? "expired" : i.status, revision: i.revision, expiresAt: iso(i.expires_at), delivery: "draft_not_sent", draft: { subject: i.subject, body: i.body }, createdAt: iso(i.created_at) });
const member = (ctx: Context, id: string) => ctx.store.one<Member>("select * from members where id = ?", id);
const invite = (ctx: Context, id: string) => ctx.store.one<Invite>("select * from invites where id = ?", id);
/** The ones who belong here, and the codes that still open the door, are looked up from outside: see `announce`. */
const tellMember = (ctx: Context, m: Member) => announce(ctx, "member", m.person, { made: m.created_at, ...(m.active === 1 ? { role: m.role } : { left: true }) });
const tellInvite = (ctx: Context, i: Invite) => announce(ctx, "invite", i.code_hash, i.status === "pending" ? { until: i.expires_at } : null);

function closeInvite(ctx: Context, i: Invite, status: "accepted" | "cancelled"): Invite {
  ctx.store.run("update invites set status = ?, revision = revision + 1 where id = ?", status, i.id);
  const after = invite(ctx, i.id)!;
  tellInvite(ctx, after);
  return after;
}
/** Role and place of one member; whoever leaves also loses the invitations that were still waiting (930) and the jobs where they were on their own (929, crew.ts). */
function changeMember(ctx: Context, m: Member, action: string, change: { role?: Role; active: boolean }) {
  ctx.store.run("update members set role = ?, active = ?, revision = revision + 1, updated_at = ? where id = ?", change.role ?? m.role, change.active ? 1 : 0, ctx.now, m.id);
  const after = member(ctx, m.id)!;
  if (!change.active) for (const i of ctx.store.all<Invite>("select * from invites where status = 'pending' and email in (?, ?) order by id", m.email.trim().toLowerCase(), m.account_email))
    event(ctx, "cancel_invite", "team", i.id, inviteOut(i, ctx.now), inviteOut(closeInvite(ctx, i, "cancelled"), ctx.now));
  if (!change.active) endCrew(ctx, m.person, [m.email, m.account_email]);
  tellMember(ctx, after);
  event(ctx, action, "team", m.id, memberOut(m), memberOut(after));
  return { member: memberOut(after) };
}
function memberFor(ctx: Context, id: string, seen: unknown, own = false): Member {
  const m = member(ctx, id), wanted = revision(seen);
  if (!m || (own && m.person !== ctx.session.person.id)) return refuse("P0002", "Member unavailable");
  return m.revision === wanted ? m : refuse("40001", "Member changed");
}
const ADMIN = ["POST", "/api/pro/team-roles"] as const, CUSTOM = ["POST", "/api/pro/team-roles/custom"] as const;
const customRole = (ctx: Context, id: string) => ctx.store.one<CustomRole>("select * from custom_roles where id = ?", id);

export const team = commands({
  /** Which of its things a person may use here (pro_team_workspace_resolve): `null` for whoever is not of the team, and for the owner. */
  "team.workspace": { write: false, route: "question", run({ who, owner, session }) {
    if (!who || who.owner || !session.owner) return null;
    return { ownerId: owner, ownerName: btrim(session.owner.businessName) || [...btrim(session.owner.name)].slice(0, 160).join(""), role: who.role, capabilities: who.capabilities, denied: who.denied };
  } },
  /** The same, as the list of the businesses where somebody works has it: with what is needed to leave. */
  "team.mine": { write: false, route: "question", run({ store, who, owner, session }) {
    const m = who && !who.owner ? store.one<Member>("select * from members where person = ? and active = 1", session.person.id) : undefined; if (!m || !session.owner) return null;
    return { ownerId: owner, memberId: m.id, revision: m.revision, role: m.role, ownerName: btrim(session.owner.businessName) || [...btrim(session.owner.name)].slice(0, 160).join(""), since: m.created_at };
  } },
  /** Whether whoever asks may lead a business here: its owner does. */
  "team.manages": { write: false, route: "question", run: ({ who }) => (who ? { manages: true } : null) },
  /** The question of the gate for a route that is not in the object yet (pro_team_route_authorize), with its note; `note: false`, for one that is. */
  "team.authorize": { write: false, route: "question", run(ctx, args) {
    if (typeof args.method !== "string" || typeof args.path !== "string") return refuse("22023", "Invalid route");
    const verdict = authorize(ctx.store, ctx.session, ctx.who?.owner ? null : ctx.who, args.method, args.path, ctx.now);
    if (verdict.allowed && verdict.capability !== "read" && args.note !== false) ctx.store.insert("activity", { at: ctx.now, person: ctx.session.person.id, person_name: nameOf(ctx), role: verdict.role, capability: verdict.capability, method: args.method.toUpperCase(), path: args.path });
    return verdict;
  } },

  /** One capability, for what the business has outside of /api/pro: its photos, its answers. `path`: where something is about to change, for the activity of the team. */
  "team.may": { write: false, route: "question", run(ctx, args) {
    only(args, "path" in args ? ["capability", "path"] : ["capability"], "Invalid capability"); const { capability, path } = args, { who, owner, session } = ctx;
    if (!CAPABILITIES.includes(capability as Capability) || (path !== undefined && (typeof path !== "string" || !/^\/api\/[a-z/[\]-]{1,100}$/.test(path)))) return refuse("22023", "Invalid capability");
    const allowed = !!who && !who.owner && session.owner?.id === owner && who.capabilities.includes(capability as Capability);
    if (allowed && path !== undefined) ctx.store.insert("activity", { at: ctx.now, person: ctx.session.person.id, person_name: nameOf(ctx), role: who.role, capability: capability as string, method: "POST", path });
    return { allowed, role: allowed ? who.role : null };
  } },

  "team.read": { write: false, route: ["GET", "/api/pro/team-roles"], roles: ["admin"], run(ctx) {
    const { store, now, owner } = ctx;
    return {
      isOwner: true, ownerId: owner,
      members: store.all<Member>("select * from members").sort((a, b) => b.active - a.active || byName(a.name, b.name) || (a.id < b.id ? -1 : 1)).map(memberOut),
      invites: store.all<Invite>("select * from invites order by created_at desc, id limit 50").map((i) => inviteOut(i, now)),
      events: history(ctx, "team", 30),
      activity: store.all<{ person_name: string; role: string; capability: string; path: string; at: number }>("select person_name, role, capability, path, at from activity order by n desc limit 30").map((a) => ({ memberName: a.person_name, role: a.role, capability: a.capability, path: a.path, at: iso(a.at) })),
      matrix: matrix(),
    };
  } },

  "team.invite": { write: true, route: ADMIN, run(ctx, args) {
    only(args, ["codeHash", "email", "locale", "role"], "Invalid invitation fields");
    const { email, role, codeHash, locale } = args;
    if (typeof email !== "string" || email !== btrim(email).toLowerCase() || size(email) < 3 || size(email) > 254 || !EMAIL.test(email) || !isRole(role) || typeof codeHash !== "string" || !HASH.test(codeHash) || (locale !== "es" && locale !== "en")) return refuse("22023", "Invalid invitation");
    if (ctx.store.one<{ n: number }>("select count(*) n from invites where status = 'pending' and expires_at > ?", ctx.now)!.n >= 50) refuse("54000", "Too many invitations");
    const { owner } = ctx.session, business = btrim(owner!.businessName) || btrim(owner!.name).slice(0, 160) || "ContrataCR", words = WORDS[locale], fill = (text: string) => text.replace(/\{(business|role)\}/g, (_, k) => (k === "role" ? words.roles[role] : business));
    ctx.store.insert("invites", {
      id: ctx.id, email, role, code_hash: codeHash, expires_at: ctx.now + INVITE_MS, created_at: ctx.now,
      subject: fill(words.subject), body: fill(words.body),
    });
    const made = invite(ctx, ctx.id)!, after = inviteOut(made, ctx.now);
    tellInvite(ctx, made);
    event(ctx, "invite", "team", made.id, null, after);
    return { invite: after };
  } },
  "team.cancel_invite": { write: true, route: ADMIN, run(ctx, args) {
    only(args, ["inviteId", "revision"], "Invalid fields");
    const i = invite(ctx, uuid(args.inviteId)), wanted = revision(args.revision);
    if (!i) return refuse("P0002", "Invitation unavailable");
    if (i.revision !== wanted || i.status !== "pending") refuse("40001", "Invitation changed");
    const after = inviteOut(closeInvite(ctx, i, "cancelled"), ctx.now);
    event(ctx, "cancel_invite", "team", i.id, inviteOut(i, ctx.now), after);
    return { invite: after };
  } },
  /** With the code, from the account whose confirmed email was invited. */
  "team.accept": { write: true, route: "person", run(ctx, args) {
    only(args, ["codeHash"], "Invalid code");
    if (typeof args.codeHash !== "string" || !HASH.test(args.codeHash)) return refuse("22023", "Invalid code");
    const i = ctx.store.one<Invite>("select * from invites where code_hash = ?", args.codeHash), { person } = ctx.session;
    if (!i || i.status !== "pending" || i.expires_at <= ctx.now) return refuse("P0002", "Invitation unavailable");
    if (!person.email || btrim(person.email).toLowerCase() !== i.email) refuse("42501", "Invitation is for another email");
    if (person.id === ctx.owner) refuse("22023", "Owner cannot join own company");
    const before = ctx.store.one<Member>("select * from members where person = ?", person.id);
    // Somebody who was taken out does not come back with an invitation from before, not even one for an address that this business had never seen them with.
    if (before && !before.active && ctx.store.one("select 1 x from events i where i.entity = 'team' and i.entity_id = ?1 and i.action = 'invite' and i.n < (select max(n) from events where entity = 'team' and entity_id = ?2 and action in ('remove', 'leave'))", i.id, before.id)) refuse("P0002", "Invitation unavailable");
    if (before) ctx.store.run("update members set role = ?, active = 1, revision = revision + 1, name = ?, email = ?, account_email = ?, updated_at = ? where id = ?", i.role, nameOf(ctx), i.email, i.email, ctx.now, before.id);
    else ctx.store.insert("members", { id: crypto.randomUUID(), person: person.id, name: nameOf(ctx), email: i.email, account_email: i.email, role: i.role, created_at: ctx.now, updated_at: ctx.now });
    const after = ctx.store.one<Member>("select * from members where person = ?", person.id)!;
    closeInvite(ctx, i, "accepted");
    tellMember(ctx, after);
    event(ctx, "accept", "team", after.id, before ? memberOut(before) : null, memberOut(after));
    return { member: memberOut(after), ownerId: ctx.owner };
  } },
  "team.set_role": { write: true, route: ADMIN, run(ctx, args) {
    only(args, ["memberId", "revision", "role"], "Invalid fields");
    const m = memberFor(ctx, uuid(args.memberId), args.revision);
    if (!isRole(args.role) || !m.active) return refuse("22023", "Invalid role");
    return changeMember(ctx, m, "set_role", { role: args.role, active: true });
  } },
  "team.remove": { write: true, route: ADMIN, run(ctx, args) {
    only(args, ["memberId", "revision"], "Invalid fields");
    return changeMember(ctx, memberFor(ctx, uuid(args.memberId), args.revision), "remove", { active: false });
  } },
  "team.leave": { write: true, route: "person", run(ctx, args) {
    only(args, ["memberId", "revision"], "Invalid fields");
    return changeMember(ctx, memberFor(ctx, uuid(args.memberId), args.revision, true), "leave", { active: false });
  } },

  "roles.read": { write: false, route: ["GET", "/api/pro/team-roles/custom"], run({ store, who }) {
    const roles = store.all<CustomRole & { members: number }>("select c.*, (select count(*) from member_roles r where r.role_id = c.id) members from custom_roles c");
    return {
      capabilities: [...CAPABILITIES], matrix: matrix(), canManage: who!.role === "admin",
      roles: roles.sort((a, b) => a.archived - b.archived || byName(a.name, b.name)).map((c) => ({ id: c.id, name: c.name, baseRole: c.base_role, capabilities: JSON.parse(c.capabilities), archived: c.archived === 1, revision: c.revision, members: c.members })),
      assignments: store.all<{ id: string; name: string; email: string; role: string; role_id: string | null }>("select m.id, m.name, m.email, m.role, r.role_id from members m left join member_roles r on r.member_id = m.id where m.active = 1")
        .sort((a, b) => byName(a.name, b.name) || (a.id < b.id ? -1 : 1)).map((m) => ({ memberId: m.id, memberName: btrim(m.name) || m.email, role: m.role, customRoleId: m.role_id })),
    };
  } },
  "roles.save": { write: true, route: CUSTOM, run(ctx, args) {
    only(args, ["baseRole", "capabilities", "name", "revision", "roleId"], "Invalid custom role");
    const id = uuid(args.roleId, "Invalid custom role"), seen = revision(args.revision, "Invalid custom role"), before = customRole(ctx, id);
    if ((before?.revision ?? 0) !== seen) refuse("40001", "Role changed");
    const { name, baseRole, capabilities } = args;
    if (!isText(name, 1, 40) || !isRole(baseRole) || !Array.isArray(capabilities)) return refuse("22023", "Invalid custom role");
    const list = [...new Set(capabilities as string[])].sort();
    if (list.length !== capabilities.length || !list.includes("read") || list.some((c) => typeof c !== "string" || !roleAllows(baseRole, c))) refuse("22023", "Capabilities exceed the base role");
    if (before?.archived) refuse("40001", "Role archived");
    if (!before && ctx.store.one<{ n: number }>("select count(*) n from custom_roles")!.n >= 20) refuse("54000", "Too many roles");
    const row = [btrim(name), btrim(name).toLowerCase(), baseRole, JSON.stringify(list), seen + 1, ctx.now];
    if (before) ctx.store.run("update custom_roles set name = ?, name_key = ?, base_role = ?, capabilities = ?, revision = ?, updated_at = ? where id = ?", ...row, id);
    else ctx.store.run("insert into custom_roles(name, name_key, base_role, capabilities, revision, updated_at, id) values(?, ?, ?, ?, ?, ?, ?)", ...row, id);
    event(ctx, "save", "custom_role", id, before, customRole(ctx, id));
    return { action: "save", roleId: id, revision: seen + 1 };
  } },
  ...Object.fromEntries((["archive", "restore"] as const).map((action) => [`roles.${action}`, { write: true, route: CUSTOM, run(ctx: Context, args: Record<string, unknown>) {
    only(args, ["revision", "roleId"], "Invalid custom role");
    const id = uuid(args.roleId, "Invalid custom role"), seen = revision(args.revision, "Invalid custom role"), before = customRole(ctx, id);
    if ((before?.revision ?? 0) !== seen) refuse("40001", "Role changed");
    if (!before) return refuse("P0002", "Role unavailable");
    if ((action === "archive") === (before.archived === 1)) refuse("40001", "Role status changed");
    if (action === "archive" && ctx.store.one("select 1 x from member_roles where role_id = ? limit 1", id)) refuse("40001", "Role in use");
    ctx.store.run("update custom_roles set archived = ?, revision = revision + 1, updated_at = ? where id = ?", action === "archive" ? 1 : 0, ctx.now, id);
    event(ctx, action, "custom_role", id, before, customRole(ctx, id));
    return { action, roleId: id, revision: seen + 1 };
  } }])) as Record<"roles.archive" | "roles.restore", { write: true; route: typeof CUSTOM; run(ctx: Context, args: Record<string, unknown>): unknown }>,
  /** `roleId: null` gives the member back the whole base role. */
  "roles.assign": { write: true, route: CUSTOM, run(ctx, args) {
    only(args, ["memberId", "roleId"], "Invalid custom role");
    const id = uuid(args.memberId, "Invalid custom role"), roleId = args.roleId === null ? null : uuid(args.roleId, "Invalid custom role"), m = member(ctx, id);
    if (!m?.active) return refuse("P0002", "Member unavailable");
    const before = ctx.store.one<{ role_id: string }>("select role_id from member_roles where member_id = ?", id);
    if (roleId === null) ctx.store.run("delete from member_roles where member_id = ?", id);
    else {
      const c = customRole(ctx, roleId);
      if (!c || c.archived) refuse("40001", "Role unavailable");
      ctx.store.run("insert into member_roles(member_id, role_id) values(?, ?) on conflict(member_id) do update set role_id = excluded.role_id", id, roleId);
    }
    event(ctx, "assign", "custom_role", id, before ? { customRoleId: before.role_id } : null, { customRoleId: roleId });
    return { action: "assign", memberId: id, roleId };
  } },

  "permissions.read": { write: false, route: ["GET", "/api/pro/team-roles/modules"], run({ store, who }) {
    const saved = denies(store);
    return {
      revision: saved.revision, canManage: who!.role === "admin", modules: [...MODULES], actions: [...ACTIONS],
      subjects: [...["manager", "member", "read_only"].map((r) => ({ key: r, kind: "role", name: r })), ...store.all<CustomRole>("select * from custom_roles where archived = 0").sort((a, b) => byName(a.name, b.name)).map((c) => ({ key: `custom:${c.id}`, kind: "custom", name: c.name }))],
      denies: saved.denies,
    };
  } },
  "permissions.save": { write: true, route: ["POST", "/api/pro/team-roles/modules"], run(ctx, args) {
    only(args, ["denies", "revision"], "Invalid permissions");
    if (!isObject(args.denies) || !isRevision(args.revision)) return refuse("22023", "Invalid permissions");
    const before = denies(ctx.store), subjects = new Set(["manager", "member", "read_only", ...ctx.store.all<{ id: string }>("select id from custom_roles where archived = 0").map((c) => `custom:${c.id}`)]), clean: Denies = {};
    if (before.revision !== args.revision) refuse("40001", "Permissions changed");
    for (const [subject, modules] of Object.entries(args.denies)) {
      if (!subjects.has(subject) || !isObject(modules)) return refuse("22023", "Unknown role");
      for (const [module, actions] of Object.entries(modules)) {
        if (!(MODULES as readonly string[]).includes(module) || !Array.isArray(actions)) return refuse("22023", "Unknown module");
        if (actions.some((a) => !ACTIONS.includes(a))) refuse("22023", "Unknown action");
        if (module === "work" && actions.includes("view")) refuse("22023", "Jobs cannot be hidden");
        if (actions.length) (clean[subject] ??= {})[module] = [...new Set(actions as string[])];
      }
    }
    const next = before.revision + 1;
    ctx.store.run("insert into module_denies(one, revision, denies) values(1, ?, ?) on conflict(one) do update set revision = excluded.revision, denies = excluded.denies", next, JSON.stringify(clean));
    event(ctx, "save", "permissions", "permissions", before.revision ? before : null, { revision: next, denies: clean });
    return { revision: next, denies: clean, replayed: false };
  } },
});
