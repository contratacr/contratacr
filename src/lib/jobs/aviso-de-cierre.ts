import { createAdminClient } from "@/lib/supabase/admin";
import { avisar, type AvisoConLlave } from "@/lib/notifications/avisar";
import { puedeVolverAAvisar } from "@/lib/notifications/volver-a-avisar";

async function guardar(filas: AvisoConLlave[]) {
  const { error } = await avisar(createAdminClient(), filas);
  if (error) throw error;
}

/** The job was closed: whoever is still waiting for an answer hears it once. `revision`: when the job had last changed before
 * closing, so closing it again another day is told again. Never throws. */
export async function avisarCierreDeEmpleo(jobId: string, titulo: string, revision: string, duenoId: string) {
  try {
    const { data } = await createAdminClient().from("job_applications").select("id, applicant_id, status").eq("job_id", jobId);
    const filas = ((data ?? []) as Array<{ id: string; applicant_id: string | null; status: string }>)
      .filter((a) => a.applicant_id && !["withdrawn", "rejected", "hired"].includes(a.status))
      .map((a) => ({
        llave: `empleo-cerrado:${jobId}:${revision}`,
        user_id: a.applicant_id!, type: "job_application_status", title: "El empleo ya se cerró",
        message: `"${titulo}" ya no recibe postulaciones. La suya sigue guardada.`,
        data: { link: `/empleos/${jobId}/postular`, job_id: jobId, job_title: titulo, application_id: a.id },
      }));
    if (filas.length && await puedeVolverAAvisar(duenoId, `empleo-cerrado:${jobId}`)) await guardar(filas);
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
