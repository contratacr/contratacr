import { redirect } from "next/navigation";
import { prefijoDeIdioma } from "@/lib/prefijo-de-idioma";
import { getTranslations } from "next-intl/server";
import { LandingNavbar } from "@/components/landing/landing-navbar";
import { SectionHeaderTitle } from "@/components/mobile/section-header-title";
import { getLocale } from "next-intl/server";
import { JobsManager } from "@/components/jobs/jobs-manager";
import { type JobPost } from "@/lib/jobs";
import { readingPerson } from "@/lib/session/gateway";
import { createClient } from "@/lib/supabase/server";
import { repairVisibleText } from "@/lib/text/repair-visible-text";

export const dynamic = "force-dynamic";

export default async function MyJobsPage() {
  const tSecciones = await getTranslations("sectionTitles");
  const locale = await getLocale();
  const supabase = await createClient();
  const user = await readingPerson(supabase);
  if (!user) redirect(`${prefijoDeIdioma(locale)}/login?redirect=${encodeURIComponent(`${prefijoDeIdioma(locale)}/empleos/mis-empleos`)}`);
  const { data: professional } = await supabase.from("professionals").select("id").eq("profile_id", user.id).maybeSingle();
  // Una cuenta de cliente también ve y administra sus empleos (migración 775);
  // si todavía no publicó ninguno, la lista sale vacía con el botón de publicar.
  const { data: perfil } = professional ? { data: null } : await supabase.rpc("my_employer_profile").maybeSingle<{ id: string; display_name: string; whatsapp: string | null }>();
  const clientEmployer = perfil ? { displayName: perfil.display_name, whatsapp: perfil.whatsapp ?? "" } : null;
  const { data } = professional || perfil
    ? await supabase.from("job_posts").select("*, job_applications(id,status,created_at,cover_letter,note,answers,cv_source,letter_source,conversation_id,profiles(full_name))").eq(professional ? "employer_id" : "employer_profile_id", (professional?.id ?? perfil?.id) as string).order("created_at", { ascending: false })
    : { data: [] };
  const jobs = ((data ?? []) as Array<Record<string, unknown>>).map((row) => ({
    ...row,
    title: repairVisibleText(String(row.title ?? "")),
    applications: ((row.job_applications ?? []) as Array<Record<string, unknown>>).map((application) => ({
      ...application,
      applicant_name: repairVisibleText((application.profiles as { full_name?: string } | null)?.full_name || "Postulante"),
    })),
  })) as Array<JobPost & { applications: import("@/components/jobs/postulantes").Postulante[] }>;
  return (
    <main data-route-content="jobs-manager">
      <LandingNavbar mobileSearch={false} seccionInicial={{ title: tSecciones("myJobs") }} />
      {/* The bar is fixed: the content starts below it (the manager's first row was under it). */}
      <div className="ccr-navbar-spacer h-16" aria-hidden />
      {/* Phones (owner 2026-11-27): «← Mis empleos» in the bar on the web too; the manager's in-page arrow and title stay from lg. */}
      <SectionHeaderTitle title={tSecciones("myJobs")} fallbackHref="/empleos" tambienEnLaWeb />
      <JobsManager initialJobs={jobs} clientEmployer={clientEmployer} backHref={professional ? undefined : "/empleos/mis-empleos"} />
    </main>
  );
}
