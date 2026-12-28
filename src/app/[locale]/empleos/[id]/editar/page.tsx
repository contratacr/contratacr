import { notFound, redirect } from "next/navigation";
import { prefijoDeIdioma } from "@/lib/prefijo-de-idioma";
import { getLocale } from "next-intl/server";
import { JobPostForm } from "@/components/jobs/job-post-form";
import { knownPerson } from "@/lib/supabase/get-user";
import { createClient } from "@/lib/supabase/server";
import { JOB_CLIENT_EMPLOYER_COLUMNS, JOB_COLUMNS } from "@/lib/marketplace/publication-columns";
import { withOwnContact } from "@/lib/marketplace/publication-contact-server";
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
  const { data: professional } = await supabase.from("professionals").select("id").eq("profile_id", user.id).maybeSingle();
  if (!professional) {
    // Un cliente edita sus propios empleos (migración 775).
    const { data: perfil } = await supabase.rpc("my_employer_profile").maybeSingle<{ id: string; display_name: string; whatsapp: string | null }>();
    if (!perfil) redirect(`${prefijoDeIdioma(locale)}/dashboard/profesional?mode=offer`);
    const { data: suyo } = await supabase.from("job_posts").select(`${JOB_COLUMNS}, ${JOB_CLIENT_EMPLOYER_COLUMNS}`).eq("id", id).eq("employer_profile_id", perfil.id).maybeSingle();
    if (!suyo) notFound();
    const [propio] = await withOwnContact("job_posts", [suyo as unknown as JobPost], user.id);
    return <JobPostForm professionalId={null} clientEmployer={{ displayName: perfil.display_name, whatsapp: perfil.whatsapp ?? "" }} initialJob={propio} backHref={fromPanel ? "/empleos/mis-empleos" : `/empleos/${id}`} />;
  }
  const columnas = (await empleosDeClientesDisponibles()) ? `${JOB_COLUMNS}, ${JOB_CLIENT_EMPLOYER_COLUMNS}` : JOB_COLUMNS;
  const { data: publicado } = await supabase.from("job_posts").select(columnas).eq("id", id).eq("employer_id", professional.id).maybeSingle();
  if (!publicado) notFound();
  // The job's own WhatsApp is read by the server for its owner (publication-contact-server.ts).
  const [job] = await withOwnContact("job_posts", [publicado as unknown as JobPost], user.id);
  return <JobPostForm professionalId={professional.id} initialJob={job} backHref={fromPanel ? "/dashboard/profesional?mode=offer&tab=jobs" : `/empleos/${id}`} />;
}
