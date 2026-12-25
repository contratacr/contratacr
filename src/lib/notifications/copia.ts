import type { SupabaseClient } from "@supabase/supabase-js";
import { readArea } from "@/lib/data-d1";
import { liveSession } from "@/lib/session/gateway";
import { ownFail, ownJson } from "@/lib/session/own-rows";
import { createAdminClient } from "@/lib/supabase/admin";
import { createClient } from "@/lib/supabase/server";

/**
 * Who may read their notices while the copy in D1 is read (docs/infra/avisos-d1.md). The copy has no permissions of its own:
 * what the database checks by itself is checked here, live. A closed account gets nothing; the second factor is asked of
 * whoever has one and of every administrator (session_mfa_satisfied, migration 253). `admin`: active administrator, who also
 * reads the notices of the panel (migration 257). `fresco`: the database answers, with the session of the person and its RLS.
 * When the account cannot be checked, nothing is answered: the screens keep what they show.
 */
export async function lectorConCopia(req: Request, fresco: boolean) {
  const client = await createClient();
  const session = await liveSession(client).catch(() => undefined);
  if (session === undefined) return ownFail(503, undefined, req);
  if (!session || session.disabled) return ownFail(401, "Inicie sesión.", req);
  const admin = session.role === "admin";
  if ((admin || session.enrolled) && session.level !== "aal2") return ownJson({ error: "Complete la verificación en dos pasos.", code: "MFA_REQUIRED" }, 403);
  // The service key: whatever the copy does not answer goes to the database with the same filters of the route.
  return { db: fresco ? client : readArea("avisos", createAdminClient()), userId: session.user.id, admin };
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
