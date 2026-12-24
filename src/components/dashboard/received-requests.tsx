"use client";

import { useState } from "react";
import { ChevronRight, ClipboardList } from "lucide-react";
import { useLocale, useTranslations } from "next-intl";
import { Link } from "@/i18n/navigation";
import { Button } from "@/components/ui/button";
import { PanelEmptyState, PanelFilterEmpty, PanelListSkeleton } from "@/components/ui/content-loading";
import { SectionHeadline } from "@/components/dashboard/section-headline";
import { StatusFilterTabs } from "@/components/dashboard/status-filter-tabs";
import { useCachedResource } from "@/hooks/use-cached-resource";
import { getCategoryLabel } from "@/lib/data/categories";
import { rutaProyecto } from "@/lib/marketplace-url";
import { ETAPAS_RECIBIDAS, etapaDeRecibida, type EtapaRecibida, type SolicitudRecibida } from "@/lib/projects/recibidas";
import { cn, formatRelativeOrDate } from "@/lib/utils";

const NINGUNA: SolicitudRecibida[] = [];
const VOLVER = encodeURIComponent("/dashboard/profesional?tab=received_requests");
const TABLERO = "/solicitudes";
const BOTON = "inline-flex min-h-11 w-full items-center justify-center rounded-full bg-[#009FD9] px-6 text-center text-[13px] font-bold text-white transition-colors hover:bg-[#0089bb] sm:w-auto";

async function cargar(signal?: AbortSignal): Promise<SolicitudRecibida[]> {
  const res = await fetch("/api/projects/recibidas", { cache: "no-store", signal });
  if (!res.ok) throw new Error(`received requests ${res.status}`);
  return ((await res.json()) as { requests?: SolicitudRecibida[] }).requests ?? [];
}

/** «Solicitudes de clientes» (owner 2026-12-24): what clients ask of me and my proposals, apart from what I asked for. */
export function ReceivedRequests({ userId }: { userId: string }) {
  const locale = useLocale();
  const t = useTranslations("receivedRequests");
  const { data, loading, failed, retry } = useCachedResource<SolicitudRecibida[]>(`dashboard:received-requests:${userId}`, cargar, NINGUNA, { refreshOn: true, invalidationDomain: "projects", cancelOnDocumentLeave: true });
  const [elegida, setElegida] = useState<EtapaRecibida | null>(null);

  if (failed) return <PanelEmptyState icon={ClipboardList} title={t("loadError")} description={t("loadErrorSub")} action={<Button size="crear" onClick={() => void retry()}>{t("retry")}</Button>} />;
  if (loading) return <PanelListSkeleton rows={3} withTabs />;
  if (data.length === 0) {
    return <PanelEmptyState icon={ClipboardList} title={t("empty")} description={t("emptySub")} action={<Link href={TABLERO} className={BOTON}>{t("seePublished")}</Link>} />;
  }
  const counts = Object.fromEntries(ETAPAS_RECIBIDAS.map((etapa) => [etapa, data.filter((s) => etapaDeRecibida(s.estado) === etapa).length]));
  // Opens on the first stage that has something.
  const etapa = elegida ?? ETAPAS_RECIBIDAS.find((e) => counts[e] > 0) ?? "por_responder";
  const visibles = data.filter((s) => etapaDeRecibida(s.estado) === etapa);
  return (
    <div data-received-requests>
      <SectionHeadline className="mb-3.5" subtitulo={t("subtitle")}>
        <Link href={TABLERO} className={BOTON}>{t("seePublished")}</Link>
      </SectionHeadline>
      <StatusFilterTabs tabs={ETAPAS_RECIBIDAS.map((id) => ({ id }))} value={etapa} onChange={(id) => setElegida(id as EtapaRecibida)} limpiable={false}
        counts={{ por_responder: counts.por_responder }} labelFor={(id) => t(`stages.${id}`)} />
      {visibles.length === 0 && <PanelFilterEmpty className="mt-3.5" icon={ClipboardList} title={t(`stageEmpty.${etapa}`)} />}
      <ul className="ccr-native-safe-list-end mt-3.5 flex flex-col gap-2.5">
        {visibles.map((s) => {
          const servicio = s.categoryId ? getCategoryLabel(s.categoryId, locale) : null;
          return (
            <li key={s.id}>
              <Link href={`${rutaProyecto(s)}?from=${VOLVER}`} data-received-request={s.estado} className="flex min-h-[72px] items-center gap-3 rounded-2xl border border-[#e5e7eb] bg-white px-4 py-3">
                <span className="ccr-caja-icono grid h-11 w-11 shrink-0 place-items-center rounded-full !shadow-none"><ClipboardList className="h-5 w-5" aria-hidden /></span>
                <span className="min-w-0 flex-1">
                  <span className="block text-[15px] font-bold leading-5 text-[#162543] [overflow-wrap:anywhere]">{s.title}</span>
                  {servicio && servicio !== s.title && <span className="mt-0.5 block break-words text-[13px] leading-5 text-[#52627a]">{servicio}</span>}
                  <span className="mt-1.5 flex flex-wrap items-center gap-x-2 gap-y-1 text-[12px] text-[#68778d]">
                    <span className={cn("rounded-full px-2.5 py-0.5 font-bold", s.estado === "elegida" ? "bg-[#e7f6ec] text-[#1c7a3e]" : s.estado === "por_responder" ? "bg-[#e8f7fd] text-[#007fae]" : "bg-[#eef3f7] text-[#41526a]")}>{t(`states.${s.estado}`)}</span>
                    {s.direct && <span>{t("onlyYou")}</span>}
                    <span>{formatRelativeOrDate(s.createdAt, locale)}{s.zone ? ` · ${s.zone}` : ""}</span>
                  </span>
                </span>
                <ChevronRight className="h-4 w-4 shrink-0 text-[#b6c4d4]" aria-hidden />
              </Link>
            </li>
          );
        })}
      </ul>
    </div>
  );
}
