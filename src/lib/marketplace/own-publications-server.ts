import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { empleosDeLaCopia, type EmployerOfJobs } from "@/lib/jobs/copia";
import { empleosDeClientesDisponibles } from "@/lib/jobs/empleador-server";
import { JOB_APPLICATIONS_EMBED, JOB_CLIENT_EMPLOYER_COLUMNS, JOB_COLUMNS, OFFER_COLUMNS } from "./publication-columns";
import { withOwnContact } from "./publication-contact-server";

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type SessionClient = SupabaseClient<any, any, any>;
type Row = Record<string, unknown> & { id: string };

/**
 * The publications of the person in session, as their own lists and editors need them.
 *
 * Read with THEIR session (row security decides, exactly as when the browser asked), with named columns; the number of
 * each publication is added by the server afterwards. The caller passes the owner it resolved from the session
 * (`professionals.profile_id = user` or `my_employer_profile()`), never an id that came in the request.
 */
export async function ownJobsWithApplications(
  supabase: SessionClient,
  owner: EmployerOfJobs,
  userId: string,
): Promise<Row[]> {
  const columns = (await empleosDeClientesDisponibles()) ? `${JOB_COLUMNS}, ${JOB_CLIENT_EMPLOYER_COLUMNS}` : JOB_COLUMNS;
  // From their copy in D1 when it is on and can answer (docs/infra/empleos-d1.md); the number is read live either way.
  const copied = await empleosDeLaCopia(supabase, owner, columns);
  if (copied) return withOwnContact("job_posts", copied, userId);
  const query = supabase.from("job_posts").select(`${columns}, ${JOB_APPLICATIONS_EMBED}`);
  const { data, error } = await ("employerId" in owner ? query.eq("employer_id", owner.employerId) : query.eq("employer_profile_id", owner.employerProfileId))
    .order("created_at", { ascending: false });
  if (error) throw new Error(`own-jobs-unavailable: ${error.code ?? "unknown"}`);
  return withOwnContact("job_posts", (data ?? []) as unknown as Row[], userId);
}

export async function ownOffers(supabase: SessionClient, professionalId: string, userId: string): Promise<Row[]> {
  const { data, error } = await supabase.from("professional_offers").select(OFFER_COLUMNS)
    .eq("professional_id", professionalId).order("created_at", { ascending: false });
  if (error) throw new Error(`own-offers-unavailable: ${error.code ?? "unknown"}`);
  return withOwnContact("professional_offers", (data ?? []) as unknown as Row[], userId);
}
