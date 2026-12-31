import { NextResponse, type NextRequest } from "next/server";
import { createServerClient } from "@supabase/ssr";
import { accountsFetch } from "@/lib/cuentas/puerta";
import { isSessionCookie } from "@/lib/session/cookie";
import { proName } from "../moved";
import { PRO_WS_HEADERS } from "../workspace-gate";
import { AGAIN, again, MOVING, refusal } from "./place-say";
import { accountAt, livesThere, onItsWay } from "./place-today";
import { placeOf, WAITING } from "./routes";
import { coreAll } from "./switch";

// The middleware, with the switch on: before a route of /api/pro runs, where the business in which somebody works is (docs/infra/negocio-en-objetos.md, section 5). After the
// gate of the team, which says whose it is. What a route keeps is remembered a few seconds, and the route finds it there.

const closed = (request: NextRequest, said: { es: string; en: string }, more = {}) => NextResponse.json(refusal(request, said, more), { status: 503, headers: again });
export async function placeGate(request: NextRequest, signed: string | null): Promise<NextResponse | null> {
  const place = placeOf(proName(request.nextUrl.pathname)); if (place !== "object" && place !== "waits") return null;
  if (coreAll()) return place === "waits" ? closed(request, WAITING) : null;
  const owner = request.headers.get(PRO_WS_HEADERS.owner) ?? signed ?? (await whoAsks(request)); if (!owner) return null;
  const at = await accountAt(owner); if (!at) return closed(request, AGAIN);
  if (place === "waits" && livesThere(at.home)) return closed(request, WAITING);
  return onItsWay(at.home) && !["GET", "HEAD"].includes(request.method) ? closed(request, MOVING, { code: "business_moving" }) : null;
}
/** Nobody signed in: the route says so. */
async function whoAsks(request: NextRequest): Promise<string | null> {
  if (!request.cookies.getAll().some((c) => isSessionCookie(c.name))) return null;
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL, anon = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY; if (!url || !anon) return null;
  const { data } = await createServerClient(url, anon, { global: { fetch: accountsFetch() }, cookies: { getAll: () => request.cookies.getAll(), setAll: () => {} } }).auth.getClaims();
  return typeof data?.claims?.sub === "string" ? data.claims.sub : null;
}
