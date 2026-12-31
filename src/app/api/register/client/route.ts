import { refreshAreas } from "@/lib/data-d1";
import { requestStatisticsAllowed } from "@/lib/privacy/measurement-request";
import { recordRegistrationPlatform } from "@/lib/analytics/registration-platform";
import { NextResponse } from "next/server";
import { mensajeDeError } from "@/lib/api-errors";
import { enforceRateLimit } from "@/lib/rate-limit";
import { createAdminClient } from "@/lib/supabase/admin";
import { createClient as createServerClient } from "@/lib/supabase/server";
import { safeGetUser } from "@/lib/supabase/get-user";
import { reconcileProfileEmail } from "@/lib/auth/reconcile-profile-email";
import { antesDeBorrarPerfil } from "@/lib/account-deletion/baja-de-perfil";
import { NAME_MAX_LENGTH, limitTrimmedText } from "@/lib/text-limits";
import { auditUserAction } from "@/lib/audit/user-action";
import { writeSourceColumns } from "@/lib/security/write-guard";
import { attributionColumnsFromBody, withoutAttributionColumns } from "@/lib/analytics/attribution-server";
import { invitarAPublicarProyecto } from "@/lib/notifications/invitacion-a-publicar";

export async function POST(req: Request) {
  // Public endpoint: bound abuse and enumeration per client IP.
  const limited = await enforceRateLimit(req, "register", 10, 600000);
  if (limited) return limited;
  try {
    const body = await req.json();
    // NOTE: clients do NOT send provincia/cantón (location is gathered at search /
    // service-request, not signup), and `profiles` has no provincia_id/canton_id
    // columns anyway — never write them here.
    const { fullName, phone, cedula, userId: bodyUserId } = body;
    const attribution = requestStatisticsAllowed(req) ? attributionColumnsFromBody(body.attribution) : null;
    if (typeof fullName !== "string" || !fullName.trim() || typeof phone !== "string" || !/^\d{8,15}$/.test(phone.replace(/\D/g, ""))) {
      return NextResponse.json({ error: mensajeDeError(req, { es: "Complete su nombre y WhatsApp para continuar.", en: "Enter your name and WhatsApp number to continue." }) }, { status: 400 });
    }

    const sessionClient = await createServerClient();
    const sessionUser = await safeGetUser(sessionClient);
    const supabase = createAdminClient();

    let userId: string;
    let email: string;
    let name: string;

    if (sessionUser) {
      userId = sessionUser.id;
      email = sessionUser.email ?? "";
      name = limitTrimmedText(fullName ?? (sessionUser.user_metadata?.full_name as string) ?? "", NAME_MAX_LENGTH);
    } else {
      if (!bodyUserId) {
        return NextResponse.json({ error: mensajeDeError(req, { es: "Usuario inválido.", en: "Invalid user." }) }, { status: 401 });
      }
      const { data: adminLookup, error: adminError } = await supabase.auth.admin.getUserById(bodyUserId);
      // The e-mail already had a signup of another browser: the accounts answered with a number that is nobody's. Nothing is written, and the page goes on to the code.
      if (process.env.ACCOUNTS_D1 === "1" && adminError?.status === 404) return NextResponse.json({ ok: true });
      if (adminError || !adminLookup.user || adminLookup.user.email_confirmed_at) {
        return NextResponse.json({ error: mensajeDeError(req, { es: "No se encontró el usuario.", en: "User not found." }) }, { status: 401 });
      }
      userId = adminLookup.user.id;
      email = adminLookup.user.email ?? "";
      name = limitTrimmedText(fullName ?? (adminLookup.user.user_metadata?.full_name as string) ?? "", NAME_MAX_LENGTH);
    }

    const profileRow = {
      id: userId,
      email,
      full_name: name,
      role: "client",
      onboarding_completed: true,
      ...(cedula ? { cedula: String(cedula).replace(/\D/g, "") } : {}),
      ...(phone ? { phone } : {}),
      ...writeSourceColumns(req),
      ...(attribution ?? {}),
    };

    let { error: profileError } = await supabase.from("profiles").upsert(profileRow, { onConflict: "id" });
    if (profileError && /created_source|created_app|created_supabase|acquisition_|column|schema cache|PGRST204|could not find/i.test(profileError.message)) {
      const { created_source_host: _host, created_app_environment: _env, created_supabase_project_ref: _ref, ...legacyProfileRow } = withoutAttributionColumns(profileRow);
      void _host; void _env; void _ref;
      ({ error: profileError } = await supabase.from("profiles").upsert(legacyProfileRow, { onConflict: "id" }));
    }

    // Detect a genuine DUPLICATE by the UNIQUE constraint/index NAME only — never by the
    // bare word "cedula"/"email" (a NOT-NULL or other error mentioning the column would
    // otherwise be mislabeled as "ya está registrada").
    const isDupCedula = (m?: string) => !!m && /profiles_cedula_key|idx_profiles_cedula_unique/i.test(m);
    const isDupEmail = (m?: string) => !!m && /profiles_email_key|idx_profiles_email_unique/i.test(m);

    // SELF-HEAL a STALE email collision: the email is free in Auth (we just created/own this
    // auth user) but a leftover profiles row still holds it from a past email change. Reconcile
    // that row against Auth (re-sync or delete the orphan) and RETRY — so a freed email is
    // reusable even if the sync trigger/mirror never ran. (Fixes the "old email still blocked
    // after an email change" bug at the source, not just for new changes.)
    if (profileError && isDupEmail(profileError.message)) {
      const freed = await reconcileProfileEmail(supabase, email);
      if (freed) {
        ({ error: profileError } = await supabase.from("profiles").upsert(profileRow, { onConflict: "id" }));
      }
    }

    if (profileError) {
      // Log the REAL DB error (the friendly message below never leaks it) so a
      // recurring constraint is diagnosable from the server logs.
      console.error("[POST /api/register/client] profile upsert failed:", profileError);

      // A FRESH email/password signup that fails here would otherwise leave an
      // ORPHANED auth user (auth row created by signUp, no usable profile). Roll it
      // back so the user can retry cleanly — `profiles.id` cascades on delete, so
      // this also clears any partial profile. NEVER delete a logged-in user (the
      // session/OAuth path is a conversion, not a fresh signup).
      if (!sessionUser) {
        await antesDeBorrarPerfil(userId);
        try { await supabase.auth.admin.deleteUser(userId); } catch { /* best-effort */ }
      }

      if (isDupEmail(profileError.message)) {
        return NextResponse.json({ error: mensajeDeError(req, { es: "Este correo ya está registrado. Inicie sesión.", en: "That email is already registered. Sign in." }), code: "email_taken" }, { status: 409 });
      }
      if (isDupCedula(profileError.message)) {
        return NextResponse.json({ error: mensajeDeError(req, { es: "Esta cédula ya está registrada.", en: "That ID is already registered." }), code: "cedula_taken" }, { status: 409 });
      }
      return NextResponse.json({ error: mensajeDeError(req, { es: "No pudimos crear su cuenta. Intente de nuevo en unos minutos.", en: "We could not create your account. Try again in a few minutes." }) }, { status: 500 });
    }

    const { error: completionError } = await supabase.auth.admin.updateUserById(userId, {
      user_metadata: { ...(sessionUser?.user_metadata ?? {}), role: "client", onboarding_completed: true, intended_role: null },
    });
    if (completionError) return NextResponse.json({ error: mensajeDeError(req, { es: "No pudimos completar su cuenta. Intente de nuevo.", en: "We could not finish setting up your account. Try again." }) }, { status: 500 });

    await auditUserAction(supabase, req, {
      actorUserId: userId,
      actorRole: "client",
      action: "account.register_client",
      entityTable: "profiles",
      entityId: userId,
      entityOwnerUserId: userId,
      afterData: {
        email,
        full_name: name,
        role: "client",
        onboarding_completed: true,
        has_phone: !!phone,
        has_cedula: !!cedula,
        acquisition_source: attribution?.acquisition_source ?? null,
        acquisition_campaign: attribution?.acquisition_campaign ?? null,
      },
    });

    // La invitación a reseñar en Google ya NO sale al registrarse: se pide tras
    // la primera experiencia real (ver invitar-tras-experiencia.ts).
    // Lo que sí sale al crear la cuenta: «¿Necesitas a alguien?» (publicar un proyecto).
    await refreshAreas("propia");
    await invitarAPublicarProyecto(supabase, [userId]);
    await recordRegistrationPlatform(req, userId);
    return NextResponse.json({ ok: true });
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : "Error interno del servidor";
    const friendly = /profiles_cedula_key|duplicate key/i.test(message)
      ? mensajeDeError(req, { es: "Esta cédula ya está registrada.", en: "That ID is already registered." })
      : mensajeDeError(req, { es: "Ocurrió un error. Intente de nuevo.", en: "Something went wrong. Try again." });
    return NextResponse.json({ error: friendly }, { status: 500 });
  }
}
