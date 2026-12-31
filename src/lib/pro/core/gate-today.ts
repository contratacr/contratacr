import { createServerClient } from "@supabase/ssr";
import { accountsFetch } from "@/lib/cuentas/puerta";
import { hasAdminSessionMfa } from "@/lib/auth/admin-mfa-policy";
import type { TeamAnswer } from "../workspace-gate";
import { accountsToday } from "./accounts-today";
import { askCore } from "./client";
import { placeOf } from "./routes";

// The gate of /api/pro with the switch on (workspace-gate.ts): the role of a person in the business of somebody else, from the object. The middleware loads it only then.

/** The client that the middleware already carries, with the key of the server and nobody signed in. */
const database = () => createServerClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.SUPABASE_SERVICE_ROLE_KEY!, { global: { fetch: accountsFetch() }, cookies: { getAll: () => [], setAll: () => {} } });
type Claims = { aal?: unknown; amr?: unknown };
/** It throws when it is not known: nobody goes on without an answer. */
export async function roleToday(person: string, claims: Claims, owner: string, method: string, path: string): Promise<TeamAnswer> {
  // A route that asks the object leaves its own note in the activity of the team when it changes something: here it would be the second one. One that waits is refused right after (place-gate.ts).
  const r = await askCore((of) => accountsToday(database(), { id: person, email: null }, of!, {}, () => hasAdminSessionMfa(claims)), { owner, command: "team.authorize", args: { method, path, note: !["object", "waits"].includes(placeOf(path) ?? "") } });
  if (r.ok) return r.value as TeamAnswer;
  if (r.code === "signed_out") return { allowed: false, reason: "not_member" };
  throw new Error("team unavailable");
}
