import { refreshAreas } from "@/lib/data-d1";
import { saveInteraction } from "@/lib/analytics/event-store";
import { identityReviewBoundary } from "./review-scope";
import { invalidateProfessionalCache } from "@/lib/cache/professional-revision";
import { verifiedProfileName } from "@/lib/verification/profile-name";
import { createAdminClient } from "@/lib/supabase/admin";
import { getIdentityVerifier } from "@/lib/verification/identity-verifier";
import { notifyVerificationDecision, notifyVerificationOutreach } from "@/lib/verification-notify";
import { ID_NOT_FOUND_REASON } from "@/lib/verification/review-eligibility";
import { cleanId } from "@/lib/cedula";

export type RunOutcome = "verified" | "pending" | "ticket" | "skipped";

/** Hacienda checks record data, never age, biometrics, tax compliance or company representation. */
export async function runIdentityVerification(
  professionalId: string,
  opts: { notifyChannel?: "both" | "in_app"; isInitial?: boolean; expectedCedula?: string } = {},
): Promise<RunOutcome> {
  const channel = opts.notifyChannel ?? "both";
  const admin = createAdminClient();
  const { data: pro, error: readError } = await admin.from("professionals")
    .select("id, profile_id, verification_status, is_verified, profiles(full_name, cedula)")
    .eq("id", professionalId).maybeSingle();
  if (readError || !pro) return "skipped";
  // Never take over a human review or replace an existing/manual approval.
  if (pro.verification_status === "verified" || pro.is_verified) return "verified";
  if (pro.verification_status === "under_appeal" || pro.verification_status === "rejected") return "ticket";
  const profile = pro.profiles as unknown as { full_name: string | null; cedula: string | null };
  const cedula = cleanId(profile?.cedula ?? "");
  if (!cedula || (opts.expectedCedula && cedula !== opts.expectedCedula)) return "skipped";
  let changedAt: string | null;
  try { changedAt = await identityReviewBoundary(admin, pro.id, pro.profile_id, cedula); }
  catch { return "skipped"; }
  let historyQuery = admin.from("provider_verification_log").select("id").eq("professional_id", pro.id)
    .in("action", ["verified", "authorized", "rejected", "reverted_pending", "under_appeal"]);
  let casesQuery = admin.from("support_tickets").select("id").eq("user_id", pro.profile_id)
    .in("topic", ["verification_documents", "verification_appeal"]).in("status", ["open", "in_progress"]);
  if (changedAt) {
    historyQuery = historyQuery.gte("created_at", changedAt);
    casesQuery = casesQuery.gte("created_at", changedAt);
  }
  const [history, cases] = await Promise.all([historyQuery.limit(1), casesQuery.limit(1)]);
  if (history.error || cases.error) return "skipped";
  if (history.data?.length || cases.data?.length) return "ticket";
  const fullName = profile.full_name ?? "";
  const result = await getIdentityVerifier().lookup(cedula);
  if (result.unavailable) {
    await admin.from("provider_verification_log").insert({
      professional_id: pro.id, admin_id: null, admin_name: "Verificación automática", action: "identity_source_unavailable",
      from_status: pro.verification_status, to_status: pro.verification_status,
      reason: "Hacienda no respondió. Se reintentará; no significa que la identificación sea inválida.",
    });
    return "skipped"; // No rejection, review email or change to a human decision.
  }
  const verified = result.found && !!result.fullName;
  const now = new Date().toISOString();
  const target = verified ? "verified" : "pending";
  const provider = result.provider;
  const reason = ID_NOT_FOUND_REASON;
  if (verified && result.fullName) {
    const name = await verifiedProfileName(admin, pro.profile_id, fullName, cedula, result.fullName);
    if (name !== fullName) {
      const { data: updated, error } = await admin.from("profiles").update({ full_name: name })
        .eq("id", pro.profile_id).eq("full_name", fullName).eq("cedula", cedula).select("id").maybeSingle();
      if (error || !updated) return "skipped";
      const { data: account } = await admin.auth.admin.getUserById(pro.profile_id);
      if (account.user) await admin.auth.admin.updateUserById(pro.profile_id, { user_metadata: { ...account.user.user_metadata, full_name: name } });
    }
  }
  const { data: saved, error: updateError } = await admin.from("professionals").update({
    verification_status: target, verification_method: verified ? "automatic" : "manual", verification_provider: provider,
    verification_reason: verified ? null : reason, verified_at: verified ? now : null,
    verification_updated_at: now, is_verified: verified,
  }).eq("id", pro.id).eq("verification_status", pro.verification_status).eq("is_verified", false).select("id").maybeSingle();
  if (updateError || !saved) return "skipped";
  await refreshAreas("barra", "personas"); // the person looks at the result now (docs/infra/barra-d1.md)
  const { error: profileError } = await admin.from("profiles").update({
    client_identity_status: target, client_identity_verified_at: verified ? now : null, client_identity_provider: provider,
  }).eq("id", pro.profile_id).eq("cedula", cedula);
  await refreshAreas("propia");
  if (profileError) return "skipped";
  await admin.from("projects").update({ client_identity_status: target }).eq("client_id", pro.profile_id).eq("status", "open");
  await admin.from("provider_verification_log").insert({
    professional_id: pro.id, admin_id: null, admin_name: "Verificación automática",
    action: verified ? "auto_verified" : "auto_pending", from_status: pro.verification_status, to_status: target,
    reason: verified ? "Número, tipo y nombre cotejados con Hacienda. No es una validación biométrica." : reason,
  });
  if (verified) await saveInteraction(admin, {
    event_type: "identity_verified", professional_id: pro.id, viewer_user_id: pro.profile_id, visitor_hash: pro.id,
    source: "api", locale: "es", metadata: { metodo: "automatico", proveedor: provider },
  });
  try { await invalidateProfessionalCache(); } catch { /* Verification persists; public caches expire normally if invalidation fails. */ }
  if (pro.verification_status !== target || opts.isInitial) {
    // "in_app" = la persona está en la pantalla viendo el resultado (registro o
    // el botón del panel). Si quedó verificada ya lo vio ahí: el aviso en la
    // campanita repetía lo mismo al estrenar la cuenta (18-nov-2026). El de
    // "en revisión" sí se manda, porque dice qué hacer después.
    if (!(verified && channel === "in_app")) {
      await notifyVerificationDecision({ professionalId: pro.id, kind: verified ? "verified" : "pending", channel });
    }
    if (!verified && channel === "both") await notifyVerificationOutreach(pro.id);
  }
  return target;
}
