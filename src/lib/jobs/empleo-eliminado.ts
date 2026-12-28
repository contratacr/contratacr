import type { SupabaseClient } from "@supabase/supabase-js";
import { CV_BUCKET } from "@/lib/cv/file-validation";
import { fileBucket } from "@/lib/files";
import { avisar } from "@/lib/notifications/avisar";
import { repairVisibleText } from "@/lib/text/repair-visible-text";

// What a deleted job leaves behind: the people who had applied and the résumés and letters they uploaded for it. The rows of the
// applications go with the job by themselves; their files and their owners have to be read before.

export type PostulacionDelEmpleo = { id: string; applicant_id: string | null; status: string; cv_file_path: string | null; letter_file_path: string | null };
const COLUMNAS = "id, applicant_id, status, cv_file_path, letter_file_path";

/** The applications of these jobs. Throws when they cannot be read: without them nothing may be deleted. */
export async function postulacionesDeEmpleos(db: SupabaseClient, jobIds: readonly string[]): Promise<PostulacionDelEmpleo[]> {
  const todas: PostulacionDelEmpleo[] = [];
  for (let i = 0; i < jobIds.length; i += 50) for (let desde = 0; ; desde += 1000) {
    const { data, error } = await db.from("job_applications").select(COLUMNAS).in("job_id", jobIds.slice(i, i + 50)).order("id").range(desde, desde + 999);
    if (error) throw new Error(`job-applications-unavailable: ${error.code ?? "unknown"}`);
    todas.push(...((data ?? []) as PostulacionDelEmpleo[]));
    if ((data?.length ?? 0) < 1000) break;
  }
  return todas;
}

export const archivosDe = (postulaciones: readonly PostulacionDelEmpleo[]) =>
  [...new Set(postulaciones.flatMap((a) => [a.cv_file_path, a.letter_file_path]).filter((p): p is string => !!p))];

/** The job is already deleted: its files leave and whoever was still waiting for an answer hears it once. Never throws. */
export async function despedirPostulaciones(db: SupabaseClient, jobId: string, title: string, postulaciones: readonly PostulacionDelEmpleo[]): Promise<void> {
  const archivos = archivosDe(postulaciones), titulo = repairVisibleText(title) || "El empleo";
  for (let i = 0; i < archivos.length; i += 100) {
    const { error } = await fileBucket(db, CV_BUCKET).remove(archivos.slice(i, i + 100)).catch((e: unknown) => ({ error: e }));
    if (error) console.error("[empleo-eliminado] files not removed", jobId);
  }
  const filas = postulaciones.filter((a) => a.applicant_id && !["withdrawn", "rejected", "hired"].includes(a.status)).map((a) => ({
    llave: `empleo-eliminado:${jobId}`,
    user_id: a.applicant_id!, type: "job_application_status", title: "El empleo se eliminó",
    message: `"${titulo}" ya no está disponible. Su postulación se borró, con los documentos que envió.`,
    data: { link: "/empleos", job_title: titulo },
  }));
  try {
    if (filas.length && (await avisar(db, filas)).error) console.error("[empleo-eliminado] not told", jobId);
  } catch (error) { console.error("[empleo-eliminado]", error); }
}

/** The documents that other people sent to the jobs of an account that is being deleted, as a professional or as a client (775). Throws when they cannot be known. */
export async function documentosRecibidosPor(db: SupabaseClient, userId: string): Promise<string[]> {
  const ids = async (tabla: "professionals" | "employer_profiles") => {
    const { data, error } = await db.from(tabla).select("id").eq("profile_id", userId);
    if (error && !SIN_TABLA.has(String(error.code))) throw new Error(error.message);
    return ((data ?? []) as { id: string }[]).map((f) => f.id);
  };
  const [pros, clientes] = await Promise.all([ids("professionals"), ids("employer_profiles")]);
  const empleos: string[] = [];
  for (const [columna, duenos] of [["employer_id", pros], ["employer_profile_id", clientes]] as const) {
    if (!duenos.length) continue;
    const { data, error } = await db.from("job_posts").select("id").in(columna, duenos).limit(1000);
    if (error) throw new Error(error.message);
    empleos.push(...((data ?? []) as { id: string }[]).map((f) => f.id));
  }
  return empleos.length ? archivosDe(await postulacionesDeEmpleos(db, empleos)) : [];
}
/** A database where 775 is not there yet has no client employers. */
const SIN_TABLA = new Set(["42P01", "42703", "PGRST205", "PGRST204"]);
