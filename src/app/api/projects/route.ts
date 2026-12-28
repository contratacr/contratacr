import { areaWrite, refreshAreas, settleArea, writeArea } from "@/lib/data-d1";
import { contarCierre, type Cierre } from "@/lib/projects/contar-cierre";
import { contarCambio } from "@/lib/projects/contar-cambio";
import { projectIdentity } from "@/lib/projects/project-identity";
import { projectRecipients } from "@/lib/projects/project-recipients-server";
import { recordGrowthConversion } from "@/lib/analytics/growth-server";
import { verifiedProfileName } from "@/lib/verification/profile-name";
import { NextRequest, NextResponse, after } from "next/server";
import { respuestaDeFallo } from "@/lib/api-failure";
import { mensajeDeError } from "@/lib/api-errors";
import { createClient } from "@/lib/supabase/server";
import { knownPerson, safeGetUser } from "@/lib/supabase/get-user";
import { createAdminClient } from "@/lib/supabase/admin";
import { readArea } from "@/lib/data-d1";
import { acceptsRequests, directorySectionFor } from "@/lib/data/accepts-requests";
import { getCategoryLabel, isHealthCategory, OTHER_CATEGORY } from "@/lib/data/categories";
import { getProvinceById, getCantonById } from "@/lib/data/cr-geography";
import { cleanId, isValidId } from "@/lib/cedula";
import { getIdentityVerifier } from "@/lib/verification/identity-verifier";
import { syncProfessionalVerificationFromAccount } from "@/lib/verification/account-identity";
import { parseMoneyAmount } from "@/lib/money-limits";
import { isMinorFromDob } from "@/lib/age";
import { NAME_MAX_LENGTH, limitTrimmedText } from "@/lib/text-limits";
import { auditUserAction } from "@/lib/audit/user-action";
import { writeSourceColumns } from "@/lib/security/write-guard";
import { recordServerInteraction } from "@/lib/analytics/server-interactions";
import { avisar } from "@/lib/notifications/avisar";
import { contactEnv, forgetRequest, saveRequestContact, type Contact } from "@/lib/contact/door";
import { puedeVolverAAvisar } from "@/lib/notifications/volver-a-avisar";
import { invitarAResenaAhora } from "@/lib/notifications/invitar-ahora";
import { avisarPorCorreo } from "@/lib/notifications/aviso-por-correo";
import { avisarSolicitudAProfesionales, correoDeCotizacion } from "@/lib/projects/aviso-de-solicitud";
import { CONTACT_PAUSED_TEXT } from "@/lib/contact/no-response";
import { contactPaused } from "@/lib/contact/no-response-server";
import { pareceFijoDeCostaRica } from "@/lib/telefono-movil";
import { cleanGuidedAnswers, describeGuidedAnswers, missingGuidedAnswers, titleFromAnswers } from "@/lib/projects/guided-questions";
import { REQUEST_PHOTOS_MAX, cleanRequestPhotoUrls } from "@/lib/projects/request-photos";
import { sendKey } from "@/lib/direct-chat/envio";
import { ensureProjectConversation, postCardMessage } from "@/lib/projects/project-conversation";
import { enforceRateLimit } from "@/lib/rate-limit";
import { cuentaQueNoLeeSolicitudes, lectorDeSolicitudes, solicitudesEnCopia } from "@/lib/projects/copia";
import { DIR_ENABLED } from "@/lib/directory/feature-flags";
import { PROJECT_TITLE_MAX_LENGTH, deriveTitle, limitarSinCortarPalabras } from "@/lib/projects/titulo-solicitud";
import { openAccount, refuseClosed } from "@/lib/session/closed";
import { autorNoDisponible } from "@/lib/jobs/empleador";

const PROJECT_DESCRIPTION_MAX_LENGTH = 300;
// Una solicitud abierta que nadie tocó en este plazo se cierra sola y se le avisa
// al cliente; puede volver a publicarla con un toque.
const AUTO_CLOSE_DAYS = 30;

type ClientIdentityStatus = "verified" | "pending" | "unverified";

// eslint-disable-next-line @typescript-eslint/no-explicit-any
async function resolveCategoryIsHealth(admin: any, categoryId: string | null | undefined): Promise<boolean> {
  if (!categoryId) return false;
  const { data, error } = await admin
    .from("categories")
    .select("es_salud")
    .eq("id", categoryId)
    .maybeSingle();
  if (!error && data && typeof data.es_salud === "boolean") return data.es_salud;
  return isHealthCategory(categoryId);
}

/**
 * Resolve category / provincia / cantón display data WITHOUT relying on
 * PostgREST embedded joins — the projects table has no FK to `categories`
 * (dropped in migration 013) and its provincia/canton columns are plain text,
 * so `categories(name)` style embeds error out and return zero rows.
 * We look up the name from the real `categories` table + static geography.
 */
/** How many proposals each of MY requests has, the same ones its page shows (not the withdrawn). null = not known now: the list goes without them. */
async function propuestasPorSolicitud(ids: string[]): Promise<Map<string, number> | null> {
  if (!ids.length) return new Map();
  const { data, error } = await lectorDeSolicitudes().from("proposals").select("project_id").in("project_id", ids).is("withdrawn_at", null);
  if (error) { console.error("[GET /api/projects] proposals:", error.message); return null; }
  const cuenta = new Map<string, number>();
  for (const p of (data ?? []) as { project_id: string }[]) cuenta.set(p.project_id, (cuenta.get(p.project_id) ?? 0) + 1);
  return cuenta;
}

async function enrichProjects(
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  rows: any[]
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
): Promise<any[]> {
  if (rows.length === 0) return rows;
  const admin = createAdminClient();

  const catIds = [...new Set(rows.map((r) => r.category_id).filter(Boolean))];
  const catMap: Record<string, { name: string }> = {};
  if (catIds.length > 0) {
    const { data: cats } = await readArea("catalogo", admin).from("categories").select("id, name").in("id", catIds);
    for (const c of cats ?? []) catMap[c.id] = { name: c.name };
  }

  return rows.map((r) => ({
    ...r,
    categories: r.category_id
      ? catMap[r.category_id] ?? { name: getCategoryLabel(r.category_id) }
      : null,
    provincias: r.provincia_id ? { name: getProvinceById(r.provincia_id)?.name ?? "" } : null,
    cantones: r.canton_id ? { name: getCantonById(r.canton_id)?.name ?? "" } : null,
  }));
}

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const { title, description, categoryId, provinciaId, cantonId, budgetMin, budgetMax, timeline, phone } = body;
    let cedula = cleanId(typeof body.cedula === "string" ? body.cedula : "");
    const requestedFullName = typeof body.fullName === "string" ? body.fullName.trim() : "";
    const cleanTitle = typeof title === "string" ? limitarSinCortarPalabras(title, PROJECT_TITLE_MAX_LENGTH) : "";
    const cleanDescription = typeof description === "string" ? description.trim().slice(0, PROJECT_DESCRIPTION_MAX_LENGTH) : "";
    const requestedForSomeoneElse = !!body.forSomeoneElse;
    const requestedBeneficiaryName = limitTrimmedText(body.beneficiaryName, NAME_MAX_LENGTH);
    const requestedBeneficiaryDob = typeof body.beneficiaryDob === "string" ? body.beneficiaryDob : "";

    // SOLICITUD GUIADA (migración 650, solo con el directorio encendido = test): preguntas del servicio con opciones,
    // fotos del problema y la descripción como "algo más". Se responde con propuestas y el teléfono queda privado
    // hasta que el cliente elige. Sin `guided`, el formulario de siempre.
    const guided = DIR_ENABLED && body.guided === true && typeof categoryId === "string" && !!categoryId;
    const guidedAnswers = guided ? cleanGuidedAnswers(categoryId, body.guidedAnswers) : {};
    if (guided && missingGuidedAnswers(categoryId, guidedAnswers).length > 0) {
      return NextResponse.json({ error: mensajeDeError(req, { es: "Conteste las preguntas de la solicitud.", en: "Answer the request questions." }), code: "faltan_respuestas" }, { status: 400 });
    }
    if (!cleanDescription && !guided) {
      return NextResponse.json({ error: mensajeDeError(req, { es: "Cuéntenos brevemente qué hay que hacer.", en: "Tell us briefly what needs doing." }) }, { status: 400 });
    }
    // Category is required: it routes the project to matching professionals.
    if (!categoryId) {
      return NextResponse.json({ error: mensajeDeError(req, { es: "Elija una categoría para su solicitud.", en: "Choose a category for your request." }) }, { status: 400 });
    }
    // Yelp model: only categories where a provider does a job for the client take requests (not restaurants, shops...).
    if (!acceptsRequests(categoryId)) {
      return NextResponse.json({ error: mensajeDeError(req, { es: "Esta categoría no recibe solicitudes. Para restaurantes y otros negocios, búsquelos en el directorio.", en: "This category does not take requests. For restaurants and other businesses, find them in the directory." }), code: "categoria_sin_solicitudes", section: directorySectionFor(categoryId) }, { status: 400 });
    }
    // «Solicitar cotización» desde el perfil de UN profesional: va solo a él, por /mensajes.
    if (guided && typeof body.targetProfessionalId === "string" && body.targetProfessionalId) {
      return crearSolicitudDirecta(req, body, categoryId, guidedAnswers, cleanDescription);
    }
    // The form no longer asks for a title: the service name plus the start of the
    // description reads better in every list than what people typed.
    const derivedTitle = guided && !cleanDescription
      ? limitarSinCortarPalabras(titleFromAnswers(getCategoryLabel(categoryId), categoryId, guidedAnswers), PROJECT_TITLE_MAX_LENGTH)
      : deriveTitle(getCategoryLabel(categoryId), cleanDescription);
    const finalTitle = cleanTitle || derivedTitle;
    if (cedula && !isValidId(cedula)) {
      return NextResponse.json({ error: mensajeDeError(req, { es: "Ingrese un número de identificación válido.", en: "Enter a valid ID number." }) }, { status: 400 });
    }

    const supabase = await createClient();
    const user = await safeGetUser(supabase); // with the e-mail and the name
    if (!user) return NextResponse.json({ error: mensajeDeError(req, { es: "No autorizado", en: "Sign in to continue." }) }, { status: 401 });
    const { refused, profile } = await openAccount<{ full_name: string | null; email: string | null; phone: string | null; role: string | null; cedula: string | null; client_identity_status: string | null; client_identity_verified_at: string | null; client_identity_provider: string | null }>(
      user, req, "full_name, email, phone, role, cedula, client_identity_status, client_identity_verified_at, client_identity_provider");
    if (refused) return refused;

    const uid = user.id;
    const admin = createAdminClient();
    const categoryIsHealth = await resolveCategoryIsHealth(admin, categoryId);
    const forSomeoneElse = categoryIsHealth && requestedForSomeoneElse;
    const beneficiaryName = forSomeoneElse ? requestedBeneficiaryName : "";
    const beneficiaryDob = forSomeoneElse ? requestedBeneficiaryDob : "";

    if (forSomeoneElse && !beneficiaryName) {
      return NextResponse.json({ error: mensajeDeError(req, { es: "Ingrese el nombre de la persona.", en: "Enter the person's name." }) }, { status: 400 });
    }
    if (forSomeoneElse && !beneficiaryDob) {
      return NextResponse.json({ error: mensajeDeError(req, { es: "Ingrese la fecha de nacimiento de la persona.", en: "Enter the person's date of birth." }) }, { status: 400 });
    }

    if (cedula) {
      const { data: dupe } = await admin
        .from("profiles")
        .select("id")
        .eq("cedula", cedula)
        .neq("id", uid)
        .maybeSingle();
      if (dupe) {
        return NextResponse.json({ error: mensajeDeError(req, { es: "Esta identificación ya está registrada en ContrataCR.", en: "That ID is already registered on ContrataCR." }) }, { status: 409 });
      }
    }

    const { data: existingProfile } = await profile();

    const requiredIdentity = projectIdentity(cedula, existingProfile);
    if (!requiredIdentity) {
      return NextResponse.json({ error: mensajeDeError(req, { es: "Ingrese su número de identificación para publicar la solicitud.", en: "Enter your identification number to publish the request." }) }, { status: 400 });
    }
    cedula = requiredIdentity;

    // Sin WhatsApp el proyecto nace muerto: nadie tiene por dónde responder. Si
    // la cuenta no tiene número, el formulario lo pide y aquí se guarda.
    const telefonoGuardado = String(existingProfile?.phone ?? "").trim();
    const telefonoNuevo = String(phone ?? "").replace(/[^\d+]/gu, "").trim();
    // EL NÚMERO DEL FORMULARIO MANDA (3-oct-2026): el formulario viene lleno con
    // el de la cuenta y, si la persona lo corrige, es porque ese es su WhatsApp
    // de verdad. Antes ganaba el guardado y la corrección se perdía.
    const telefonoFinal = telefonoNuevo.replace(/\D/gu, "").length >= 8 ? telefonoNuevo : telefonoGuardado;
    if (telefonoFinal.replace(/\D/gu, "").length < 8) {
      return NextResponse.json({ error: mensajeDeError(req, { es: "Necesitamos su WhatsApp para que le puedan responder.", en: "We need your WhatsApp so they can answer you." }) }, { status: 400 });
    }
    if (pareceFijoDeCostaRica(telefonoFinal)) {
      return NextResponse.json({ error: mensajeDeError(req, { es: "Ese número parece de teléfono fijo. Escriba un celular con WhatsApp para que le puedan escribir.", en: "That looks like a landline. Enter a mobile number with WhatsApp so professionals can reach you." }) }, { status: 400 });
    }
    if (!telefonoGuardado && telefonoNuevo) {
      await admin.from("profiles").update({ phone: telefonoNuevo }).eq("id", uid);
    }

    let clientIdentityStatus: ClientIdentityStatus =
      (existingProfile?.client_identity_status as ClientIdentityStatus | null) ?? "unverified";
    let officialName: string | null = null;
    let identityProvider: string | null = existingProfile?.client_identity_provider ?? null;
    let identityVerifiedAt: string | null = existingProfile?.client_identity_verified_at ?? null;
    // LA CÉDULA ES OPCIONAL AL PUBLICAR (8-oct-2026): sirve para que el
    // proyecto salga con «Verificado», nunca para frenarlo. Si Hacienda
    // no contesta o no la encuentra, el proyecto se publica igual, sin la
    // insignia y sin guardar un número que nadie confirmó; la respuesta dice
    // qué pasó para que el formulario lo explique.
    let cedulaGuardada: string | null = cedula || null;
    let identidad: "verificada" | "no_encontrada" | "padron_caido" | "en_revision" | null = null;
    const { data: currentProfessional, error: professionalReadError } = cedula
      ? await admin.from("professionals").select("verification_status").eq("profile_id", uid).maybeSingle()
      : { data: null, error: null };
    if (cedula && (professionalReadError || currentProfessional?.verification_status === "under_appeal")) {
      // Publishing a project must never bypass a human review or change its document.
      cedulaGuardada = null;
      identidad = "en_revision";
    } else if (cedula && existingProfile?.cedula === cedula && clientIdentityStatus === "verified") {
      // A saved approval needs no new lookup, including manually approved companies.
      identidad = "verificada";
    } else if (cedula) {
      const result = await getIdentityVerifier().lookup(cedula);
      const sameVerifiedDocument = existingProfile?.cedula === cedula && clientIdentityStatus === "verified";
      if (result.unavailable) {
        cedulaGuardada = sameVerifiedDocument ? cedula : null;
        identidad = "padron_caido"; // Backwards-compatible response key: temporary source outage.
      } else if (result.found && result.fullName) {
        clientIdentityStatus = "verified";
        identityProvider = result.provider;
        officialName = result.fullName;
        identityVerifiedAt = new Date().toISOString();
        identidad = "verificada";
      } else {
        cedulaGuardada = sameVerifiedDocument ? cedula : null;
        identidad = "no_encontrada";
      }
    }

    if (officialName) {
      officialName = await verifiedProfileName(admin, uid, existingProfile?.full_name ?? "", cedula, officialName);
    }

    // Ensure the profiles row exists before inserting (client_id FK requires it).
    // Client identity verification uses the same Hacienda-backed verifier as the
    // professional flow, but stores a client-specific status on profiles and a
    // project snapshot so Oportunidades can show it without exposing the ID.
    await admin.from("profiles").upsert({
      id: uid,
      email: user.email ?? "",
      full_name: officialName ||
                 existingProfile?.full_name ||
                 requestedFullName ||
                 (user.user_metadata?.full_name as string) ||
                 (user.user_metadata?.name as string) ||
                 user.email?.split("@")[0] || "",
      role: existingProfile?.role || (user.user_metadata?.role === "professional" ? "professional" : "client"),
      onboarding_completed: true,
      ...(cedulaGuardada ? { cedula: cedulaGuardada } : {}),
      client_identity_status: clientIdentityStatus,
      client_identity_verified_at: clientIdentityStatus === "verified" ? identityVerifiedAt : null,
      client_identity_provider: identityProvider,
    }, { onConflict: "id", ignoreDuplicates: false });

    // Creating a project without submitting a new identity document must not
    // demote a separately verified professional profile on a dual-role account.
    // Synchronize the professional badge only when this request actually
    // revalidated (or rejected) a supplied account identity.
    if (cedulaGuardada) {
      await syncProfessionalVerificationFromAccount(admin, uid, clientIdentityStatus, identityProvider);
    }
    await refreshAreas("propia"); // their phone, name or identity may have changed here

    if (officialName) {
      try {
        const { data: authUser } = await admin.auth.admin.getUserById(uid);
        await admin.auth.admin.updateUserById(uid, {
          user_metadata: { ...(authUser?.user?.user_metadata ?? {}), full_name: officialName },
        });
      } catch { /* profiles is the source of truth; auth metadata sync is best-effort */ }
    }

    const baseProject = {
      client_id: uid,
      category_id: categoryId ?? null,
      title: finalTitle,
      description: cleanDescription,
      provincia_id: provinciaId ?? null,
      canton_id: cantonId ?? null,
      budget_min: parseMoneyAmount(budgetMin),
      budget_max: parseMoneyAmount(budgetMax),
      timeline: timeline ?? null,
      client_identity_status: clientIdentityStatus,
      // Publicar un proyecto ES pedir que lo contacten: no hay permiso que
      // preguntar. Lo que sí se exige es un número al que responder.
      allow_direct_contact: true,
      status: "open",
    };
    const projectSnapshots = {
      client_name_snapshot:
        officialName ||
        existingProfile?.full_name ||
        requestedFullName ||
        (user.user_metadata?.full_name as string) ||
        (user.user_metadata?.name as string) ||
        user.email?.split("@")[0] ||
        "Cliente",
      client_email_snapshot: existingProfile?.email || user.email || null,
      client_phone_snapshot: telefonoFinal,
      ...writeSourceColumns(req),
    };
    const patientFields = categoryIsHealth
      ? {
          for_someone_else: forSomeoneElse,
          beneficiary_name: forSomeoneElse ? beneficiaryName : null,
          beneficiary_dob: forSomeoneElse ? beneficiaryDob : null,
          beneficiary_is_minor: forSomeoneElse && beneficiaryDob ? isMinorFromDob(beneficiaryDob) : false,
        }
      : {};

    // Del intento más completo al mínimo; gana el primero que entra. La columna
    // allow_direct_contact llega con la migración 207 y los retratos del cliente
    // con otras anteriores: publicar no puede depender de que la base ya las
    // tenga. El 18-sep el código salió antes que la 207 y NADIE pudo publicar
    // un proyecto: el único reintento volvía a mandar la misma columna. Sin
    // ella el tablero funciona igual (filtra por fecha y su ausencia vale «sí»).
    const { allow_direct_contact: _sinColumna, ...sinPermiso } = baseProject;
    void _sinColumna;
    // Lo de la migración 650. Si la base todavía no la tiene, la solicitud sale igual por el camino de siempre.
    const guiada = guided ? { contact_mode: "proposals", guided_answers: guidedAnswers, photo_urls: cleanRequestPhotoUrls(body.photoUrls, uid) } : null;
    const intentos: Array<Record<string, unknown>> = [
      ...(guiada ? [{ ...baseProject, ...projectSnapshots, ...patientFields, ...guiada }] : []),
      { ...baseProject, ...projectSnapshots, ...patientFields },
      { ...sinPermiso, ...projectSnapshots, ...patientFields },
      baseProject,
      sinPermiso,
    ];
    // With the service key, as every other write of a request: the account was looked at above, and `client_id` is always the one of the session (942).
    const insertar = (fila: Record<string, unknown>) => admin.from("projects").insert(fila).select("id, created_at").single();
    let { data, error } = await writeArea(["tableros", "solicitudes"], () => insertar(intentos[0]));
    let intentoUsado = 0;
    for (const [indice, fila] of intentos.slice(1).entries()) {
      if (!error) break;
      console.error("[POST /api/projects] intento fallido", error.message);
      ({ data, error } = await writeArea(["tableros", "solicitudes"], () => insertar(fila)));
      intentoUsado = indice + 1;
    }

    if (error) {
      console.error("[POST /api/projects] Supabase error:", error.message, error.details);
      return respuestaDeFallo(req, "projects", error);
    }
    const projectId = data?.id;
    if (!projectId) {
      return NextResponse.json({ error: mensajeDeError(req, { es: "No se pudo crear la solicitud.", en: "The request could not be created. Try again." }) }, { status: 500 });
    }
    const projectCreatedAt = data?.created_at ?? null;
    await keepContact(uid, projectId, { phone: telefonoGuardado || telefonoFinal, email: existingProfile?.email || user.email || null });
    // ¿Quedó como solicitud con propuestas? Solo si entró el primer intento (el que lleva las columnas de 650).
    const conPropuestas = Boolean(guiada) && intentoUsado === 0;

    await auditUserAction(admin, req, {
      actorUserId: uid,
      actorRole: existingProfile?.role ?? "client",
      action: "project.create",
      entityTable: "projects",
      entityId: projectId,
      entityOwnerUserId: uid,
      afterData: {
        title: finalTitle,
        category_id: categoryId ?? null,
        provincia_id: provinciaId ?? null,
        canton_id: cantonId ?? null,
        budget_min: parseMoneyAmount(budgetMin),
        budget_max: parseMoneyAmount(budgetMax),
        timeline: timeline ?? null,
        status: "open",
      },
      metadata: { client_identity_status: clientIdentityStatus },
    });

    await recordServerInteraction(admin, req, {
      type: "project_published",
      viewerUserId: uid,
      source: "project",
      categoryId: categoryId ?? null,
      metadata: {
        project_id: projectId,
        has_location: Boolean(provinciaId),
      },
    });

    const metaConversion = await recordGrowthConversion(req,"project_published",projectId,uid);
    let notifiedCount = 0;
    // Notify every professional whose profession matches the project category.
    // "Otro" is a FREEFORM catch-all: its custom text is not reliably comparable, so it
    // must never drive matching. An "Otro" project therefore notifies no one.
    if (categoryId && categoryId !== OTHER_CATEGORY.id) {
      try {
        notifiedCount = await avisarSolicitudAProfesionales(admin, {
          projectId, categoryId, ownerId: uid, provinciaId, cantonId, title: finalTitle, createdAt: projectCreatedAt,
          conPropuestas, guidedAnswers, description: cleanDescription,
        });
      } catch (notifyErr) {
        console.error("[POST /api/projects] notify pros failed:", notifyErr);
      }
    }

    await invitarAResenaAhora(uid);
    return NextResponse.json({ id: projectId, notifiedCount, success: true, clientIdentityStatus, identidad, metaConversion, conPropuestas });
  } catch (err) {
    console.error("[POST /api/projects] Unexpected error:", err);
    return NextResponse.json({ error: mensajeDeError(req, { es: "Ocurrió un error. Intente de nuevo.", en: "Something went wrong. Try again." }) }, { status: 500 });
  }
}


/**
 * «Solicitar cotización» desde el perfil de UN profesional (2026-11-30). Es una solicitud con propuestas que no sale
 * al tablero (allow_direct_contact=false) ni se avisa a nadie más: llega a la bandeja de ese profesional como una
 * tarjeta con las respuestas y las fotos, y él contesta con su propuesta. No pide cédula ni teléfono: el canal es
 * /mensajes, y el teléfono del cliente sigue privado hasta que elija.
 */
async function crearSolicitudDirecta(
  req: NextRequest,
  body: Record<string, unknown>,
  categoryId: string,
  guidedAnswers: Record<string, string>,
  description: string,
) {
  const limited = await enforceRateLimit(req, "solicitud-directa", 10, 3_600_000);
  if (limited) return limited;
  const supabase = await createClient();
  const user = await safeGetUser(supabase); // with the e-mail
  if (!user) return NextResponse.json({ error: mensajeDeError(req, { es: "Inicie sesión para pedir la cotización.", en: "Sign in to request the quote." }) }, { status: 401 });
  const { refused, profile } = await openAccount<{ full_name: string | null; email: string | null; phone: string | null; client_identity_status: string | null }>(user, req, "full_name, email, phone, client_identity_status");
  if (refused) return refused;
  const admin = createAdminClient();
  const professionalId = String(body.targetProfessionalId);
  if (!/^[0-9a-f-]{36}$/i.test(professionalId)) return NextResponse.json({ error: mensajeDeError(req, { es: "Profesional no encontrado.", en: "Professional not found." }) }, { status: 404 });
  const { data: pro } = await admin.from("professionals").select("id, profile_id, is_banned, business_name, profiles(full_name, is_disabled)").eq("id", professionalId).maybeSingle();
  const proRow = pro as { id: string; profile_id: string; is_banned?: boolean | null; business_name?: string | null } | null;
  if (!proRow || autorNoDisponible({ professionals: proRow })) return NextResponse.json({ error: mensajeDeError(req, { es: "Profesional no encontrado.", en: "Professional not found." }) }, { status: 404 });
  if (proRow.profile_id === user.id) return NextResponse.json({ error: mensajeDeError(req, { es: "No puede pedirse una cotización a usted mismo.", en: "You cannot request a quote from yourself." }) }, { status: 409 });
  if (await contactPaused(proRow.id)) return NextResponse.json({ error: mensajeDeError(req, CONTACT_PAUSED_TEXT), paused: true }, { status: 409 });

  const { data: perfil } = await profile();
  const p = perfil as { full_name?: string | null; email?: string | null; phone?: string | null; client_identity_status?: string | null } | null;
  const label = getCategoryLabel(categoryId);
  const title = limitarSinCortarPalabras(description ? deriveTitle(label, description) : titleFromAnswers(label, categoryId, guidedAnswers), PROJECT_TITLE_MAX_LENGTH);
  const provinciaId = typeof body.provinciaId === "string" && body.provinciaId ? body.provinciaId : null;
  const cantonId = typeof body.cantonId === "string" && body.cantonId ? body.cantonId : null;
  const photos = cleanRequestPhotoUrls(body.photoUrls, user.id);
  // The key of the send is also the id of the request: two taps or a retry leave one request and one card.
  const key = sendKey(body.sendKey);
  const fila = {
    ...(key ? { id: key } : {}),
    client_id: user.id,
    category_id: categoryId,
    title,
    description,
    provincia_id: provinciaId,
    canton_id: cantonId,
    status: "open",
    allow_direct_contact: false,
    contact_mode: "proposals",
    target_professional_id: proRow.id,
    guided_answers: guidedAnswers,
    photo_urls: photos,
    client_identity_status: p?.client_identity_status ?? "unverified",
    client_name_snapshot: p?.full_name || user.email?.split("@")[0] || "Cliente",
    client_email_snapshot: p?.email || user.email || null,
    client_phone_snapshot: p?.phone || null,
    ...writeSourceColumns(req),
  };
  let { data, error } = await writeArea(["tableros", "solicitudes"], () => admin.from("projects").insert(fila).select("id").single());
  let repetida = false;
  if (key && error?.code === "23505") {
    // Only one's own, for the same professional and with the same words.
    const { data: guardada } = await admin.from("projects").select("id, description").eq("id", key).eq("client_id", user.id)
      .eq("target_professional_id", proRow.id).eq("category_id", categoryId).maybeSingle();
    if (guardada && ((guardada as { description?: string | null }).description ?? "") === description) { data = guardada as typeof data; error = null; repetida = true; }
  }
  if (error || !data) {
    console.error("[POST /api/projects] solicitud directa:", error?.message);
    return NextResponse.json({ error: mensajeDeError(req, { es: "No se pudo enviar la solicitud. Intente de nuevo.", en: "The request could not be sent. Try again." }) }, { status: 500 });
  }
  const projectId = (data as { id: string }).id;
  if (!repetida) await keepContact(user.id, projectId, { phone: p?.phone || null, email: p?.email || user.email || null });
  if (!repetida) await auditUserAction(admin, req, {
    actorUserId: user.id, actorRole: "client", action: "project.create_direct", entityTable: "projects", entityId: projectId, entityOwnerUserId: user.id,
    afterData: { title, category_id: categoryId, target_professional_id: proRow.id, status: "open" },
  });
  const conversation = await ensureProjectConversation(admin, { clientId: user.id, professionalId: proRow.id, professionalProfileId: proRow.profile_id, projectId, title });
  if (conversation && !conversation.blocked) {
    const filas = describeGuidedAnswers(categoryId, guidedAnswers, "es");
    const zona = [getCantonById(cantonId ?? "")?.name, getProvinceById(provinciaId ?? "")?.name].filter(Boolean).join(", ");
    const texto = [
      `Solicitud de cotización: ${label}`,
      ...filas.map((f) => `- ${f.label} ${f.value}`),
      ...(zona ? [`- Zona: ${zona}`] : []),
      ...(description ? [`Algo más: ${description}`] : []),
      ...(photos.length ? [`${photos.length} ${photos.length === 1 ? "foto" : "fotos"} en la solicitud.`] : []),
    ].join("\n");
    await postCardMessage(admin, {
      conversationId: conversation.id,
      senderId: user.id,
      body: texto,
      key,
      content: ["quote_request", projectId],
      card: { type: "quote_request", projectId, categoryId, answers: guidedAnswers, photos, zone: zona || null, extra: description || null },
    });
    // Someone asked this person for a price: always by e-mail too. A phone that opened the app weeks ago stayed silent (2026-12-26).
    after(() => avisarPorCorreo(correoDeCotizacion({ projectId, professionalProfileId: proRow.profile_id, conversationId: conversation.id, label, zona, respuestas: filas, description })));
  }
  return NextResponse.json({ id: projectId, success: true, conversationId: conversation && !conversation.blocked ? conversation.id : null, direct: true });
}

/** Whoever gets here was already asked whether the account is open, and the middleware asked for the second factor. */
const openAsker = (id: string) => ({ user: { id }, disabled: false, missing: false, enrolled: false, level: "aal1" as const });
/** The contact of a request that was just saved, also in the encrypted base (docs/infra/datos-de-contacto.md). Off, or if it fails, nothing happens: the copy of each minute brings it.
 *  Only a whole number: without one, the site gives another of that person, and the copy knows which. */
async function keepContact(owner: string, id: string, contact: Contact) {
  const env = await contactEnv();
  if (env.CONTACTO_D1 && (contact.phone ?? "").replace(/\D/g, "").length >= 8) await saveRequestContact(env, openAsker(owner), id, contact, Date.now(), owner);
}

/** What the feed of open requests shows a professional: the public brief (the columns of migration 175) and how to answer it. */
const FEED_FIELDS = new Set([
  "id", "client_id", "category_id", "title", "description", "provincia_id", "canton_id", "budget_min", "budget_max", "timeline",
  "photo_urls", "status", "created_at", "updated_at", "client_identity_status", "for_someone_else", "beneficiary_is_minor",
  "allow_direct_contact", "allow_phone_contact", "contact_mode", "guided_answers", "target_professional_id", "profiles",
]);

export async function GET(req: NextRequest) {
  const { searchParams } = new URL(req.url);
  const role = searchParams.get("role");
  const categoryId = searchParams.get("category");

  const supabase = await createClient();
  const user = await knownPerson(supabase);
  // Público: quien llena el formulario sin sesión también lo ve.
  // Cuántos profesionales recibirían el aviso (el formulario lo muestra al
  // elegir el servicio). La MISMA regla que el POST de arriba.
  if (role === "destinatarios") {
    if (!categoryId || categoryId === OTHER_CATEGORY.id || !/^[a-z0-9_-]{1,60}$/.test(categoryId)) return NextResponse.json({ total: 0 });
    try {
      const recipients = await projectRecipients(categoryId,user?.id,searchParams.get("province"),searchParams.get("canton"));
      return NextResponse.json({ total: recipients.length });
    } catch { return NextResponse.json({ error: mensajeDeError(req, { es: "No se pudo comprobar a quién corresponde el aviso.", en: "We could not check who the notice is for." }) },{ status: 503 }); }

  }

  if (!user) return NextResponse.json({ error: mensajeDeError(req, { es: "No autorizado", en: "Sign in to continue." }) }, { status: 401 });

  if (role === "client") {
    const negada = await cuentaQueNoLeeSolicitudes(req);
    if (negada) return negada;
    // Use the admin client (scoped to this client's id) so a freshly created
    // project always shows up immediately, regardless of RLS read timing.
    const admin = createAdminClient();
    const leer = (db: ReturnType<typeof lectorDeSolicitudes>) => db
      .from("projects")
      .select("*")
      .eq("client_id", user.id)
      .order("created_at", { ascending: false });
    let { data, error } = await leer(lectorDeSolicitudes());
    // Closing one for inactivity is a write: that is decided with the rows of the database, never with the copy.
    if (solicitudesEnCopia() && (data ?? []).some(sinMovimiento)) ({ data, error } = await leer(admin));

    if (error) {
      console.error("[GET /api/projects] client error:", error.message);
      return respuestaDeFallo(req, "projects", error);
    }
    const confirmed = await autoCloseStale(admin, data ?? []);
    const propios = confirmed.filter((project) => !project.archived_by_client);
    const [listos, recibidas] = await Promise.all([enrichProjects(propios), propuestasPorSolicitud(propios.map((p) => String(p.id)))]);
    return NextResponse.json({ projects: listos.map((p) => ({ ...p, proposals_count: recibidas?.get(String(p.id)) ?? (recibidas ? 0 : null) })) });
  }

  // Professional: browse open projects that match ANY of their professions.
  // Filtering is enforced SERVER-SIDE from the pro's own record (never trusting a
  // client-supplied category) so a project is only ever visible to professionals
  // in that profession. Uncategorized projects stay visible to everyone.
  const admin = createAdminClient();
  const { data: proRow } = await admin
    .from("professionals")
    .select("id, category_id, professions")
    .eq("profile_id", user.id)
    .maybeSingle();

  const professions: string[] =
    proRow?.professions && proRow.professions.length > 0
      ? proRow.professions
      : proRow?.category_id
        ? [proRow.category_id]
        : [];
  // "Otro" is a FREEFORM catch-all, never a match key — drop it so an "Otro" pro is not
  // auto-matched to (unrelated) "Otro" projects. Their real professions still match.
  const matchable = professions.filter((p) => p && p !== OTHER_CATEGORY.id);

  const armar = () => {
  let query = admin
    .from("projects")
    .select("*, profiles:client_id(full_name, avatar_url)")
    .eq("status", "open")
    // No self-service: never list the pro's OWN projects in the "propose" feed.
    .neq("client_id", user.id)
    .order("created_at", { ascending: false })
    .limit(30);

  if (matchable.length > 0) {
    const inList = matchable.map((p) => `"${p}"`).join(",");
    // category in the pro's REAL professions OR the project has no category set
    query = query.or(`category_id.in.(${inList}),category_id.is.null`);
  } else if (categoryId && categoryId !== OTHER_CATEGORY.id) {
    // Fallback when the pro record is missing professions for some reason.
    query = query.eq("category_id", categoryId);
  } else {
    // Pro has no matchable (non-"Otro") profession → only UNcategorized projects
    // (visible to everyone); never the "Otro" bucket.
    query = query.is("category_id", null);
  }
  return query;
  };

  const respuesta = await armar();
  const { error } = respuesta;
  // Una «Solicitar cotización» es solo para el profesional al que se le pidió (migración 650): las dirigidas a otro
  // no salen de aquí.
  const data = (respuesta.data ?? []).filter((row: Record<string, unknown>) => !row.target_professional_id || row.target_professional_id === (proRow as { id?: string } | null)?.id);
  if (error) {
    console.error("[GET /api/projects] pro error:", error.message);
    return respuestaDeFallo(req, "projects", error);
  }
  // A professional browsing open projects gets the brief, never the client's
  // contact details or the beneficiary's identity: those are shared through
  // the proposal and chat flows once the client chooses to engage.
  // Only the listed fields leave: a column added to the table later stays out until it is added here.
  const briefs = (data ?? []).map((row) => Object.fromEntries(
    Object.entries(row as Record<string, unknown>).filter(([key]) => FEED_FIELDS.has(key)),
  ));
  return NextResponse.json({ projects: await enrichProjects(briefs) });
}

const esperaDeSolicitud = (req: NextRequest) => NextResponse.json({ error: mensajeDeError(req, { es: "No se pudo guardar en este momento. Inténtelo de nuevo.", en: "It could not be saved right now. Please try again." }) }, { status: 503 });

const sinMovimiento = (r: { status?: string; updated_at?: string | null; created_at?: string }) => r.status === "open" && new Date(r.updated_at ?? r.created_at ?? "").getTime() < Date.now() - AUTO_CLOSE_DAYS * 86_400_000;

// Abiertas sin actividad por AUTO_CLOSE_DAYS → canceladas (el cliente puede volver
// a publicar). La llave del aviso lleva su último movimiento: dos lecturas a la vez
// avisan una vez, y si la vuelve a publicar y se cierra otra vez, se le avisa otra vez.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
async function autoCloseStale(admin: any, rows: any[]): Promise<any[]> {
  const cutoff = Date.now() - AUTO_CLOSE_DAYS * 24 * 60 * 60 * 1000;
  const quietas = rows.filter(sinMovimiento);
  if (quietas.length === 0) return rows;
  if (!(await settleArea("solicitudes", quietas.map((r) => String(r.id))))) return rows;
  // A proposal that arrived in that time is activity too. If it cannot be read, nothing is closed.
  const { data: recientes, error: errorRecientes } = await admin.from("proposals").select("project_id")
    .in("project_id", quietas.map((s) => s.id)).gte("created_at", new Date(cutoff).toISOString());
  if (errorRecientes) return rows;
  const conPropuesta = new Set(((recientes ?? []) as { project_id: string }[]).map((p) => p.project_id));
  const stale = quietas.filter((r) => !conPropuesta.has(r.id));
  if (stale.length === 0) return rows;
  const now = new Date().toISOString();
  await writeArea(["tableros", "solicitudes"], () => admin.from("projects").update({ status: "cancelled", updated_at: now }).in("id", stale.map((s) => s.id)));
  const notifications = stale.map((r) => ({
    llave: `solicitud:${r.id}:sin-movimiento:${r.updated_at ?? r.created_at}`,
    user_id: r.client_id,
    type: "project_cancelled",
    title: "Cerramos su solicitud por inactividad",
    message: `"${r.title}" llevaba ${AUTO_CLOSE_DAYS} días sin movimiento. Si todavía la necesita, puede volver a publicarla con un toque.`,
    data: { link: "/dashboard/profesional?tab=sent_projects", project_id: r.id, project_title: r.title, project_action: "auto_closed" },
  }));
  try {
    await avisar(admin, notifications);
  } catch (e) {
    console.error("[autoCloseStale] notify failed:", e);
  }
  for (const r of stale) { r.status = "cancelled"; r.updated_at = now; }
  return rows;
}

/** The client closed the request by the usual way: whoever sent a proposal, or was asked directly, stops waiting. Never throws. */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
async function avisarCierreDeSolicitud(admin: any, cierre: Cierre, puede: () => Promise<boolean>) {
  try {
    const [{ data: propuestas }, { data: solicitud }] = await Promise.all([
      admin.from("proposals").select("professional_id").eq("project_id", cierre.id).in("status", ["pending", "accepted"]),
      admin.from("projects").select("target_professional_id").eq("id", cierre.id).maybeSingle(),
    ]);
    await contarCierre(admin, cierre, [...(propuestas ?? []).map((p: { professional_id: string }) => p.professional_id), solicitud?.target_professional_id], puede);
  } catch (e) {
    console.error("[avisarCierreDeSolicitud]", e);
  }
}

type Vista = { status: string; title: string };
const anotarArchivada = (req: NextRequest, admin: ReturnType<typeof createAdminClient>, id: string, uid: string, antes: Vista) => auditUserAction(admin, req, {
  actorUserId: uid, actorRole: "client", action: "project.archive", entityTable: "projects", entityId: id, entityOwnerUserId: uid,
  beforeData: { status: antes.status, archived_by_client: false, title: antes.title }, afterData: { status: antes.status, archived_by_client: true, title: antes.title },
});
const anotarEstado = (req: NextRequest, admin: ReturnType<typeof createAdminClient>, id: string, uid: string, antes: Vista, status: string) => auditUserAction(admin, req, {
  actorUserId: uid, actorRole: "client", action: status === "open" ? "project.reopen" : "project.cancel", entityTable: "projects", entityId: id, entityOwnerUserId: uid,
  beforeData: { status: antes.status, title: antes.title }, afterData: { status, title: antes.title },
});

// Project status transitions:
//  - client: cancel/reopen their listing, confirm completion (action="confirm")
// Decisions on a project are the client's own listing actions, reversible where
// it makes sense; completion is two-sided (pro marks → client confirms).
export async function PATCH(req: NextRequest) {
  const body = await req.json();
  const { id, status, action } = body;
  if (!id) return NextResponse.json({ error: mensajeDeError(req, { es: "Datos inválidos", en: "Invalid data." }) }, { status: 400 });

  const supabase = await createClient();
  const user = await knownPerson(supabase);
  if (!user) return NextResponse.json({ error: mensajeDeError(req, { es: "No autorizado", en: "Sign in to continue." }) }, { status: 401 });
  const closed = await refuseClosed(user, req);
  if (closed) return closed;

  const uid = user.id;
  const admin = createAdminClient();

  // ── El cliente corrige lo que pidió ──────────────────────────────────────
  // Empleos y promociones se editan siempre; un proyecto no se editaba NUNCA:
  // una descripción con un dato equivocado obligaba a cancelar y volver a
  // publicar, perdiendo la fecha y a quien ya lo estaba mirando.
  //
  // Se toca solo lo que el cliente escribió: servicio, descripción y zona. El
  // estado, quién está elegido y las fechas no se tocan desde aquí —para eso
  // están las otras acciones—, y el título se vuelve a derivar del servicio y
  // la descripción, igual que al publicar, para que no se quede contando otra
  // cosa.
  if (action === "edit") {
    const primero = areaWrite("solicitudes") ? await import("@/lib/projects/editar-primero") : null, vista = await primero?.paraEditar(String(id), uid) ?? null;
    const noAutorizado = () => NextResponse.json({ error: mensajeDeError(req, { es: "No autorizado.", en: "You don't have permission to do this." }) }, { status: 403 });
    const leer = async () => (await admin
      .from("projects")
      .select("client_id, status, title, description, category_id, provincia_id, canton_id")
      .eq("id", id)
      .maybeSingle()).data;
    let project = vista ?? await leer();
    if (!project || project.client_id !== uid) return noAutorizado();

    const categoryId = typeof body.categoryId === "string" ? body.categoryId.trim() : "";
    const description = typeof body.description === "string" ? body.description.trim().slice(0, PROJECT_DESCRIPTION_MAX_LENGTH) : "";
    if (!categoryId) return NextResponse.json({ error: mensajeDeError(req, { es: "Elija el servicio que necesita.", en: "Choose the service you need." }) }, { status: 400 });
    // Una solicitud guiada (650) ya dice qué hay que hacer con sus respuestas: ahí la descripción es "algo más".
    const { data: modo } = vista ? { data: vista } : await admin.from("projects").select("contact_mode").eq("id", id).maybeSingle();
    const guiada = (modo as { contact_mode?: string } | null)?.contact_mode === "proposals";
    if (!description && !guiada) return NextResponse.json({ error: mensajeDeError(req, { es: "Cuéntenos qué hay que hacer.", en: "Tell us what needs doing." }) }, { status: 400 });

    // The number professionals get is the one of the account (project-lead): correcting it here corrects it there.
    const telefono = typeof body.phone === "string" && body.phone.trim() ? body.phone.replace(/[^\d+]/gu, "").trim() : null;
    if (telefono !== null && telefono.replace(/\D/gu, "").length < 8) return NextResponse.json({ error: mensajeDeError(req, { es: "Necesitamos su WhatsApp para que le puedan responder.", en: "We need your WhatsApp so they can answer you." }), field: "phone" }, { status: 400 });
    if (telefono !== null && pareceFijoDeCostaRica(telefono)) return NextResponse.json({ error: mensajeDeError(req, { es: "Ese número parece de teléfono fijo. Escriba un celular con WhatsApp para que le puedan escribir.", en: "That looks like a landline. Enter a mobile number with WhatsApp so professionals can reach you." }), field: "phone" }, { status: 400 });

    // The answers, the photos and another service go only by the usual way: the note that D1 sends (901) carries the text and the place.
    const conRespuestas = guiada && body.guidedAnswers !== undefined, conFotos = guiada && body.photoUrls !== undefined;
    const porDentro = conRespuestas || conFotos || (guiada && categoryId !== project.category_id);
    const guiados: { guided_answers?: Record<string, string>; photo_urls?: string[] } = {};
    if (porDentro) {
      if (!(await settleArea("solicitudes", [String(id)]))) return esperaDeSolicitud(req);
      const { data: fila, error: sinLeer } = await admin.from("projects").select("client_id, status, title, description, category_id, provincia_id, canton_id, guided_answers, photo_urls, target_professional_id").eq("id", id).maybeSingle();
      if (sinLeer) return respuestaDeFallo(req, "projects", sinLeer);
      if (!fila || fila.client_id !== uid) return noAutorizado();
      project = fila;
      const otroServicio = categoryId !== fila.category_id;
      if (otroServicio) {
        if (!acceptsRequests(categoryId)) return NextResponse.json({ error: mensajeDeError(req, { es: "Esta categoría no recibe solicitudes. Para restaurantes y otros negocios, búsquelos en el directorio.", en: "This category does not take requests. For restaurants and other businesses, find them in the directory." }), code: "categoria_sin_solicitudes" }, { status: 400 });
        // Whoever answered did it for this service, and one asked to a single professional is about theirs.
        const { count, error: sinContar } = await admin.from("proposals").select("id", { count: "exact", head: true }).eq("project_id", id).is("withdrawn_at", null);
        if (sinContar) return respuestaDeFallo(req, "projects", sinContar);
        if (fila.target_professional_id || (count ?? 0) > 0) return NextResponse.json({ error: mensajeDeError(req, { es: "Esta solicitud ya tiene respuestas para ese servicio. Para pedir otro, publique una solicitud nueva.", en: "This request already has answers for that service. To ask for another one, publish a new request." }), code: "servicio_fijo" }, { status: 409 });
      }
      if (conRespuestas || otroServicio) {
        guiados.guided_answers = cleanGuidedAnswers(categoryId, body.guidedAnswers);
        if (missingGuidedAnswers(categoryId, guiados.guided_answers).length > 0) return NextResponse.json({ error: mensajeDeError(req, { es: "Conteste las preguntas de la solicitud.", en: "Answer the request questions." }), code: "faltan_respuestas" }, { status: 400 });
      }
      // One that was already there stays, also if it was uploaded in another way.
      if (conFotos) {
        const tenia = new Set(Array.isArray(fila.photo_urls) ? fila.photo_urls as string[] : []);
        const suyas = new Set(cleanRequestPhotoUrls(body.photoUrls, uid));
        guiados.photo_urls = [...new Set((Array.isArray(body.photoUrls) ? body.photoUrls : []) as unknown[])].filter((u): u is string => typeof u === "string" && (tenia.has(u) || suyas.has(u))).slice(0, REQUEST_PHOTOS_MAX);
      }
    }

    const provinciaId = typeof body.provinciaId === "string" && body.provinciaId ? body.provinciaId : null;
    const cantonId = typeof body.cantonId === "string" && body.cantonId ? body.cantonId : null;
    const cambios = {
      category_id: categoryId,
      description,
      title: description ? deriveTitle(getCategoryLabel(categoryId), description)
        : guiados.guided_answers ? limitarSinCortarPalabras(titleFromAnswers(getCategoryLabel(categoryId), categoryId, guiados.guided_answers), PROJECT_TITLE_MAX_LENGTH) : project.title,
      provincia_id: provinciaId,
      canton_id: cantonId,
    };
    const updated_at = new Date().toISOString();
    if (porDentro || !vista || !await primero!.editarPrimero(String(id), uid, vista, cambios)) {
      if (vista && !porDentro) {
        // The database decides: whose it is, and what it said, as it is there.
        project = await leer();
        if (!project || project.client_id !== uid) return noAutorizado();
        if (!description) cambios.title = project.title;
      }
      const { error } = await writeArea(["tableros", "solicitudes"], () => admin.from("projects").update({ ...cambios, ...guiados, updated_at }).eq("id", id));
      if (error) return respuestaDeFallo(req, "projects", error);
      await (await import("@/lib/projects/editar-primero")).olvidarEdicion(String(id));
    }
    if (telefono !== null) {
      const { error } = await admin.from("profiles").update({ phone: telefono }).eq("id", uid);
      if (error) return respuestaDeFallo(req, "projects", error);
      const { data: suya } = await writeArea(["tableros", "solicitudes"], () => admin.from("projects").update({ client_phone_snapshot: telefono }).eq("id", id).select("client_email_snapshot").maybeSingle());
      await refreshAreas("propia");
      // The encrypted base must not give the old one until its copy of the minute.
      await forgetRequest(await contactEnv(), openAsker(uid), String(id)).catch((e) => console.error("[contact] forget", e instanceof Error ? e.name : "failed"));
      await keepContact(uid, String(id), { phone: telefono, email: (suya as { client_email_snapshot?: string | null } | null)?.client_email_snapshot ?? null });
    }
    const antes = project as Record<string, unknown>;
    // The database keeps the answers in another order.
    const igualado = (v: unknown) => JSON.stringify(v && typeof v === "object" && !Array.isArray(v) ? Object.entries(v).sort(([a], [b]) => a.localeCompare(b)) : v ?? null);
    if (guiada && (Object.keys(guiados).some((k) => igualado(antes[k]) !== igualado(guiados[k as keyof typeof guiados]))
      || (["category_id", "description", "provincia_id", "canton_id"] as const).some((k) => (antes[k] || null) !== (cambios[k] || null)))) {
      await contarCambio(admin, { id: String(id), title: String(cambios.title ?? ""), que: "editada", cuando: updated_at }, () => puedeVolverAAvisar(uid, `solicitud-editada:${id}`));
    }
    await auditUserAction(admin, req, {
      actorUserId: uid,
      actorRole: "client",
      action: "project.edit",
      entityTable: "projects",
      entityId: id,
      entityOwnerUserId: project.client_id,
      beforeData: { title: project.title, description: project.description, category_id: project.category_id, provincia_id: project.provincia_id, canton_id: project.canton_id },
      afterData: { ...cambios, updated_at, ...(guiados.guided_answers ? { guided_answers: guiados.guided_answers } : {}), ...(guiados.photo_urls ? { photos: guiados.photo_urls.length } : {}), ...(telefono !== null ? { phone_changed: true } : {}) },
    });
    return NextResponse.json({ success: true });
  }

  // ── El dueño saca su proyecto viejo al tablero público ──────────────────
  // Los publicados antes del 15-sep nacieron con el permiso en `false`: se
  // publicaron bajo otra regla —solo los veían los profesionales de su
  // oficio— y nadie aceptó un tablero público. Quedaban «activos» en el panel
  // sin que nadie pudiera verlos, así que el panel lo dice y ofrece este
  // botón. Solo lo enciende quien lo publicó, y solo si sigue abierto.
  if (action === "publicar_en_tablero") {
    const { data: project } = await admin.from("projects").select("client_id, status, title, target_professional_id").eq("id", id).maybeSingle();
    if (!project || project.client_id !== uid) return NextResponse.json({ error: mensajeDeError(req, { es: "No autorizado.", en: "You don't have permission to do this." }) }, { status: 403 });
    if (project.status !== "open") return NextResponse.json({ error: mensajeDeError(req, { es: "Solo una solicitud abierta sale al tablero.", en: "Only an open request can show on the board." }) }, { status: 409 });
    // Asked privately to one professional: it is never shown to everybody.
    if (project.target_professional_id) return NextResponse.json({ error: mensajeDeError(req, { es: "Esta solicitud es privada para un solo profesional.", en: "This request is private, for one professional only." }) }, { status: 409 });
    const { error } = await writeArea(["tableros", "solicitudes"], () => admin.from("projects").update({ allow_direct_contact: true }).eq("id", id));
    if (error) return respuestaDeFallo(req, "projects", error);
    await auditUserAction(admin, req, {
      actorUserId: uid,
      actorRole: "client",
      action: "project.publicar_en_tablero",
      entityTable: "projects",
      entityId: id,
      entityOwnerUserId: project.client_id,
      beforeData: { allow_direct_contact: false, title: project.title },
      afterData: { allow_direct_contact: true, title: project.title },
    });
    return NextResponse.json({ success: true });
  }

  if (action === "archive") {
    const archivada = areaWrite("solicitudes") ? await (await import("@/lib/projects/cerrar-primero")).cerrarPrimero(admin, { id: String(id), userId: uid, que: "archivar", puede: async () => false }) : null;
    if (archivada) {
      await anotarArchivada(req, admin, String(id), uid, archivada);
      return NextResponse.json({ success: true });
    }
    // Closed a moment ago in D1, and still on its way: it is closed there before it is looked at. If D1 does not say, the database decides alone.
    if (!(await settleArea("solicitudes", [String(id)], true))) return esperaDeSolicitud(req);
    const { data: project } = await admin.from("projects").select("client_id, status, title").eq("id", id).maybeSingle();
    if (!project || project.client_id !== uid) return NextResponse.json({ error: mensajeDeError(req, { es: "No autorizado.", en: "You don't have permission to do this." }) }, { status: 403 });
    if (project.status !== "cancelled") return NextResponse.json({ error: mensajeDeError(req, { es: "Solo puede archivar solicitudes canceladas.", en: "You can only archive closed requests." }) }, { status: 409 });
    const { error } = await writeArea(["tableros", "solicitudes"], () => admin.from("projects").update({ archived_by_client: true }).eq("id", id));
    if (error) return respuestaDeFallo(req, "projects", error);
    await anotarArchivada(req, admin, id, uid, project);
    return NextResponse.json({ success: true });
  }

  // ── Client closes the request: "Ya lo resolví" (+ optionally who helped) ──
  // ── El cliente elige con quién sigue, SIN cerrar la solicitud ────────────
  // Antes solo se podía elegir al marcarla resuelta, así que un profesional
  // elegido siempre tenía el proyecto ya cerrado: nunca llegaba a cotizar ni a
  // coordinar desde el app.
  // CHOOSE / RESOLVE / WORK_DONE / CONFIRM: se retiraron con las propuestas.
  // Un proyecto ya no tiene profesional aceptado —se contesta por WhatsApp,
  // como un empleo o una promocion—, asi que no hay a quien elegir, nada que
  // marcar como realizado y nada que confirmar. Las columnas siguen en la base
  // con lo que ya se escribio; simplemente nadie vuelve a escribirlas.

  // ── Client status changes (cancel / reopen) ─────────────────────────────
  const allowed = ["open", "cancelled"];
  if (!allowed.includes(status)) {
    return NextResponse.json({ error: mensajeDeError(req, { es: "Estado inválido", en: "Invalid status." }) }, { status: 400 });
  }
  // Counted once, by whichever way it is closed.
  let cabe: Promise<boolean> | undefined;
  const puede = () => (cabe ??= puedeVolverAAvisar(uid, `solicitud-cerrada:${id}`));
  if (status === "cancelled" && areaWrite("solicitudes")) {
    const cerrada = await (await import("@/lib/projects/cerrar-primero")).cerrarPrimero(admin, { id: String(id), userId: uid, que: "cerrar", puede });
    if (cerrada) {
      await anotarEstado(req, admin, String(id), uid, cerrada, status);
      return NextResponse.json({ success: true });
    }
  }
  // What D1 saved first for this request is in the database before it is looked at. Closing goes on in any case: a proposal that arrives later is refused there (855).
  const alDia = await settleArea("solicitudes", [String(id)]);
  if (!alDia && status === "open") return esperaDeSolicitud(req);
  // Authorize against the row, then persist with the service-role client (an
  // RLS-bound update could silently affect 0 rows, like the bookings bug).
  const { data: ownRow } = await admin.from("projects").select("client_id, status, title, updated_at").eq("id", id).maybeSingle();
  if (!ownRow || ownRow.client_id !== uid) return NextResponse.json({ error: mensajeDeError(req, { es: "No autorizado.", en: "You don't have permission to do this." }) }, { status: 403 });
  if (status === "open") await (await import("@/lib/projects/cerrar-primero")).olvidarCierre(String(id));
  // CERRADO ES CERRADO, venga de donde venga. Antes solo se podia volver a
  // publicar un proyecto «cancelado»: los «completed» de la epoca de las
  // propuestas se quedaban sin salida y su fila del panel sin menu, mientras
  // un empleo cerrado siempre se puede republicar. Ahora las tres secciones se
  // comportan igual.
  if (status === "open" && ownRow.status !== "cancelled" && ownRow.status !== "completed") {
    return NextResponse.json({ error: mensajeDeError(req, { es: "Esta solicitud ya está publicada.", en: "This request is already published." }) }, { status: 409 });
  }
  if (status === "open") {
    // The proposals it already had stay, waiting for an answer again: closing and publishing again lost them without warning.
    await writeArea("solicitudes", () => admin.from("proposals").update({ status: "pending" }).eq("project_id", id).in("status", ["accepted", "declined"]).is("withdrawn_at", null));
  }
  // An edit that is still on its way lands only on the revision it saw (901): this closing leaves it as it is, so that the words are not lost.
  const patch: Record<string, unknown> = { status, ...(alDia ? { updated_at: new Date().toISOString() } : {}) };
  if (status === "open") {
    patch.accepted_professional_id = null;
    patch.work_done_at = null;
    patch.completed_at = null;
    patch.archived_by_client = false;
  }
  const { error } = await writeArea(["tableros", "solicitudes"], () => admin.from("projects").update(patch).eq("id", id));
  if (error) return respuestaDeFallo(req, "projects", error);
  await anotarEstado(req, admin, id, uid, ownRow, status);
  // Their proposal waits again: they do not find out by chance.
  if (status === "open") await contarCambio(admin, { id: String(id), title: String(ownRow.title ?? ""), que: "reabierta", cuando: String(patch.updated_at ?? new Date().toISOString()) }, () => puedeVolverAAvisar(uid, `solicitud-reabierta:${id}`));
  if (status === "cancelled" && ownRow.status !== "cancelled") await avisarCierreDeSolicitud(admin, { id, title: String(ownRow.title ?? ""), revision: String(ownRow.updated_at ?? "") }, puede);
  return NextResponse.json({ success: true });
}

// Client deletes their own project.
export async function DELETE(req: NextRequest) {
  const { searchParams } = new URL(req.url);
  const id = searchParams.get("id");
  if (!id) return NextResponse.json({ error: mensajeDeError(req, { es: "Falta el id", en: "The id is missing." }) }, { status: 400 });

  const supabase = await createClient();
  const user = await knownPerson(supabase);
  if (!user) return NextResponse.json({ error: mensajeDeError(req, { es: "No autorizado", en: "Sign in to continue." }) }, { status: 401 });
  const closed = await refuseClosed(user, req);
  if (closed) return closed;

  const admin = createAdminClient();
  if (!(await settleArea("solicitudes", [id]))) return esperaDeSolicitud(req);
  // Authorize against the row, then delete with the service-role client — the
  // RLS-bound delete could silently affect 0 rows (same class as the bookings bug).
  const { data: ownRow } = await admin.from("projects").select("client_id, status, title").eq("id", id).maybeSingle();
  if (!ownRow) return NextResponse.json({ success: true }); // already gone
  if (ownRow.client_id !== user.id) return NextResponse.json({ error: mensajeDeError(req, { es: "No autorizado.", en: "You don't have permission to do this." }) }, { status: 403 });
  // Igual que en Empleos y Promociones: se borra lo que ya esta cerrado, sea
  // porque se cerro o porque se dio por terminado en su dia. Lo publicado no,
  // que para eso esta «Cerrar proyecto».
  if (ownRow.status !== "cancelled" && ownRow.status !== "completed") {
    return NextResponse.json({ error: mensajeDeError(req, { es: "Primero cierre la solicitud.", en: "Close the request first." }) }, { status: 409 });
  }

  // Las propuestas historicas se van con el proyecto (por si la FK no fuera
  // ON DELETE CASCADE).
  await writeArea("solicitudes", () => admin.from("proposals").delete().eq("project_id", id));
  const { error } = await writeArea(["tableros", "solicitudes"], () => admin.from("projects").delete().eq("id", id));
  if (error) return respuestaDeFallo(req, "projects", error);
  // Its encrypted contact goes too. If it cannot be erased now, the copy of the next minute does it (931).
  await forgetRequest(await contactEnv(), openAsker(user.id), id).catch((e) => console.error("[contact] forget", e instanceof Error ? e.name : "failed"));
  await auditUserAction(admin, req, {
    actorUserId: user.id,
    actorRole: "client",
    action: "project.delete",
    entityTable: "projects",
    entityId: id,
    entityOwnerUserId: ownRow.client_id,
    beforeData: { status: ownRow.status, title: ownRow.title },
    afterData: { deleted: true },
  });
  return NextResponse.json({ success: true });
}
