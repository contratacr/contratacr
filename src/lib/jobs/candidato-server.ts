import "server-only";
import type { createClient } from "@/lib/supabase/server";
import type { Candidato } from "@/components/jobs/candidato-context";

/**
 * Si quien mira tiene un CV en ContrataCR y a qué empleos se postuló. Con el
 * cliente de la sesión: las dos tablas solo le devuelven lo suyo (RLS).
 */
export async function cargarCandidato(db: Awaited<ReturnType<typeof createClient>>, userId: string | null | undefined): Promise<Candidato | null> {
  if (!userId) return null;
  const [cvs, postulaciones] = await Promise.all([
    db.from("cv_documents").select("id").eq("tipo", "cv").limit(1),
    db.from("job_applications").select("job_id, status").eq("applicant_id", userId).limit(200),
  ]);
  return {
    tieneCv: ((cvs.data ?? []) as unknown[]).length > 0,
    postulaciones: Object.fromEntries(((postulaciones.data ?? []) as Array<{ job_id: string; status: string }>).map((p) => [p.job_id, p.status])),
  };
}
