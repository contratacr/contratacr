import "server-only";
import { writeArea } from "@/lib/data-d1";
import { despuesDeResponder } from "@/lib/after-response";
import { cambiandoHilo } from "@/lib/direct-chat/hilo-objeto";
import { seguirEnvio } from "@/lib/direct-chat/objeto";
import { avisarCambio, copiarCambio } from "@/lib/direct-chat/sin-leer-copia";
import { textoDeRespuesta, type RespuestaFiltro, type TarjetaPostulacion } from "@/lib/jobs/postulacion";
import { avisarPorCorreoSinApp } from "@/lib/notifications/aviso-por-correo";
import { avisosDelSitio, contarNotas } from "@/lib/notifications/del-sitio";
import { drainPushOutbox } from "@/lib/push/worker";
import { avisar, avisarMensaje } from "@/lib/realtime/emitir";
import type { createAdminClient } from "@/lib/supabase/admin";

type Admin = ReturnType<typeof createAdminClient>;
export type PostulacionGuardada = {
  applicationId: string; jobId: string; userId: string; note: string | null; answers: RespuestaFiltro[];
  /** La cuenta de quien publicó el empleo y, si es un profesional, su ficha. */
  owner: string; pro: string | null;
  title: string; cv: string; letter: string | null; en: boolean;
};

/**
 * Lo que sigue cuando la postulación ya está en la base: la tarjeta en Mensajes, el aviso y el correo. `otraVez`: ya se intentó.
 * `contada`: no queda nada por hacer. El aviso y el correo no se esperan; la tarjeta, sí.
 */
export async function contarPostulacion(db: Admin, p: PostulacionGuardada, otraVez = false): Promise<{ conversationId: string | null; contada: boolean }> {
  // Un empleador cliente no tiene conversación directa (es de profesionales):
  // ve la postulación en «Mis empleos» y recibe el aviso de la campana.
  let contada = true;
  const conversationId = !p.pro ? null : await enviarTarjeta(db, {
    userId: p.userId, professionalId: p.pro, professionalProfileId: p.owner, otraVez,
    card: {
      type: "job_application", applicationId: p.applicationId, jobId: p.jobId, jobTitle: p.title,
      answers: p.answers.map((r) => ({ pregunta: r.pregunta, respuesta: textoDeRespuesta(r, p.en) })),
      note: p.note, cv: { label: p.cv }, letter: p.letter ? { label: p.letter } : null,
    },
  }).catch((error) => { console.error("[jobs/applications] card failed", error); contada = false; return null; });
  if (conversationId) {
    const { error } = await writeArea("empleos", () => db.from("job_applications").update({ conversation_id: conversationId }).eq("id", p.applicationId));
    if (error) contada = false;
  }
  avisoDeLaPostulacion(db, p.applicationId, p.owner);
  const titulo = p.title || "su empleo";
  // Su llave es la postulación: pedido otra vez, no sale dos veces.
  despuesDeResponder(avisarPorCorreoSinApp({
    destinatarios: [p.owner], eventId: p.applicationId,
    asunto: `Nueva postulación a "${titulo}"`,
    titular: `Una persona se postuló a "${titulo}".`,
    parrafos: ["Ábrala para ver su currículum y sus respuestas."],
    boton: { texto: "Ver la postulación", ruta: `${p.pro ? "/dashboard/profesional?mode=offer&tab=jobs&job=" : "/empleos/mis-empleos?job="}${p.jobId}&postulante=${p.applicationId}` },
    porQue: "Le llega porque publicó un empleo en ContrataCR.",
    campana: "aviso-postulacion",
  }), "jobs-application:correo");
  return { conversationId, contada };
}

/** The notice of what just changed: the database gave it with the row, or it noted it for the site to give (docs/infra/avisos-del-sitio.md). Then its push. */
export function avisoDeLaPostulacion(db: Admin, applicationId: string, persona: string | null) {
  avisar(persona, { tema: "avisos", que: "nuevo" });
  const contada = avisosDelSitio() ? contarNotas(db, applicationId) : Promise.resolve(0);
  despuesDeResponder(contada.then(() => drainPushOutbox({ limit: 10 })), "jobs-application:drain");
}

async function enviarTarjeta(db: Admin, { userId, professionalId, professionalProfileId, card, otraVez }: { userId: string; professionalId: string; professionalProfileId: string; card: TarjetaPostulacion; otraVez: boolean }): Promise<string | null> {
  const { data: existente } = await db.from("direct_conversations")
    .select("id, status, contexts")
    .eq("client_id", userId).eq("professional_id", professionalId)
    .in("status", ["open", "blocked"])
    .order("last_message_at", { ascending: false, nullsFirst: false })
    .limit(1).maybeSingle();
  // Una conversación bloqueada no se reabre por una postulación: llega al panel igual.
  if (existente?.status === "blocked") return null;
  // Tried before (postular-primero.ts), and it may have stopped right after the card: that one is enough.
  if (otraVez && existente) {
    const { data, error } = await db.from("direct_messages").select("id").eq("conversation_id", existente.id).eq("sender_id", userId).eq("card->>applicationId", card.applicationId).limit(1);
    if (error) throw error;
    if (data.length) return existente.id as string;
  }
  const origen = { type: "profile", title: card.jobTitle, at: new Date().toISOString() };
  // Their unread number is about to change (docs/infra/sin-leer-d1.md); the copy of the minute ends the note.
  await avisarCambio([userId, professionalProfileId]);
  let conversationId = existente?.id as string | undefined;
  if (!conversationId) {
    const { data: creada, error } = await db.from("direct_conversations").insert({
      client_id: userId, professional_id: professionalId, professional_profile_id: professionalProfileId,
      subject: card.jobTitle, contexts: [origen],
    }).select("id").single();
    if (error || !creada) throw error ?? new Error("conversation");
    conversationId = creada.id as string;
  } else {
    const previos = Array.isArray(existente?.contexts) ? existente.contexts as Array<Record<string, unknown>> : [];
    await db.from("direct_conversations").update({
      subject: card.jobTitle, contexts: [origen, ...previos.filter((c) => c?.title !== card.jobTitle)].slice(0, 12),
      client_deleted_at: null, professional_deleted_at: null, updated_at: new Date().toISOString(),
    }).eq("id", conversationId);
  }
  const texto = `Postulación a "${card.jobTitle}"`.slice(0, 2000), seguir = seguirEnvio(db, { conversationId, senderId: userId, body: texto });
  if (process.env.MENSAJES_DO_WRITE === "1" && !(await (await import("@/lib/direct-chat/buzon")).vaciar(db, conversationId))) throw new Error("earlier messages are still waiting");
  const { data: enviado, error } = await cambiandoHilo(conversationId, () => db.rpc("send_direct_message_atomic", {
    p_conversation_id: conversationId,
    p_sender_id: userId,
    p_body: texto,
    p_attachment_urls: [],
    p_card: card,
  }));
  seguir?.({ message: Array.isArray(enviado) ? enviado[0] : enviado, error });
  if (error) throw error;
  despuesDeResponder(copiarCambio(), "jobs-application:copia");
  avisarMensaje({ id: conversationId, client_id: userId, professional_profile_id: professionalProfileId }, userId);
  return conversationId;
}
