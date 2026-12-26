"use client";
import { useLayoutEffect, useMemo } from "react";
import dynamic from "next/dynamic";
import { useSearchParams } from "next/navigation";
import { useLocale } from "next-intl";
import { PanelBodyReady, PanelRouteSkeleton } from "@/components/ui/section-skeletons";
import { proMenuGroups } from "@/lib/pro/pro-menu";
import { storeSimpleMode } from "@/lib/pro/simple-mode-client";
import { ProGroupRows } from "./pro-panel-nav";
import { ProAccessConfirmed } from "./use-local-pro-access";

// /dashboard/pro (the Pro Worker on test) shows Mi panel itself (owner 2026-12-12). It is drawn in the browser only
// (ssr:false), so the Pro Worker's server bundle does not carry Mi panel (size budget). Sending the person back to
// /dashboard/profesional looped: the main Worker opens every business section here (open-in-pro-space.tsx).
const MiPanel = dynamic(() => import("@/app/[locale]/dashboard/profesional/mi-panel"), { ssr: false, loading: () => <PanelRouteSkeleton /> });

/**
 * `cuenta`: the account the server let in (page.tsx, requirePro); without it everything waits for the probe, as before.
 * `sencillo`: its «Modo sencillo», which decides the rows. With both, the menu of «Mi negocio» is part of the first paint on a phone:
 * it is fixed, so it does not wait for the session, the record or the code of the panel. Nobody else receives this page.
 */
export function MiPanelEnPro({ cuenta, sencillo }: { cuenta?: string; sencillo?: boolean }) {
  const params = useSearchParams();
  const en = useLocale() === "en";
  const conMenu = !!cuenta && sencillo !== undefined && params.get("tab") === "pro_tools" && !params.get("grupo") && !params.get("prepararVisita");
  // The panel then reads the same value and draws the same rows.
  useLayoutEffect(() => { if (cuenta && sencillo !== undefined) storeSimpleMode(sencillo); }, [cuenta, sencillo]);
  const menu = useMemo(() => (conMenu ? <ProGroupRows groups={proMenuGroups(en, null, sencillo)} /> : null), [conMenu, en, sencillo]);
  return (
    <ProAccessConfirmed.Provider value={cuenta}>
      <PanelBodyReady.Provider value={menu}><MiPanel /></PanelBodyReady.Provider>
    </ProAccessConfirmed.Provider>
  );
}
