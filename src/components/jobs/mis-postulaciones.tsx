"use client";

import { BriefcaseBusiness, ChevronRight } from "lucide-react";
import { useLocale, useTranslations } from "next-intl";
import { Link } from "@/i18n/navigation";
import { Button } from "@/components/ui/button";
import { PanelEmptyState, PanelListSkeleton } from "@/components/ui/content-loading";
import { SectionHeadline } from "@/components/dashboard/section-headline";
import { useCachedResource } from "@/hooks/use-cached-resource";
import { etiquetaDeEstado } from "@/lib/jobs/postulacion";
import { cn } from "@/lib/utils";

export type MiPostulacion = { id: string; jobId: string; title: string; employer: string; status: string; createdAt: string; closed: boolean };
const NINGUNA: MiPostulacion[] = [];

async function cargar(signal?: AbortSignal): Promise<MiPostulacion[]> {
  const res = await fetch("/api/jobs/applications", { cache: "no-store", signal });
  if (!res.ok) throw new Error(`applications ${res.status}`);
  return ((await res.json()) as { applications?: MiPostulacion[] }).applications ?? [];
}

const TONO: Record<string, string> = {
  shortlisted: "bg-[#e8f7fd] text-[#007fae]",
  hired: "bg-[#e7f6ec] text-[#1c7a3e]",
};

/**
 * «Mis postulaciones»: los empleos a los que la persona se postuló, con el estado que mueve quien publica. Sección propia
 * (dueño 2026-12-24: no van dentro de las solicitudes): pestaña de «Empleos» para quien ofrece servicios, fila del panel para los demás.
 */
export function MisPostulaciones({ userId }: { userId: string }) {
  const en = useLocale() === "en";
  const t = useTranslations("myApplications");
  const tSub = useTranslations("proPanel.subtitles");
  const { data, loading, failed, retry } = useCachedResource<MiPostulacion[]>(`dashboard:my-applications:${userId}`, cargar, NINGUNA, { invalidationDomain: "jobs", cancelOnDocumentLeave: true });
  if (failed) return <PanelEmptyState icon={BriefcaseBusiness} title={t("loadError")} description={t("loadErrorSub")} action={<Button size="crear" onClick={() => void retry()}>{t("retry")}</Button>} />;
  if (loading) return <PanelListSkeleton rows={3} compacto />;
  if (data.length === 0) {
    return <PanelEmptyState icon={BriefcaseBusiness} title={t("empty")} description={t("emptySub")}
      action={<Link href="/empleos" className="inline-flex min-h-11 items-center justify-center rounded-full bg-[#009FD9] px-6 text-[13px] font-bold text-white transition-colors hover:bg-[#0089bb]">{t("seeJobs")}</Link>} />;
  }
  const fecha = (iso: string) => new Date(iso).toLocaleDateString(en ? "en-US" : "es-CR", { day: "numeric", month: "short", year: "numeric", timeZone: "America/Costa_Rica" });
  return (
    <section data-my-applications>
      <SectionHeadline className="mb-4" subtitulo={tSub("applications")} />
      <ul className="ccr-native-safe-list-end flex flex-col gap-2.5">
        {data.map((p) => (
          <li key={p.id}>
            <Link href={`/empleos/${p.jobId}/postular`} data-my-application={p.status} className="flex min-h-[72px] items-center gap-3 rounded-2xl border border-[#e5e7eb] bg-white px-4 py-3">
              <span className="ccr-caja-icono grid h-11 w-11 shrink-0 place-items-center rounded-full !shadow-none"><BriefcaseBusiness className="h-5 w-5" aria-hidden /></span>
              <span className="min-w-0 flex-1">
                <span className="block break-words text-[15px] font-bold leading-5 text-[#162543]">{p.title}</span>
                {p.employer && <span className="mt-0.5 block break-words text-[13px] leading-5 text-[#52627a]">{p.employer}</span>}
                <span className="mt-1.5 flex flex-wrap items-center gap-x-2 gap-y-1 text-[12px] text-[#68778d]">
                  <span className={cn("rounded-full px-2.5 py-0.5 font-bold", TONO[p.status] ?? "bg-[#eef3f7] text-[#41526a]")}>{etiquetaDeEstado(p.status, en)}</span>
                  {fecha(p.createdAt)}{p.closed && (en ? " · Job closed" : " · Empleo cerrado")}
                </span>
              </span>
              <ChevronRight className="h-4 w-4 shrink-0 text-[#b6c4d4]" aria-hidden />
            </Link>
          </li>
        ))}
      </ul>
    </section>
  );
}
