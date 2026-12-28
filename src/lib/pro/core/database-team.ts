import { change, no, prefixed, told, yes, type Json, type Rpc } from "./database-tools";
import { matrix } from "./permissions";
import { placeOf } from "./routes";

// The team, as database.ts. Here the business is the one that is named, which may be of somebody else: the object says what that person may do in it.

const of = (p: Json) => p.p_owner as string;
/** A change in the business of `owner`, with its name in `action` and its key in `actionId`. That it was done before is said: an invitation is not sent twice. */
const within = (names: Record<string, string>): Rpc => ({ ask, ...work }, p) => change(names, undefined, (v) => v)({ ...work, ask: (command, args, more) => ask(command, args, { ...more, owner: of(p) }) }, p);

export const TEAM: Record<string, Rpc> = {
  pro_team_workspace_resolve: async ({ ask }, p) => told(await ask("team.workspace", {}, { owner: of(p) })),
  pro_team_route_authorize: async ({ ask }, p) => told(await ask("team.authorize", { method: p.p_method, path: p.p_path, note: placeOf(p.p_path as string) !== "object" }, { owner: of(p) })),
  // In which other businesses a person works, and of which one is a code, is not known yet outside: docs/infra/negocio-en-objetos.md, section 6.
  // Whoever has no business of their own has no team, and it is not a refusal.
  pro_company_team_read: async ({ ask, owner }, p) => {
    const r = await ask("team.read", {}, { owner: p.p_actor as string });
    return !r.ok && r.code === "42501" && p.p_actor === owner ? yes({ isOwner: false, members: [], invites: [], events: [], activity: [], matrix: matrix(), memberships: [] }) : told(r, (v) => ({ ...v, memberships: [] }));
  },
  pro_company_team_mutate: async (work, p) => {
    const { action, ownerId, ...input } = p.p_input as Json;
    if (action === "accept") return no("It is not known of which business it is");
    return within(prefixed("team", "invite", "cancel_invite", "set_role", "remove", "leave"))(work, { p_input: { action, ...input }, p_owner: action === "leave" ? ownerId : p.p_actor });
  },
  pro_custom_roles_read: async ({ ask }, p) => told(await ask("roles.read", {}, { owner: of(p) })),
  pro_custom_roles_mutate: within(prefixed("roles", "save", "archive", "restore", "assign")),
  pro_module_permissions_read: async ({ ask }, p) => told(await ask("permissions.read", {}, { owner: of(p) })),
  pro_module_permissions_mutate: within({ save: "permissions.save" }),
};
