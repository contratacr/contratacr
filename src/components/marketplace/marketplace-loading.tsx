"use client";

import { Menu } from "lucide-react";
import { useTranslations } from "next-intl";
import { usePathname } from "next/navigation";
import { SectionBrand } from "@/components/layout/section-brand";
import { CABECERA_BOTON, CABECERA_FILA, CABECERA_GLIFO, CABECERA_TITULO } from "@/components/layout/cabecera";
import { MarketplaceRowSkeleton } from "@/components/marketplace/feed-loading";
import { useSiteFeatures } from "@/components/site-features";
import { FiltersColumn, FiltersSidebar } from "@/components/directory/result-chips";
import { BOARD_COLUMNS } from "@/components/marketplace/board-filters";
import { Skeleton } from "@/components/ui/content-loading";

// The same section names as the site header (messages: header.*).
const TITLE_KEYS = { solicitudes: "requests", promociones: "promotions", empleos: "jobs" } as const;

/**
 * The loading frame of /solicitudes, /promociones and /empleos (sent by their page only when needed, primera-pintura.tsx;
 * instant load, 2026-11-29, docs/qa/carga-inmediata-2026-11-29.md).
 * The section layout (navbar) is already on screen. Before, a refresh waited for the whole list on the server and
 * painted nothing. Now the board's own frame paints at once, built from the same pieces the boards use: the real
 * title (SectionBrand on phones, CABECERA_TITULO on computers), and the search, button and rows as the prod
 * marketplace skeleton (MarketplaceRowSkeleton). The rows only show after 180 ms (ccr-delayed-loading), so a fast
 * answer shows no skeleton at all.
 * Detail, publish and edit pages under these sections keep their own behaviour: nothing here.
 * 2026-12-10: the three boards share the header (search + filters, publish button); Promociones rows have a square photo.
 */
export function MarketplaceListLoading({ section }: { section: keyof typeof TITLE_KEYS }) {
  const pathname = usePathname();
  const t = useTranslations("header");
  const tBusqueda = useTranslations("search");
  // The same switch as the boards: with the directory on, the filters live in the left column.
  const columna = useSiteFeatures().directorySections.length > 0;
  if (!new RegExp(`^(?:/(?:es|en))?/${section}/?$`).test(pathname)) return null;
  const title = t(TITLE_KEYS[section]);
  const rows = Array.from({ length: 6 }, (_, i) => <MarketplaceRowSkeleton key={i} square={section === "promociones"} />);
  return (
    // A <div>, not <main>: while the list streams in, the real <main> and this fallback are both in the document for a
    // moment, and two <main> landmarks broke specs (and screen readers) that look for "the" main.
    <div aria-busy="true" data-marketplace-list-loading className="min-h-[calc(100vh-72px)] bg-white text-[#162543] lg:flex lg:h-[calc(100dvh-64px)] lg:min-h-0 lg:flex-col lg:overflow-hidden">
      {/* ccr-tope-seguro, like the boards' own header: in the iPhone app the row starts under the clock. */}
      <section className="ccr-tope-seguro lg:hidden">
        <div className={CABECERA_FILA}>
          <span className={`${CABECERA_BOTON} order-last`} aria-hidden><Menu className={CABECERA_GLIFO} strokeWidth={2.5} /></span>
          <SectionBrand title={title} />
          <span className="ml-auto" />
        </div>
        {/* ONE skeleton that reveals as a whole (QA prod 2026-12-21, app /empleos): the controls and the rows used to fade
            in on their own timers, so on a slow load the controls blinked on and off over the rows. */}
        <div className="ccr-delayed-loading">
          {/* Search with the filters button beside it, then the publish button. */}
          <div className="flex h-12 items-center gap-2 px-4"><Skeleton immediate className="h-11 min-w-0 flex-1 rounded-xl" /><Skeleton immediate className="h-12 w-12 shrink-0 rounded-xl" /></div>
          <div className="px-4 py-3"><Skeleton immediate className="h-9 w-full rounded-full" /></div>
          <div className="border-t border-[#e5e7eb]">{rows}</div>
        </div>
      </section>
      <div className="relative z-30 hidden shrink-0 border-b border-[#e5e7eb] bg-white lg:block">
        <div className={`mx-auto flex items-center justify-between gap-4 py-2.5 ${columna ? BOARD_COLUMNS.width : "max-w-7xl px-6"}`}>
          <h1 className={CABECERA_TITULO}>{title}</h1>
          <Skeleton className="h-11 w-44 rounded-full" />
        </div>
      </div>
      <div className={`mx-auto hidden w-full lg:min-h-0 lg:flex-1 ${columna ? BOARD_COLUMNS.body : "max-w-7xl lg:block lg:px-6"}`}>
        {/* The board's own columns (BOARD_COLUMNS): filters and list from 1024 px, and the publication from 1280 px. */}
        {columna && (
          <FiltersColumn className="lg:pt-4">
            <FiltersSidebar title={tBusqueda("filters.title")}>
              <div className="ccr-delayed-loading space-y-4 pt-4">{[0, 1, 2, 3, 4, 5].map((n) => <Skeleton immediate key={n} className="h-9 w-full rounded-full" />)}</div>
            </FiltersSidebar>
          </FiltersColumn>
        )}
        <div className={`lg:h-full ${columna ? `${BOARD_COLUMNS.frame} ${BOARD_COLUMNS.grid}` : "lg:grid lg:grid-cols-[minmax(340px,440px)_minmax(0,1fr)] xl:grid-cols-[380px_minmax(0,1fr)]"}`}>
          <section className={`ccr-delayed-loading min-w-0 border-x border-[#e5e7eb] bg-white ${columna ? BOARD_COLUMNS.list : ""}`}>{rows}</section>
          <section className={`min-w-0 space-y-4 p-8 ${columna ? "hidden xl:block" : "hidden lg:block"}`}>
            <Skeleton className="h-60 w-full rounded-2xl" />
            <Skeleton className="h-7 w-2/3 rounded-full" />
            <Skeleton className="h-5 w-1/3 rounded-full" />
          </section>
        </div>
      </div>
    </div>
  );
}
