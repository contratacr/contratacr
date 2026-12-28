import { refreshAreas } from "@/lib/data-d1";
import { fileBucket } from "@/lib/files";
import { identityReviewBoundary } from "@/lib/verification/review-scope";
import { canRequestIdentityReview } from "@/lib/verification/review-eligibility";
import { createHash } from "node:crypto";
import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { safeGetUser } from "@/lib/supabase/get-user";
import { createAdminClient } from "@/lib/supabase/admin";
import { enforceRateLimit } from "@/lib/rate-limit";
import { cleanId, detectIdType, isValidId } from "@/lib/cedula";
import { DOC_KINDS, IMAGE_KINDS, MIME_FOR, validateUpload } from "@/lib/upload-validation";
import { BUCKET_SOPORTE, type AdjuntoDeSoporte } from "@/lib/support/adjuntos";
import { documentCaseId } from "@/lib/verification/documents";
import { scanUpload } from "@/lib/moderation/files";
import { cleanImageUpload } from "@/lib/media/clean-image-upload";
import { mensajeDeError } from "@/lib/api-errors";

export const runtime = "nodejs";

async function context() {
  const session = await createClient();
  const user = await safeGetUser(session);
  if (!user) return null;
  const db = createAdminClient();
  const { data: pro, error } = await db.from("professionals")
    .select("id, verification_status, is_verified, verification_updated_at, verification_provider, verification_reason, profiles(cedula, full_name, email, is_disabled)")
    .eq("profile_id", user.id).maybeSingle();
  if (error) throw error;
  if (!pro) return null;
  const profile = pro.profiles as unknown as { cedula: string | null; full_name: string | null; email: string | null; is_disabled?: boolean | null };
  if (profile?.is_disabled) return null;
  const cedula = cleanId(profile?.cedula ?? "");
  const changedAt = await identityReviewBoundary(db, pro.id, user.id, cedula);
  let decisionQuery = db.from("provider_verification_log").select("id")
    .eq("professional_id", pro.id).in("action", ["verified", "rejected", "reverted_pending"])
    .order("created_at", { ascending: false }).limit(1);
  if (changedAt) decisionQuery = decisionQuery.gte("created_at", changedAt);
  const { data: decision, error: decisionError } = await decisionQuery.maybeSingle();
  if (decisionError) throw decisionError;
  return { db, user, pro, profile, cedula, hasAdminDecision: !!decision, legal: pro.verification_provider === "hacienda_api_juridica" || detectIdType(cedula) === "juridica", ticketId: documentCaseId(user.id, cedula, decision?.id ?? null) };
}
const unavailable = (req: Request) => NextResponse.json({ error: mensajeDeError(req, { es: "No se pudo guardar. Intente nuevamente.", en: "It could not be saved. Try again." }) }, { status: 503 });

export async function GET(req: Request) {
  try {
    const ctx = await context();
    if (!ctx) return NextResponse.json({ error: mensajeDeError(req, { es: "No autorizado", en: "Log in to continue." }) }, { status: 401 });
    const { data, error } = await ctx.db.from("support_ticket_messages").select("id").eq("id", ctx.ticketId).maybeSingle();
    if (error) return unavailable(req);
    const { data: ticket, error: ticketError } = await ctx.db.from("support_tickets").select("id, topic, status").eq("id", ctx.ticketId).maybeSingle();
    if (ticketError) return unavailable(req);
    const verified = ctx.pro.is_verified || ctx.pro.verification_status === "verified";
    const canReview = canRequestIdentityReview(ctx.pro, ctx.cedula);
    const requiresSupport = ctx.hasAdminDecision && ctx.pro.verification_status === "pending" && !verified && !canReview;
    return NextResponse.json({
      verified, canReview, requiresSupport,
      canVerify: isValidId(ctx.cedula) && ctx.pro.verification_status === "pending" && !verified && !ctx.hasAdminDecision,
      submitted: !!data, ticketId: ticket ? ctx.ticketId : null, legal: ctx.legal,
      reviewRequested: ticket?.topic === "verification_appeal" && ticket.status !== "resolved",
    }, { headers: { "Cache-Control": "no-store" } });
  } catch { return unavailable(req); }
}

// Files remain in the existing private support bucket. No email or push is sent.
export async function POST(req: Request) {
  const limit = await enforceRateLimit(req, "verification-documents", 6, 60_000);
  if (limit) return limit;
  try {
    const ctx = await context();
    if (!ctx) return NextResponse.json({ error: mensajeDeError(req, { es: "No autorizado", en: "Log in to continue." }) }, { status: 401 });
    const { db, user, pro, profile, ticketId } = ctx;
    if (pro.is_verified || pro.verification_status === "verified") return NextResponse.json({ error: mensajeDeError(req, { es: "Su identidad ya está verificada.", en: "Your identity is already verified." }) }, { status: 409 });
    if (!canRequestIdentityReview(pro, ctx.cedula)) return NextResponse.json({ error: mensajeDeError(req, { es: "La revisión manual está disponible para identificaciones no encontradas.", en: "Manual review is available for IDs that were not found." }) }, { status: 409 });
    const { data: saved, error: readError } = await db.from("support_ticket_messages").select("id").eq("id", ticketId).maybeSingle();
    if (readError) return unavailable(req);
    async function enterReview() {
      const { error } = await db.from("professionals").update({ verification_status: "under_appeal", verification_updated_at: new Date().toISOString() })
        .eq("id", pro.id).neq("verification_status", "verified");
      if (error) throw error;
      await refreshAreas("propia");
    }
    if (saved) { await enterReview(); return NextResponse.json({ ok: true, ticketId }); }
    const form = await req.formData();
    const message = String(form.get("message") ?? "").trim();
    if (message.length > 2000) return NextResponse.json({ error: mensajeDeError(req, { es: "El motivo debe tener 2000 caracteres o menos.", en: "The reason must be 2000 characters or fewer." }) }, { status: 400 });
    const required = ctx.legal ? ["identity", "company"] : ["identity"];
    const checked: { key: string; file: File; bytes: Buffer; mime: string }[] = [];
    for (const key of required) {
      const file = form.get(key);
      if (!(file instanceof File) || !file.size || file.size > 4 * 1024 * 1024)
        return NextResponse.json({ error: mensajeDeError(req, { es: "Adjunte los documentos requeridos, de hasta 4 MB cada uno.", en: "Attach the required documents, up to 4 MB each." }) }, { status: 400 });
      const bytes = Buffer.from(await file.arrayBuffer());
      const validation = validateUpload(bytes, { allow: [...IMAGE_KINDS, ...DOC_KINDS], maxBytes: 4 * 1024 * 1024, allowLabel: "Foto o PDF" });
      if (!validation.ok) return NextResponse.json({ error: validation.error }, { status: 400 });
      await scanUpload(bytes);
      // Privacy: strip EXIF/GPS/XMP from image documents (fail closed). PDFs untouched. The hash/path below
      // is computed on the cleaned bytes (still deterministic per file, so retries stay idempotent).
      const cleaned = cleanImageUpload(validation.kind, bytes);
      if (!cleaned.ok) return NextResponse.json({ error: mensajeDeError(req, cleaned.text), code: cleaned.code }, { status: 400 });
      checked.push({ key, file, bytes: cleaned.bytes, mime: MIME_FOR[validation.kind] });
    }
    // Reserve once without overwriting an administrator's handling on a retry.
    const { error: ticketError } = await db.from("support_tickets").upsert({
      id: ticketId, user_id: user.id, professional_id: pro.id, topic: "verification_documents",
      name: profile.full_name, email: profile.email ?? user.email, subject: "Documentos de verificación",
      message: message || "Revisión de identidad solicitada desde el panel.", status: "open", last_reply_role: "user", last_reply_at: new Date().toISOString(),
    }, { onConflict: "id", ignoreDuplicates: true });
    if (ticketError) return unavailable(req);
    const attachments: AdjuntoDeSoporte[] = [];
    for (const item of checked) {
      const hash = createHash("sha256").update(item.bytes).digest("hex");
      const path = `${ticketId}/${user.id}/${item.key}-${hash}`;
      const { error } = await fileBucket(db, BUCKET_SOPORTE).upload(path, item.bytes, { contentType: item.mime, upsert: false });
      if (error && String((error as { statusCode?: string }).statusCode) !== "409") return unavailable(req);
      attachments.push({ path, name: `${item.key === "identity" ? "Identificación" : "Personería o autorización"} · ${item.file.name.replace(/[^\p{L}\p{N}_. -]/gu, "").slice(0, 100) || "documento"}`, type: item.mime, size: item.file.size });
    }
    const { error: messageError } = await db.from("support_ticket_messages").upsert({
      id: ticketId, ticket_id: ticketId, sender_id: user.id, sender_role: "user", sender_name: profile.full_name,
      body: message || "Documentos para revisión de identidad.", attachments,
    }, { onConflict: "id", ignoreDuplicates: true });
    if (messageError) return unavailable(req);
    await enterReview();
    return NextResponse.json({ ok: true, ticketId });
  } catch { return unavailable(req); }
}
