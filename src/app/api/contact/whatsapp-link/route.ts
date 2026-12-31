import { respuestaDeFallo } from "@/lib/api-failure";
import { recordServiceContact } from "@/lib/analytics/growth-server";
import { formatPersonDisplayName } from "@/lib/display-name";
import { qualifiesServiceContact } from "@/lib/analytics/growth-contract";
import { NextRequest, NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { knownPerson } from "@/lib/supabase/get-user";
import { enforceRateLimit } from "@/lib/rate-limit";
import { nombreDeSaludo } from "@/lib/nombres";
import { createAdminClient } from "@/lib/supabase/admin";
import { getWhatsAppLink } from "@/lib/utils";
import { limitTrimmedText } from "@/lib/text-limits";
import { contactCookieValue, hashContactToken, setContactCookie } from "@/lib/contact-followup";
import { invitarAResenaAhora } from "@/lib/notifications/invitar-ahora";
import { CONTACT_PAUSED_TEXT } from "@/lib/contact/no-response";
import { contactPaused } from "@/lib/contact/no-response-server";
import { contactEnv, readAccounts } from "@/lib/contact/door";
import { publicationOpen, UNAVAILABLE_TEXT } from "@/lib/contact/unavailable";
import { crTodayISO } from "@/lib/time-cr";
import { personaDelSeguimiento } from "@/lib/contact/seguimientos-copia";
import { contactosMandanEnD1, registrarContacto } from "@/lib/contact/seguimientos-escritura";
import { autorNoDisponible } from "@/lib/jobs/empleador";

type ProfessionalContact = {
  id: string;
  profile_id: string;
  whatsapp?: string | null;
  business_name?: string | null;
  is_banned?: boolean | null;
  profiles?: ProfessionalPerson | ProfessionalPerson[] | null;
};
type ProfessionalPerson = { full_name?: string | null; is_disabled?: boolean | null };

type ClientProfile = { full_name?: string | null };
type ProjectContactRow = {
  id: string;
  client_id?: string | null;
  title?: string | null;
  status?: string | null;
  accepted_professional_id?: string | null;
  profiles?: ClientProfile | ClientProfile[] | null;
};
type ProposalContactRow = {
  id: string;
  professional_id?: string | null;
  project_id?: string | null;
  professionals?: ProfessionalContact | ProfessionalContact[] | null;
  projects?: ProjectContactRow | ProjectContactRow[] | null;
};

type ClientEmployer = { id?: string; profile_id?: string; display_name?: string; profiles?: ProfessionalPerson | ProfessionalPerson[] | null };
type ClientJobRow = { status?: string | null; application_deadline?: string | null; contact_whatsapp?: string | null; employer_profiles?: ClientEmployer | ClientEmployer[] | null };
const UUID = /^[0-9a-f-]{36}$/i;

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
  const user = await knownPerson(supabase);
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
  // The number of a client's job, already read with it.
  let clientJobNumber: string | null | undefined;
  const jobId = String(body.jobId ?? ""), offerId = String(body.offerId ?? "");
  const unavailable = (why: keyof typeof UNAVAILABLE_TEXT, status = 404) => NextResponse.json({ error: UNAVAILABLE_TEXT[why][locale], unavailable: true }, { status, headers: { "Cache-Control": "no-store" } });

  if (proposalId) {
    const { data: proposal, error } = await db
      .from("proposals")
      .select("id, status, professional_id, project_id, professionals(id, profile_id, business_name, is_banned, profiles(full_name, is_disabled)), projects(id, client_id, title, status, accepted_professional_id, profiles:client_id(full_name))")
      .eq("id", proposalId)
      .maybeSingle();
    if (error) return respuestaDeFallo(req, "contact/whatsapp-link", error);

    const proposalRow = proposal as ProposalContactRow | null;
    const professional = firstRelated(proposalRow?.professionals);
    const project = firstRelated(proposalRow?.projects);
    const clientProfile = firstRelated(project?.profiles);
    if (!proposal || !professional || !project) return NextResponse.json({ error: "Propuesta no encontrada." }, { status: 404 });

    if (userId && userId === professional.profile_id) {
      // Anybody may ask for the number of a professional, without an account; the one of a client is only for an open account that is not suspended (project-lead).
      if (professional.is_banned) return unavailable("suspended", 403);
      if (firstRelated(professional.profiles)?.is_disabled) return unavailable("closed", 403);
      // El teléfono del cliente solo llega al profesional que el cliente ELIGIÓ (migración 650). Una propuesta
      // pendiente o rechazada no abre su WhatsApp.
      if ((proposal as { status?: string }).status !== "accepted") {
        return NextResponse.json({ error: { es: "El cliente comparte su WhatsApp cuando elige una propuesta.", en: "The client shares their WhatsApp when they choose a proposal." }[locale] }, { status: 403 });
      }
      // Chosen, and the request goes on with them: the same as /api/contact/project-lead. Closed, or given to somebody else, no longer.
      if (project.status !== "in_progress" || project.accepted_professional_id !== professional.id) return unavailable("request", 403);
      // Here it is the client who is written to: a job or a promotion is not part of it, and the number is not even read.
      if (jobId || offerId) return unavailable(jobId ? "job" : "offer");
      isProfessionalContactingClient = true;
      // Contact details are asked apart, never next to a row that may be saved in D1 (docs/infra/puerta-de-datos-publicaciones.md).
      const { data: suyo, error: sinTelefono } = await db.from("profiles").select("phone").eq("id", project.client_id ?? "").maybeSingle();
      if (sinTelefono) return respuestaDeFallo(req, "contact/whatsapp-link", sinTelefono);
      phone = (suyo as { phone?: string | null } | null)?.phone ?? null;
      // The encrypted base notes who receives the phone of a client, and gives the same one (docs/infra/datos-de-contacto.md). Off, or if it fails, the one that was just read.
      const clientId = project.client_id ?? "";
      phone = (await readAccounts(await contactEnv(), { user: { id: userId }, disabled: false, missing: !firstRelated(professional.profiles), enrolled: false, level: "aal1" },
        [{ by: "proposal", owner: clientId, reader: professional.profile_id, state: (proposal as { status?: string }).status ?? null }])).get(clientId)?.phone ?? phone;
      recipientName = clientProfile?.full_name ?? null;
    } else {
      if (autorNoDisponible({ professionals: professional })) return unavailable("professional");
      targetProfessionalId = professional.id;
      const { data: suyo, error: sinNumero } = await db.from("professionals").select("whatsapp").eq("id", professional.id).maybeSingle();
      if (sinNumero) return respuestaDeFallo(req, "contact/whatsapp-link", sinNumero);
      phone = (suyo as { whatsapp?: string | null } | null)?.whatsapp ?? null;
      ({ nombre: recipientName, esNegocio } = profileName(professional));
    }
  } else if (professionalId) {
    const { data: professional, error } = await db
      .from("professionals")
      .select("id, profile_id, whatsapp, business_name, is_banned, profiles(full_name, is_disabled)")
      .eq("id", professionalId)
      .maybeSingle();
    if (error) return respuestaDeFallo(req, "contact/whatsapp-link", error);
    if (!professional) return NextResponse.json({ error: "Profesional no encontrado." }, { status: 404 });

    const professionalRow = professional as ProfessionalContact;
    // Out of the search and out of reach, as in /api/contact/reveal: suspended, or the account was closed.
    if (autorNoDisponible({ professionals: professionalRow })) return unavailable(jobId ? "job" : offerId ? "offer" : "professional");
    targetProfessionalId = professionalRow.id;
    selfContact = userId === professionalRow.profile_id;
    phone = professionalRow.whatsapp ?? null;
    ({ nombre: recipientName, esNegocio } = profileName(professionalRow));
  } else if (UUID.test(jobId)) {
    // Un empleo publicado por un CLIENTE (migración 775): no hay profesional;
    // se escribe al WhatsApp de la vacante o, si no tiene, al del perfil de empleador.
    const { data: empleo, error } = await db
      .from("job_posts")
      .select("id, status, application_deadline, contact_whatsapp, employer_profiles!job_posts_employer_profile_id_fkey(id, profile_id, display_name, profiles(is_disabled))")
      .eq("id", jobId)
      .not("employer_profile_id", "is", null)
      .maybeSingle();
    if (error) return respuestaDeFallo(req, "contact/whatsapp-link", error);
    const fila = empleo as ClientJobRow | null;
    const empleador = firstRelated(fila?.employer_profiles);
    if (!fila || !empleador || firstRelated(empleador.profiles)?.is_disabled || !publicationOpen({ status: fila.status, ends: fila.application_deadline }, crTodayISO())) return unavailable("job");
    selfContact = userId === empleador.profile_id;
    // The number of the account is asked apart: a job never carries it (docs/infra/puerta-de-datos.md).
    const { data: numero, error: sinNumero } = await db.from("employer_profiles").select("whatsapp").eq("id", empleador.id as string).maybeSingle();
    if (sinNumero) return respuestaDeFallo(req, "contact/whatsapp-link", sinNumero);
    phone = numero?.whatsapp ?? null;
    clientJobNumber = fila.contact_whatsapp ?? null;
    recipientName = empleador.display_name ?? null;
    esNegocio = true;
  }

  // The contact rests (no-response.ts): a page left open gets the same neutral text. A proposal already received and an
  // application to a job are not a new client asking for a service: they go on.
  if (targetProfessionalId && !proposalId && !selfContact && !isProfessionalContactingClient && !body.jobId && intent !== "job" && await contactPaused(targetProfessionalId)) {
    return NextResponse.json({ error: CONTACT_PAUSED_TEXT[locale], paused: true }, { status: 409 });
  }

  // Una vacante o una promoción pueden tener su propio WhatsApp: ese manda
  // sobre el de la cuenta (migración 209). Se entrega solo mientras la publicación esté abierta, y solo si es de
  // quien se indica en la misma petición; si no, ningún número.
  let propio = clientJobNumber;
  if (jobId && clientJobNumber === undefined) {
    const { data, error } = UUID.test(jobId) ? await db.from("job_posts").select("employer_id, status, application_deadline, contact_whatsapp").eq("id", jobId).maybeSingle() : { data: null, error: null };
    if (error) return respuestaDeFallo(req, "contact/whatsapp-link", error);
    if (!data || !targetProfessionalId || data.employer_id !== targetProfessionalId || !publicationOpen({ status: data.status, ends: data.application_deadline }, crTodayISO())) return unavailable("job");
    propio = data.contact_whatsapp;
  }
  let offerType: string | null = null;
  if (offerId) {
    const { data, error } = UUID.test(offerId) ? await db.from("professional_offers").select("offer_type, professional_id, status, valid_until, contact_whatsapp").eq("id", offerId).maybeSingle() : { data: null, error: null };
    if (error) return respuestaDeFallo(req, "contact/whatsapp-link", error);
    if (!data || !targetProfessionalId || data.professional_id !== targetProfessionalId || !publicationOpen({ status: data.status, ends: data.valid_until }, crTodayISO())) return unavailable("offer");
    offerType = data.offer_type;
    if (!jobId) propio = data.contact_whatsapp;
  }
  if (propio?.trim()) phone = propio.trim();

  if (!phone) {
    return NextResponse.json({ error: locale === "en" ? "No WhatsApp number is available." : "No hay un número de WhatsApp disponible." }, { status: 404 });
  }

  if (offerId) productContact = offerType !== "service_offer";
  const message = initialMessage || defaultMessage(locale, recipientName, contextTitle, esNegocio, intent);
  const token = contactCookieValue(req);
  let contactId: string | null = null;

  // Escribirle a quien publicó un EMPLEO es postularse, no contratar: a esa
  // persona no se le pregunta después si «contrató» al empleador. Eran 277 de
  // 372 seguimientos (8-oct-2026).
  if (targetProfessionalId && qualifiesServiceContact({ jobId: body.jobId,intent,self: selfContact,contactingClient: isProfessionalContactingClient,product: productContact })) {
    // When D1 saves it first (docs/infra/seguimientos-d1.md) an account that may not write leaves no contact; the link is given anyway.
    const persona = contactosMandanEnD1() ? await personaDelSeguimiento(req, { escribe: true }) : { userId };
    if (!(persona instanceof Response)) {
      const { id, error } = await registrarContacto(db, {
        professionalId: targetProfessionalId, userId: persona.userId, hash: hashContactToken(token), serviceName: contextTitle || null, method: "whatsapp",
        professionalName: (esNegocio ? recipientName : formatPersonDisplayName(recipientName ?? "")) || (locale === "en" ? "Professional" : "Profesional"),
      }, { insistir: true });
      if (error) console.error("[whatsapp-followup] not recorded:", error.message);
      contactId = id;
    }
  }

  await invitarAResenaAhora(userId);
  const metaConversion = targetProfessionalId && qualifiesServiceContact({ jobId: body.jobId,intent,self: selfContact,contactingClient: isProfessionalContactingClient,product: productContact })
    ? await recordServiceContact(req,targetProfessionalId,userId) : null;
  const response = NextResponse.json({ href: getWhatsAppLink(phone, message), contactId, metaConversion });
  setContactCookie(response, token);
  return response;
}
