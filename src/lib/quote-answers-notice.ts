import type { SupabaseClient } from "@supabase/supabase-js";
import { despuesDeResponder } from "@/lib/after-response";
import { avisar } from "@/lib/notifications/avisar";
import type { AnswerResult } from "@/lib/quote-answers";

/** The business hears what its client answered: bell and push, and an e-mail if it has no app. Once for each answer, whatever the taps. */
export function contarRespuesta(db: SupabaseClient, r: Extract<AnswerResult, { ok: true }>, name: string | null) {
  const { owner, id, answer, at } = r;
  if (!owner || !id || !answer || !at) return;
  const si = answer === "accepted", cual = r.title || (r.number ? `N.º ${String(r.number).padStart(4, "0")}` : ""), quien = name?.trim() || "Su cliente";
  const title = si ? "Aceptaron su cotización" : "Respondieron su cotización";
  const message = si ? `${quien} aceptó la cotización${cual ? ` "${cual}"` : ""}.` : `A su cliente no le interesa la cotización${cual ? ` "${cual}"` : ""}.`;
  const link = r.kind === "estimate" ? `/dashboard/pro?tab=pro_estimates&estimacionCompartida=${r.estimateId}&versionCompartida=${id}` : `/dashboard/profesional?tab=quotes&ver=${id}`, llave = `cotizacion:${id}:${answer}:${at}`;
  despuesDeResponder((async () => {
    const { error } = await avisar(db, { llave, user_id: owner, type: si ? "quote_accepted" : "quote_declined", title, message, data: { link, quote_kind: r.kind, quote_title: cual, client_name: name?.trim() || null } });
    if (error) console.error("[quote-answers] notice", error.message);
    const { avisarPorCorreoSinApp } = await import("@/lib/notifications/aviso-por-correo");
    await avisarPorCorreoSinApp({
      destinatarios: [owner], eventId: llave, asunto: title, titular: message,
      parrafos: [si ? "Escríbale para ponerse de acuerdo con la fecha." : "Si quiere, escríbale para saber si hay algo que cambiar."],
      boton: { texto: "Ver la cotización", ruta: link }, porQue: "Le llega porque envió esta cotización desde ContrataCR.", campana: "aviso-cotizacion",
    });
  })(), "respuesta de cotización");
}
