import { notFound, redirect } from "next/navigation";
import { prefijoDeIdioma } from "@/lib/prefijo-de-idioma";
import { getLocale } from "next-intl/server";
import { JobPostForm } from "@/components/jobs/job-post-form";
import { knownPerson } from "@/lib/supabase/get-user";
import { createClient } from "@/lib/supabase/server";
import { JOB_CLIENT_EMPLOYER_COLUMNS, JOB_COLUMNS } from "@/lib/marketplace/publication-columns";
import { withOwnContact } from "@/lib/marketplace/publication-contact-server";
import { LoadFailedScreen } from "@/components/error/load-failed-screen";
import { ownEmployerProfile } from "@/lib/marketplace/own-publications-server";
import { empleosDeClientesDisponibles } from "@/lib/jobs/empleador-server";
import type { JobPost } from "@/lib/jobs";

export const dynamic = "force-dynamic";

export default async function EditJobPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ from?: string }> }) {
  const locale = await getLocale();
  const { id } = await params;
  const query = await searchParams;
  const fromPanel = query.from === "panel";
  const editPath = `${prefijoDeIdioma(locale)}/empleos/${id}/editar${fromPanel ? "?from=panel" : ""}`;
  const supabase = await createClient();
  const user = await knownPerson(supabase);
  if (!user) redirect(`${prefijoDeIdioma(locale)}/login?redirect=${encodeURIComponent(editPath)}`);
  // Their job as a professional or as a client (migration 775): an account that later created a professional profile keeps both.
  const [{ data: professional, error: unknown }, clientEmployer] = await Promise.all([
    supabase.from("professionals").select("id").eq("profile_id", user.id).maybeSingle(), ownEmployerProfile(supabase).catch(() => undefined),
  ]);
  if (unknown || clientEmployer === undefined) return <LoadFailedScreen />;
  if (!professional && !clientEmployer) redirect(`${prefijoDeIdioma(locale)}/empleos/mis-empleos`);
  const columnas = (await empleosDeClientesDisponibles()) ? `${JOB_COLUMNS}, ${JOB_CLIENT_EMPLOYER_COLUMNS}` : JOB_COLUMNS;
  const { data, error } = await supabase.from("job_posts").select(columnas).eq("id", id).maybeSingle();
  if (error && error.code !== "22P02") return <LoadFailedScreen />;
  const publicado = data as unknown as JobPost | null;
  const comoCliente = !!publicado && !!clientEmployer && publicado.employer_profile_id === clientEmployer.id;
  if (!publicado || !(comoCliente || (professional && publicado.employer_id === professional.id))) notFound();
  // The job's own WhatsApp is read by the server for its owner (publication-contact-server.ts).
  const [job] = await withOwnContact("job_posts", [publicado], user.id);
  return <JobPostForm professionalId={comoCliente ? null : professional!.id} clientEmployer={comoCliente ? clientEmployer : null} initialJob={job}
    backHref={!fromPanel ? `/empleos/${id}` : professional ? "/dashboard/profesional?mode=offer&tab=jobs" : "/empleos/mis-empleos"} />;
}
