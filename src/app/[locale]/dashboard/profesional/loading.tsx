import { Suspense } from "react";
import { PanelRouteSkeleton } from "@/components/ui/section-skeletons";

// Instant entry (owner 2026-12-22): the panel's own skeleton (mi-panel.tsx draws the same one while the session resolves), so
// the tapped screen never stays in place. The page answers 200 always: there is no real 404 to protect here.
export default function Loading() {
  return <Suspense fallback={null}><PanelRouteSkeleton /></Suspense>;
}
