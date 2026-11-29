"use client";
import dynamic from "next/dynamic";
import { reconnectingImport } from "@/lib/reconnecting-import";
import { PanelListSkeleton } from "@/components/ui/content-loading";

/**
 * The ONE place that loads ProWorkspace (Worker size, 2026-11-29, docs/qa/carga-inmediata-2026-11-29.md section 8).
 * Mi panel, the Pro space and the connected quotes each pulled it in their own way (two dynamic imports and one static
 * import inside sales and quotes), and the server bundle carried three copies (about 1.6 MB gzip). Every consumer now
 * renders this component, so there is a single async chunk.
 */
export const ProWorkspaceLazy = dynamic(
  () => reconnectingImport(() => import("./pro-workspace")).then((module) => module.ProWorkspace),
  { loading: () => <PanelListSkeleton compacto rows={3} /> },
);
