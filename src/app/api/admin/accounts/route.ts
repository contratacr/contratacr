import { readAllAdminRows } from "@/lib/admin/read-all-rows";
import { NextResponse } from "next/server";
import { getApiAdmin } from "@/lib/auth/admin";
import { createAdminClient } from "@/lib/supabase/admin";
import { processAccountDeletion } from "@/lib/account-deletion/process";

export async function GET() {
  const admin = await getApiAdmin();
  if (!admin) return NextResponse.json({ error: "No autorizado" }, { status: 403 });

  const db = createAdminClient();
  const [{ data: profiles, error: profilesError }, { data: deletions, error: deletionsError }] = await Promise.all([
    readAllAdminRows((from, to) => db.from("profiles")
      .select("id, full_name, email, role, disabled_reason, disabled_at")
      .eq("is_disabled", true)
      .order("disabled_at", { ascending: false }).order("id").range(from, to)),
    readAllAdminRows((from, to) => db.from("account_deletion_requests")
      .select("id,user_id,status,attempts,requested_at,updated_at,last_error")
      .in("status", ["pending", "processing", "failed"])
      .order("requested_at", { ascending: false }).order("id").range(from, to)),
  ]);
  if (profilesError || deletionsError) return NextResponse.json({ error: "No se pudo cargar la lista completa." }, { status: 500 });
  const deletionByUser = new Map((deletions ?? []).map((item) => [item.user_id, item]));
  const accounts = (profiles ?? []).map((profile) => ({ ...profile, deletion: deletionByUser.get(profile.id) ?? null }));
  // Solicitudes de eliminación cuya cuenta no está marcada como deshabilitada
  // (o ya no tiene perfil): antes no aparecían en ninguna lista aunque el aviso
  // del panel las contaba.
  const listed = new Set(accounts.map((account) => account.id));
  const orphanDeletions = (deletions ?? []).filter((item) => !listed.has(item.user_id));
  if (orphanDeletions.length > 0) {
    const { data: orphanProfiles } = await db.from("profiles")
      .select("id, full_name, email, role, disabled_reason, disabled_at")
      .in("id", orphanDeletions.map((item) => item.user_id));
    const profileById = new Map((orphanProfiles ?? []).map((profile) => [profile.id, profile]));
    for (const item of orphanDeletions) {
      const profile = profileById.get(item.user_id);
      accounts.push({
        id: item.user_id,
        full_name: profile?.full_name ?? "Cuenta sin perfil",
        email: profile?.email ?? null,
        role: profile?.role ?? null,
        disabled_reason: profile?.disabled_reason ?? item.last_error ?? "Solicitud de eliminación sin cuenta deshabilitada",
        disabled_at: profile?.disabled_at ?? item.requested_at,
        deletion: item,
      });
    }
  }
  return NextResponse.json({ accounts });
}

export async function POST(req: Request) {
  const admin = await getApiAdmin();
  if (!admin) return NextResponse.json({ error: "No autorizado" }, { status: 403 });
  const body = await req.json().catch(() => ({}));
  const requestId = typeof body.requestId === "string" ? body.requestId : "";
  if (!requestId) return NextResponse.json({ error: "Solicitud requerida" }, { status: 400 });
  try {
    await processAccountDeletion(requestId);
    return NextResponse.json({ ok: true });
  } catch (error) {
    return NextResponse.json({ error: error instanceof Error ? error.message : "No se pudo reintentar" }, { status: 500 });
  }
}
