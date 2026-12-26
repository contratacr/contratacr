import { areasParaElNavegador } from "@/lib/realtime/areas-server";
import { isSameOriginRequest } from "@/lib/security/write-guard";
import { knownSession } from "@/lib/session/gateway";
import { ownFail, ownJson } from "@/lib/session/own-rows";
import { createClient } from "@/lib/supabase/server";

export const dynamic = "force-dynamic";

/** How long a channel lives before the session is asked for again, and never more than its token. */
const DURACION_MS = 30 * 60_000;

/**
 * The permission to open a realtime channel (docs/infra/tiempo-real-do.md). The Worker asks here before it accepts the
 * WebSocket (src/lib/realtime/puerta.ts). It is always the channel of the person of the session: there is no parameter.
 * With the sessions in D1 on (docs/infra/sesion-en-d1.md) a clear "yes" is not asked again; the team and any doubt are asked live.
 */
export async function GET(req: Request) {
  const temas = await areasParaElNavegador();
  if (!temas.length) return ownFail(404, undefined, req);
  if (!isSameOriginRequest(req)) return ownFail(403, "Origen no autorizado.", req);
  const db = await createClient();
  let sesion;
  try { sesion = await knownSession(db); } catch { return ownFail(503, undefined, req); }
  if (!sesion) return ownFail(401, "Inicie sesión.", req);
  if (sesion.disabled) return ownFail(403, undefined, req);
  // The middleware already asks for it (enforceApiMfa); here again, because this answer opens a door that stays open.
  if ((sesion.enrolled || sesion.role === "admin") && sesion.level !== "aal2") return ownFail(403, "Complete la verificación en dos pasos.", req);
  // The token that was just confirmed: its end is the end of the channel.
  const { data } = await db.auth.getSession();
  const ahora = Date.now(), finDelToken = (data.session?.expires_at ?? 0) * 1000;
  if (finDelToken <= ahora) return ownFail(401, "Inicie sesión.", req);
  return ownJson({ persona: sesion.user.id, vence: Math.min(finDelToken, ahora + DURACION_MS), temas });
}
