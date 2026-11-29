import { DirectoryShell } from "@/components/directory/directory-shell";
import { PanelListSkeleton } from "@/components/ui/content-loading";

// Instant load (2026-11-29, docs/qa/carga-inmediata-2026-11-29.md): the real site header (the same DirectoryShell the
// page uses) paints at once and the account rows wait with the prod list skeleton, instead of a blank screen while the
// counters load.
export default function Loading() {
  return (
    <DirectoryShell>
      {/* A <div>, not the page's <main id="contenido">: both are in the document while the page streams in. */}
      <div aria-busy="true" className="mx-auto max-w-2xl px-4 pt-6">
        <PanelListSkeleton rows={4} />
      </div>
    </DirectoryShell>
  );
}
