"use client";

import { Menu } from "lucide-react";
import { useTranslations } from "next-intl";
import { usePathname } from "next/navigation";
import { SectionBrand } from "@/components/layout/section-brand";
import { CABECERA_BOTON, CABECERA_FILA, CABECERA_GLIFO, CABECERA_TITULO } from "@/components/layout/cabecera";
import { MarketplaceRowSkeleton } from "@/components/marketplace/feed-loading";
import { Skeleton } from "@/components/ui/content-loading";

// The same section names as the site header (messages: header.*).
const TITLE_KEYS = { solicitudes: "requests", promociones: "promotions", empleos: "jobs" } as const;

/**
 * loading.tsx of /solicitudes, /promociones and /empleos (instant load, 2026-11-29, docs/qa/carga-inmediata-2026-11-29.md).
 * The section layout (navbar) is already on screen. Before, a refresh waited for the whole list on the server and
 * painted nothing. Now the board's own frame paints at once, built from the same pieces the boards use: the real
 * title (SectionBrand on phones, CABECERA_TITULO on computers), and the search, button and rows as the prod
 * marketplace skeleton (MarketplaceRowSkeleton). The rows only show after 180 ms (ccr-delayed-loading), so a fast
 * answer shows no skeleton at all.
 * Detail, publish and edit pages under these sections keep their own behaviour: nothing here.
 * 2026-12-10: the phone /solicitudes hub is gone (the list opens on phones too), so its frame paints here like the others:
 * title row with the publish button, the chip row and the rows.
 */
export function MarketplaceListLoading({ section }: { section: keyof typeof TITLE_KEYS }) {
  const pathname = usePathname();
  const t = useTranslations("header");
  if (!new RegExp(`^(?:/en)?/${section}/?$`).test(pathname)) return null;
  const title = t(TITLE_KEYS[section]);
  const rows = Array.from({ length: 6 }, (_, i) => <MarketplaceRowSkeleton key={i} />);
  return (
    // A <div>, not <main>: while the list streams in, the real <main> and this fallback are both in the document for a
    // moment, and two <main> landmarks broke specs (and screen readers) that look for "the" main.
    <div aria-busy="true" data-marketplace-list-loading className="min-h-[calc(100vh-72px)] bg-white text-[#162543] lg:flex lg:h-[calc(100dvh-64px)] lg:min-h-0 lg:flex-col lg:overflow-hidden">
      <section className="lg:hidden">
        <div className={CABECERA_FILA}>
          <span className={`${CABECERA_BOTON} order-last`} aria-hidden><Menu className={CABECERA_GLIFO} strokeWidth={2.5} /></span>
          <SectionBrand title={title} />
          <span className="ml-auto" />
        </div>
        <div className="px-4 pb-3"><Skeleton className="h-11 w-full rounded-full" /></div>
        {section === "solicitudes" ? (
          <>
            <div className="flex items-center justify-between gap-3 px-4 pb-3 pt-1"><Skeleton className="h-6 w-32 rounded-full" /><Skeleton className="h-9 w-36 rounded-full" /></div>
            <div className="flex gap-1.5 px-4 pb-3"><Skeleton className="h-9 w-24 rounded-full" /><Skeleton className="h-9 w-20 rounded-full" /><Skeleton className="h-9 w-20 rounded-full" /></div>
          </>
        ) : (
          <div className="px-4 pb-3"><Skeleton className="h-9 w-full rounded-full" /></div>
        )}
        <div className="border-t border-[#e5e7eb]">{rows}</div>
      </section>
      <div className="relative z-30 hidden shrink-0 border-b border-[#e5e7eb] bg-white lg:block">
        <div className="mx-auto flex max-w-7xl items-center justify-between gap-4 px-6 py-2.5">
          <h1 className={CABECERA_TITULO}>{title}</h1>
          <Skeleton className="h-11 w-44 rounded-full" />
        </div>
      </div>
      <div className="mx-auto hidden w-full max-w-7xl lg:block lg:min-h-0 lg:flex-1 lg:px-6">
        <div className="lg:grid lg:h-full lg:grid-cols-[minmax(340px,440px)_minmax(0,1fr)] xl:grid-cols-[380px_minmax(0,1fr)]">
          <section className="min-w-0 border-x border-[#e5e7eb] bg-white">{rows}</section>
          <section className="hidden min-w-0 space-y-4 p-8 lg:block">
            <Skeleton className="h-60 w-full rounded-2xl" />
            <Skeleton className="h-7 w-2/3 rounded-full" />
            <Skeleton className="h-5 w-1/3 rounded-full" />
          </section>
        </div>
      </div>
    </div>
  );
}
