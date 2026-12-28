import type { SupabaseClient } from "@supabase/supabase-js";
import { despuesDeResponder } from "@/lib/after-response";
import { correoAlCerrar } from "@/lib/publications/correo-al-cerrar";
import { createAdminClient } from "@/lib/supabase/admin";
import { avisar, type AvisoConLlave } from "@/lib/notifications/avisar";
import { puedeVolverAAvisar } from "@/lib/notifications/volver-a-avisar";
import { repairVisibleText } from "@/lib/text/repair-visible-text";

async function guardar(filas: AvisoConLlave[]) {
  const { error } = await avisar(createAdminClient(), filas);
  if (error) throw error;
}

type Postulacion = { id: string; applicant_id: string | null; status: string };

/** Whoever is still waiting for an answer hears it once. `revision`: when the job had last changed before closing, so closing it again another day is told again. False: it could not be told. */
export async function contarCierreDeEmpleo(db: SupabaseClient, jobId: string, { title, revision }: { title: string; revision: string }, postulaciones: readonly Postulacion[], puede: () => Promise<boolean>): Promise<boolean> {
  const titulo = repairVisibleText(title) || "El empleo";
  const filas = postulaciones.filter((a) => a.applicant_id && !["withdrawn", "rejected", "hired"].includes(a.status))
    .map((a) => ({
      llave: `empleo-cerrado:${jobId}:${revision}`,
      user_id: a.applicant_id!, type: "job_application_status", title: "El empleo ya se cerró",
      message: `"${titulo}" ya no recibe postulaciones. La suya sigue guardada.`,
      data: { link: `/empleos/${jobId}/postular`, job_id: jobId, job_title: titulo, application_id: a.id },
    }));
  if (!filas.length || !(await puede())) return true;
  if ((await avisar(db, filas)).error) return false;
  despuesDeResponder(correoAlCerrar({
    destinatarios: filas.map((f) => f.user_id), eventId: `empleo-cerrado:${jobId}:${revision}`, asunto: `"${titulo}" ya no recibe postulaciones`, titular: `"${titulo}" ya no recibe postulaciones.`, parrafos: ["La suya sigue guardada. Puede ver otros empleos abiertos."],
    boton: { texto: "Ver empleos", ruta: "/empleos" }, porQue: "Le llega porque se postuló a un empleo en ContrataCR.", campana: "aviso-postulacion",
  }), "empleo-cerrado:correo");
  return true;
}

/** The job was closed by the usual way. Never throws. */
export async function avisarCierreDeEmpleo(jobId: string, title: string, revision: string, duenoId: string, puede = () => puedeVolverAAvisar(duenoId, `empleo-cerrado:${jobId}`)) {
  try {
    const db = createAdminClient(), { data } = await db.from("job_applications").select("id, applicant_id, status").eq("job_id", jobId);
    if (!await contarCierreDeEmpleo(db, jobId, { title, revision }, (data ?? []) as Postulacion[], puede)) console.error("[aviso-de-cierre] not told");
  } catch (error) { console.error("[aviso-de-cierre]", error); }
}

/** The review of a client's job ended: published, or not and why. `revision`: when the reviewed text was saved. Never throws. */
export async function avisarRevisionDeEmpleo({ jobId, titulo, duenoId, aprobado, motivo, revision }: { jobId: string; titulo: string; duenoId: string; aprobado: boolean; motivo: string; revision: string }) {
  try {
    await guardar([{
      llave: `empleo-revisado:${jobId}:${aprobado ? "publicado" : "devuelto"}:${revision}`,
      user_id: duenoId, type: "job_application_status", title: aprobado ? "Su empleo ya está publicado" : "Su empleo no se publicó",
      message: aprobado ? `"${titulo}" ya se puede ver en Empleos.` : `"${titulo}" necesita un cambio. Motivo: ${motivo}`,
      data: { link: `/empleos/mis-empleos?job=${jobId}`, job_id: jobId, job_title: titulo },
    }]);
  } catch (error) { console.error("[aviso-de-revision]", error); }
}
