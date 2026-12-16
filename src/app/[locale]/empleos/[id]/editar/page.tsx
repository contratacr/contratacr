import { notFound, redirect } from "next/navigation";
import { prefijoDeIdioma } from "@/lib/prefijo-de-idioma";
import { getLocale } from "next-intl/server";
import { JobPostForm } from "@/components/jobs/job-post-form";
import { safeGetUser } from "@/lib/supabase/get-user";
import { createClient } from "@/lib/supabase/server";

export const dynamic = "force-dynamic";

export default async function EditJobPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ from?: string }> }) {
  const locale = await getLocale();
  const { id } = await params;
  const query = await searchParams;
  const fromPanel = query.from === "panel";
  const editPath = `${prefijoDeIdioma(locale)}/empleos/${id}/editar${fromPanel ? "?from=panel" : ""}`;
  const supabase = await createClient();
  const user = await safeGetUser(supabase);
  if (!user) redirect(`${prefijoDeIdioma(locale)}/login?redirect=${encodeURIComponent(editPath)}`);
  const { data: professional } = await supabase.from("professionals").select("id").eq("profile_id", user.id).maybeSingle();
  if (!professional) {
    // Un cliente edita sus propios empleos (migración 775).
    const { data: perfil } = await supabase.rpc("my_employer_profile").maybeSingle<{ id: string; display_name: string; whatsapp: string | null }>();
    if (!perfil) redirect(`${prefijoDeIdioma(locale)}/dashboard/profesional?mode=offer`);
    const { data: propio } = await supabase.from("job_posts").select("*").eq("id", id).eq("employer_profile_id", perfil.id).maybeSingle();
    if (!propio) notFound();
    return <JobPostForm professionalId={null} clientEmployer={{ displayName: perfil.display_name, whatsapp: perfil.whatsapp ?? "" }} initialJob={propio} backHref={fromPanel ? "/empleos/mis-empleos" : `/empleos/${id}`} />;
  }
  const { data: job } = await supabase.from("job_posts").select("*").eq("id", id).eq("employer_id", professional.id).maybeSingle();
  if (!job) notFound();
  return <JobPostForm professionalId={professional.id} initialJob={job} backHref={fromPanel ? "/dashboard/profesional?mode=offer&tab=jobs" : `/empleos/${id}`} />;
}
