import { enforceRateLimit } from "@/lib/rate-limit";
import { NextResponse } from "next/server";
import { mensajeDeError } from "@/lib/api-errors";
import { createClient as createServerClient } from "@/lib/supabase/server";
import { safeGetUser } from "@/lib/supabase/get-user";
import { createAdminClient } from "@/lib/supabase/admin";
import { runIdentityVerification } from "@/lib/verification/run-verification";
import { refuseClosed } from "@/lib/session/closed";

// POST /api/verify-identity
// Runs automatic identity verification for the calling professional against the
// Hacienda. Called right after registration and from the verification panel. Only
// runs for the authenticated user's own professional record (internal use).
export async function POST(req: Request) {
  const session = await createServerClient();
  const user = await safeGetUser(session);
  if (!user) return NextResponse.json({ error: "No autorizado" }, { status: 401 });
  const closed = await refuseClosed(user, req);
  if (closed) return closed;

  const limited = await enforceRateLimit(req, "verify-identity", 6, 60_000);
  if (limited) return limited;
  const admin = createAdminClient();
  const { data: pro } = await admin
    .from("professionals")
    .select("id, verification_status")
    .eq("profile_id", user.id)
    .maybeSingle();
  if (!pro) return NextResponse.json({ error: mensajeDeError(req, { es: "No se encontró su perfil profesional.", en: "We could not find your professional profile." }) }, { status: 404 });

  // Already verified → no-op (don't re-run unnecessarily).
  if (pro.verification_status === "verified") {
    return NextResponse.json({ ok: true, outcome: "verified" });
  }

  const outcome = await runIdentityVerification(pro.id, { notifyChannel: "in_app" });
  return NextResponse.json({ ok: true, outcome });
}
