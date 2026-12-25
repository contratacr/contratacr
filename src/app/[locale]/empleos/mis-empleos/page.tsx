import { createAdminClient } from "@/lib/supabase/admin";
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
import { ownJobsWithApplications } from "@/lib/marketplace/own-publications-server";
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
  const { data: professional } = await supabase.from("professionals").select("id").eq("profile_id", user.id).maybeSingle();
  // Una cuenta de cliente también ve y administra sus empleos (migración 775);
  // si todavía no publicó ninguno, la lista sale vacía con el botón de publicar.
  const { data: perfil } = professional ? { data: null } : await supabase.rpc("my_employer_profile").maybeSingle<{ id: string; display_name: string; whatsapp: string | null }>();
  const clientEmployer = perfil ? { displayName: perfil.display_name, whatsapp: perfil.whatsapp ?? "" } : null;
  const data = professional || perfil
    ? await ownJobsWithApplications(supabase, professional ? { employerId: professional.id } : { employerProfileId: perfil!.id }).catch(() => [])
    : [];
  // A client employer has no Mensajes with the applicant: their e-mail and phone (the form says they are shared), only of these jobs.
  const contactos = new Map<string, { correo?: string; whatsapp?: string }>();
  if (perfil && data?.length) {
    const db = createAdminClient();
    const { data: envios } = await db.from("job_applications").select("id, applicant_id").in("job_id", (data as Array<{ id: string }>).map((j) => j.id)).neq("status", "withdrawn");
    const personas = [...new Set((envios ?? []).map((e) => e.applicant_id as string | null).filter((x): x is string => !!x))];
    const { data: perfiles } = personas.length ? await db.from("profiles").select("id, email, phone").in("id", personas) : { data: [] };
    const porPersona = new Map((perfiles ?? []).map((p) => [p.id as string, p]));
    for (const envio of envios ?? []) {
      const p = porPersona.get(String(envio.applicant_id));
      if (!p) continue;
      const digitos = String(p.phone ?? "").replace(/\D/gu, "");
      contactos.set(envio.id as string, { correo: p.email || undefined, whatsapp: digitos.length === 8 ? `506${digitos}` : digitos.length > 8 ? digitos : undefined });
    }
  }
  const jobs = ((data ?? []) as Array<Record<string, unknown>>).map((row) => ({
    ...row,
    title: repairVisibleText(String(row.title ?? "")),
    applications: ((row.job_applications ?? []) as Array<Record<string, unknown>>).map((application) => ({
      ...application,
      contacto: contactos.get(String(application.id)) ?? null,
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
