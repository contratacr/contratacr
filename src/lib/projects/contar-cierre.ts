import type { SupabaseClient } from "@supabase/supabase-js";
import { despuesDeResponder } from "@/lib/after-response";
import { avisar } from "@/lib/notifications/avisar";
import { correoAlCerrar } from "@/lib/publications/correo-al-cerrar";

/** A request that its client just closed. `revision`: when it had last changed before, so closing it again another day is told again. */
export type Cierre = { id: string; title: string; revision: string; /** Nobody closed it: it was thirty days without movement. */ porInactividad?: boolean };

/** Whoever sent a proposal, or was asked directly, stops waiting. `profesionales`: their profiles. False: it could not be told. */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export async function contarCierre(admin: SupabaseClient<any, any, any>, c: Cierre, profesionales: readonly (string | null | undefined)[], puede: () => Promise<boolean>): Promise<boolean> {
  const ids = [...new Set(profesionales.filter((x): x is string => !!x))];
  if (!ids.length) return true;
  const { data: pros, error } = await admin.from("professionals").select("profile_id").in("id", ids);
  if (error) return false;
  const personas = ((pros ?? []) as { profile_id: string | null }[]).flatMap((p) => (p.profile_id ? [p.profile_id] : []));
  const texto = c.porInactividad ? `La solicitud "${c.title}" se cerró por falta de movimiento. Ya no está activa.` : `El cliente canceló la solicitud "${c.title}". Ya no está activa.`;
  const filas = personas.map((user_id) => ({
    llave: `solicitud:${c.id}:cerrada:${c.revision}`,
    user_id, type: "project_cancelled", title: c.porInactividad ? "Se cerró una solicitud" : "El cliente cerró la solicitud",
    message: texto,
    data: { link: `/solicitudes/${c.id}`, project_id: c.id, project_title: c.title, ...(c.porInactividad ? { project_action: "closed_unanswered" } : {}) },
  }));
  if (!filas.length || !(await puede())) return true;
  if ((await avisar(admin, filas)).error) return false;
  despuesDeResponder(correoAlCerrar({
    destinatarios: personas, eventId: `cerrada:${c.id}:${c.revision}`, asunto: `Se cerró la solicitud "${c.title}"`, titular: texto, parrafos: ["Gracias por enviar su propuesta. Puede ver otras solicitudes abiertas."],
    boton: { texto: "Ver solicitudes", ruta: "/solicitudes" }, porQue: "Le llega porque participó en una solicitud de ContrataCR.", campana: "aviso-propuesta",
  }), "solicitud-cerrada:correo");
  return true;
}
