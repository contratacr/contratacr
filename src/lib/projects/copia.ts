import type { SupabaseClient } from "@supabase/supabase-js";
import { areaRead, readArea } from "@/lib/data-d1";
import { lectorConCopia } from "@/lib/notifications/copia";
import { liveSession } from "@/lib/session/gateway";
import { createAdminClient } from "@/lib/supabase/admin";

// Reading requests and proposals from their copy in D1 (docs/infra/solicitudes-d1.md). Off unless REQUESTS_D1_SYNC and
// REQUESTS_D1_READ are 1; then every query below goes to the database, as before. The copy has no permissions of its own:
// each reader filters by the person, as it already did with the service key, and the account is checked live here.
// Only for showing. What decides a write or hands over a phone number keeps asking the database.
// Server only.

type Answer<T> = { data: T | null; error: { code?: string; message: string } | null };

export const solicitudesEnCopia = () => areaRead("solicitudes");
/** The rows of requests and proposals, from the copy when it can answer. */
export const lectorDeSolicitudes = () => readArea("solicitudes", createAdminClient());

/** One row. What the copy does not have may have been written a moment ago: the database says whether it exists. */
export async function unaSolicitud<T>(leer: (db: ReturnType<typeof lectorDeSolicitudes>) => PromiseLike<Answer<T>>): Promise<Answer<T>> {
  if (solicitudesEnCopia()) {
    const copiada = await leer(lectorDeSolicitudes());
    if (!copiada.error && copiada.data) return copiada;
  }
  return leer(createAdminClient());
}

/** For a route, with the copy on: the answer that refuses a closed account or a missing second factor, or null to go on. */
export async function cuentaQueNoLeeSolicitudes(req: Request): Promise<Response | null> {
  if (!solicitudesEnCopia()) return null;
  const lector = await lectorConCopia(req, true);
  return lector instanceof Response ? lector : null;
}

/** For a page: who is looking. With the copy on, whoever could not read by a route looks as a visitor. Throws if it cannot be checked. */
export async function personaQueMira(supabase: SupabaseClient, userId: string | undefined): Promise<string | undefined> {
  if (!userId || !solicitudesEnCopia()) return userId;
  const session = await liveSession(supabase);
  if (!session || session.disabled || session.user.id !== userId) return undefined;
  return (session.role === "admin" || session.enrolled) && session.level !== "aal2" ? undefined : userId;
}
