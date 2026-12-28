import type { createAdminClient } from "@/lib/supabase/admin";
import type { Capability } from "./permissions";
import { coreOn } from "./switch";

// Whether somebody may do something in the business of another, where it is asked outside of /api/pro: photos, answers to reviews and to questions, the public page
// (docs/infra/negocio-en-objetos.md, section 6). With the switch on only the object says it: whoever left the team is out in the next request.

type Db = ReturnType<typeof createAdminClient>;
/** `unknown`: the business did not answer. It is neither a yes nor a no: whoever asks says that it could not be done. */
export type May = "yes" | "no" | "unknown";
/** `person` is whoever is signed in. `path`: where they are about to change something, for the activity of the team. */
export async function mayInBusiness(db: Db, person: string, owner: string, capability: Capability, path?: string): Promise<May> {
  if (coreOn()) {
    const [{ askCore }, { sessionToday }] = await Promise.all([import("./client"), import("./session-today")]), r = await askCore(sessionToday, { owner, command: "team.may", args: { capability, ...(path && { path }) } });
    return r.ok ? ((r.value as { allowed: boolean }).allowed ? "yes" : "no") : ["unavailable", "XX000"].includes(r.code) ? "unknown" : "no";
  }
  const role = await db.rpc("pro_role_of", { p_actor: person, p_owner: owner }); if (role.error || !role.data) return "no";
  const allowed = await db.rpc("pro_role_allows", { p_role: role.data, p_capability: capability }); return !allowed.error && allowed.data === true ? "yes" : "no";
}
/**
 * The functions of the database look at the role of `p_member` in its own table, which stays behind when the switch is on. There, once the object said yes, what is done
 * is done as the business, without `p_member`, and the activity of the team says who it was.
 */
export const memberOfDatabase = (person: string): string | null => (coreOn() ? null : person);
/**
 * The tools of the place inside /api/pro still give `p_member` to the database, which decides each action by the role it has there. With the switch on they go on only while
 * that role is the one of the object (the one of the gate): nobody does with an old role what the new one does not allow.
 */
export async function roleIsTheSame(db: Db, member: { memberId: string; ownerId: string; role: string } | null): Promise<boolean> {
  if (!coreOn() || !member) return true;
  const role = await db.rpc("pro_role_of", { p_actor: member.memberId, p_owner: member.ownerId }); return !role.error && role.data === member.role;
}
