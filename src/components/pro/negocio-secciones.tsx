"use client";

import { Suspense, useEffect } from "react";
import dynamic from "next/dynamic";
import { useLocale, useTranslations } from "next-intl";
import { useAuth } from "@/hooks/use-auth";
import { SectionBoundary } from "@/components/dashboard/section-boundary";
import { Button } from "@/components/ui/button";
import { EsqueletosSinEspera } from "@/components/ui/skeleton-continuity";
import { isSigningOut } from "@/lib/auth/sign-out";
import { prefijoDeIdioma } from "@/lib/prefijo-de-idioma";
import { reconnectingImport } from "@/lib/reconnecting-import";
import { PANEL_PRO_SECTION_TABS, PanelProExtras, PanelProSections } from "./panel-pro-sections";
import { registerProJobHost } from "@/lib/pro/navigation";
import { JOB_ITEM, ProKeepAlive } from "./pro-keep-alive";
import { PRO_JOB_SECTION, openJobOf, useProSearchParams } from "./use-pro-search-params";
import { ProSectionLoading } from "./pro-section-loading";
import { ProWorkspaceLazy } from "./pro-workspace-lazy";
import { useLocalProAccess } from "./use-local-pro-access";
import { LeadFollowupSummary } from "./lead-followup-summary";

const ProTools = dynamic(() => reconnectingImport(() => import("./simple-workspace")).then((m) => m.ProTools), { loading: ProSectionLoading });
const OpenOrdersCard = dynamic(() => reconnectingImport(() => import("./field-flow")).then((m) => m.OpenOrdersCard));
const SalesWorkspace = dynamic(() => reconnectingImport(() => import("./sales-workspace")).then((m) => m.SalesWorkspace), { loading: ProSectionLoading });
const DEL_NEGOCIO = { pro_agenda: "Agenda", pro_clients: "Clientes", pro_inventory: "Inventario", pro_expenses: "Gastos" } as const;

/** The body of the panel of «Mi negocio»: the open section, with the ones already visited kept mounted (pro-keep-alive.tsx). */
export function NegocioSecciones({ tab, urlTab, nombre, slug, profesional, retener }: { retener?: boolean; /** null: a page with its own address is on screen; the visited sections wait hidden. */ tab: string | null; urlTab: string | null; nombre: string; slug: string | null; profesional: boolean }) {
  const t = useTranslations("proPanel");
  const pc = useTranslations("ProPanelCopy");
  const locale = useLocale();
  const { user, loading } = useAuth();
  const { ready, enabled, error, retry } = useLocalProAccess(user?.id);
  // A project opens in this same frame, as one more screen of the panel: the section it was opened from stays mounted.
  const params = useProSearchParams(), job = tab === null ? null : openJobOf(params);
  useEffect(() => registerProJobHost(), []);
  // The session ended in another tab: sign in and come back here.
  useEffect(() => {
    if (loading || user || isSigningOut()) return;
    window.location.replace(`${prefijoDeIdioma(locale)}/login?redirect=${encodeURIComponent(window.location.pathname + window.location.search)}`);
  }, [loading, user, locale]);

  // A page draws its own wait and its own answer about the access.
  if (tab === null && (!user || !enabled)) return null;
  if (user && error) return <div role="alert" className="space-y-3"><p>{pc("accessCheckFailed")}</p><Button type="button" variant="secondary" onClick={retry}>{pc("retry")}</Button></div>;
  if (user && ready && !enabled) return <p role="alert">{pc("toolsUnavailable")}</p>;
  if (!user || !enabled) return <ProSectionLoading />;

  // Something open inside the section (a customer, a form): only that.
  const conDetalle = [...params.keys()].some((clave) => !["tab", "mode"].includes(clave));
  const dibujar = (clave: string) => {
    if (clave.startsWith(JOB_ITEM)) return <ProWorkspaceLazy server embedded section="Agenda" />;
    if (clave === "pro_tools") return <ProTools taskCenter />;
    if ((PANEL_PRO_SECTION_TABS as readonly string[]).includes(clave)) {
      const seccion = <PanelProSections tab={clave} accountId={user.id} proName={nombre} proSlug={slug} professional={profesional} />;
      // The open orders with their totals and filters, under the projects (the home lists each one in «Para hoy»).
      return clave === "pro_projects" ? <div className="flex flex-col gap-6">{seccion}<OpenOrdersCard /></div> : seccion;
    }
    if (clave in DEL_NEGOCIO) {
      const seccion = <ProWorkspaceLazy server embedded section={DEL_NEGOCIO[clave as keyof typeof DEL_NEGOCIO]} />;
      // The number of «Clientes» on the home counts the follow-ups that are due: they are at the top of this section.
      return clave === "pro_clients" ? <div className="flex flex-col gap-6">{!conDetalle && <LeadFollowupSummary />}{seccion}</div> : seccion;
    }
    return <SalesWorkspace proName={nombre} proSlug={slug} puedeCrear={profesional} />;
  };
  return (
    <SectionBoundary titulo={t("sectionErrorTitle")} cuerpo={t("sectionErrorBody")} reintentar={t("sectionErrorRetry")}>
      <EsqueletosSinEspera>
        <Suspense fallback={<ProSectionLoading />}>
          <PanelProExtras />
          <ProKeepAlive current={job ? JOB_ITEM + job : tab} urlTab={job ? PRO_JOB_SECTION : urlTab} owner={user.id} retener={retener} render={dibujar} />
        </Suspense>
      </EsqueletosSinEspera>
    </SectionBoundary>
  );
}
