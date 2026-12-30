import { createServerClient } from "@supabase/ssr";
import { accountsFetch, DOOR as ACCOUNTS_DOOR } from "@/lib/cuentas/puerta";
import { NextResponse, type NextRequest } from "next/server";
import { isSessionCookie } from "@/lib/session/cookie";
import { sessionOfRequest } from "@/lib/session/local-person";
import type { GateFacts } from "@/lib/pro/request-gate";

/** Service-role API handlers must also respect live account MFA enrollment. */
export async function enforceApiMfa(request: NextRequest, facts?: GateFacts | null): Promise<NextResponse | null> {
  if (["/api/auth/session-mfa", "/api/auth/admin-mfa"].includes(request.nextUrl.pathname)) return null;
  // Where the second factor itself is passed: it asks for it on its own, in each thing that needs it (src/lib/cuentas/servidor.ts).
  if (request.nextUrl.pathname.startsWith(`${ACCOUNTS_DOOR}/`)) return null;
  if (!request.cookies.getAll().some(cookie => isSessionCookie(cookie.name))) return null;
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  if (!url || !key) return null;
  // Asked with the rest of this request to /api/pro (src/lib/pro/request-gate.ts).
  if (facts?.enough) return null;
  // Open session of an active account, not of the team, with its second factor passed or without one: the copy in D1 says it (off by default).
  if (await sessionOfRequest(request.nextUrl.pathname, request.cookies.getAll())) return null;
  const supabase = createServerClient(url, key, { global: { fetch: accountsFetch() }, cookies: { getAll: () => request.cookies.getAll(), setAll: () => {} } });
  try {
    const { data: claims, error: claimsError } = await supabase.auth.getClaims();
    if (!claimsError && claims?.claims.sub && claims.claims.aal === "aal2") return null;
    // One indexed database check covers factors and the live role, including
    // old AAL1 tokens issued before MFA was enabled. Do not trust a cached flag.
    const { data: allowed, error } = await supabase.rpc("session_mfa_satisfied");
    if (error && error.message !== "MFA_REQUIRED") throw error;
    if (allowed === false || error?.message === "MFA_REQUIRED") return NextResponse.json({ error: "Complete la verificación en dos pasos.", code: "MFA_REQUIRED" }, { status: 403, headers: { "Cache-Control": "private, no-store" } });
    if (allowed !== true) throw new Error("MFA status unavailable");
    return null;
  } catch {
    return NextResponse.json({ error: "No se pudo comprobar la seguridad de la sesión." }, { status: 503, headers: { "Cache-Control": "private, no-store" } });
  }
}
