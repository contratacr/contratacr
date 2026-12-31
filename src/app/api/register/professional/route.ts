import { refreshAreas } from "@/lib/data-d1";
import { requestStatisticsAllowed } from "@/lib/privacy/measurement-request";
import { hasBaseCanton } from "@/lib/location";
import { recordRegistrationPlatform } from "@/lib/analytics/registration-platform";
import { recordProfessionalReady } from "@/lib/analytics/professional-growth";
import { NextResponse } from "next/server";
import { notifyVerificationOutreach } from "@/lib/verification-notify";
import { enforceRateLimit } from "@/lib/rate-limit";
import { mensajeDeError } from "@/lib/api-errors";
import { createAdminClient } from "@/lib/supabase/admin";
import { createClient as createServerClient } from "@/lib/supabase/server";
import { safeGetUser } from "@/lib/supabase/get-user";
import { runIdentityVerification } from "@/lib/verification/run-verification";
import { reconcileProfileEmail } from "@/lib/auth/reconcile-profile-email";
import { antesDeBorrarPerfil } from "@/lib/account-deletion/baja-de-perfil";
import { parseMoneyAmount } from "@/lib/money-limits";
import { formatServicePrice, type PricingType } from "@/lib/pricing";
import { LONG_TEXT_MAX_LENGTH, NAME_MAX_LENGTH, PROFILE_BIO_MAX_LENGTH, limitTrimmedText } from "@/lib/text-limits";
import { anyVideoConsultCategory, getCategoryLabel } from "@/lib/data/categories";
import { auditUserAction } from "@/lib/audit/user-action";
import { writeSourceColumns } from "@/lib/security/write-guard";
import { attributionColumnsFromBody, withoutAttributionColumns } from "@/lib/analytics/attribution-server";
import { avisarCompletarPerfil } from "@/lib/notifications/invitacion-a-publicar";
import { CATEGORY_LIMIT_MESSAGE, categoriesChangeAllowed } from "@/lib/profile-categories-limit";


type SeedService = {
  id: string;
  name: string;
  category: string;
  active: boolean;
  priceType: PricingType;
  price: string;
  priceAmount?: number;
};

function uniqueServices(category: string, professions: unknown): string[] {
  const selected = Array.isArray(professions) && professions.length > 0 ? [category, ...professions] : [category];
  return [...new Set(selected.filter((item): item is string => typeof item === "string" && item.trim().length > 0))];
}

function isCountryCoverageArea(area: unknown): boolean {
  if (!area || typeof area !== "object") return false;
  const item = area as { level?: string; cantonId?: string };
  return (item.level ?? (item.cantonId ? "canton" : "provincia")) === "country";
}

// La tarifa del registro va en el servicio PRINCIPAL, con su unidad (por hora,
// por proyecto…), igual que si se pusiera en el editor de servicios. Antes solo
// existía "por hora" y quedaba fuera del servicio: el editor decía "Consultar
// precio" mientras la tarjeta mostraba la tarifa (15-nov-2026).
function seedServicesFromProfessions(professions: string[], tarifa?: { category: string; amount: number; type: PricingType } | null): SeedService[] {
  return professions.map((categoryId, index) => {
    const base = { id: `svc_${Date.now()}_${index}_${crypto.randomUUID().slice(0, 8)}`, name: getCategoryLabel(categoryId), category: categoryId, active: true };
    if (tarifa && categoryId === tarifa.category) return { ...base, priceType: tarifa.type, priceAmount: tarifa.amount, price: formatServicePrice(tarifa.amount, tarifa.type) ?? "Consultar precio" };
    return { ...base, priceType: "a_convenir" as const, price: "Consultar precio" };
  });
}
const UNIDADES_DE_TARIFA: PricingType[] = ["por_hora", "por_consulta", "por_proyecto", "por_dia", "paquete"];

function hasStoredServices(services: unknown): boolean {
  return Array.isArray(services) && services.length > 0;
}


// La marca de «profesional» en la sesión (is_provider) la ponía SOLO el
// navegador, después de esta ruta y «best-effort». Si ese paso fallaba —señal
// cortada, app cerrada— la persona quedaba con ficha pero el app la trataba
// como cliente: el «+» no le ofrecía promoción, empleo ni caso de éxito. El
// 6-oct-2026 había 7 cuentas así. Ahora se pone aquí, junto con la ficha, y se
// conserva el resto de los datos de la cuenta.
async function marcarComoProfesional(supabase: ReturnType<typeof createAdminClient>, userId: string) {
  try {
    const { data } = await supabase.auth.admin.getUserById(userId);
    const actual = (data?.user?.user_metadata ?? {}) as Record<string, unknown>;
    if (actual.is_provider === true && actual.role === "professional") return;
    await supabase.auth.admin.updateUserById(userId, {
      user_metadata: { ...actual, role: "professional", is_provider: true, intended_role: null, professional_signup_started: false, onboarding_completed: true },
    });
  } catch (e) {
    console.error("[register/professional] marcar como profesional:", e);
  }
}

async function rollbackFreshSignup(supabase: ReturnType<typeof createAdminClient>, userId: string, freshSignup: boolean) {
  if (!freshSignup) return;
  await antesDeBorrarPerfil(userId);
  try {
    await supabase.auth.admin.deleteUser(userId);
  } catch {
    // Best effort: the user can still be recovered by signing in and completing the flow.
  }
}

// UNA CUENTA NUEVA NO ESTRENA CON DIEZ AVISOS. Al registrarse se le sembraban
// hasta 10 proyectos abiertos de sus categorias, con su push cada uno: era del
// tiempo en que los proyectos vivian en «Oportunidades», una bandeja propia del
// profesional que habia que ir a vaciar. Hoy los proyectos son un tablero
// publico —como empleos y promociones—, y a un tablero se entra a mirar. Lo que
// se publique DESPUES si le llega, por el aviso de siempre.


export async function POST(req: Request) {
  // Public endpoint: bound abuse and enumeration per client IP.
  const limited = await enforceRateLimit(req, "register", 10, 600000);
  if (limited) return limited;
  try {
    const body = await req.json();
    const attribution = requestStatisticsAllowed(req) ? attributionColumnsFromBody(body.attribution) : null;
    const {
      category,
      professions: bodyProfessions,
      serviceType,
      province,
      canton,
      address,
      whatsapp,
      allowPhoneCall,
      bio,
      yearsExperience,
      hourlyRate,
      rateUnit,
      lat,
      lng,
      // fullName/cedula/photoUrl come from the body; who it is and their e-mail, only from the account
      fullName: bodyFullName,
      cedula: bodyCedula,
      photoUrl,
      businessName: bodyBusinessName,
      publicBusinessNameOnly: bodyPublicBusinessNameOnly,
      workplaces: bodyWorkplaces,
      coverageAreas: bodyCoverage,
      searchProvincias: bodySearchProv,
      searchCantones: bodySearchCant,
      coverageProvincias: bodyCoverageProv,
      coverageCountry: bodyCoverageCountry,
      videoconsulta: bodyVideoconsulta,
      noCrId: bodyNoCrId,
      idDocNote: bodyIdDocNote,
    } = body;

    // Bio is optional. A province and base canton are required below.
    if (!category || !whatsapp) {
      return NextResponse.json({ error: mensajeDeError(req, { es: "Faltan campos requeridos", en: "Required fields are missing." }) }, { status: 400 });
    }
    const safeBio = limitTrimmedText(bio, PROFILE_BIO_MAX_LENGTH);
    const businessName = limitTrimmedText(bodyBusinessName, NAME_MAX_LENGTH) || null;
    const publicBusinessNameOnly = !!businessName && bodyPublicBusinessNameOnly === true;
    // Workplaces: [{ id, name, address, lat, lng, provinciaId, cantonId, distrito }]
    // — fixed-location pins (single source of truth). Coverage = travel areas.
    const workplaces = Array.isArray(bodyWorkplaces) ? bodyWorkplaces : [];
    if (!hasBaseCanton(workplaces)) {
      return NextResponse.json({ error: mensajeDeError(req, { es: "Elija una provincia y un cantón de base.", en: "Choose a base province and canton." }), code: "base_canton_required" }, { status: 400 });
    }
    const rawCoverageAreas = Array.isArray(bodyCoverage) ? bodyCoverage : [];
    const searchProvincias = Array.isArray(bodySearchProv) ? bodySearchProv : [];
    const searchCantones = Array.isArray(bodySearchCant) ? bodySearchCant : [];
    const coverageProvincias = Array.isArray(bodyCoverageProv) ? bodyCoverageProv : [];
    const noCrId = !!bodyNoCrId;
    const idDocNote = limitTrimmedText(bodyIdDocNote, LONG_TEXT_MAX_LENGTH) || null;
    const professions = uniqueServices(category, bodyProfessions);
    // The form sends a fresh list, so the limit is measured against an empty one (profile-categories-limit.ts).
    if (!categoriesChangeAllowed([], professions)) {
      return NextResponse.json({ error: mensajeDeError(req, CATEGORY_LIMIT_MESSAGE), code: "category_limit" }, { status: 400 });
    }
    // «Trabajo a domicilio en todo el país» vale para CUALQUIER oficio: antes
    // solo se aceptaba en los que admiten videoconsulta, así que un electricista
    // que lo marcaba lo perdía en silencio. Las videoconsultas sí siguen
    // limitadas a los servicios que se pueden dar a distancia.
    const coverageCountry = !!bodyCoverageCountry;
    const videoconsulta = anyVideoConsultCategory(professions) && !!bodyVideoconsulta;
    const coverageAreas = rawCoverageAreas.filter((area) => !isCountryCoverageArea(area) || coverageCountry);
    const montoTarifa = parseMoneyAmount(hourlyRate);
    const unidadTarifa: PricingType = UNIDADES_DE_TARIFA.includes(rateUnit) ? rateUnit : "por_hora";
    const seededServices = seedServicesFromProfessions(professions, montoTarifa ? { category, amount: montoTarifa, type: unidadTarifa } : null);
    // hourly_rate solo significa "por hora": con otra unidad el precio vive en el servicio.
    const tarifaPorHora = unidadTarifa === "por_hora" ? montoTarifa : null;

    // Optional columns (migrations 019/021/022/030) — if the DB hasn't been
    // migrated yet, retry the write without them instead of failing registration.
    const optionalProFields: Record<string, unknown> = {
      business_name: businessName,
      public_business_name_only: publicBusinessNameOnly,
      workplaces,
      coverage_areas: coverageAreas,
      search_provincias: searchProvincias,
      search_cantones: searchCantones,
      coverage_provincias: coverageProvincias,
      coverage_country: coverageCountry,
      videoconsulta,
      no_cr_id: noCrId,
      id_document_note: idDocNote,
      // Public agenda by default → contact via both WhatsApp + schedule.
      contact_preference: "ambas",
      ...(noCrId ? { verification_status: "pending" } : {}),
    };
    const isUnknownColumn = (msg?: string) =>
      !!msg && /account_type|business_name|public_business_name_only|affiliations|workplaces|coverage_areas|search_provincias|search_cantones|coverage_provincias|coverage_country|videoconsulta|no_cr_id|id_document_note|languages|contact_preference|schema cache|PGRST204|could not find/i.test(msg);

    // ── 1. Identify the user ──────────────────────────────────────────────────
    //    Two cases:
    //    A) Authenticated (OAuth / already-logged-in): read from session cookies.
    //    B) New email/password signup: signUp() creates auth.users but the
    //       session only starts AFTER email confirmation, so there are no cookies
    //       yet. Validate the userId from the POST body via admin.getUserById().
    const sessionClient = await createServerClient();
    const sessionUser = await safeGetUser(sessionClient);

    const supabase = createAdminClient();

    let userId: string;
    let email: string;
    let fullName: string;
    let createdAt = 0;

    if (sessionUser) {
      // Case A — authenticated user
      userId = sessionUser.id;
      email = sessionUser.email ?? "";
      fullName = limitTrimmedText(bodyFullName ?? (sessionUser.user_metadata?.full_name as string) ?? "", NAME_MAX_LENGTH);
    } else {
      // Case B — new signup without a session yet; validate via admin API
      const bodyUserId: string | undefined = body.userId;
      if (!bodyUserId) {
        return NextResponse.json(
          { error: mensajeDeError(req, { es: "Usuario inválido. Intente de nuevo.", en: "Invalid user. Try again." }) },
          { status: 401 }
        );
      }
      const { data: adminLookup, error: adminError } =
        await supabase.auth.admin.getUserById(bodyUserId);
      // Only a signup that has not confirmed its e-mail yet: from then on, the account speaks with its session. Same answer as an unknown one.
      if (adminError || !adminLookup.user || adminLookup.user.email_confirmed_at || adminLookup.user.last_sign_in_at) {
        return NextResponse.json(
          { error: mensajeDeError(req, { es: "Este correo ya está registrado. Inicie sesión.", en: "That email is already registered. Sign in." }), code: "email_taken" },
          { status: 409 }
        );
      }
      userId = adminLookup.user.id;
      createdAt = Date.parse(adminLookup.user.created_at) || 0;
      email = adminLookup.user.email ?? "";
      fullName = limitTrimmedText(bodyFullName ?? (adminLookup.user.user_metadata?.full_name as string) ?? "", NAME_MAX_LENGTH);
    }
    // A failure undoes only the signup that has just been made, never an account that was already there.
    const freshSignup = !sessionUser && Date.now() - createdAt < 60 * 60_000;

    const rawBodyCedula = typeof bodyCedula === "string" ? bodyCedula.replace(/\D/g, "") : null;
    const { data: existingProfile } = await supabase
      .from("profiles")
      .select("cedula, client_identity_status")
      .eq("id", userId)
      .maybeSingle();
    const existingCedula = typeof existingProfile?.cedula === "string" ? existingProfile.cedula : null;
    const cedula = rawBodyCedula || existingCedula || null;

    // ── 2. Check cedula duplicate ─────────────────────────────────────────────
    if (cedula) {
      const { data: existingCedula } = await supabase
        .from("profiles")
        .select("id")
        .eq("cedula", cedula)
        .neq("id", userId)
        .maybeSingle();

      if (existingCedula) {
        await rollbackFreshSignup(supabase, userId, freshSignup);
        return NextResponse.json(
          { error: mensajeDeError(req, { es: "Esta identificación ya está registrada. Inicie sesión o recupere su cuenta.", en: "That ID is already registered. Sign in or recover your account." }), code: "cedula_taken" },
          { status: 409 }
        );
      }
    }

    // ── 3. Upsert profile ─────────────────────────────────────────────────────
    //    Uses service_role so it bypasses RLS; FK is satisfied because userId
    //    was just confirmed valid by auth.getUser() above.
    const profileRow = {
      id: userId,
      email,
      full_name: fullName,
      role: "professional",
      onboarding_completed: true,
      ...(photoUrl ? { avatar_url: photoUrl } : {}),
      ...(cedula ? { cedula } : {}),
      ...writeSourceColumns(req),
      ...(attribution ?? {}),
    };

    let { error: profileError } = await supabase.from("profiles").upsert(profileRow, { onConflict: "id" });
    if (profileError && /created_source|created_app|created_supabase|acquisition_|column|schema cache|PGRST204|could not find/i.test(profileError.message)) {
      const { created_source_host: _host, created_app_environment: _env, created_supabase_project_ref: _ref, ...legacyProfileRow } = withoutAttributionColumns(profileRow);
      void _host; void _env; void _ref;
      ({ error: profileError } = await supabase.from("profiles").upsert(legacyProfileRow, { onConflict: "id" }));
    }

    // SELF-HEAL a STALE email collision: the email is free in Auth but a leftover profiles
    // row still holds it from a past email change. Reconcile that row against Auth and RETRY
    // (frees an old email even if the sync trigger/mirror never ran). See register/client.
    if (profileError && /profiles_email_key|idx_profiles_email_unique/i.test(profileError.message)) {
      const freed = await reconcileProfileEmail(supabase, email);
      if (freed) {
        ({ error: profileError } = await supabase.from("profiles").upsert(profileRow, { onConflict: "id" }));
      }
    }

    if (profileError) {
      console.error("[register/professional] profile upsert error:", profileError);
      await rollbackFreshSignup(supabase, userId, freshSignup);
      const dupEmail = /profiles_email_key|idx_profiles_email_unique/i.test(profileError.message);
      const friendly = dupEmail
        ? mensajeDeError(req, { es: "Este correo ya está registrado. Inicie sesión.", en: "That email is already registered. Sign in." })
        : /duplicate key|cedula/i.test(profileError.message)
          ? mensajeDeError(req, { es: "Esta identificación ya está registrada. Inicie sesión o recupere su cuenta.", en: "That ID is already registered. Sign in or recover your account." })
          : mensajeDeError(req, { es: "No pudimos crear su cuenta. Intente de nuevo en unos minutos.", en: "We could not create your account. Try again in a few minutes." });
      return NextResponse.json({ error: friendly, ...(dupEmail ? { code: "email_taken" } : {}) }, { status: dupEmail ? 409 : 500 });
    }

    // The contact phone is shared by the client and professional panels. During
    // professional registration, keep the account phone aligned with WhatsApp.
    if (whatsapp) {
      await supabase.from("profiles").update({ phone: whatsapp }).eq("id", userId);
    }

    // ── 4. Check if professional already exists ───────────────────────────────
    const { data: existingPro } = await supabase
      .from("professionals")
      .select("id, slug, services")
      .eq("profile_id", userId)
      .maybeSingle();

    if (existingPro) {
      const baseUpdate = {
        category_id: category,
        professions,
        ...(hasStoredServices((existingPro as { services?: unknown }).services) ? {} : { services: seededServices }),
        bio: safeBio,
        whatsapp,
        allow_phone_call: allowPhoneCall !== false,
        years_experience: yearsExperience ? parseInt(yearsExperience, 10) : null,
        hourly_rate: tarifaPorHora,
        service_type: serviceType ?? "mobile",
        address: address ?? null,
        ...writeSourceColumns(req),
        ...(province ? { provincia_id: province } : {}),
        ...(canton ? { canton_id: canton } : {}),
        ...(lat != null ? { lat: Number(lat) } : {}),
        ...(lng != null ? { lng: Number(lng) } : {}),
      };
      let { error: updErr } = await supabase
        .from("professionals")
        .update({ ...baseUpdate, ...optionalProFields })
        .eq("id", existingPro.id);
      if (updErr && isUnknownColumn(updErr.message)) {
        const { created_source_host: _host, created_app_environment: _env, created_supabase_project_ref: _ref, ...legacyBaseUpdate } = baseUpdate;
        void _host; void _env; void _ref;
        ({ error: updErr } = await supabase.from("professionals").update(legacyBaseUpdate).eq("id", existingPro.id));
      }
      if (updErr) {
        console.error("[register/professional] update error:", updErr);
        await rollbackFreshSignup(supabase, userId, freshSignup);
        return NextResponse.json({ error: mensajeDeError(req, { es: "No pudimos actualizar su perfil. Intente de nuevo.", en: "We could not update your profile. Try again." }) }, { status: 500 });
      }
      // Fire automatic identity verification (best-effort; never blocks).
      // Registration → in-app notification only (no email); re-saves notify only
      // when the status actually changes (no duplicate "identidad verificada").
      try { await runIdentityVerification(existingPro.id, { notifyChannel: "in_app" }); } catch (e) { console.error("[register] auto-verify:", e); }

      await auditUserAction(supabase, req, {
        actorUserId: userId,
        actorRole: "professional",
        action: "professional.update",
        entityTable: "professionals",
        entityId: existingPro.id,
        entityOwnerUserId: userId,
        afterData: {
          category_id: category,
          professions,
          service_type: serviceType ?? "mobile",
          has_whatsapp: !!whatsapp,
          has_cedula: !!cedula,
        },
      });

      await refreshAreas("enlaces", "barra", "personas", "propia");
      await marcarComoProfesional(supabase, userId);
      await recordRegistrationPlatform(req, userId);
      const metaConversion = await recordProfessionalReady(req,userId);
      const { data: updatedProfile } = await supabase.from("professionals")
        .select("slug").eq("id", existingPro.id).maybeSingle();
      return NextResponse.json({ ok: true, slug: updatedProfile?.slug ?? existingPro.slug, metaConversion });
    }

    // ── 5. Build slug ─────────────────────────────────────────────────────────
    const baseName = (fullName || "profesional")
      .toLowerCase()
      .normalize("NFD")
      .replace(/[̀-ͯ]/g, "")
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-|-$/g, "");
    let slug = `${baseName}-${Math.random().toString(36).slice(2, 10)}`;

    // ── 6. Insert professional ────────────────────────────────────────────────
    const baseInsert = {
      profile_id: userId,
      category_id: category,
      professions,
      services: seededServices,
      // Availability is PUBLIC by default (privada OFF): a new pro is reachable and
      // can publish hours right away. They can turn "Disponibilidad privada" on
      // anytime to hide the agenda and go WhatsApp-only.
      availability_public: true,
      bio: safeBio,
      whatsapp,
      // Preguntado en el registro; viene puesto salvo que lo apaguen ahí.
      allow_phone_call: allowPhoneCall !== false,
      years_experience: yearsExperience ? parseInt(yearsExperience, 10) : null,
      hourly_rate: tarifaPorHora,
      service_type: serviceType ?? "mobile",
      address: address ?? null,
      slug,
      ...writeSourceColumns(req),
      ...(province ? { provincia_id: province } : {}),
      ...(canton ? { canton_id: canton } : {}),
      ...(lat != null ? { lat: Number(lat) } : {}),
      ...(lng != null ? { lng: Number(lng) } : {}),
    };

    let { error: proError } = await supabase.from("professionals").insert({ ...baseInsert, ...optionalProFields });
    if (proError && isUnknownColumn(proError.message)) {
      ({ error: proError } = await supabase.from("professionals").insert(baseInsert));
    }

    if (proError) {
      console.error("[register/professional] insert error:", proError);
      await rollbackFreshSignup(supabase, userId, freshSignup);
      const friendly =
        /duplicate key|already exists/i.test(proError.message)
          ? mensajeDeError(req, { es: "Ya existe un perfil profesional para esta cuenta.", en: "This account already has a professional profile." })
          : mensajeDeError(req, { es: "No pudimos crear su perfil profesional. Revise sus datos e intente de nuevo.", en: "We could not create your professional profile. Check your details and try again." });
      return NextResponse.json({ error: friendly }, { status: 500 });
    }

    // The database assigns the business URL atomically, including collisions.
    await refreshAreas("enlaces", "barra", "personas", "propia");
    const { data: savedProfile } = await supabase.from("professionals")
      .select("slug").eq("profile_id", userId).maybeSingle();
    slug = savedProfile?.slug ?? slug;

    // Accounts without a Costa Rican ID skip the automatic Hacienda check and go
    // straight to manual review: tell them right away what we need to verify them.
    if (noCrId) {
      try {
        const { data: created } = await createAdminClient().from("professionals").select("id").eq("profile_id", userId).maybeSingle();
        if (created?.id) await notifyVerificationOutreach(created.id);
      } catch (e) {
        console.error("[register/professional] verification outreach:", e);
      }
    }
    // Fire automatic identity verification against the Hacienda (best-effort).
    // First-ever run for this brand-new pro: in-app notification only (no email),
    // and `isInitial` so the result still shows once even if status is unchanged.
    try {
      const { data: newPro } = await supabase.from("professionals").select("id").eq("profile_id", userId).maybeSingle();
      if (newPro) {
        await auditUserAction(supabase, req, {
          actorUserId: userId,
          actorRole: "professional",
          action: "professional.create",
          entityTable: "professionals",
          entityId: newPro.id,
          entityOwnerUserId: userId,
          afterData: {
            category_id: category,
            professions,
            service_type: serviceType ?? "mobile",
            slug,
            has_whatsapp: !!whatsapp,
            has_cedula: !!cedula,
          },
        });
        await runIdentityVerification(newPro.id, { notifyChannel: "in_app", isInitial: true });
      }
    } catch (e) {
      console.error("[register] auto-verify:", e);
    }

    // La invitación a reseñar en Google ya NO sale al registrarse: se pide tras
    // la primera experiencia real (ver invitar-tras-experiencia.ts).
    // «¿Necesitas a alguien?» (publicar un proyecto) es para CLIENTES: a un
    // profesional recién registrado no se le invita a contratar (9-oct-2026).
    await avisarCompletarPerfil(supabase, userId);
    await marcarComoProfesional(supabase, userId);
    await recordRegistrationPlatform(req, userId);
    const metaConversion = await recordProfessionalReady(req,userId);
    return NextResponse.json({ ok: true, slug, metaConversion });
  } catch (err: unknown) {
    console.error("[register/professional] unexpected error:", err);
    return NextResponse.json({ error: mensajeDeError(req, { es: "Ocurrió un error. Intente de nuevo.", en: "Something went wrong. Try again." }) }, { status: 500 });
  }
}
