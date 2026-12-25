import { respuestaDeFallo } from "@/lib/api-failure";
import { recordServiceContact } from "@/lib/analytics/growth-server";
import { formatPersonDisplayName } from "@/lib/display-name";
import { qualifiesServiceContact } from "@/lib/analytics/growth-contract";
import { NextRequest, NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { safeGetUser } from "@/lib/supabase/get-user";
import { enforceRateLimit } from "@/lib/rate-limit";
import { nombreDeSaludo } from "@/lib/nombres";
import { createAdminClient } from "@/lib/supabase/admin";
import { getWhatsAppLink } from "@/lib/utils";
import { limitTrimmedText } from "@/lib/text-limits";
import { contactCookieValue, hashContactToken, setContactCookie } from "@/lib/contact-followup";
import { invitarAResenaAhora } from "@/lib/notifications/invitar-ahora";
import { CONTACT_PAUSED_TEXT } from "@/lib/contact/no-response";
import { contactPaused } from "@/lib/contact/no-response-server";
import { despuesDeResponder } from "@/lib/after-response";
import { refreshAreas } from "@/lib/data-d1";

// A los 3 días (eran 5): ver contact/follow-up/route.ts.
const FOLLOW_UP_DELAY_MS = 3 * 24 * 60 * 60 * 1000;

type ProfessionalContact = {
  id: string;
  profile_id: string;
  whatsapp?: string | null;
  business_name?: string | null;
  profiles?: { full_name?: string | null } | { full_name?: string | null }[] | null;
};

type ClientProfile = { full_name?: string | null; phone?: string | null };
type ProjectContactRow = {
  id: string;
  client_id?: string | null;
  title?: string | null;
  profiles?: ClientProfile | ClientProfile[] | null;
};
type ProposalContactRow = {
  id: string;
  professional_id?: string | null;
  project_id?: string | null;
  professionals?: ProfessionalContact | ProfessionalContact[] | null;
  projects?: ProjectContactRow | ProjectContactRow[] | null;
};

function firstRelated<T>(value: T | T[] | null | undefined): T | null {
  if (Array.isArray(value)) return value[0] ?? null;
  return value ?? null;
}

/** El nombre para saludar y si es el de un negocio (ahí no se recorta). */
function profileName(row: ProfessionalContact | null | undefined): { nombre: string | null; esNegocio: boolean } {
  const profile = firstRelated(row?.profiles);
  const negocio = (row?.business_name ?? "").trim();
  if (negocio) return { nombre: negocio, esNegocio: true };
  return { nombre: profile?.full_name || null, esNegocio: false };
}

function defaultMessage(locale: string, recipientName?: string | null, contextTitle?: string | null, esNegocio = false, intent?: string | null) {
  const name = nombreDeSaludo(recipientName, esNegocio);
  const context = contextTitle?.trim();
  // Postularse no es «coordinar un servicio»: se dice a qué vacante y se
  // pregunta algo que obliga a contestar. No se promete un archivo adjunto —
  // mucha gente de oficio no tiene un currículum en el teléfono— pero se ofrece.
  if (intent === "job" && context) {
    return locale === "en"
      ? `Hi${name ? ` ${name}` : ""}, I am interested in the "${context}" opening you posted on ContrataCR. Is it still available? I can send you my resume.`
      : `Hola${name ? ` ${name}` : ""}, me interesa la vacante de "${context}" que publicó en ContrataCR. ¿Sigue disponible? Le puedo enviar mi currículum.`;
  }
  // Un mensaje que la persona podría haber escrito: saluda, dice de dónde
  // viene y pide algo concreto. El anterior decía «vi tu información», que no
  // significa nada, y no pedía nada.
  if (locale === "en") {
    return context
      ? `Hi${name ? ` ${name}` : ""}, I saw "${context}" on ContrataCR. Could you tell me more?`
      : `Hi${name ? ` ${name}` : ""}, I saw your service on ContrataCR. Could you tell me more?`;
  }
  return context
    ? `Hola${name ? ` ${name}` : ""}, vi "${context}" en ContrataCR y me gustaría coordinar. ¿Me puede dar más información?`
    : `Hola${name ? ` ${name}` : ""}, vi su servicio en ContrataCR y me gustaría coordinar. ¿Me puede dar más información?`;
}

async function currentUserId() {
  const supabase = await createClient();
  const user = await safeGetUser(supabase);
  return user?.id ?? null;
}

export async function POST(req: NextRequest) {
  // Mismo tope que la revelación de contacto: suficiente para una casa o una
  // oficina, insuficiente para llevarse la lista.
  const limitado = await enforceRateLimit(req, "contacto-whatsapp", 15, 3_600_000);
  if (limitado) return limitado;
  const body = await req.json().catch(() => ({}));
  const professionalId = String(body.professionalId ?? "");
  const proposalId = String(body.proposalId ?? "");
  const locale = String(body.locale ?? "es") === "en" ? "en" : "es";
  const contextTitle = limitTrimmedText(body.contextTitle, 160);
  const intent = String(body.intent ?? "") || null;
  // Una postulación por WhatsApp lleva las respuestas y la nota (30-nov-2026):
  // cabe en 1500; lo demás sigue en 700.
  const initialMessage = limitTrimmedText(body.initialMessage, intent === "job" ? 1500 : 1000);
  const userId = await currentUserId();
  // Sin cuenta TAMBIÉN se contacta: el muro costaba tres de cada cuatro
  // contactos y no traía registros. Quien no tiene sesión ya dejó su nombre y
  // su teléfono en /api/contact/invitado, así que el profesional sabe quién lo
  // busca; y el número de nadie viaja en el listado, que es por donde se raspa.
  const db = createAdminClient();

  let phone: string | null = null;
  let recipientName: string | null = null;
  let esNegocio = false;
  let targetProfessionalId: string | null = null;
  let isProfessionalContactingClient = false;
  let selfContact = false;
  let productContact = false;

  if (proposalId) {
    const { data: proposal, error } = await db
      .from("proposals")
      .select("id, status, professional_id, project_id, professionals(id, profile_id, whatsapp, business_name, profiles(full_name)), projects(id, client_id, title, profiles:client_id(full_name, phone))")
      .eq("id", proposalId)
      .maybeSingle();
    if (error) return respuestaDeFallo(req, "contact/whatsapp-link", error);

    const proposalRow = proposal as ProposalContactRow | null;
    const professional = firstRelated(proposalRow?.professionals);
    const project = firstRelated(proposalRow?.projects);
    const clientProfile = firstRelated(project?.profiles);
    if (!proposal || !professional || !project) return NextResponse.json({ error: "Propuesta no encontrada." }, { status: 404 });

    if (userId && userId === professional.profile_id) {
      // El teléfono del cliente solo llega al profesional que el cliente ELIGIÓ (migración 650). Una propuesta
      // pendiente o rechazada no abre su WhatsApp.
      if ((proposal as { status?: string }).status !== "accepted") {
        return NextResponse.json({ error: { es: "El cliente comparte su WhatsApp cuando elige una propuesta.", en: "The client shares their WhatsApp when they choose a proposal." }[locale] }, { status: 403 });
      }
      isProfessionalContactingClient = true;
      phone = clientProfile?.phone ?? null;
      recipientName = clientProfile?.full_name ?? null;
    } else {
      targetProfessionalId = professional.id;
      phone = professional.whatsapp ?? null;
      ({ nombre: recipientName, esNegocio } = profileName(professional));
    }
  } else if (professionalId) {
    const { data: professional, error } = await db
      .from("professionals")
      .select("id, profile_id, whatsapp, business_name, profiles(full_name)")
      .eq("id", professionalId)
      .maybeSingle();
    if (error) return respuestaDeFallo(req, "contact/whatsapp-link", error);
    if (!professional) return NextResponse.json({ error: "Profesional no encontrado." }, { status: 404 });

    const professionalRow = professional as ProfessionalContact;
    targetProfessionalId = professionalRow.id;
    selfContact = userId === professionalRow.profile_id;
    phone = professionalRow.whatsapp ?? null;
    ({ nombre: recipientName, esNegocio } = profileName(professionalRow));
  } else if (/^[0-9a-f-]{36}$/i.test(String(body.jobId ?? ""))) {
    // Un empleo publicado por un CLIENTE (migración 775): no hay profesional;
    // se escribe al WhatsApp de la vacante o, si no tiene, al del perfil de empleador.
    const { data: empleo } = await db
      .from("job_posts")
      .select("id, contact_whatsapp, employer_profiles!job_posts_employer_profile_id_fkey(profile_id, display_name, whatsapp)")
      .eq("id", String(body.jobId))
      .eq("status", "published")
      .not("employer_profile_id", "is", null)
      .maybeSingle();
    const empleador = firstRelated((empleo as { employer_profiles?: { profile_id?: string; display_name?: string; whatsapp?: string | null } | { profile_id?: string; display_name?: string; whatsapp?: string | null }[] | null } | null)?.employer_profiles);
    if (!empleo || !empleador) return NextResponse.json({ error: "Empleo no encontrado." }, { status: 404 });
    selfContact = userId === empleador.profile_id;
    phone = empleador.whatsapp ?? null;
    recipientName = empleador.display_name ?? null;
    esNegocio = true;
  }

  // The contact rests (no-response.ts): a page left open gets the same neutral text. A proposal already received and an
  // application to a job are not a new client asking for a service: they go on.
  if (targetProfessionalId && !proposalId && !selfContact && !isProfessionalContactingClient && !body.jobId && intent !== "job" && await contactPaused(targetProfessionalId)) {
    return NextResponse.json({ error: CONTACT_PAUSED_TEXT[locale], paused: true }, { status: 409 });
  }

  // Una vacante o una promoción pueden tener su propio WhatsApp: ese manda
  // sobre el de la cuenta (migración 209). Si la columna aún no existe, se
  // sigue con el del perfil.
  const publicacionId = String(body.jobId ?? body.offerId ?? "");
  if (publicacionId && /^[0-9a-f-]{36}$/i.test(publicacionId)) {
    const tabla = body.jobId ? "job_posts" : "professional_offers";
    const { data: publicacion, error: errorPublicacion } = await db
      .from(tabla)
      .select("contact_whatsapp")
      .eq("id", publicacionId)
      .maybeSingle();
    if (!errorPublicacion) {
      const propio = String((publicacion as { contact_whatsapp?: string | null } | null)?.contact_whatsapp ?? "").trim();
      if (propio) phone = propio;
    }
  }

  if (!phone) {
    return NextResponse.json({ error: locale === "en" ? "No WhatsApp number is available." : "No hay un número de WhatsApp disponible." }, { status: 404 });
  }

  if (body.offerId) {
    const { data: offer } = await db.from("professional_offers").select("offer_type,professional_id").eq("id",String(body.offerId)).maybeSingle();
    productContact = !offer || offer.offer_type !== "service_offer" || offer.professional_id !== targetProfessionalId;
  }
  const message = initialMessage || defaultMessage(locale, recipientName, contextTitle, esNegocio, intent);
  const token = contactCookieValue(req);
  let contactId: string | null = null;

  // Escribirle a quien publicó un EMPLEO es postularse, no contratar: a esa
  // persona no se le pregunta después si «contrató» al empleador. Eran 277 de
  // 372 seguimientos (8-oct-2026).
  if (targetProfessionalId && qualifiesServiceContact({ jobId: body.jobId,intent,self: selfContact,contactingClient: isProfessionalContactingClient,product: productContact })) {
    const tokenHash = hashContactToken(token);
    const recentSince = new Date(Date.now() - 7 * 24 * 60 * 60 * 1000).toISOString();
    let recentQuery = db
      .from("whatsapp_contact_followups")
      .select("id")
      .eq("professional_id", targetProfessionalId)
      .eq("contact_method", "whatsapp")
      .gte("contacted_at", recentSince)
      .in("status", ["contacted", "hire_intent"])
      .order("contacted_at", { ascending: false })
      .limit(1);
    recentQuery = contextTitle ? recentQuery.eq("service_name", contextTitle) : recentQuery.is("service_name", null);
    recentQuery = userId
      ? recentQuery.eq("client_id", userId)
      : recentQuery.eq("anonymous_token_hash", tokenHash).is("client_id", null);
    const { data: recent, error: recentError } = await recentQuery.maybeSingle();
    if (recentError) {
      console.error("[whatsapp-followup] recent lookup failed:", recentError.message);
    }

    if (recent?.id) {
      contactId = recent.id;
      const { error: updateError } = await db
        .from("whatsapp_contact_followups")
        .update({
          follow_up_at: new Date(Date.now() + FOLLOW_UP_DELAY_MS).toISOString(),
          status: "contacted",
          responded_at: null,
          updated_at: new Date().toISOString(),
        })
        .eq("id", recent.id);
      if (updateError) {
        console.error("[whatsapp-followup] reschedule failed:", updateError.message);
      }
    } else {
      const { data: inserted, error: insertError } = await db.from("whatsapp_contact_followups").insert({
        professional_id: targetProfessionalId,
        client_id: userId,
        anonymous_token_hash: userId ? null : tokenHash,
        professional_name: (esNegocio ? recipientName : formatPersonDisplayName(recipientName ?? "")) || (locale === "en" ? "Professional" : "Profesional"),
        service_name: contextTitle || null,
        contact_method: "whatsapp",
        follow_up_at: new Date(Date.now() + FOLLOW_UP_DELAY_MS).toISOString(),
      }).select("id").single();
      if (insertError) {
        console.error("[whatsapp-followup] insert failed:", insertError.message);
      }
      contactId = inserted?.id ?? null;
    }
    // La pregunta sale en tres días: la copia no hace esperar a quien va a escribir.
    despuesDeResponder(refreshAreas("seguimientos"), "contact/follow-up copy");
  }

  await invitarAResenaAhora(userId);
  const metaConversion = targetProfessionalId && qualifiesServiceContact({ jobId: body.jobId,intent,self: selfContact,contactingClient: isProfessionalContactingClient,product: productContact })
    ? await recordServiceContact(req,targetProfessionalId,userId) : null;
  const response = NextResponse.json({ href: getWhatsAppLink(phone, message), contactId, metaConversion });
  setContactCookie(response, token);
  return response;
}
