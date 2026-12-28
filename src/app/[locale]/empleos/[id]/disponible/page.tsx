import { notFound, redirect } from "next/navigation";
import { getLocale, getTranslations } from "next-intl/server";
import { LandingNavbar } from "@/components/landing/landing-navbar";
import { SectionHeaderTitle } from "@/components/mobile/section-header-title";
import { EmpleoDisponible } from "@/components/jobs/empleo-disponible";
import { autorNoDisponible, duenoDeEmpleo } from "@/lib/jobs/empleador";
import { embedEmpleadorCliente } from "@/lib/jobs/empleador-server";
import { claveDeTramo } from "@/lib/marketplace-url";
import { prefijoDeIdioma } from "@/lib/prefijo-de-idioma";
import { createAdminClient } from "@/lib/supabase/admin";
import { knownPerson } from "@/lib/supabase/get-user";
import { createClient } from "@/lib/supabase/server";
import { repairVisibleText } from "@/lib/text/repair-visible-text";
import { crTodayISO } from "@/lib/time-cr";

export const dynamic = "force-dynamic";

export async function generateMetadata() {
  return { title: `${(await getTranslations("empleosClientes"))("suEmpleo")} | ContrataCR`, robots: { index: false, follow: false } };
}

/**
 * Where the round takes whoever published a job (docs/infra/reglas-de-publicaciones.md): "is it still open?", or one button to publish it again. Opening it
 * changes nothing: a mail program that visits the link does not answer for anybody.
 */
export default async function EmpleoDisponiblePage({ params }: { params: Promise<{ id: string }> }) {
  const locale = await getLocale(), prefijo = prefijoDeIdioma(locale);
  const id = claveDeTramo((await params).id).id;
  if (!id) notFound();
  const user = await knownPerson(await createClient());
  if (!user) redirect(`${prefijo}/login?redirect=${encodeURIComponent(`${prefijo}/empleos/${id}/disponible`)}`);
  const { data } = await createAdminClient().from("job_posts")
    .select(`id,title,status,application_deadline,professionals!job_posts_employer_id_fkey(profile_id,is_banned,profiles(is_disabled))${await embedEmpleadorCliente("cuenta")}` as "*").eq("id", id).maybeSingle();
  const dueno = duenoDeEmpleo(data as never);
  // Of somebody else it does not exist.
  if (!data || dueno.profileId !== user.id || autorNoDisponible(data)) notFound();
  const { count } = await createAdminClient().from("job_applications").select("id", { count: "exact", head: true }).eq("job_id", id).eq("status", "submitted");
  const vencido = !!data.application_deadline && String(data.application_deadline) < crTodayISO();
  const titulo = (await getTranslations("empleosClientes"))("suEmpleo");
  return (
    <main data-route-content="job-available">
      <LandingNavbar mobileSearch={false} seccionInicial={{ title: titulo }} />
      <div className="ccr-navbar-spacer h-16" aria-hidden />
      <SectionHeaderTitle title={titulo} fallbackHref="/empleos" tambienEnLaWeb />
      <EmpleoDisponible
        jobId={id} titulo={repairVisibleText(String(data.title ?? ""))} estado={data.status === "published" && !vencido ? "publicado" : "sin_publicar"}
        enRevision={data.status === "pending_review"} sinRevisar={count ?? 0}
        panel={`${dueno.tipo === "profesional" ? "/dashboard/profesional?mode=offer&tab=jobs&job=" : "/empleos/mis-empleos?job="}${id}`}
      />
    </main>
  );
}
