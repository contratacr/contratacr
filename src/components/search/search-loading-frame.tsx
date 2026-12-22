import { LandingNavbar } from "@/components/landing/landing-navbar";
import { MarcoDelTelefono } from "@/components/search/search-loading-phone";
import { ProfessionalCardSkeleton } from "@/components/search/professional-card-loading";
import { Skeleton } from "@/components/ui/content-loading";

// The loading frame of the professionals search: buscar/loading.tsx (Next shows it while the page streams in) and
// SearchPendingScreen (shown from the tap itself, see search-pending-screen.tsx) draw this same frame.
//
// Instant load of the professionals search (/profesionales?q=…, which the middleware rewrites to this route).
// Before, pressing Enter left the old page frozen until the server had resolved the whole result. Now the real
// header (the same LandingNavbar the page uses) and the page's own frame paint at once: headline bar, filters column,
// result cards and map on computers; map and results sheet on phones. The skeleton only shows after the usual
// 600 ms grace (--ccr-espera-hueso) (ccr-delayed-loading), so a fast answer shows no skeleton at all. Same widths as search-results-layout
// (sidebar 220/250, list column, map) so nothing jumps when the real page arrives.
// Phones (owner 2026-12-22, «parpadeo y cambio de tamaño de los contenedores»): the same floating card, sheet height, count
// row and card shape as the results (MarcoDelTelefono). It used to draw the home header, so four things moved at the end.
/** `destino`: the address being opened (from the tap); without it the one in the bar.
 *  `sobrePantalla`: drawn by SearchPendingScreen over a screen that is still mounted (see LandingNavbar). */
export function SearchLoadingFrame({ sobrePantalla = false, destino }: { sobrePantalla?: boolean; destino?: string } = {}) {
  const cards = [0, 1, 2, 3, 4].map((n) => <ProfessionalCardSkeleton key={n} />);
  return (
    // A <div>, not <main>: both are in the document while the page streams in.
    <div data-search-loading aria-busy="true" className="ccr-buscar-pagina flex min-h-screen flex-col bg-white">
      <LandingNavbar forceCompactSearch mobileSearch sobrePantalla={sobrePantalla} />
      <div className="ccr-navbar-spacer hidden h-16 lg:block" aria-hidden />
      <div className="hidden bg-white lg:block">
        <div className="mx-auto max-w-[1920px] px-4 pb-2.5 pt-3 sm:px-6 lg:px-8">
          <div className="ccr-delayed-loading flex items-center gap-2.5">
            <span className="h-5 w-1.5 shrink-0 rounded-full bg-[#009FD9]" aria-hidden />
            <Skeleton immediate className="h-5 w-64 max-w-full rounded-full" />
          </div>
        </div>
      </div>
      <div className="flex-1 bg-white">
        <div className="mx-auto max-w-[1920px] px-0 py-0 lg:px-8">
          <div className="relative flex h-[calc(100dvh-var(--ccr-native-header-height,64px))] flex-col overflow-hidden bg-white lg:block lg:h-auto lg:overflow-visible">
            <div className="relative flex min-h-0 flex-1 flex-col lg:flex-row lg:gap-5">
              <aside className="ccr-delayed-loading hidden min-w-0 shrink-0 space-y-4 lg:order-1 lg:block lg:w-[220px] lg:pr-1 xl:w-[250px]">
                <Skeleton immediate className="h-6 w-24 rounded-full" />
                {[0, 1, 2, 3].map((n) => <Skeleton immediate key={n} className="h-11 w-full rounded-xl" />)}
              </aside>
              <aside className="min-h-0 min-w-0 flex-1 max-lg:fixed max-lg:inset-0 max-lg:z-0 lg:order-3 lg:hidden lg:flex-[2] xl:block">
                <div className="h-full w-full overflow-hidden bg-[#eef2f6] lg:sticky lg:top-20 lg:h-[calc(100vh-104px)] lg:rounded-2xl lg:border lg:border-[#e5e7eb]" />
              </aside>
              <MarcoDelTelefono destino={destino} />
              <div className="ccr-delayed-loading hidden min-w-0 flex-1 lg:order-2 lg:block lg:max-w-4xl lg:flex-[3]">
                <div className="flex w-full flex-col gap-3">{cards}</div>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
