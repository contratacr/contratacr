import { redirect } from "next/navigation";
import { prefijoDeIdioma } from "@/lib/prefijo-de-idioma";
import { getTranslations } from "next-intl/server";
import { LandingNavbar } from "@/components/landing/landing-navbar";
import { SectionHeaderTitle } from "@/components/mobile/section-header-title";
import { getLocale } from "next-intl/server";
import { JobsManager } from "@/components/jobs/jobs-manager";
import { type JobPost } from "@/lib/jobs";
import { LoadFailedScreen } from "@/components/error/load-failed-screen";
import { puedeVerSusEmpleos } from "@/lib/jobs/copia";
import { readingPerson } from "@/lib/session/gateway";
import { createClient } from "@/lib/supabase/server";
import { myJobs } from "@/lib/marketplace/own-publications-server";
import { repairVisibleText } from "@/lib/text/repair-visible-text";

export const dynamic = "force-dynamic";

export default async function MyJobsPage({ searchParams }: { searchParams: Promise<{ job?: string; postulante?: string }> }) {
  const tSecciones = await getTranslations("sectionTitles");
  const locale = await getLocale();
  const supabase = await createClient();
  const user = await readingPerson(supabase);
  if (!user) {
    // El aviso de una postulación abre ESA postulación también después de iniciar sesión.
    const { job, postulante } = await searchParams;
    const consulta = new URLSearchParams({ ...(typeof job === "string" ? { job } : {}), ...(typeof postulante === "string" ? { postulante } : {}) }).toString();
    redirect(`${prefijoDeIdioma(locale)}/login?redirect=${encodeURIComponent(`${prefijoDeIdioma(locale)}/empleos/mis-empleos${consulta ? `?${consulta}` : ""}`)}`);
  }
  // With the copy on (docs/infra/empleos-d1.md) the account is checked live: closed or without its second factor, nothing is read.
  if (!(await puedeVerSusEmpleos(supabase, user.id).catch(() => false))) return <LoadFailedScreen />;
  // With a professional profile or as a client (migration 775), or both; nothing published yet is an empty list with the button to publish. A failed read is not.
  const mine = await myJobs(supabase, user.id).catch((error) => { console.error("[mis-empleos]", error instanceof Error ? error.message : error); return null; });
  if (!mine) return <LoadFailedScreen />;
  const { professionalId, clientEmployer } = mine;
  const jobs = (mine.jobs as Array<Record<string, unknown>>).map((row) => ({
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
      <JobsManager initialJobs={jobs} professionalId={professionalId ?? undefined} clientEmployer={clientEmployer} backHref={professionalId ? undefined : "/empleos/mis-empleos"} />
    </main>
  );
}
