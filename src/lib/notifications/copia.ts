import type { SupabaseClient, User } from "@supabase/supabase-js";
import { readArea } from "@/lib/data-d1";
import { livePerson, liveSession, liveSessionOf } from "@/lib/session/gateway";
import { ownDbFail, ownFail, ownJson } from "@/lib/session/own-rows";
import { createAdminClient } from "@/lib/supabase/admin";
import { createClient } from "@/lib/supabase/server";

/**
 * Who may read their notices while the copy in D1 is read (docs/infra/avisos-d1.md). The copy has no permissions of its own:
 * what the database checks by itself is checked here, live. A closed account gets nothing; the second factor is asked of
 * whoever has one and of every administrator (session_mfa_satisfied, migration 253). `admin`: active administrator, who also
 * reads the notices of the panel (migration 257). `fresco`: the database answers, with the session of the person and its RLS.
 * When the account cannot be checked, nothing is answered: the screens keep what they show.
 */
export async function lectorConCopia(req: Request, fresco: boolean, quien?: { client: SupabaseClient; user: User }) {
  const client = quien?.client ?? await createClient();
  const session = await (quien ? liveSessionOf(client, quien.user) : liveSession(client)).catch(() => undefined);
  if (session === undefined) return ownFail(503, undefined, req);
  if (!session || session.disabled) return ownFail(401, "Inicie sesión.", req);
  const admin = session.role === "admin";
  if ((admin || session.enrolled) && session.level !== "aal2") return ownJson({ error: "Complete la verificación en dos pasos.", code: "MFA_REQUIRED" }, 403);
  // The service key: whatever the copy does not answer goes to the database with the same filters of the route.
  return { db: fresco ? client : readArea("avisos", createAdminClient()), userId: session.user.id, admin };
}

/** With D1 first (docs/infra/avisos-primero-d1.md): the person, confirmed live, and the second factor of whoever has one. That the account is
 * active and not of the team, D1 says in the same query: without it, `lectorConCopia` decides. */
export async function lectorPrimero(req: Request) {
  const client = await createClient(), user = await livePerson(client);
  if (!user) return ownFail(401, "Inicie sesión.", req);
  return await faltaSegundoFactor(client, user) ? ownDbFail({ message: "MFA_REQUIRED" }, req) : { client, user };
}
/** Has a second factor and this session did not pass it. */
export async function faltaSegundoFactor(client: SupabaseClient, user: User): Promise<boolean> {
  if (!user.factors?.some((factor) => factor.factor_type === "totp" && factor.status === "verified")) return false;
  const { data, error } = await client.auth.getClaims();
  return !!error || data?.claims.sub !== user.id || data.claims.aal !== "aal2";
}

/** The same rule for a page: whether this account may read its private copies. Throws if it cannot be checked. */
export async function cuentaPuedeLeerCopias(client: SupabaseClient, userId: string): Promise<boolean> {
  const session = await liveSession(client);
  if (!session || session.disabled || session.user.id !== userId) return false;
  return !((session.role === "admin" || session.enrolled) && session.level !== "aal2");
}

/** Before a write of that person, while the copy is read: the answer that refuses a closed account, or null to go on. */
export async function cuentaCerrada(userId: string, req: Request): Promise<Response | null> {
  const { data, error } = await createAdminClient().from("profiles").select("is_disabled").eq("id", userId).maybeSingle();
  if (error) return ownFail(503, undefined, req);
  return data?.is_disabled ? ownFail(401, "Inicie sesión.", req) : null;
}

/** Before a write that D1 saves first (docs/infra/escrituras-d1.md): nobody else looks at the session after this. The answer that refuses
 * a closed or deleted account, or a second factor that is missing (as the database does, 247 and 253), or null to go on. */
export async function cuentaNoPuedeEscribir(client: SupabaseClient, person: User, req: Request): Promise<Response | null> {
  const session = await liveSessionOf(client, person).catch(() => null);
  if (!session) return ownFail(503, undefined, req);
  if (session.disabled || session.missing) return ownFail(401, "Inicie sesión.", req);
  return (session.role === "admin" || session.enrolled) && session.level !== "aal2" ? ownDbFail({ message: "MFA_REQUIRED" }, req) : null;
}
