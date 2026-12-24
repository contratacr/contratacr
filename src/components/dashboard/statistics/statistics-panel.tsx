"use client";

import { useEffect, useState, type ComponentType } from "react";
import { useTranslations } from "next-intl";
import { CircleCheck, ClipboardList, Eye, FileText, MessageSquareText, Phone, Star, ChevronDown, ChevronRight } from "lucide-react";
import { WhatsAppLogo } from "@/components/ui/whatsapp-logo";
import { StatusFilterTabs } from "@/components/dashboard/status-filter-tabs";
import { PANEL_SECTION_SURFACE } from "@/components/dashboard/profile-section-layout";
import { Link, usePathname } from "@/i18n/navigation";
import { useSearchParams } from "next/navigation";
import { rutaEmpleo, rutaProyecto, rutaPromocion } from "@/lib/marketplace-url";
import { cn } from "@/lib/utils";
import { Skeleton } from "@/components/ui/content-loading";
import { useEsqueletoInmediato } from "@/components/ui/skeleton-continuity";
import { useAuth } from "@/hooks/use-auth";
import { getDashboardCache, setDashboardCache } from "@/lib/dashboard-prefetch-cache";

type Publication = { id: string; title: string; views: number; whatsapp: number; /** Requests only: proposals received. */ proposals?: number | null };
type AccountActivity = {
  profile: { views: number; whatsapp: number; calls: number };
  projects: Publication[];
  jobs: Publication[];
  offers: Publication[];
  /** What happened inside the app (lib/dashboard/in-app-activity.ts); null when it could not be read. */
  app?: { requests: number; conversations: number; proposalsSent: number; proposalsAccepted: number; reviews: number } | null;
};
type Section = "profile" | "projects" | "jobs" | "offers";

/** One figure: icon, name and number. */
function Cifra({ icono: Icono, nombre, valor }: { icono: ComponentType<{ className?: string }>; nombre: string; valor: number }) {
  return <div className="flex min-h-14 items-center justify-between gap-4 py-3">
    <span className="flex min-w-0 items-center gap-3 text-[14px] font-medium text-[#526277]"><Icono className="h-[18px] w-[18px] shrink-0 text-[#009FD9]" aria-hidden />{nombre}</span>
    <strong className="shrink-0 text-[22px] font-bold leading-none tabular-nums text-[#162543]">{valor}</strong>
  </div>;
}
const GRUPO = "pt-4 text-[13px] font-extrabold text-[#162543]";
const PUBLICATION_SECTIONS = ["projects", "jobs", "offers"] as const;

export function StatisticsPanel({ professional, callsEnabled }: { professional: boolean; callsEnabled: boolean }) {
  const t = useTranslations("panelStatistics");
  const pathname = usePathname();
  const params = useSearchParams();
  const [period, setPeriod] = useState<0 | 7 | 30 | 90>(() => {
    const days = Number(params.get("statsDays") ?? 30);
    return [0,7,30,90].includes(days) ? days as 0|7|30|90 : 30;
  });
  const [section, setSection] = useState<Section>(() => {
    const value = params.get("statsSection");
    return ["profile","projects","jobs","offers"].includes(value ?? "") ? value as Section : professional ? "profile" : "projects";
  });
  // Seeded from the session (2026-12-23): opening Estadísticas again paints the last figures at once and refreshes them
  // underneath, instead of a skeleton on every entry. The cache is per account and period, and is cleared on sign-out.
  const cuenta = useAuth().user?.id ?? "";
  const clave = (days: number) => `statistics:${cuenta}:${days}`;
  const [activity, setActivity] = useState<AccountActivity | null>(() => getDashboardCache<AccountActivity>(clave(period)));
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(false);
  const esqueletoInmediato = useEsqueletoInmediato();

  useEffect(() => {
    const controller = new AbortController();
    void fetch(`/api/dashboard/activity?days=${period}`, { credentials: "same-origin", signal: controller.signal })
      .then(async response => {
        if (!response.ok) throw new Error("Activity unavailable");
        return response.json() as Promise<AccountActivity>;
      })
      .then(data => { setDashboardCache(`statistics:${cuenta}:${period}`, data); setActivity(data); })
      // With figures already on screen a failed refresh keeps them: the error only replaces an empty section.
      .catch(() => { if (!controller.signal.aborted && !getDashboardCache(`statistics:${cuenta}:${period}`)) { setActivity(null); setError(true); } })
      .finally(() => { if (!controller.signal.aborted) setLoading(false); });
    return () => controller.abort();
  }, [period, cuenta]);

  const sections: Section[] = activity
    ? [...(professional ? ["profile" as const] : []), ...PUBLICATION_SECTIONS.filter(key => activity[key].length > 0)]
    : professional ? ["profile"] : [];
  const activeSection = sections.includes(section) ? section : sections[0];
  const publicationRows = activeSection && activeSection !== "profile" ? activity?.[activeSection] ?? [] : [];

  // Proposals arrive in the app, so a request also says how many it got.
  const conPropuestas = activeSection === "projects" && publicationRows.some(row => typeof row.proposals === "number");

  const returnParams = new URLSearchParams(params.toString());
  returnParams.set("tab", "statistics");
  returnParams.set("statsDays", String(period));
  returnParams.set("statsSection", activeSection ?? section);
  const returnHref = `${pathname}?${returnParams}`;
  const rememberFilters = () => window.history.replaceState(window.history.state, "", `${window.location.pathname}?${returnParams}`);
  const publicationHref = (row: Publication) => {
    const path = activeSection === "projects" ? rutaProyecto(row) : activeSection === "jobs" ? rutaEmpleo(row) : rutaPromocion(row);
    return `${path}?from=${encodeURIComponent(returnHref)}`;
  };

  return <div data-testid="statistics-panel" className={cn(PANEL_SECTION_SURFACE, "text-[#162543] lg:rounded-none lg:border-0 lg:shadow-none")} aria-busy={loading}>
    <div className="flex items-center justify-between gap-3 px-4 pb-2 pt-4 sm:px-5 lg:px-0">
      <h2 className="text-[15px] font-bold">{t(sections.length > 1 || professional ? "overview" : activeSection ?? "overview")}</h2>
      <div className="relative shrink-0">
        <select aria-label={t("period")} value={period} onChange={event => { const days = Number(event.target.value) as 0 | 7 | 30 | 90; const guardado = getDashboardCache<AccountActivity>(clave(days)); if (guardado) setActivity(guardado); setLoading(true); setError(false); setPeriod(days); }} className="min-h-10 appearance-none rounded-lg border-0 bg-white py-2 pl-3 pr-8 text-[12px] font-semibold hover:bg-[#f7fafc] focus:outline-none focus-visible:bg-[#eaf8fd]">
          {([7, 30, 90] as const).map(days => <option key={days} value={days}>{t("days", { days })}</option>)}
          <option value={0}>{t("sinceStart")}</option>
        </select><ChevronDown aria-hidden className="pointer-events-none absolute right-3 top-3 h-4 w-4 text-[#68778d]" />
      </div>
    </div>
    {sections.length > 1 && <div className="px-4 pt-4 sm:px-5 lg:px-0">
      <StatusFilterTabs tabs={sections.map(id => ({ id }))} value={activeSection}
        onChange={id => { if (sections.includes(id as Section)) setSection(id as Section); }}
        labelFor={id => t(id === "profile" ? "profileFilter" : id)} variant="chips" limpiable={false} />
    </div>}
    {!activity && error && <p className="px-4 pb-6 pt-5 text-[13px] text-[#68778d] sm:px-5 lg:px-0" role="alert">{t("loadError")}</p>}
    {/* Mientras llega el dato, la forma del panel: filas de perfil (ícono, etiqueta
        y número) o filas de publicaciones (título, enlace y dos cifras). */}
    {!activity && !error && <div className={cn(!esqueletoInmediato && "ccr-delayed-loading", "px-4 pb-4 pt-3 sm:px-5 lg:px-0")} role="status" aria-label={t("loading")}>
      {professional ? <div className="divide-y divide-[#eef2f6]">
        {Array.from({ length: callsEnabled ? 8 : 7 }).map((_, index) => <div key={index} className="flex min-h-14 items-center justify-between gap-4 py-3">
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
    </div>}
    {activity && !activeSection && <p className="px-4 pb-6 pt-5 text-[13px] text-[#68778d] sm:px-5 lg:px-0">{t("empty")}</p>}
    {activity && activeSection === "profile" && <section className="px-4 pt-3 sm:px-5 lg:px-0" aria-label={t("overview")}>
      {activity.app && <>
        <h3 className={GRUPO}>{t("inApp")}</h3>
        <div className="divide-y divide-[#eef2f6]" data-testid="statistics-in-app">
          <Cifra icono={ClipboardList} nombre={t("requestsReceived")} valor={activity.app.requests} />
          <Cifra icono={MessageSquareText} nombre={t("conversations")} valor={activity.app.conversations} />
          <Cifra icono={FileText} nombre={t("proposalsSent")} valor={activity.app.proposalsSent} />
          <Cifra icono={CircleCheck} nombre={t("proposalsAccepted")} valor={activity.app.proposalsAccepted} />
          <Cifra icono={Star} nombre={t("reviewsTotal")} valor={activity.app.reviews} />
        </div>
      </>}
      <h3 className={GRUPO}>{t("profile")}</h3>
      <div className="divide-y divide-[#eef2f6]">
        <Cifra icono={Eye} nombre={t("profileViews")} valor={activity.profile.views} />
        <Cifra icono={WhatsAppLogo} nombre={t("whatsapp")} valor={activity.profile.whatsapp} />
        {callsEnabled && <Cifra icono={Phone} nombre={t("calls")} valor={activity.profile.calls} />}
      </div>
    </section>}
    {activity && activeSection !== "profile" && activeSection && <section className="px-4 pb-4 pt-5 sm:px-5 lg:px-0" aria-label={t(activeSection)}>
      <div className={cn("hidden gap-4 border-b border-[#e5e7eb] py-3 text-right text-xs font-medium text-[#68778d] sm:grid", conPropuestas ? "grid-cols-[1fr_70px_85px_110px]" : "grid-cols-[1fr_70px_110px]")}><span className="text-left">{t("post")}</span><span>{t("views")}</span>{conPropuestas && <span>{t("proposals")}</span>}<span>{t("whatsapp")}</span></div>
      {publicationRows.map(row => <div key={row.id} className={cn("grid gap-x-3 gap-y-2 border-b border-[#eef2f6] py-4 last:border-b-0 sm:items-center sm:gap-4", conPropuestas ? "grid-cols-3 sm:grid-cols-[1fr_70px_85px_110px]" : "grid-cols-2 sm:grid-cols-[1fr_70px_110px]")}>
        <div className={cn("min-w-0 sm:col-span-1", conPropuestas ? "col-span-3" : "col-span-2")}><p className="text-[14px] font-semibold leading-5">{row.title}</p><Link href={publicationHref(row)} onClick={rememberFilters} className="mt-1 inline-flex min-h-10 items-center gap-1 text-[13px] font-semibold text-[#0089bb] hover:underline">{t(activeSection === "projects" ? "viewProject" : activeSection === "jobs" ? "viewJob" : "viewOffer")}<ChevronRight className="h-4 w-4" aria-hidden /></Link></div>
        <div className="flex items-center gap-1.5 text-[11px] text-[#526277] sm:justify-end sm:text-[13px]"><Eye className="h-4 w-4 text-[#009FD9]" aria-hidden /><strong className="text-[#162543]">{row.views}</strong><span className="sm:hidden">{t("views").toLowerCase()}</span></div>
        {conPropuestas && <div className="flex items-center gap-1.5 text-[11px] text-[#526277] sm:justify-end sm:text-[13px]"><FileText className="h-4 w-4 text-[#009FD9]" aria-hidden /><strong className="text-[#162543]">{row.proposals ?? 0}</strong><span className="sm:hidden">{t("proposals").toLowerCase()}</span></div>}
        <div className="flex items-center gap-1.5 text-[11px] text-[#526277] sm:justify-end sm:text-[13px]"><WhatsAppLogo className="h-4 w-4 text-[#009FD9]" aria-hidden /><strong className="text-[#162543]">{row.whatsapp}</strong><span className="sm:hidden">{t("clickShort")}</span></div>
      </div>)}
    </section>}
    {activity && activeSection && <p className="px-4 pb-4 pt-1 text-[12px] leading-[18px] text-[#68778d] sm:px-5 lg:px-0">{t(activeSection === "profile" ? callsEnabled ? "profileNote" : "profileNoteWithoutCalls" : "note")}</p>}
  </div>;
}
