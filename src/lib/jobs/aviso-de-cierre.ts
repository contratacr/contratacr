import { createAdminClient } from "@/lib/supabase/admin";
import { sendNotificationPushRows } from "@/lib/push/notify";

type Aviso = { user_id: string; type: string; title: string; message: string; data: Record<string, unknown> };

async function guardar(filas: Aviso[]) {
  if (!filas.length) return;
  const { error } = await createAdminClient().from("notifications").insert(filas);
  if (error) throw error;
  await sendNotificationPushRows(filas);
}

/** The job was closed: whoever is still waiting for an answer hears it once. Never throws. */
export async function avisarCierreDeEmpleo(jobId: string, titulo: string) {
  try {
    const { data } = await createAdminClient().from("job_applications").select("id, applicant_id, status").eq("job_id", jobId);
    await guardar(((data ?? []) as Array<{ id: string; applicant_id: string | null; status: string }>)
      .filter((a) => a.applicant_id && !["withdrawn", "rejected", "hired"].includes(a.status))
      .map((a) => ({
        user_id: a.applicant_id!, type: "job_application_status", title: "El empleo ya se cerró",
        message: `"${titulo}" ya no recibe postulaciones. La suya sigue guardada.`,
        data: { link: `/empleos/${jobId}/postular`, job_id: jobId, job_title: titulo, application_id: a.id },
      })));
  } catch (error) { console.error("[aviso-de-cierre]", error); }
}

/** The review of a client's job ended: published, or not and why. Never throws. */
export async function avisarRevisionDeEmpleo({ jobId, titulo, duenoId, aprobado, motivo }: { jobId: string; titulo: string; duenoId: string; aprobado: boolean; motivo: string }) {
  try {
    await guardar([{
      user_id: duenoId, type: "job_application_status", title: aprobado ? "Su empleo ya está publicado" : "Su empleo no se publicó",
      message: aprobado ? `"${titulo}" ya se puede ver en Empleos.` : `"${titulo}" necesita un cambio. Motivo: ${motivo}`,
      data: { link: `/empleos/mis-empleos?job=${jobId}`, job_id: jobId, job_title: titulo },
    }]);
  } catch (error) { console.error("[aviso-de-revision]", error); }
}
