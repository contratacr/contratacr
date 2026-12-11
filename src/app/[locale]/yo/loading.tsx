import { DirectoryShell } from "@/components/directory/directory-shell";
import { Skeleton } from "@/components/ui/content-loading";

// Instant load (2026-11-29, docs/qa/carga-inmediata-2026-11-29.md): the real site header (the same DirectoryShell the
// page uses) paints at once, and «Yo» waits in its own shape (2026-12-10): title and three round buttons, photo and
// name, four round shortcuts and flat rows with a circle.
export default function Loading() {
  return (
    <DirectoryShell>
      {/* A <div>, not the page's <main id="contenido">: both are in the document while the page streams in. */}
      <div aria-busy="true" role="status" className="ccr-delayed-loading mx-auto max-w-2xl px-4 pt-4">
        <div className="flex h-11 items-center gap-2">
          <Skeleton immediate className="h-6 w-12 rounded-full" />
          <span className="flex-1" />
          {[0, 1, 2].map((n) => <Skeleton key={n} immediate className="h-11 w-11 rounded-full" />)}
        </div>
        <div className="mt-5 flex items-center gap-4">
          <Skeleton immediate className="h-20 w-20 shrink-0 rounded-full" />
          <div className="min-w-0 flex-1 space-y-2.5">
            <Skeleton immediate className="h-5 w-48 max-w-full rounded-full" />
            <Skeleton immediate className="h-3.5 w-20 rounded-full" />
          </div>
        </div>
        <div className="mt-7 grid grid-cols-4">
          {[0, 1, 2, 3].map((n) => (
            <div key={n} className="flex flex-col items-center gap-2">
              <Skeleton immediate className="h-12 w-12 rounded-full" />
              <Skeleton immediate className="h-3 w-14 rounded-full" />
            </div>
          ))}
        </div>
        <Skeleton immediate className="mt-10 h-5 w-36 rounded-full" />
        <div className="mt-3">
          {["w-24", "w-52", "w-40", "w-28", "w-44", "w-32"].map((width, row) => (
            <div key={row} className="flex h-14 items-center gap-3 border-b border-[#eef2f6]">
              <Skeleton immediate className="h-9 w-9 shrink-0 rounded-full" />
              <Skeleton immediate className={`h-4 rounded-full ${width}`} />
            </div>
          ))}
        </div>
      </div>
    </DirectoryShell>
  );
}
