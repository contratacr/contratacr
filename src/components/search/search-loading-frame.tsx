import { LandingNavbar } from "@/components/landing/landing-navbar";
import { ProfessionalCardSkeleton } from "@/components/search/professional-card-loading";
import { Skeleton } from "@/components/ui/content-loading";

// The loading frame of the professionals search: buscar/loading.tsx (Next shows it while the page streams in) and
// SearchPendingScreen (shown from the tap itself, see search-pending-screen.tsx) draw this same frame.
//
// Instant load of the professionals search (/profesionales?q=…, which the middleware rewrites to this route).
// Before, pressing Enter left the old page frozen until the server had resolved the whole result. Now the real
// header (the same LandingNavbar the page uses) and the page's own frame paint at once: headline bar, filters column,
// result cards and map on computers; map and results sheet on phones. The skeleton only shows after the usual
// 180 ms grace (ccr-delayed-loading), so a fast answer shows no skeleton at all. Same widths as search-results-layout
// (sidebar 220/250, list column, map) so nothing jumps when the real page arrives.
/** `sobrePantalla`: drawn by SearchPendingScreen over a screen that is still mounted (see LandingNavbar). */
export function SearchLoadingFrame({ sobrePantalla = false }: { sobrePantalla?: boolean } = {}) {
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
              {/* Phones: the sheet rests where the real one does (top at 44 % of the screen, CARD_PEEK 0.56 in
                  search-results-layout), so the skeleton cards show in it under the map. Without a height it grew to its
                  five cards, its top went above the screen and only white showed under the header (QA prod 2026-12-21). */}
              <div className="ccr-search-bottom-sheet fixed inset-x-0 bottom-0 z-30 flex flex-col overflow-hidden rounded-t-[20px] max-lg:h-[56dvh] lg:overflow-visible border-x border-t border-[#e5e7eb] bg-white shadow-[0_-12px_36px_-14px_rgba(15,23,42,0.32)] lg:static lg:z-auto lg:contents lg:rounded-none lg:border-0 lg:bg-transparent lg:shadow-none">
                <div className="flex h-8 justify-center pt-2 lg:hidden"><span className="h-1.5 w-10 rounded-full bg-[#d1d5db]" /></div>
                <div className="ccr-delayed-loading min-w-0 flex-1 overflow-hidden bg-white px-4 lg:order-2 lg:max-w-4xl lg:flex-[3] lg:overflow-visible lg:bg-transparent lg:px-0">
                  <div className="-mx-4 flex w-[calc(100%+2rem)] max-w-none flex-col gap-1.5 bg-white lg:mx-0 lg:w-full lg:gap-3 lg:bg-transparent">{cards}</div>
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
