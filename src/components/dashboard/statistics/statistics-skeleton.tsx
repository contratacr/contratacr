"use client";

import { ChevronDown } from "lucide-react";
import { useTranslations } from "next-intl";
import { PANEL_SECTION_SURFACE } from "@/components/dashboard/profile-section-layout";
import { Skeleton } from "@/components/ui/content-loading";
import { useEsqueletoInmediato } from "@/components/ui/skeleton-continuity";
import { cn } from "@/lib/utils";

/** What arrives: profile rows (icon, name and number) or publication rows (title, link and two figures). */
export function FilasDeEstadisticas({ professional, rows = 3 }: { professional: boolean; rows?: number }) {
  const t = useTranslations("panelStatistics");
  const inmediato = useEsqueletoInmediato();
  return <div className={cn(!inmediato && "ccr-delayed-loading", "px-4 pb-4 pt-3 sm:px-5 lg:px-0")} role="status" aria-label={t("loading")}>
    {professional ? <div className="divide-y divide-[#eef2f6]">
      {Array.from({ length: rows }).map((_, index) => <div key={index} className="flex min-h-14 items-center justify-between gap-4 py-3">
        <span className="flex min-w-0 items-center gap-3"><Skeleton className="h-[18px] w-[18px] shrink-0 rounded-full" immediate /><Skeleton className="h-3.5 w-32 rounded-full" immediate /></span>
        <Skeleton className="h-[22px] w-10 shrink-0 rounded-md" immediate />
      </div>)}
    </div> : <div className="pt-2">
      {Array.from({ length: 3 }).map((_, index) => <div key={index} className="grid grid-cols-2 gap-x-3 gap-y-2 border-b border-[#eef2f6] py-4 last:border-b-0 sm:grid-cols-[1fr_70px_110px] sm:items-center sm:gap-4">
        <div className="col-span-2 space-y-2.5 sm:col-span-1"><Skeleton className="h-4 w-2/3 rounded-full" immediate /><Skeleton className="h-3 w-24 rounded-full" immediate /></div>
        <Skeleton className="h-4 w-12 rounded-full sm:ml-auto" immediate />
        <Skeleton className="h-4 w-12 rounded-full sm:ml-auto" immediate />
      </div>)}
    </div>}
  </div>;
}

/** While the code of the section arrives: the section itself with its figures loading. Before, the generic list showed first
 *  and then this one, two different skeletons for one screen. */
export function EstadisticasCargando({ professional }: { professional: boolean }) {
  const t = useTranslations("panelStatistics");
  return <div className={cn(PANEL_SECTION_SURFACE, "text-[#162543] lg:rounded-none lg:border-0 lg:shadow-none")} aria-busy="true">
    <div className="flex items-center justify-between gap-3 px-4 pb-2 pt-4 sm:px-5 lg:px-0">
      <h2 className="text-[15px] font-bold">{t("overview")}</h2>
      {/* The same select as the panel, so it is as wide as its longest option: narrower, the heading fit on one line here and on
          two when the section arrived, and the figures jumped. */}
      <div aria-hidden className="pointer-events-none relative shrink-0">
        <select tabIndex={-1} defaultValue={30} className="min-h-10 appearance-none rounded-lg border border-[#d7e1ea] bg-white py-2 pl-3 pr-8 text-[12px] font-semibold">
          {([7, 30, 90] as const).map((days) => <option key={days} value={days}>{t("days", { days })}</option>)}
          <option value={0}>{t("sinceStart")}</option>
        </select><ChevronDown className="absolute right-3 top-3 h-4 w-4 text-[#68778d]" />
      </div>
    </div>
    <FilasDeEstadisticas professional={professional} />
  </div>;
}
