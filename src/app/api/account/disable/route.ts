import { refreshAreas } from "@/lib/data-d1";
import { respuestaDeFallo } from "@/lib/api-failure";
import { NextResponse } from "next/server";
import { mensajeDeError } from "@/lib/api-errors";
import { createClient } from "@/lib/supabase/server";
import { safeGetUser } from "@/lib/supabase/get-user";
import { askSupabaseAbout } from "@/lib/session/session-copy";
import { createAdminClient } from "@/lib/supabase/admin";
import { cerrarCanales } from "@/lib/realtime/emitir";
import { cerrarEnTodos } from "@/lib/session/cerrar-en-todos";
import { invalidateProfessionalCache } from "@/lib/cache/professional-revision";

// Current disabled state (best-effort; column from migration 034).
export async function GET() {
  const supabase = await createClient();
  const user = await safeGetUser(supabase);
  if (!user) return NextResponse.json({ disabled: false });
  try {
    const { data } = await createAdminClient().from("profiles").select("is_disabled").eq("id", user.id).maybeSingle();
    return NextResponse.json({ disabled: !!(data as { is_disabled?: boolean })?.is_disabled });
  } catch {
    return NextResponse.json({ disabled: false });
  }
}

// A disabled account stays hidden until the next successful login automatically
// reactivates it. The reason remains available to admins.
export async function POST(req: Request) {
  const supabase = await createClient();
  const user = await safeGetUser(supabase);
  if (!user) return NextResponse.json({ error: "No autorizado" }, { status: 401 });

  const body = await req.json().catch(() => ({}));
  const action = body.action === "reactivate" ? "reactivate" : "disable";
  const reason = typeof body.reason === "string" ? body.reason.trim() : "";

  if (action === "disable" && !reason) {
    return NextResponse.json({ error: mensajeDeError(req, { es: "Cuéntenos el motivo para cerrar su cuenta.", en: "Tell us why you are closing your account." }) }, { status: 400 });
  }

  const admin = createAdminClient();
  if (action === "reactivate") {
    const { data: deletion } = await admin
      .from("account_deletion_requests")
      .select("id")
      .eq("user_id", user.id)
      .in("status", ["pending", "processing", "failed"])
      .maybeSingle();
    if (deletion) {
      return NextResponse.json({ error: mensajeDeError(req, { es: "La eliminación permanente de esta cuenta ya fue iniciada.", en: "Permanent deletion of this account has already started." }) }, { status: 409 });
    }
  }
  const update = action === "disable"
    ? { is_disabled: true, disabled_reason: reason, disabled_at: new Date().toISOString() }
    : { is_disabled: false, disabled_reason: null, disabled_at: null };

  // Closing is seen at once on every device, also with the sessions in D1 (docs/infra/sesion-en-d1.md); if that cannot be promised, nothing is done.
  if (action === "disable" && !await askSupabaseAbout(user.id)) {
    return NextResponse.json({ error: mensajeDeError(req, { es: "No se pudo cerrar la cuenta. Inténtelo de nuevo.", en: "The account could not be closed. Try again." }) }, { status: 503 });
  }

  const { error } = await admin.from("profiles").update(update).eq("id", user.id);
  if (error && /is_disabled|disabled_reason|disabled_at|column|schema cache|PGRST204/i.test(error.message)) {
    return NextResponse.json({ error: mensajeDeError(req, { es: "Función no disponible todavía. Intente más tarde.", en: "This is not available yet. Try again later." }) }, { status: 503 });
  }
  if (error) return respuestaDeFallo(req, "account/disable", error);

  // What they published leaves the boards, or is back on them, now (934).
  await refreshAreas("propia", "tableros");
  if (action === "disable") {
    cerrarCanales(user.id);
    // Only signing in again opens the account: a device left signed in does not keep it.
    await cerrarEnTodos(supabase, admin);
  }
  // Out of the public search (or back in it) now, not in five minutes.
  await invalidateProfessionalCache().catch(() => undefined);
  return NextResponse.json({ ok: true, disabled: action === "disable" });
}
