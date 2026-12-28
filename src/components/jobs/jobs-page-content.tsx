import { notFound } from "next/navigation";
import { getProfessionalDisplayName } from "@/lib/display-name";
import { JobsBoard } from "@/components/jobs/jobs-board";
import { LoadFailedScreen } from "@/components/error/load-failed-screen";
import { recordServerInteraction } from "@/lib/analytics/server-events";
import { type JobPost } from "@/lib/jobs";
import { knownPerson } from "@/lib/supabase/get-user";
import { createClient } from "@/lib/supabase/server";
import { repairVisibleText } from "@/lib/text/repair-visible-text";
import { contactFlagsFor, profesionalesBloqueados } from "@/lib/contact-flags";
import { profesionalesQueBloqueo } from "@/lib/queries/bloqueos";
import { initialContactAvailability } from "@/lib/direct-chat/availability";
import { ContactAvailabilityProvider } from "@/hooks/use-profesional-con-app";
import { autorNoDisponible, duenoDeEmpleo } from "@/lib/jobs/empleador";
import { embedEmpleadorCliente, empleosDeClientesDisponibles } from "@/lib/jobs/empleador-server";
import { cargarCandidato } from "@/lib/jobs/candidato-server";
import { JOB_COLUMNS } from "@/lib/marketplace/publication-columns";
import type { Published } from "@/lib/marketplace/d1/boards";
import { publicationContacts } from "@/lib/marketplace/publication-contact-server";

export async function JobsPageContent({ initialSelectedJobId = null, returnTo = null, detailOnly = false, copied = null }: { initialSelectedJobId?: string | null; returnTo?: string | null; detailOnly?: boolean; copied?: Published | null } = {}) {
  const supabase = await createClient();
  const user = await knownPerson(supabase);
  // Without a session, the job as its page already read it from the copy (docs/infra/tableros-d1.md). With one, the database: how many applied is
  // only told to its owner, by the permissions of the database.
  const copia = user ? null : copied;
  // Los empleos, si quien mira puede publicar y, desde el 30-nov-2026, si ya
  // tiene CV y a qué empleos se postuló (para «Postularme» y los accesos).
  // Visitors without an account have no permission on job_applications (migration 660): asking for the count made the
  // whole query fail and a shared job link opened an empty screen.
  const clientesListos=!copia&&await empleosDeClientesDisponibles();
  const empleador=copia?"":`professionals!job_posts_employer_id_fkey(profile_id,slug,business_name,verification_status,profiles(full_name,avatar_url,is_disabled))${await embedEmpleadorCliente("cuenta")}`;
  // Named columns: the session cannot read the number of a job (publication-columns.ts).
  const columnas=clientesListos?`${JOB_COLUMNS}, employer_profile_id`:JOB_COLUMNS;
  let jobQuery=supabase
      .from("job_posts")
      .select((user?`${columnas}, job_applications(count), ${empleador}`:`${columnas}, ${empleador}`) as "*")
      .eq("status", "published")
      .order("created_at", { ascending: false })
      .limit(detailOnly ? 1 : 100);
  if(detailOnly&&initialSelectedJobId)jobQuery=jobQuery.eq("id",initialSelectedJobId);
  const [jobsResult,professionalResult,empleadorResult,candidato]=await Promise.all([
    copia ? { data: [copia.row], error: null } : jobQuery,
    user ? supabase.from("professionals").select("id").eq("profile_id", user.id).maybeSingle() : Promise.resolve({ data: null, error: null }),
    user && clientesListos ? supabase.from("employer_profiles").select("id").eq("profile_id", user.id).maybeSingle() : Promise.resolve({ data: null, error: null }),
    // «Crear mi CV» o «Revisar/actualizar mi CV», y «Postulación enviada»:
    // se sabe en el servidor para que el botón salga bien desde el principio.
    cargarCandidato(supabase, user?.id),
  ]);

  const { data, error: jobsError } = jobsResult;
  const { data: professional, error: professionalError } = professionalResult;
  const employerProfile = empleadorResult.data as { id?: string } | null;

  if (jobsError) {
    console.error("Could not load published jobs", jobsError.message);
    return <LoadFailedScreen />;
  }
  if (professionalError) console.error("Could not load current professional for jobs", professionalError.message);

  const idsEmpleadores = ((data ?? []) as Array<Record<string, unknown>>).map((row) => String(row.employer_id ?? "")).filter(Boolean);
  const [banderas, bloqueados, bloqueadosPorMi, numeros] = copia ? [{ [String(copia.row.employer_id ?? "")]: { hasWhatsapp: copia.contact.whatsapp, allowPhoneCall: copia.contact.calls } }, new Set<string>(), new Set<string>(), new Map<string, string>()] : await Promise.all([contactFlagsFor(idsEmpleadores), profesionalesBloqueados(idsEmpleadores), profesionalesQueBloqueo(user?.id, idsEmpleadores),
    // The number of each job, read by the server: a flag for everybody, the number itself only for its owner.
    publicationContacts("job_posts", ((data ?? []) as Array<Record<string, unknown>>).map((row) => String(row.id ?? "")))]);

  const jobs = ((data ?? []) as Array<Record<string, unknown>>)
    .filter((row) => !autorNoDisponible(row) && !bloqueados.has(String(row.employer_id ?? "")) && !bloqueadosPorMi.has(String(row.employer_id ?? "")))
    .map((row) => {
    const employer = row.professionals as { slug?: string; business_name?: string; verification_status?: string | null; profiles?: { full_name?: string; avatar_url?: string | null } | null } | null;
    const employerClient = row.employer_profiles as { display_name?: string | null } | null;
    const applicationCountRow = Array.isArray(row.job_applications) ? row.job_applications[0] as { count?: number | string } | undefined : undefined;
    const applicationCount = Number(applicationCountRow?.count ?? 0);
    // Same rule as the list (feed-server): the number never travels and a hidden salary stays hidden, except to the owner.
    const esMio = !!user && duenoDeEmpleo(row as never).profileId === user.id;
    // The joined rows of the employer were only needed here (name, photo, owner): the screen receives the fields below.
    const { professionals: _professionals, employer_profiles: _employerProfiles, ...publico } = row;
    void _professionals; void _employerProfiles;
    return {
      ...publico,
      // Un empleo de cliente no tiene profesional: el id queda vacío y el
      // contacto sale por el WhatsApp de la vacante.
      employer_id: String(row.employer_id ?? ""),
      employer_profile_id: (row.employer_profile_id as string | null | undefined) ?? null,
      contact_whatsapp: esMio ? numeros.get(String(row.id)) ?? null : undefined,
      ...(esMio || row.show_salary ? {} : { salary_min: null, salary_max: null }),
      title: repairVisibleText(String(row.title ?? "")),
      description: repairVisibleText(String(row.description ?? "")),
      employer_name: repairVisibleText(employer ? getProfessionalDisplayName(employer.profiles?.full_name || "", employer.business_name).primaryDesktop || "Profesional en ContrataCR" : employerClient?.display_name || "ContrataCR"),
      employer_slug: employer?.slug ?? null,
      employer_avatar_url: employer?.profiles?.avatar_url ?? null,
      // Las ofertas de trabajo falsas son una estafa común: quien busca empleo
      // necesita ver que el empleador existe (8-oct-2026).
      employer_verified: employer?.verification_status === "verified",
      // Contactar al que publica el empleo sin pasar por el formulario: hoy la
      // gente escribe por WhatsApp, no espera una postulación dentro del app.
      // Viajan BANDERAS, nunca el número ni el correo: eso sale al tocar el
      // botón por /api/contact/whatsapp-link y /api/contact/reveal, que tienen
      // tope por hora. Es la misma regla que el listado de /buscar.
      // El WhatsApp propio de la vacante manda sobre el de la cuenta.
      employer_has_whatsapp: !!copia?.contact.number || numeros.has(String(row.id)) || !!banderas[String(row.employer_id ?? "")]?.hasWhatsapp,
      employer_allow_phone_call: !!banderas[String(row.employer_id ?? "")]?.allowPhoneCall,
      application_count: Number.isFinite(applicationCount) ? applicationCount : 0,
    } as JobPost;
  });

  // Its account is suspended, or this person blocked it: the same answer as a promotion, never an empty screen.
  if (detailOnly && !jobs.length) notFound();
  if (detailOnly && initialSelectedJobId) {
    const viewed = jobs.find((job) => job.id === initialSelectedJobId);
    if (viewed && viewed.employer_id && viewed.employer_id !== professional?.id) {
      void recordServerInteraction({ type: "job_view", source: "jobs", professionalId: viewed.employer_id, categoryId: viewed.service_category_id ?? null, viewerUserId: user?.id ?? null, metadata: { jobId: viewed.id } });
    }
  }

  const contact = await initialContactAvailability(user?.id, jobs.filter(job => !!job.employer_id).map(job => {
    const row = (data ?? []).find(row => row.id === job.id);
    const employer = row?.professionals as { profile_id?: string } | null;
    return { id: job.employer_id, profileId: employer?.profile_id };
  }), true);
  return (
    <ContactAvailabilityProvider {...contact} publication>
    <JobsBoard
      jobs={jobs}
      canPost={!!professional}
      initialSelectedJobId={initialSelectedJobId}
      returnTo={returnTo}
      currentProfessionalId={professional?.id ?? null}
      currentEmployerProfileId={employerProfile?.id ?? null}
      currentUserId={user?.id ?? null}
      detailOnly={detailOnly}
      candidato={candidato}
    />
    </ContactAvailabilityProvider>
  );
}

