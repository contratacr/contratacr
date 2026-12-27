import { NextRequest, NextResponse } from "next/server";
import { enforceRateLimit } from "@/lib/rate-limit";
import { mensajeDeError } from "@/lib/api-errors";
import { createClient } from "@/lib/supabase/server";
import { personAtDoor } from "@/lib/supabase/get-user";
import { createAdminClient } from "@/lib/supabase/admin";
import { refreshAreas } from "@/lib/data-d1";
import { slugifyCategory } from "@/lib/data/categories";
import {
  normalizeServiceDisplayName,
  suggestEnglishServiceLabel,
  suggestSpanishServiceLabel,
} from "@/lib/translation/service-labels";
import { auditUserAction } from "@/lib/audit/user-action";

// A user suggests a category that isn't in the official list. Creates a tracked,
// pending row in `category_suggestions` (an admin moderation ticket) — NOT usable
// or filterable until an admin approves it. The row id (reused as the real category
// id on approval) is the CLEAN slug of the canonical Spanish name — e.g. "Amor"
// "Amor bueno" —> "amor_bueno" — with NO prefix (the old `sg_` suggestion tag is gone).
export async function POST(req: NextRequest) {
  // Public endpoint: bound abuse and enumeration per client IP.
  const limited = await enforceRateLimit(req, "categories-suggest", 10, 600000);
  if (limited) return limited;
  try {
    const body = await req.json();
    const { name, locale } = body as {
      name?: unknown;
      locale?: unknown;
    };

    const clean = normalizeServiceDisplayName(typeof name === "string" ? name : "");
    if (!clean) return NextResponse.json({ error: mensajeDeError(req, { es: "Escriba el nombre del servicio.", en: "Enter the service name." }, typeof locale === "string" ? locale : null) }, { status: 400 });

    const submittedFromEnglish = locale === "en";
    const labelEs = submittedFromEnglish ? await suggestSpanishServiceLabel(clean) : clean;
    const labelEn = submittedFromEnglish ? clean : await suggestEnglishServiceLabel(clean);

    // Suggestions are allowed even pre-account (category selection happens during
    // registration before the session exists). Attach the user id when present.
    const supabase = await createClient();
    const admin = createAdminClient();
    const { person: user, error: userError } = await personAtDoor(supabase);

    const resolvedUserId = !userError ? user?.id ?? null : null;

    const id = slugifyCategory(labelEs || clean);
    const authenticatedUserId = resolvedUserId ?? null;
    const suggestionPayload = { id, label: labelEs, suggested_name: labelEs, approved: false, status: "pending" };
    let auditAction = "category_suggestion.resubmit";

    let existingSuggestion: Record<string, unknown> | null = null;
    let existingError: { message?: string } | null = null;
    {
      const { data, error } = await admin
        .from("category_suggestions")
        .select("id, suggested_by, status, review_reason, label, suggested_name, resolved_category_id")
        .eq("id", id)
        .maybeSingle();
      existingSuggestion = data as Record<string, unknown> | null;
      existingError = error;
    }

    if (!existingSuggestion && isMissingColumnError(existingError, "status")) {
      const fallback = await admin
        .from("category_suggestions")
        .select("id, suggested_by, approved")
        .eq("id", id)
        .maybeSingle();
      existingSuggestion = (fallback.data as Record<string, unknown> | null) ?? null;
      existingError = fallback.error as { message?: string } | null;
    }

    if (existingError) {
      console.error("[categories/suggest] failed to check existing suggestion", existingError);
    }

    if (!existingSuggestion) {
      auditAction = "category_suggestion.create";
      // New suggestion: create it immediately.
      const { error } = await upsertSuggestion(admin, {
        ...suggestionPayload,
        suggested_by: authenticatedUserId,
      });
      if (error) {
        console.error("[categories/suggest] create failed", error);
        return NextResponse.json({ error: mensajeDeError(req, { es: "No se pudo enviar la sugerencia. Intente de nuevo.", en: "The suggestion could not be sent. Try again." }, typeof locale === "string" ? locale : null) }, { status: 500 });
      }
    } else {
      const wasPending = isPendingSuggestion(existingSuggestion);
      const wasRejected = isRejectedSuggestion(existingSuggestion);
      const wasApproved = isApprovedSuggestion(existingSuggestion);
      if (authenticatedUserId) {
        const { error: requestError } = await admin.from("service_suggestion_requests").upsert(
          { suggestion_id: id, profile_id: authenticatedUserId }, { onConflict: "suggestion_id,profile_id", ignoreDuplicates: true });
        if (requestError) throw requestError;
      }
      if (wasApproved || existingSuggestion.resolved_category_id) {
        await refreshAreas("catalogo");
        return NextResponse.json({ ok: true, suggestionId: id, alreadyApproved: true, categoryId: existingSuggestion.resolved_category_id || id });
      }
      if (wasPending) {
        // Re-suggested row: keep it pending and refresh its public labels. If the
        // first suggestion was anonymous, attach the user only when we have one.
        const pendingUpdate: Record<string, unknown> = {
          status: "pending",
          approved: false,
          label: labelEs,
          suggested_name: labelEs,
          created_at: new Date().toISOString(),
        };
        if (authenticatedUserId && !existingSuggestion.suggested_by) {
          pendingUpdate.suggested_by = authenticatedUserId;
          auditAction = "category_suggestion.bind_user";
        }
        const { error: updateError } = await admin
          .from("category_suggestions")
          .update(pendingUpdate)
          .eq("id", id);
        if (updateError) {
          console.error("[categories/suggest] couldn't refresh pending suggestion", updateError);
          return NextResponse.json({ error: mensajeDeError(req, { es: "No se pudo enviar la sugerencia. Intente de nuevo.", en: "The suggestion could not be sent. Try again." }, typeof locale === "string" ? locale : null) }, { status: 500 });
        }
      } else if (wasRejected) {
        auditAction = "category_suggestion.reopen";
        const reopenReviewReason = (existingSuggestion?.review_reason && String(existingSuggestion.review_reason).trim())
          ? String(existingSuggestion.review_reason)
          : null;
        // If it was rejected before, reopen it so a new review request is created.
        const reopenUpdate: Record<string, unknown> = {
          status: "pending",
          approved: false,
          label: labelEs,
          suggested_name: labelEs,
          review_reason: reopenReviewReason,
          reviewed_at: null,
          created_at: new Date().toISOString(),
        };
        if (authenticatedUserId) reopenUpdate.suggested_by = authenticatedUserId;
        const { error: reopenError } = await admin
          .from("category_suggestions")
          .update(reopenUpdate)
          .eq("id", id);
        if (reopenError) {
          console.error("[categories/suggest] couldn't reopen rejected suggestion", reopenError);
          return NextResponse.json({ error: mensajeDeError(req, { es: "No se pudo enviar la sugerencia. Intente de nuevo.", en: "The suggestion could not be sent. Try again." }, typeof locale === "string" ? locale : null) }, { status: 500 });
        }
      }
    }

    if (authenticatedUserId) {
      const { error: requestError } = await admin.from("service_suggestion_requests").upsert(
        { suggestion_id: id, profile_id: authenticatedUserId }, { onConflict: "suggestion_id,profile_id", ignoreDuplicates: true });
      if (requestError) throw requestError;
    }

    const existingCategory = await admin.from("categories").select("id, is_hidden").eq("id", id).maybeSingle();
    if (!existingCategory.data) {
      await admin.from("categories").upsert(
        { id, name: labelEs, name_en: labelEn, is_hidden: true },
        { onConflict: "id", ignoreDuplicates: true }
      );
    } else if (existingCategory.data.is_hidden) {
      await admin.from("categories").update({ name: labelEs, name_en: labelEn }).eq("id", id);
    }

    await auditUserAction(admin, req, {
      actorUserId: authenticatedUserId,
      actorRole: authenticatedUserId ? "user" : "guest",
      action: auditAction,
      entityTable: "category_suggestions",
      entityId: id,
      entityOwnerUserId: authenticatedUserId,
      afterData: { id, label: labelEs, label_en: labelEn, status: "pending" },
      metadata: { submitted_locale: locale ?? null },
    });
    await refreshAreas("catalogo");

    return NextResponse.json({ ok: true, suggestionId: id });
  } catch (err) {
    console.error("[categories/suggest] unexpected:", err);
    return NextResponse.json({ error: mensajeDeError(req, { es: "No se pudo enviar la sugerencia. Intente de nuevo.", en: "The suggestion could not be sent. Try again." }) }, { status: 500 });
  }
}

type SuggestionError = { message?: string } | null;

async function upsertSuggestion(
  admin: ReturnType<typeof createAdminClient>,
  row: Record<string, unknown>
) {
  const current = { ...row };
  const { error } = await admin.from("category_suggestions").upsert(
    current,
    { onConflict: "id", ignoreDuplicates: true }
  );
  if (!error || !isMissingColumnError(error, "status")) return { error };

  const fallback = { ...current };
  delete (fallback as { status?: string }).status;
  return admin.from("category_suggestions").upsert(
    fallback,
    { onConflict: "id", ignoreDuplicates: true }
  );
}

function isMissingColumnError(error: SuggestionError, column: string): boolean {
  if (!error?.message) return false;
  return new RegExp(`Could not find the '${column}' column|column \\\"${column}\\\" does not exist|column .*${column}`, "i").test(
    error.message
  );
}

function isPendingSuggestion(suggestion: Record<string, unknown> | null | undefined): boolean {
  if (!suggestion) return false;
  const status = typeof suggestion.status === "string" ? suggestion.status : null;
  if (status) return status === "pending";
  if (typeof suggestion.approved === "boolean") return !suggestion.approved;
  return true;
}

function isRejectedSuggestion(suggestion: Record<string, unknown> | null | undefined): boolean {
  if (!suggestion) return false;
  const status = typeof suggestion.status === "string" ? suggestion.status : null;
  if (status) return status === "rejected";
  return false;
}

function isApprovedSuggestion(suggestion: Record<string, unknown> | null | undefined): boolean {
  if (!suggestion) return false;
  const status = typeof suggestion.status === "string" ? suggestion.status : null;
  if (status) return status === "approved";
  return suggestion.approved === true;
}
