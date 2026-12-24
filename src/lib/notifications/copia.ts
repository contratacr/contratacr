import { readArea } from "@/lib/data-d1";
import { liveSession } from "@/lib/session/gateway";
import { ownFail, ownJson } from "@/lib/session/own-rows";
import { createAdminClient } from "@/lib/supabase/admin";
import { createClient } from "@/lib/supabase/server";

/**
 * Who may read their notices from the copy in D1 (docs/infra/avisos-d1.md). The copy has no permissions of its own: what the
 * database checks by itself is checked here, live. A closed account reads nothing; the second factor is asked of whoever has
 * one and of every administrator (session_mfa_satisfied, migration 253). `admin`: active administrator, who also reads the
 * notices of the panel (migration 257).
 *
 * Null: it could not be checked, so the caller reads as before, with the session of the person and its RLS.
 */
export async function lectorDeLaCopia(req: Request) {
  const session = await liveSession(await createClient()).catch(() => undefined);
  if (session === undefined) return null;
  if (!session || session.disabled) return ownFail(401, "Inicie sesión.", req);
  const admin = session.role === "admin";
  if ((admin || session.enrolled) && session.level !== "aal2") return ownJson({ error: "Complete la verificación en dos pasos.", code: "MFA_REQUIRED" }, 403);
  // The service key: whatever the copy does not answer goes to the database with the same filters of the route.
  return { db: readArea("avisos", createAdminClient()), userId: session.user.id, admin };
}
