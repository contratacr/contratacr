"use client";
import dynamic from "next/dynamic";
import { reconnectingImport } from "@/lib/reconnecting-import";
import { PanelListSkeleton } from "@/components/ui/content-loading";
import { OpenInProSpace } from "./open-in-pro-space";

/**
 * The ONE place that loads ProWorkspace (Worker size, 2026-11-29, docs/qa/carga-inmediata-2026-11-29.md section 8).
 * Mi panel, the Pro space and the connected quotes each pulled it in their own way (two dynamic imports and one static
 * import inside sales and quotes), and the server bundle carried three copies (about 1.6 MB gzip). Every consumer now
 * renders this component, so there is a single async chunk.
 */
//
// Split Workers (docs/infra/pro-worker-split.md): in the main Worker's build (NEXT_PUBLIC_CCR_WORKER=main) the condition
// below is a constant, so the bundler drops the import() and ProWorkspace is not in that Worker at all; Mi panel then
// opens the Pro space instead. The condition must stay written out here (not imported) for that to happen.
const InProSpaceTab = () => <OpenInProSpace />;
const InProSpaceLink = () => <OpenInProSpace auto={false} />;
export const ProWorkspaceLazy = process.env.NEXT_PUBLIC_CCR_WORKER === "main" ? InProSpaceTab : dynamic(
  () => reconnectingImport(() => import("./pro-workspace")).then((module) => module.ProWorkspace),
  { loading: () => <PanelListSkeleton compacto rows={3} /> },
);
/** For a record shown inside another screen (connected quotes): in the main Worker, a link to the Pro space, never a redirect. */
export const ProWorkspaceInline = process.env.NEXT_PUBLIC_CCR_WORKER === "main" ? InProSpaceLink : ProWorkspaceLazy;
