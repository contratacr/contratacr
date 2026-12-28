import "server-only";
import { after } from "next/server";
import type { SupabaseClient } from "@supabase/supabase-js";
import { avisar, type AvisoConLlave } from "@/lib/notifications/avisar";
import { avisarPorCorreoSinApp } from "@/lib/notifications/aviso-por-correo";
import { rutaProyecto } from "@/lib/marketplace-url";
import { nombreDeSaludo } from "@/lib/nombres";
import { correoAlCerrar } from "@/lib/publications/correo-al-cerrar";
import { ensureProjectConversation, postCardMessage } from "@/lib/projects/project-conversation";
import { proposalPriceLabel, startWhenLabel } from "@/lib/projects/guided-questions";
import { getWhatsAppLink } from "@/lib/utils";
import { autorNoDisponible } from "@/lib/jobs/empleador";

/** Lo que el cliente tiene que saber de una propuesta que ya está guardada. */
export type PropuestaGuardada = {
  proposalId: string;
  projectId: string;
  clientId: string;
  title: string;
  proId: string;
  /** La cuenta del profesional. */
  userId: string;
  proName: string;
  mode: "price" | "range" | "visit";
  price: number | null;
  priceMax: number | null;
  startWhen: string;
  message: string;
  /** Corrige una que el cliente ya tenía. */
  updated: boolean;
  /** La llave del envío: un reintento deja una sola tarjeta y un solo aviso. */
  key: string | null;
  /** Lo que distingue un cambio de otro cuando no hay llave (una página de antes). */
  cambio: string;
};

/**
 * Se lo cuenta al cliente. Toda propuesta llega a Mensajes del cliente (dueño 2026-12-24): en una solicitud directa, a la
 * MISMA conversación del pedido; en una publicada, a la que tienen los dos. El aviso es el "Nuevo mensaje" de esa
 * conversación, así no le llegan dos por lo mismo; el de propuesta queda solo para cuando el mensaje no se pudo dejar.
 * `contada`: quedó el mensaje o el aviso, o el cliente bloqueó a este profesional y no hay nada que avisarle.
 */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export async function contarPropuesta(admin: SupabaseClient<any, any, any>, p: PropuestaGuardada, soloSiQueda = false): Promise<{ conversationId: string | null; contada: boolean }> {
  const { proposalId, projectId, title, mode, price, priceMax, startWhen, message } = p;
  const resumen = `${proposalPriceLabel({ price, price_max: priceMax, needs_visit: mode === "visit" }, "es")} · Puede empezar: ${startWhenLabel(startWhen, "es")}`;
  const conversation = await ensureProjectConversation(admin, { clientId: p.clientId, professionalId: p.proId, professionalProfileId: p.userId, projectId, title, proposalId });
  const messageId = conversation && !conversation.blocked
    ? await postCardMessage(admin, {
        conversationId: conversation.id,
        senderId: p.userId,
        body: `${p.updated ? "Propuesta actualizada" : "Propuesta"}: ${resumen}\n${message}`,
        key: p.key,
        content: ["proposal", proposalId, mode, price, priceMax, startWhen, message],
        card: { type: "proposal", projectId, proposalId, price, priceMax, needsVisit: mode === "visit", startWhen, message, updated: p.updated },
      })
    : null;
  // Si el cliente bloqueó a este profesional, nada le avisa.
  const bloqueado = conversation?.blocked === true;
  let contada = Boolean(messageId) || bloqueado;
  if (!contada) {
    const { error } = await avisar(admin, [{
      // Each change is told: the key of the send tells one from its retry and, without it (an old page), the moment saved in the row.
      llave: `propuesta:${proposalId}:${p.updated ? `cambio:${p.key ?? p.cambio}` : "nueva"}`,
      user_id: p.clientId,
      type: p.updated ? "proposal_updated" : "proposal_received",
      title: p.updated ? "Propuesta actualizada" : "Nueva propuesta",
      message: p.updated
        ? `${p.proName} actualizó su propuesta para "${title}".`
        : `${p.proName} le envió una propuesta para "${title}": ${resumen}.`,
      data: { link: rutaProyecto({ id: projectId, title }), project_id: projectId, project_title: title, proposal_id: proposalId, professional_name: p.proName },
    }]);
    if (error) console.error("[proposals] notify failed:", error.message);
    contada = !error;
  }
  if (!p.updated && !bloqueado && (contada || !soloSiQueda)) after(() => avisarPorCorreoSinApp({
    destinatarios: [p.clientId], eventId: proposalId,
    asunto: `${p.proName} le envió una propuesta`,
    titular: `${p.proName} le envió una propuesta para "${title}".`,
    parrafos: [resumen, message],
    boton: { texto: "Ver la propuesta", ruta: rutaProyecto({ id: projectId, title }) },
    porQue: "Le llega porque pidió una cotización en ContrataCR.",
    campana: "aviso-propuesta",
  }));
  return { conversationId: messageId ? conversation?.id ?? null : null, contada };
}

/** Whether this professional can be chosen: neither suspended nor with the account closed. Null: it is not known now. */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export async function sePuedeElegir(admin: SupabaseClient<any, any, any>, professionalId: string): Promise<boolean | null> {
  const { data, error } = await admin.from("professionals").select("id, is_banned, profiles(is_disabled)").eq("id", professionalId).maybeSingle();
  return error ? null : Boolean(data) && !autorNoDisponible({ professionals: data });
}

type Row = Record<string, unknown>;
export type Eleccion = {
  projectId: string;
  title: string;
  clientId: string;
  proposalId: string;
  proId: string;
  /** Los demás que esperaban respuesta. */
  otros: string[];
  /** Cuándo se cerró, como quedó en la solicitud: solo la cierra una llamada. Publicada otra vez, la misma persona puede ser elegida otra vez. */
  cuando: string;
};

/** El cliente eligió: aviso al elegido, y a los demás con cortesía que se cerró. Contesta con quién sigue: la conversación del app
 * (siempre) y el WhatsApp del elegido si tiene. */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export async function contarEleccion(admin: SupabaseClient<any, any, any>, e: Eleccion): Promise<{ conversationId: string | null; whatsappHref: string | null; contada: boolean }> {
  const { title, proposalId } = e;
  const { data: pros, error: sinLeer } = await admin.from("professionals").select("id, profile_id, whatsapp, business_name, is_banned, profiles(full_name, is_disabled)").in("id", [...new Set([e.proId, ...e.otros])]);
  const byId = new Map(((pros ?? []) as Row[]).map((p) => [String(p.id), p]));
  const chosen = byId.get(e.proId);
  const link = rutaProyecto({ id: e.projectId, title });

  const llave = `solicitud:${e.projectId}:${e.cuando}`;
  const rows: AvisoConLlave[] = [];
  if (chosen?.profile_id) rows.push({
    llave: `${llave}:elegida`,
    user_id: String(chosen.profile_id),
    type: "project_proposal_accepted",
    title: "Le eligieron",
    message: `El cliente le eligió para "${title}". En la solicitud ya puede ver su WhatsApp, o escríbale por Mensajes.`,
    data: { link, project_id: e.projectId, project_title: title, proposal_id: proposalId },
  });
  for (const otro of e.otros) {
    const profileId = byId.get(otro)?.profile_id;
    if (!profileId) continue;
    rows.push({
      llave: `${llave}:otra`,
      user_id: String(profileId),
      type: "project_proposal_declined",
      title: "Solicitud cerrada",
      message: `El cliente eligió a otro profesional para "${title}". Gracias por enviar su propuesta.`,
      data: { link, project_id: e.projectId, project_title: title, proposal_outcome: "another_selected" },
    });
  }
  const { error } = await avisar(admin, rows);
  if (error) console.error("[proposals] notify failed:", error.message);
  if (chosen?.profile_id) after(() => avisarPorCorreoSinApp({
    destinatarios: [String(chosen.profile_id)], eventId: proposalId,
    asunto: `Le eligieron para "${title}"`,
    titular: `El cliente le eligió para "${title}".`,
    parrafos: ["En la solicitud ya puede ver su WhatsApp, o escríbale por Mensajes para coordinar."],
    boton: { texto: "Ver la solicitud", ruta: link },
    porQue: "Le llega porque envió una propuesta en ContrataCR.",
    campana: "aviso-elegido",
  }));

  const noElegidos = rows.filter((r) => r.type === "project_proposal_declined").map((r) => r.user_id);
  if (noElegidos.length) after(() => correoAlCerrar({
    destinatarios: noElegidos, eventId: `otra:${e.projectId}:${e.cuando}`,
    asunto: `El cliente eligió a otro profesional para "${title}"`,
    titular: `El cliente eligió a otro profesional para "${title}".`,
    parrafos: ["Gracias por enviar su propuesta. Puede ver otras solicitudes abiertas."],
    boton: { texto: "Ver solicitudes", ruta: "/solicitudes" },
    porQue: "Le llega porque envió una propuesta en ContrataCR.",
    campana: "aviso-propuesta",
  }));

  let conversationId: string | null = null;
  if (chosen?.profile_id) {
    const conversation = await ensureProjectConversation(admin, { clientId: e.clientId, professionalId: e.proId, professionalProfileId: String(chosen.profile_id), projectId: e.projectId, title, proposalId });
    conversationId = conversation && !conversation.blocked ? conversation.id : null;
  }
  // Not the one of a professional who is suspended or closed their account (/api/contact/whatsapp-link).
  const phone = String((!autorNoDisponible({ professionals: chosen }) && chosen?.whatsapp) || "").trim();
  const chosenProfile = Array.isArray(chosen?.profiles) ? (chosen?.profiles as Row[])[0] : chosen?.profiles as Row | undefined;
  const business = String(chosen?.business_name ?? "").trim();
  const saludo = nombreDeSaludo(business || String(chosenProfile?.full_name ?? ""), !!business);
  const whatsappHref = phone.replace(/\D/g, "").length >= 8
    ? getWhatsAppLink(phone, `Hola${saludo ? ` ${saludo}` : ""}, le elegí en ContrataCR para "${title.slice(0, 60)}". ¿Coordinamos los detalles?`)
    : null;
  return { conversationId, whatsappHref, contada: !error && !sinLeer };
}
