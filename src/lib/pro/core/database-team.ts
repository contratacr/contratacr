import { change, no, prefixed, told, yes, type Json, type Rpc, type Work } from "./database-tools";
import { matrix } from "./permissions";
import { placeOf } from "./routes";
import { businessesOf, businessOfCode } from "./where-today";

// The team, as database.ts. Here the business is the one that is named, which may be of somebody else: the object says what that person may do in it.

const of = (p: Json) => p.p_owner as string;
/** A change in the business of `owner`, with its name in `action` and its key in `actionId`. That it was done before is said: an invitation is not sent twice. */
const within = (names: Record<string, string>): Rpc => ({ ask, ...work }, p) => change(names, undefined, (v) => v)({ ...work, ask: (command, args, more) => ask(command, args, { ...more, owner: of(p) }) }, p);

type Mine = { ownerId: string; memberId: string; revision: number; role: string; ownerName: string; since: number };
/** The businesses of others where somebody works: the index says which, and each one says whether it is still so. `null`: one of them did not answer, and it is not known. */
export async function memberships({ ask }: Work, person: string): Promise<Omit<Mine, "since">[] | null> {
  const found = await businessesOf(person); if (found === "lost") return null; if (found === "none") return [];
  const all = await Promise.all(found.rows.map(({ owner }) => ask("team.mine", {}, { owner }))); if (all.some((r) => !r.ok)) return null;
  return all.flatMap((r) => (r.ok && r.value ? [r.value as Mine] : [])).sort((a, b) => a.since - b.since).map(({ since: _, ...m }) => m);
}

export const TEAM: Record<string, Rpc> = {
  pro_team_workspace_resolve: async ({ ask }, p) => told(await ask("team.workspace", {}, { owner: of(p) })),
  pro_team_route_authorize: async ({ ask }, p) => told(await ask("team.authorize", { method: p.p_method, path: p.p_path, note: placeOf(p.p_path as string) !== "object" }, { owner: of(p) })),
  // Whoever has no business of their own has no team, and it is not a refusal. The businesses of others are only said to whoever works in them.
  pro_company_team_read: async (work, p) => {
    const own = p.p_actor === work.owner, [r, others] = await Promise.all([work.ask("team.read", {}, { owner: p.p_actor as string }), own ? memberships(work, work.owner) : []]);
    if (others === null) return no("One of the businesses did not answer");
    return !r.ok && r.code === "42501" && own ? yes({ isOwner: false, members: [], invites: [], events: [], activity: [], matrix: matrix(), memberships: others }) : told(r, (v) => ({ ...v, memberships: others }));
  },
  pro_company_team_mutate: async (work, p) => {
    const { action, ownerId, ...input } = p.p_input as Json;
    if (action === "accept") {
      const { actionId, codeHash } = input, found = await businessOfCode(codeHash as string);
      if (typeof found === "string") return no("It is not known of which business it is");
      // The business looks at the code, at whether it is still open and at whose e-mail it is for.
      return found.rows.length ? told(await work.ask("team.accept", { codeHash }, { id: actionId as string, owner: found.rows[0].owner }), (v) => v) : { data: null, error: { code: "P0002", message: "Invitation unavailable" } };
    }
    return within(prefixed("team", "invite", "cancel_invite", "set_role", "remove", "leave"))(work, { p_input: { action, ...input }, p_owner: action === "leave" ? ownerId : p.p_actor });
  },
  pro_custom_roles_read: async ({ ask }, p) => told(await ask("roles.read", {}, { owner: of(p) })),
  pro_custom_roles_mutate: within(prefixed("roles", "save", "archive", "restore", "assign")),
  pro_module_permissions_read: async ({ ask }, p) => told(await ask("permissions.read", {}, { owner: of(p) })),
  pro_module_permissions_mutate: within({ save: "permissions.save" }),
};
