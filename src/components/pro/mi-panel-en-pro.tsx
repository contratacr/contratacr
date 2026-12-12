"use client";
import dynamic from "next/dynamic";
import { PanelRouteSkeleton } from "@/components/ui/section-skeletons";

// /dashboard/pro (the Pro Worker on test) shows Mi panel itself (owner 2026-12-12). It is drawn in the browser only
// (ssr:false), so the Pro Worker's server bundle does not carry Mi panel (size budget). Sending the person back to
// /dashboard/profesional looped: the main Worker opens every business section here (open-in-pro-space.tsx).
const MiPanel = dynamic(() => import("@/app/[locale]/dashboard/profesional/mi-panel"), { ssr: false, loading: () => <PanelRouteSkeleton /> });

export function MiPanelEnPro() {
  return <MiPanel />;
}
