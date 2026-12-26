import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { areaRead, queryArea } from "@/lib/data-d1";
import { cuentaPuedeLeerCopias, lectorConCopia } from "@/lib/notifications/copia";
import { createAdminClient } from "@/lib/supabase/admin";

// Reading a person's own jobs, the applications to them and the applications they sent from their copy in D1 (docs/infra/empleos-d1.md).
// Off unless JOBS_D1_SYNC and JOBS_D1_READ are 1. Every answer may be null: the caller then asks the database, exactly as before.
// The copy has no permissions of its own: every query carries its owner, whom the caller took from the session, and the account is
// checked live. Only for showing: applying, editing, the documents and the contact details keep asking the database.

type Row = Record<string, unknown>;
export type EmployerOfJobs = { employerId: string } | { employerProfileId: string };

export const empleosEnCopia = () => areaRead("empleos");

/** For a route, with the copy on: the answer that refuses a closed account or a missing second factor, or null to go on. */
export async function cuentaQueNoLeeEmpleos(req: Request): Promise<Response | null> {
  if (!empleosEnCopia()) return null;
  const lector = await lectorConCopia(req, true);
  return lector instanceof Response ? lector : null;
}
/** The same for a page. False: show nothing. Throws if the account cannot be checked. */
export async function puedeVerSusEmpleos(supabase: SupabaseClient, userId: string): Promise<boolean> {
  return !empleosEnCopia() || cuentaPuedeLeerCopias(supabase, userId);
}

/** An application that D1 saved first reaches whoever publishes when the database has it, with its documents. */
const EN_CAMINO = () => process.env.JOBS_D1_WRITE ? " and not exists(select 1 from pending_writes w where w.area='empleos' and w.k=json_array('job_applications',a.job_id,a.applicant_id))" : "";
const APPLICATION = ["id", "status", "created_at", "note", "answers", "cv_source", "letter_source", "conversation_id"] as const;

/** Rows by id, a hundred at a time (they travel in the address). Throws when one read fails. */
async function byId(ids: readonly unknown[], read: (some: string[]) => PromiseLike<{ data: unknown; error: { code?: string } | null }>): Promise<Map<string, Row>> {
  const wanted = [...new Set(ids.filter((id): id is string => typeof id === "string"))], groups: string[][] = [];
  for (let i = 0; i < wanted.length; i += 100) groups.push(wanted.slice(i, i + 100));
  const found = await Promise.all(groups.map(async (some) => {
    const { data, error } = await read(some);
    if (error) throw new Error(`own-jobs-unavailable: ${error.code ?? "unknown"}`);
    return (data ?? []) as Row[];
  }));
  return new Map(found.flat().map((row) => [String(row.id), row]));
}

/**
 * The jobs of one employer in any state, newest first, each with its applications: the same rows as the query of
 * own-publications-server.ts. The name of each applicant is read live with the session, and so is the old cover letter
 * (before migration 660, when an application had no résumé), which is not copied.
 */
export async function empleosDeLaCopia(supabase: SupabaseClient, owner: EmployerOfJobs, columns: string): Promise<Array<Row & { id: string }> | null> {
  if (!empleosEnCopia()) return null;
  const [column, id] = "employerId" in owner ? ["employer_id", owner.employerId] : ["employer_profile_id", owner.employerProfileId];
  const wanted = columns.split(",").map((c) => c.trim());
  const rows = await queryArea("empleos", "own jobs", [
    { sql: `select ${wanted.join(",")} from job_posts where ${column}=?1 order by created_at desc`, args: [id] },
    { sql: `select ${APPLICATION.map((c) => `a.${c}`).join(",")},a.job_id,a.applicant_id from job_applications a join job_posts j on j.id=a.job_id where j.${column}=?1${EN_CAMINO()} order by a.created_at desc`, args: [id] },
  ]);
  if (!rows) return null;
  const { decodeRow } = await import("@/lib/data-d1/tables"), [jobs, applications] = rows;
  const [people, letters] = await Promise.all([
    byId(applications!.map((a) => a.applicant_id), (ids) => supabase.from("profiles").select("id, full_name").in("id", ids)),
    byId(applications!.filter((a) => !a.cv_source).map((a) => a.id), (ids) => supabase.from("job_applications").select("id, cover_letter").in("id", ids)),
  ]);
  const byJob = new Map<string, Row[]>();
  for (const a of applications!) {
    const person = people.get(String(a.applicant_id)), list = byJob.get(String(a.job_id)) ?? [];
    list.push({ ...decodeRow("job_applications", a, APPLICATION), cover_letter: letters.get(String(a.id))?.cover_letter ?? null, profiles: person ? { full_name: person.full_name ?? null } : null });
    byJob.set(String(a.job_id), list);
  }
  return jobs!.map((job) => ({ ...decodeRow("job_posts", job, wanted), id: String(job.id), job_applications: byJob.get(String(job.id)) ?? [] }));
}

/** The applications that a person sent and did not withdraw, each with its job, as the query of /api/jobs/applications. The name of the employer is read live. */
export async function postulacionesDeLaCopia(applicantId: string): Promise<Row[] | null> {
  const rows = await queryArea("empleos", "own applications", [{
    sql: `select a.id,a.status,a.created_at,a.job_id,j.title,j.status job_status,j.application_deadline,j.employer_id,j.employer_profile_id
      from job_applications a join job_posts j on j.id=a.job_id where a.applicant_id=?1 and a.status<>'withdrawn' order by a.created_at desc limit 50`, args: [applicantId],
  }]);
  if (!rows) return null;
  const db = createAdminClient();
  const [professionals, clients] = await Promise.all([
    byId(rows[0]!.map((r) => r.employer_id), (ids) => db.from("professionals").select("id, business_name, profiles(full_name)").in("id", ids)),
    byId(rows[0]!.map((r) => r.employer_profile_id), (ids) => db.from("employer_profiles").select("id, display_name").in("id", ids)),
  ]);
  return rows[0]!.map((r) => ({
    id: r.id, status: r.status, created_at: r.created_at,
    job_posts: { id: r.job_id, title: r.title, status: r.job_status, application_deadline: r.application_deadline, professionals: professionals.get(String(r.employer_id)) ?? null, employer_profiles: clients.get(String(r.employer_profile_id)) ?? null },
  }));
}
