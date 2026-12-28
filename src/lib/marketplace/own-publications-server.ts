import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { empleosDeLaCopia, type EmployerOfJobs } from "@/lib/jobs/copia";
import { contactosDePostulantes } from "@/lib/jobs/contacto-postulantes";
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

/** The client employer of the person in session, if they ever published as one (migration 775). Throws if it cannot be known. */
export async function ownEmployerProfile(supabase: SessionClient): Promise<ClientEmployer | null> {
  if (!(await empleosDeClientesDisponibles())) return null;
  const { data, error } = await supabase.rpc("my_employer_profile").maybeSingle<{ id: string; display_name: string; whatsapp: string | null }>();
  if (error) throw new Error(`own-employer-unavailable: ${error.code ?? "unknown"}`);
  return data ? { id: data.id, displayName: data.display_name, whatsapp: data.whatsapp ?? "" } : null;
}
export type ClientEmployer = { id: string; displayName: string; whatsapp: string };
export type MyJobs = { professionalId: string | null; clientEmployer: ClientEmployer | null; jobs: Row[] };

/**
 * All the jobs of the person in session, newest first: those of their professional profile and those they published before as a client.
 * An account keeps both after creating a professional profile. Throws when something could not be read: a failure is never an empty list.
 */
export async function myJobs(supabase: SessionClient, userId: string): Promise<MyJobs> {
  const [{ data: professional, error }, clientEmployer] = await Promise.all([
    supabase.from("professionals").select("id").eq("profile_id", userId).maybeSingle(), ownEmployerProfile(supabase),
  ]);
  if (error) throw new Error(`own-jobs-unavailable: ${error.code ?? "unknown"}`);
  const [asProfessional, asClient] = await Promise.all([
    professional ? ownJobsWithApplications(supabase, { employerId: professional.id }, userId) : [],
    clientEmployer ? ownJobsWithApplications(supabase, { employerProfileId: clientEmployer.id }, userId) : [],
  ]);
  // A client employer has no Mensajes with the applicant: their e-mail and phone (the form says they are shared), only of these jobs.
  const contacts = asClient.length ? await contactosDePostulantes(userId, asClient.map((job) => job.id)) : null;
  const withContacts = asClient.map((job) => ({ ...job, job_applications: ((job.job_applications ?? []) as Row[]).map((a) => ({ ...a, contacto: contacts?.get(String(a.id)) ?? null })) }));
  const jobs = asProfessional.length && withContacts.length
    ? [...asProfessional, ...withContacts].sort((a, b) => Date.parse(String((b as Row).created_at)) - Date.parse(String((a as Row).created_at)))
    : [...asProfessional, ...withContacts];
  return { professionalId: professional?.id ?? null, clientEmployer, jobs };
}

export async function ownOffers(supabase: SessionClient, professionalId: string, userId: string): Promise<Row[]> {
  const { data, error } = await supabase.from("professional_offers").select(OFFER_COLUMNS)
    .eq("professional_id", professionalId).order("created_at", { ascending: false });
  if (error) throw new Error(`own-offers-unavailable: ${error.code ?? "unknown"}`);
  return withOwnContact("professional_offers", (data ?? []) as unknown as Row[], userId);
}
