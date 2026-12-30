import { readAdminRowsByIds, readAllAdminRows } from "@/lib/admin/read-all-rows";
import { NextResponse } from "next/server";
import { getApiAdmin } from "@/lib/auth/admin";
import { createAdminClient } from "@/lib/supabase/admin";
import { readArea } from "@/lib/data-d1";
import { claimsToReviewFromCopy } from "@/lib/directory/d1/claims";
import { PARTS, sealedFirst, type Part } from "@/lib/contact/parts";
import { DIR_ENABLED } from "@/lib/directory/feature-flags";

// GET /api/admin/pending-counts — ONE call that returns the "needs attention"
// count for every admin section that has an actionable queue, so the sidebar can
// show a consistent pending badge next to EACH section (not just Soporte). Polled
// by AdminShell. Admin-only.
//
// Sections covered:
//  • verificacion  — account identity awaiting review: professionals pending/appeal
//                    plus client-only profiles with client_identity_status=pending.
//  • reportes      — open moderation reports.
//  • categorias    — user-suggested categories awaiting review ("¿No ves tu categoría?").
//  • soporte       — open tickets + in_progress ones whose last reply was the USER's
//                    (same "needsAttention" definition the Soporte view uses).
//  • directorio    — business directory (2026-12-21): claims awaiting document review, open place
//                    reports, open review flags and uploaded photos awaiting approval (same filters
//                    as the /admin/directorio queues). Best effort: if the directory tables cannot be
//                    read the key is left out, so the other badges keep working.
//  • salud         — what was accepted in the encrypted base and the database did not take after many tries
//                    (docs/infra/negocio-primero-d1.md, section 3). Left out where nothing is saved there first.
//  • resenas       — photos of the reviews of professionals awaiting approval (940).
export async function GET() {
  const admin = await getApiAdmin();
  if (!admin) return NextResponse.json({ error: "No autorizado" }, { status: 403 });

  // Whole-table reads on every admin page, next to the page's own: never through the breaker of sessions (report-fetch.ts).
  const db = createAdminClient({ reports: true });

  const [verificacionPros, pendingClientProfiles, reportes, categorias, supportOpen, supportAwaiting, accountDeletions] = await Promise.all([
    db.from("professionals").select("id", { count: "exact", head: true }).in("verification_status", ["pending", "under_appeal"]),
    readAllAdminRows((from, to) => db.from("profiles").select("id").eq("client_identity_status", "pending").order("id").range(from, to)),
    db.from("reports").select("id", { count: "exact", head: true }).eq("status", "open"),
    readArea("catalogo", db).from("category_suggestions").select("id", { count: "exact", head: true }).eq("status", "pending"),
    db.from("support_tickets").select("id", { count: "exact", head: true }).eq("status", "open"),
    db.from("support_tickets").select("id", { count: "exact", head: true }).eq("status", "in_progress").eq("last_reply_role", "user"),
    db.from("account_deletion_requests").select("id", { count: "exact", head: true }).in("status", ["pending", "processing", "failed"]),
  ]);

  // Only the professionals among those accounts: every open admin tab asks this once a minute, and it read all of them.
  const proProfiles = await readAdminRowsByIds((pendingClientProfiles.data ?? []).map((row) => row.id), (ids, from, to) =>
    db.from("professionals").select("id, profile_id").in("profile_id", ids).order("id").range(from, to));

  if (verificacionPros.error || pendingClientProfiles.error || proProfiles.error) {
    return NextResponse.json({ error: "No se pudo contar la cola de verificación." }, { status: 500 });
  }
  if(reportes.error||categorias.error||supportOpen.error||supportAwaiting.error||accountDeletions.error) {
    return NextResponse.json({error:"No se pudieron comprobar todas las colas pendientes."},{status:503});
  }

  const proProfileIds = new Set((proProfiles.data ?? []).map((row) => row.profile_id).filter(Boolean));
  const clientOnlyPending = (pendingClientProfiles.data ?? []).filter((row) => !proProfileIds.has(row.id)).length;

  const [directorio, reviewPhotos, salud] = await Promise.all([
    DIR_ENABLED ? directoryPending(db) : null,
    // Without the migration, or if it cannot be read, the key is left out.
    db.from("review_photos").select("id", { count: "exact", head: true }).eq("status", "pending"),
    (Object.keys(PARTS) as Part[]).some(sealedFirst) ? import("@/lib/contact/first").then((m) => m.putAside()).catch(() => null) : null,
  ]);

  return NextResponse.json({
    ...(directorio === null ? {} : { directorio }),
    ...(salud === null ? {} : { salud }),
    ...(reviewPhotos.error ? {} : { resenas: reviewPhotos.count ?? 0 }),
    verificacion: (verificacionPros.count ?? 0) + clientOnlyPending,
    reportes: reportes.count ?? 0,
    categorias: categorias.count ?? 0,
    soporte: (supportOpen.count ?? 0) + (supportAwaiting.count ?? 0),
    cuentas: accountDeletions.count ?? 0,
  });
}

async function directoryPending(db: ReturnType<typeof createAdminClient>): Promise<number | null> {
  try {
    const [claims, reports, reviewFlags, photos] = await Promise.all([
      (async () => {
        const copied = await claimsToReviewFromCopy();
        return copied !== null ? { count: copied, error: null } : await db.from("dir_place_claims").select("id", { count: "exact", head: true }).eq("status", "open").in("method", ["document_review", "hacienda_juridica"]);
      })(),
      readArea("preguntas", db).from("dir_reports").select("id", { count: "exact", head: true }).eq("status", "open"),
      // The queue lists REVIEWS with at least one open flag: count distinct reviews, not flags.
      readAllAdminRows((from, to) => readArea("preguntas", db).from("dir_review_flags").select("review_id").eq("status", "open").order("review_id").order("id").range(from, to)),
      readArea("ficha", db).from("dir_place_media").select("id", { count: "exact", head: true }).eq("status", "pending").neq("origin", "seed"),
    ]);
    if (claims.error || reports.error || reviewFlags.error || photos.error) return null;
    const flaggedReviews = new Set((reviewFlags.data ?? []).map((row) => row.review_id)).size;
    return (claims.count ?? 0) + (reports.count ?? 0) + flaggedReviews + (photos.count ?? 0);
  } catch {
    return null;
  }
}
