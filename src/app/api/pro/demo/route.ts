// Public Pro demo (test only, src/lib/pro/demo.ts). POST form field accion=entrar signs the visitor into the shared demo
// company WITHOUT a password: the service role issues a one-time magic-link token (generateLink sends no e-mail) and
// the server verifies it here, so the normal Supabase session cookies are written exactly as after a login. Any MFA
// factor a previous visitor added is removed first, so nobody can lock the next visitor out. accion=salir closes only
// this browser's session (scope local: the other visitors keep theirs). 404 unless PRO_DEMO_ENABLED (never in production).
import { NextResponse } from "next/server";
import { cookies } from "next/headers";
import { createAdminClient } from "@/lib/supabase/admin";
import { createClient } from "@/lib/supabase/server";
import { enforceRateLimit } from "@/lib/rate-limit";
import { PRO_DEMO_ENABLED, PRO_DEMO_EMAIL, isDemoSession } from "@/lib/pro/demo";
import { PRO_WS_COOKIE } from "@/lib/pro/workspace-gate";

export const dynamic = "force-dynamic";

const noStore = { "Cache-Control": "no-store" };

function back(req: Request, path: string) {
  return NextResponse.redirect(new URL(path, req.url), { status: 303, headers: noStore });
}

export async function POST(req: Request) {
  if (!PRO_DEMO_ENABLED) return NextResponse.json({ error: "No disponible" }, { status: 404, headers: noStore });
  const origin = req.headers.get("origin");
  if (origin && origin !== new URL(req.url).origin) return NextResponse.json({ error: "Origen no permitido" }, { status: 403, headers: noStore });
  const form = await req.formData().catch(() => null);
  const accion = String(form?.get("accion") ?? "entrar");
  const en = String(form?.get("idioma") ?? "") === "en";
  const prefix = en ? "/en" : "";
  const store = await cookies();
  // Where to land (2026-12-10): a tool tapped on /herramientas while signed out opens THAT tool in the demo.
  // Only an internal panel path; anything else lands on the Pro dashboard.
  const pedido = String(form?.get("destino") ?? "");
  const destino = /^\/dashboard\/(pro|profesional)(\?[\w=&%.-]*)?$/.test(pedido) ? pedido : "/dashboard/pro";

  if (accion === "salir") {
    if (isDemoSession(store.getAll())) await (await createClient()).auth.signOut({ scope: "local" }).catch(() => {});
    store.delete(PRO_WS_COOKIE);
    return back(req, `${prefix}/herramientas`);
  }

  const limited = await enforceRateLimit(req, "pro-demo-enter", 20, 600_000);
  if (limited) return back(req, `${prefix}/herramientas?demo=error`);
  const admin = createAdminClient();
  const { data, error } = await admin.auth.admin.generateLink({ type: "magiclink", email: PRO_DEMO_EMAIL });
  const tokenHash = data?.properties?.hashed_token;
  if (error || !tokenHash || !data.user) return back(req, `${prefix}/herramientas?demo=error`);
  const factors = await admin.auth.admin.mfa.listFactors({ userId: data.user.id }).catch(() => null);
  for (const factor of factors?.data?.factors ?? []) await admin.auth.admin.mfa.deleteFactor({ id: factor.id, userId: data.user.id }).catch(() => {});
  const supabase = await createClient();
  const verified = await supabase.auth.verifyOtp({ type: "magiclink", token_hash: tokenHash });
  if (verified.error) return back(req, `${prefix}/herramientas?demo=error`);
  store.delete(PRO_WS_COOKIE);
  return back(req, `${prefix}${destino}`);
}
