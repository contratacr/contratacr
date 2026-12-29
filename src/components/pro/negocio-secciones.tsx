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

const ProTools = dynamic(() => reconnectingImport(() => import("./simple-workspace")).then((m) => m.ProTools), { loading: ProSectionLoading });
const SalesWorkspace = dynamic(() => reconnectingImport(() => import("./sales-workspace")).then((m) => m.SalesWorkspace), { loading: ProSectionLoading });
const DEL_NEGOCIO = { pro_agenda: "Agenda", pro_clients: "Clientes", pro_inventory: "Inventario", pro_expenses: "Gastos" } as const;

/** The body of the panel of «Mi negocio»: the open section, with the ones already visited kept mounted (pro-keep-alive.tsx). */
export function NegocioSecciones({ tab, urlTab, nombre, slug, profesional }: { /** null: a page with its own address is on screen; the visited sections wait hidden. */ tab: string | null; urlTab: string | null; nombre: string; slug: string | null; profesional: boolean }) {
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

  const dibujar = (clave: string) => {
    if (clave.startsWith(JOB_ITEM)) return <ProWorkspaceLazy server embedded section="Agenda" />;
    if (clave === "pro_tools") return <ProTools taskCenter />;
    if ((PANEL_PRO_SECTION_TABS as readonly string[]).includes(clave)) return <PanelProSections tab={clave} accountId={user.id} proName={nombre} proSlug={slug} professional={profesional} />;
    if (clave in DEL_NEGOCIO) return <ProWorkspaceLazy server embedded section={DEL_NEGOCIO[clave as keyof typeof DEL_NEGOCIO]} />;
    return <SalesWorkspace proName={nombre} proSlug={slug} puedeCrear={profesional} />;
  };
  return (
    <SectionBoundary titulo={t("sectionErrorTitle")} cuerpo={t("sectionErrorBody")} reintentar={t("sectionErrorRetry")}>
      <EsqueletosSinEspera>
        <Suspense fallback={<ProSectionLoading />}>
          <PanelProExtras />
          <ProKeepAlive current={job ? JOB_ITEM + job : tab} urlTab={job ? PRO_JOB_SECTION : urlTab} owner={user.id} render={dibujar} />
        </Suspense>
      </EsqueletosSinEspera>
    </SectionBoundary>
  );
}
