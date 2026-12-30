import type { SupabaseClient } from "@supabase/supabase-js";
import { avisar } from "@/lib/notifications/avisar";
import { detenidoTexto, noSeGuardoTexto, type NoSeGuardo } from "@/lib/notifications/no-se-guardo-texto";

// What somebody was told was done, and Supabase refused later (docs/infra/escrituras-d1.md, section 12): whoever did it hears it once. It never says why: a reason of the
// team is told where it is always told.
const TIPO: Record<NoSeGuardo, string> = { solicitud: "project_cancelled", empleo: "job_application_status", resena: "dir_review_replied", propuesta: "project_proposal_declined", cambio_propuesta: "project_proposal_declined", eleccion: "project_cancelled", correccion: "project_cancelled", postulacion: "job_application_status", voto: "dir_review_replied", lista: "dir_review_replied", aporte: "dir_review_replied", cotizacion: "project_cancelled", caso: "support_reply", negocio: "dir_review_replied", contacto_negocio: "dir_review_replied", reclamo: "dir_review_replied", reserva: "dir_review_replied", reserva_negocio: "dir_reservation_received", anuncio: "dir_review_replied", decision: "dir_review_replied" };

/** `detenido`: it was not refused; it is saved, and the team is looking at why it is not registered. `llave`: what was done, once. False: it could not be told now. */
export async function avisarNoSeGuardo(admin: Pick<SupabaseClient, "from">, n: { que: NoSeGuardo; llave: string; userId: string; nombre: string | null; link: string; detenido?: true; data?: Record<string, unknown> }): Promise<boolean> {
  // An account that is gone has nobody to tell, also when D1 keeps the notices first.
  const { data: quien, error: sinSaber } = await admin.from("profiles").select("id").eq("id", n.userId).maybeSingle();
  if (sinSaber || !quien) return !sinSaber;
  const { title, message } = (n.detenido ? detenidoTexto : noSeGuardoTexto)(n.que, n.nombre, false);
  const { error } = await avisar(admin, { llave: `${n.detenido ? "detenido" : "no-se-guardo"}:${n.llave}`, user_id: n.userId, type: TIPO[n.que], title, message, data: { ...n.data, link: n.link, ...(n.detenido ? { detenido: n.que } : { no_se_guardo: n.que }), ...(n.nombre ? { nombre: n.nombre } : {}) } });
  // The account is gone: there is nobody to tell.
  return !error || error.code === "23503";
}
