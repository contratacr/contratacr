import { writeArea } from "@/lib/data-d1";
import { after, NextResponse, type NextRequest } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { safeGetUser } from "@/lib/supabase/get-user";
import { createAdminClient } from "@/lib/supabase/admin";
import { respuestaDeFallo } from "@/lib/api-failure";
import { mensajeDeError } from "@/lib/api-errors";
import { enforceRateLimit } from "@/lib/rate-limit";
import { auditUserAction } from "@/lib/audit/user-action";
import { avisar, type AvisoConLlave } from "@/lib/notifications/avisar";
import { puedeVolverAAvisar } from "@/lib/notifications/volver-a-avisar";
import { avisarPorCorreoSinApp } from "@/lib/notifications/aviso-por-correo";
import { rutaProyecto } from "@/lib/marketplace-url";
import { getWhatsAppLink } from "@/lib/utils";
import { nombreDeSaludo } from "@/lib/nombres";
import { loadProjectExtras } from "@/lib/projects/proposals-server";
import { sendKey } from "@/lib/direct-chat/envio";
import { ensureProjectConversation, postCardMessage } from "@/lib/projects/project-conversation";
import { isStartWhen, PROPOSAL_MESSAGE_MAX, PROPOSAL_PRICE_MAX, proposalPriceLabel, startWhenLabel } from "@/lib/projects/guided-questions";

/**
 * Propuestas estructuradas a una solicitud (migración 650).
 *
 * POST  (profesional): manda o corrige SU propuesta: precio, rango o "necesito visitar para cotizar", cuándo puede
 *        empezar y un mensaje corto. Una por profesional y solicitud; sin límite de propuestas por solicitud.
 * PATCH (cliente):     elige una. La solicitud se cierra (in_progress, accepted_professional_id), el elegido recibe
 *        aviso y puede ver el WhatsApp del cliente, y a los demás se les avisa con cortesía que se cerró.
 *
 * Todo se escribe con el cliente de servicio después de comprobar quién es quién: las políticas que dejaban escribir
 * propuestas desde el navegador se quitaron en 650. Los avisos van al app y al teléfono; a quien no
 * puede recibirlos ahí le llega un correo (propuesta nueva, elegido).
 */

type Row = Record<string, unknown>;

async function notify(rows: AvisoConLlave[]) {
  const { error } = await avisar(createAdminClient(), rows);
  if (error) console.error("[proposals] notify failed:", error.message);
}

const UUID = /^[0-9a-f-]{36}$/i;
const asInt = (value: unknown) => {
  const n = typeof value === "number" ? value : typeof value === "string" ? Number(value.replace(/[^\d]/g, "")) : NaN;
  return Number.isFinite(n) && n > 0 && n <= PROPOSAL_PRICE_MAX ? Math.round(n) : null;
};

export async function POST(req: NextRequest) {
  const limited = await enforceRateLimit(req, "propuesta-solicitud", 30, 3_600_000);
  if (limited) return limited;
  const body = (await req.json().catch(() => ({}))) as Row;
  const projectId = String(body.projectId ?? "");
  if (!UUID.test(projectId)) return NextResponse.json({ error: mensajeDeError(req, { es: "Solicitud inválida.", en: "Invalid request." }) }, { status: 400 });

  const supabase = await createClient();
  const user = await safeGetUser(supabase);
  if (!user) return NextResponse.json({ error: mensajeDeError(req, { es: "Entre con su cuenta profesional para enviar una propuesta.", en: "Sign in with your professional account to send a proposal." }) }, { status: 401 });

  const admin = createAdminClient();
  const { data: proData } = await admin.from("professionals").select("id, profile_id, is_banned, business_name, profiles(full_name, email)").eq("profile_id", user.id).maybeSingle();
  const pro = proData as { id: string; profile_id: string; is_banned?: boolean | null; business_name?: string | null; profiles?: { full_name?: string | null } | { full_name?: string | null }[] | null } | null;
  if (!pro || pro.is_banned) return NextResponse.json({ error: mensajeDeError(req, { es: "Necesita una cuenta profesional para enviar propuestas.", en: "You need a professional account to send proposals." }) }, { status: 403 });

  const project = await loadProjectExtras(projectId);
  if (!project || project.contactMode !== "proposals") return NextResponse.json({ error: mensajeDeError(req, { es: "Esta solicitud no recibe propuestas.", en: "This request does not take proposals." }), code: "sin_propuestas" }, { status: 404 });
  if (project.clientId === user.id) return NextResponse.json({ error: mensajeDeError(req, { es: "Esta solicitud es suya.", en: "This request is yours." }) }, { status: 409 });
  if (project.targetProfessionalId && project.targetProfessionalId !== pro.id) return NextResponse.json({ error: mensajeDeError(req, { es: "Solicitud no encontrada.", en: "Request not found." }) }, { status: 404 });
  if (project.status !== "open") return NextResponse.json({ error: mensajeDeError(req, { es: "Esta solicitud ya se cerró.", en: "This request is already closed." }), code: "cerrada" }, { status: 409 });

  // Lo que dice la propuesta.
  const mode = body.mode === "visit" ? "visit" : body.mode === "range" ? "range" : "price";
  const price = mode === "visit" ? null : asInt(body.price);
  const priceMax = mode === "range" ? asInt(body.priceMax) : null;
  const startWhen = body.startWhen;
  const message = typeof body.message === "string" ? body.message.replace(/\r\n/g, "\n").trim().slice(0, PROPOSAL_MESSAGE_MAX) : "";
  const fail = (es: string, en: string, field: string) => NextResponse.json({ error: mensajeDeError(req, { es, en }), field }, { status: 400 });
  if (mode !== "visit" && price === null) return fail("Escriba el precio en colones.", "Enter the price in colones.", "price");
  if (mode === "range" && (priceMax === null || priceMax <= (price ?? 0))) return fail("El precio máximo tiene que ser mayor que el mínimo.", "The maximum price must be higher than the minimum.", "priceMax");
  if (!isStartWhen(startWhen)) return fail("Elija cuándo puede empezar.", "Choose when you can start.", "startWhen");
  if (message.length < 2) return fail("Escriba un mensaje corto para el cliente.", "Write a short message for the client.", "message");

  const { data: existing } = await admin.from("proposals").select("id, status").eq("project_id", projectId).eq("professional_id", pro.id).maybeSingle();
  const previous = existing as { id: string; status: string } | null;
  if (previous && previous.status !== "pending") return NextResponse.json({ error: mensajeDeError(req, { es: "Esta propuesta ya no se puede cambiar.", en: "This proposal can no longer be changed." }) }, { status: 409 });

  const profile = Array.isArray(pro.profiles) ? pro.profiles[0] : pro.profiles;
  const proName = String(pro.business_name ?? "").trim() || String(profile?.full_name ?? "").trim() || "Un profesional";
  const fields = { price, price_max: priceMax, needs_visit: mode === "visit", start_when: startWhen, message, updated_at: new Date().toISOString() };
  let proposalId = previous?.id ?? "";
  if (previous) {
    const { error } = await writeArea("solicitudes", () => admin.from("proposals").update(fields).eq("id", previous.id));
    if (error) return respuestaDeFallo(req, "projects/proposals", error);
  } else {
    const { data, error } = await writeArea("solicitudes", () => admin.from("proposals").insert({
      ...fields,
      project_id: projectId,
      professional_id: pro.id,
      status: "pending",
      professional_user_id_snapshot: user.id,
      professional_name_snapshot: proName,
    }).select("id").single());
    if (error || !data) {
      // Dos toques seguidos: la otra ya entró y queda la suya.
      if (error?.code === "23505") return NextResponse.json({ error: mensajeDeError(req, { es: "Ya envió una propuesta a esta solicitud.", en: "You already sent a proposal to this request." }) }, { status: 409 });
      return respuestaDeFallo(req, "projects/proposals", error ?? "no row", { textos: { es: "No se pudo guardar la propuesta. Inténtelo de nuevo.", en: "The proposal could not be saved. Please try again." } });
    }
    proposalId = String((data as { id: string }).id);
  }

  await auditUserAction(admin, req, {
    actorUserId: user.id, actorRole: "professional", action: previous ? "proposal.update" : "proposal.create",
    entityTable: "proposals", entityId: proposalId, entityOwnerUserId: project.clientId,
    afterData: { project_id: projectId, price, price_max: priceMax, needs_visit: mode === "visit", start_when: startWhen },
  });

  const { data: titleRow } = await admin.from("projects").select("title").eq("id", projectId).maybeSingle();
  const title = String((titleRow as { title?: string } | null)?.title ?? "");
  const resumen = `${proposalPriceLabel({ price, price_max: priceMax, needs_visit: mode === "visit" }, "es")} · Puede empezar: ${startWhenLabel(startWhen, "es")}`;

  // Toda propuesta llega a Mensajes del cliente (dueño 2026-12-24): en una solicitud directa, a la MISMA conversación del
  // pedido; en una publicada, a la que tienen los dos. El aviso es el "Nuevo mensaje" de esa conversación, así no le llegan
  // dos por lo mismo; el de propuesta queda solo para cuando el mensaje no se pudo dejar.
  const conversation = await ensureProjectConversation(admin, { clientId: project.clientId, professionalId: pro.id, professionalProfileId: user.id, projectId, title, proposalId });
  const messageId = conversation && !conversation.blocked
    ? await postCardMessage(admin, {
        conversationId: conversation.id,
        senderId: user.id,
        body: `${previous ? "Propuesta actualizada" : "Propuesta"}: ${resumen}\n${message}`,
        key: sendKey(body.sendKey),
        content: ["proposal", proposalId, mode, price, priceMax, startWhen, message],
        card: { type: "proposal", projectId, proposalId, price, priceMax, needsVisit: mode === "visit", startWhen, message, updated: Boolean(previous) },
      })
    : null;
  // Si el cliente bloqueó a este profesional, nada le avisa.
  const bloqueado = conversation?.blocked === true;
  if (!messageId && !bloqueado) {
    await notify([{
      // Each change is told: the key of the send tells one from its retry and, without it (an old page), the moment saved in the row.
      llave: `propuesta:${proposalId}:${previous ? `cambio:${sendKey(body.sendKey) ?? fields.updated_at}` : "nueva"}`,
      user_id: project.clientId,
      type: previous ? "proposal_updated" : "proposal_received",
      title: previous ? "Propuesta actualizada" : "Nueva propuesta",
      message: previous
        ? `${proName} actualizó su propuesta para "${title}".`
        : `${proName} le envió una propuesta para "${title}": ${resumen}.`,
      data: { link: rutaProyecto({ id: projectId, title }), project_id: projectId, project_title: title, proposal_id: proposalId, professional_name: proName },
    }]);
  }
  if (!previous && !bloqueado) after(() => avisarPorCorreoSinApp({
    destinatarios: [project.clientId], eventId: proposalId,
    asunto: `${proName} le envió una propuesta`,
    titular: `${proName} le envió una propuesta para "${title}".`,
    parrafos: [resumen, message],
    boton: { texto: "Ver la propuesta", ruta: rutaProyecto({ id: projectId, title }) },
    porQue: "Le llega porque pidió una cotización en ContrataCR.",
    campana: "aviso-propuesta",
  }));
  return NextResponse.json({ ok: true, proposalId, updated: Boolean(previous), conversationId: messageId ? conversation?.id ?? null : null });
}

export async function PATCH(req: NextRequest) {
  const limited = await enforceRateLimit(req, "elegir-propuesta", 20, 3_600_000);
  if (limited) return limited;
  const body = (await req.json().catch(() => ({}))) as Row;
  const proposalId = String(body.proposalId ?? "");
  if (body.action !== "choose" || !UUID.test(proposalId)) return NextResponse.json({ error: mensajeDeError(req, { es: "Solicitud inválida.", en: "Invalid request." }) }, { status: 400 });

  const supabase = await createClient();
  const user = await safeGetUser(supabase);
  if (!user) return NextResponse.json({ error: mensajeDeError(req, { es: "No autorizado", en: "Log in to continue." }) }, { status: 401 });
  const admin = createAdminClient();

  const { data: proposalData } = await admin.from("proposals").select("id, project_id, professional_id, status").eq("id", proposalId).maybeSingle();
  const proposal = proposalData as { id: string; project_id: string; professional_id: string; status: string } | null;
  if (!proposal) return NextResponse.json({ error: mensajeDeError(req, { es: "Propuesta no encontrada.", en: "Proposal not found." }) }, { status: 404 });
  const project = await loadProjectExtras(proposal.project_id);
  if (!project || project.clientId !== user.id) return NextResponse.json({ error: mensajeDeError(req, { es: "No autorizado.", en: "You do not have permission for this." }) }, { status: 403 });
  if (project.status !== "open" || proposal.status !== "pending") {
    return NextResponse.json({ error: mensajeDeError(req, { es: "Esta solicitud ya se cerró.", en: "This request is already closed." }), code: "cerrada" }, { status: 409 });
  }

  // Whoever is chosen has to hear it, so beyond the limit nothing is chosen, instead of choosing somebody in silence.
  if (!(await puedeVolverAAvisar(user.id, `solicitud-elegida:${project.id}`))) {
    return NextResponse.json({ error: mensajeDeError(req, { es: "Ya eligió varias veces en esta solicitud hoy. Intente de nuevo mañana.", en: "You have already chosen several times on this request today. Try again tomorrow." }) }, { status: 429 });
  }

  // Cerrar primero, y solo si sigue abierta: dos toques (o dos pestañas) no eligen a dos profesionales.
  const now = new Date().toISOString();
  let { data: closed, error: closeError } = await writeArea(["tableros", "solicitudes"], () => admin.from("projects")
    .update({ status: "in_progress", accepted_professional_id: proposal.professional_id, chosen_at: now, updated_at: now })
    .eq("id", project.id).eq("status", "open").select("id, title"));
  if (closeError?.code === "42703") ({ data: closed, error: closeError } = await writeArea(["tableros", "solicitudes"], () => admin.from("projects")
    .update({ status: "in_progress", accepted_professional_id: proposal.professional_id, updated_at: now })
    .eq("id", project.id).eq("status", "open").select("id, title")));
  if (closeError) return respuestaDeFallo(req, "projects/proposals", closeError);
  if (!closed || closed.length === 0) return NextResponse.json({ error: mensajeDeError(req, { es: "Esta solicitud ya se cerró.", en: "This request is already closed." }), code: "cerrada" }, { status: 409 });
  const title = String((closed[0] as { title?: string }).title ?? "");

  const { data: others } = await writeArea("solicitudes", async () => {
    await admin.from("proposals").update({ status: "accepted", updated_at: now }).eq("id", proposal.id);
    return admin.from("proposals").update({ status: "declined", updated_at: now })
      .eq("project_id", project.id).eq("status", "pending").neq("id", proposal.id).select("professional_id");
  });

  const proIds = [...new Set([proposal.professional_id, ...((others ?? []) as Array<{ professional_id: string }>).map((o) => o.professional_id)])];
  const { data: pros } = await admin.from("professionals").select("id, profile_id, whatsapp, business_name, profiles(full_name)").in("id", proIds);
  const byId = new Map(((pros ?? []) as Row[]).map((p) => [String(p.id), p]));
  const chosen = byId.get(proposal.professional_id);
  const link = rutaProyecto({ id: project.id, title });

  // `now` is saved in the request by the only call that closes it. Published again, the same person can be chosen again.
  const llave = `solicitud:${project.id}:${now}`;
  const rows: AvisoConLlave[] = [];
  if (chosen?.profile_id) rows.push({
    llave: `${llave}:elegida`,
    user_id: String(chosen.profile_id),
    type: "project_proposal_accepted",
    title: "Le eligieron",
    message: `El cliente le eligió para "${title}". En la solicitud ya puede ver su WhatsApp, o escríbale por Mensajes.`,
    data: { link, project_id: project.id, project_title: title, proposal_id: proposal.id },
  });
  for (const other of (others ?? []) as Array<{ professional_id: string }>) {
    const profileId = byId.get(other.professional_id)?.profile_id;
    if (!profileId) continue;
    rows.push({
      llave: `${llave}:otra`,
      user_id: String(profileId),
      type: "project_proposal_declined",
      title: "Solicitud cerrada",
      message: `El cliente eligió a otro profesional para "${title}". Gracias por enviar su propuesta.`,
      data: { link, project_id: project.id, project_title: title, proposal_outcome: "another_selected" },
    });
  }
  await notify(rows);
  if (chosen?.profile_id) after(() => avisarPorCorreoSinApp({
    destinatarios: [String(chosen.profile_id)], eventId: proposal.id,
    asunto: `Le eligieron para "${title}"`,
    titular: `El cliente le eligió para "${title}".`,
    parrafos: ["En la solicitud ya puede ver su WhatsApp, o escríbale por Mensajes para coordinar."],
    boton: { texto: "Ver la solicitud", ruta: link },
    porQue: "Le llega porque envió una propuesta en ContrataCR.",
    campana: "aviso-elegido",
  }));

  await auditUserAction(admin, req, {
    actorUserId: user.id, actorRole: "client", action: "project.choose_proposal", entityTable: "projects", entityId: project.id, entityOwnerUserId: user.id,
    beforeData: { status: "open" }, afterData: { status: "in_progress", accepted_professional_id: proposal.professional_id, proposal_id: proposal.id },
  });

  // Con quién sigue: la conversación del app (siempre) y el WhatsApp del elegido si tiene.
  let conversationId: string | null = null;
  if (chosen?.profile_id) {
    const conversation = await ensureProjectConversation(admin, { clientId: user.id, professionalId: proposal.professional_id, professionalProfileId: String(chosen.profile_id), projectId: project.id, title, proposalId: proposal.id });
    conversationId = conversation && !conversation.blocked ? conversation.id : null;
  }
  const phone = String(chosen?.whatsapp ?? "").trim();
  const chosenProfile = Array.isArray(chosen?.profiles) ? (chosen?.profiles as Row[])[0] : chosen?.profiles as Row | undefined;
  const business = String(chosen?.business_name ?? "").trim();
  const saludo = nombreDeSaludo(business || String(chosenProfile?.full_name ?? ""), !!business);
  const whatsappHref = phone.replace(/\D/g, "").length >= 8
    ? getWhatsAppLink(phone, `Hola${saludo ? ` ${saludo}` : ""}, le elegí en ContrataCR para "${title.slice(0, 60)}". ¿Coordinamos los detalles?`)
    : null;
  return NextResponse.json({ ok: true, conversationId, whatsappHref });
}
