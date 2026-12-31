"use client";

import { ArrowLeft, LayoutList, Map as MapIcon, SlidersHorizontal } from "lucide-react";
import { placeViewLabel } from "@/lib/directory/group-tree";
import { useLocale, useTranslations } from "next-intl";
import { usePathname, useSearchParams } from "next/navigation";
import { useEffect } from "react";
import { BotonesDelMapa } from "@/components/search/botones-del-mapa";
import { calentarMapa } from "@/lib/maps/calentar";
import { OPEN_LIST } from "@/lib/directory/full-list-link";
import { pedirAlMapa } from "@/lib/maps/pedidos-al-mapa";
import { FiltersColumn, FiltersSidebar, OptionContent, SheetGroup, sheetOption } from "@/components/directory/result-chips";
import { LandingNavbar } from "@/components/landing/landing-navbar";
import { ProfessionalCardSkeleton } from "@/components/search/professional-card-loading";
import { Skeleton } from "@/components/ui/content-loading";
import { esRutaDeSeccion, filtrosDeRuta } from "@/lib/buscar-url";
import { esServicioDelCatalogo, getCategoryLabel } from "@/lib/data/categories";
import { getCantonById, getProvinceById } from "@/lib/data/cr-geography";
import { sectionRatingSort } from "@/lib/directory/place-verticals";
import { DIRECTORY_SECTION_LABELS } from "@/lib/search/directory-search";

/** What the results will be called, when the address alone tells it; null keeps a grey line there. */
export function tituloDelDestino(destino: string, locale: string): { titulo: string | null; consulta?: string; general?: boolean; zona: string; seccion: boolean } {
  const url = new URL(destino, "https://contratacr.com");
  const ruta = url.pathname.replace(/^\/(?:es|en)(?=\/|$)/, "") || "/";
  if (esRutaDeSeccion(ruta)) {
    // A category has its own name («Panaderías», «Pizza»), the same the page will show.
    const seccion = ruta.split("/")[1], label = placeViewLabel(seccion, Object.fromEntries(url.searchParams)) ?? DIRECTORY_SECTION_LABELS[seccion];
    return { titulo: label ? label[locale as "es" | "en"] ?? label.es : null, zona: "Costa Rica", seccion: true };
  }
  const f = filtrosDeRuta(ruta, esServicioDelCatalogo);
  const provincia = f?.provincia ? getProvinceById(f.provincia) : undefined;
  const canton = provincia && f?.canton ? getCantonById(f.canton) : undefined;
  const zona = canton?.name ?? provincia?.name ?? (url.searchParams.get("ubicacion") || "Costa Rica");
  if (f?.categoria) return { titulo: getCategoryLabel(f.categoria, locale), zona, seccion: false };
  const consulta = url.searchParams.get("q")?.trim() || undefined;
  // A group («Hogar») or a service that is only in the query has a name this function does not know.
  return { titulo: null, consulta, general: !consulta && !url.searchParams.has("grupo") && !url.searchParams.has("categoria"), zona, seccion: false };
}

/** The same words as the results page (its pageTitle), so nothing is renamed when it arrives. */
export function useTituloDelDestino(destino?: string) {
  const locale = useLocale();
  const t = useTranslations("search");
  const pathname = usePathname();
  const d = tituloDelDestino(destino ?? pathname ?? "/", locale);
  const titulo = d.titulo ?? (d.consulta ? t("title.withQuery", { q: d.consulta }) : d.general ? t("title.default") : null);
  return { titulo, zona: d.zona, seccion: d.seccion, frase: titulo && t("title.inPlace", { what: titulo, place: d.zona }) };
}

/** The bar of the loading frame, with the words of the search being opened (not the home's empty box, nor the last search). */
export function BarraDelMarco({ destino, sobrePantalla }: { destino?: string; sobrePantalla: boolean }) {
  const locale = useLocale();
  const d = destino ? tituloDelDestino(destino, locale) : null;
  return <LandingNavbar forceCompactSearch mobileSearch sobrePantalla={sobrePantalla} textoDelMarco={d ? { servicio: d.consulta ?? d.titulo ?? "", ubicacion: d.zona === "Costa Rica" ? "" : d.zona } : undefined} />;
}

/** The desktop headline of the loading frame: what is already known; the count joins it with the results. */
export function TituloDelMarco({ destino }: { destino?: string }) {
  const { frase } = useTituloDelDestino(destino);
  return frase ? <p className="min-w-0 break-words text-lg font-bold leading-tight text-[#162543]">{frase}</p> : <Skeleton immediate className="h-5 w-64 max-w-full rounded-full" />;
}

/** The order group of the results (keys of messages: search.*), when the address alone tells it: every search opens with
 *  it, so it is never a grey line. */
export function ordenDelDestino(destino: string): { titulo: "filters.sortBy" | "filters.sortShort"; opciones: ("sort.rating" | "sort.relevance" | "sort.cercania")[] } | null {
  const url = new URL(destino, "https://contratacr.com");
  // Another order chosen, or a position (the mark moves): left to the results.
  if (["sort", "sortBy", "orden", "lat"].some((k) => url.searchParams.has(k))) return null;
  const ruta = url.pathname.replace(/^\/(?:es|en)(?=\/|$)/, "") || "/";
  if (!esRutaDeSeccion(ruta)) return { titulo: "filters.sortBy", opciones: ["sort.rating", "sort.cercania"] };
  return { titulo: "filters.sortShort", opciones: [sectionRatingSort(ruta.split("/")[1]) ? "sort.rating" : "sort.relevance", "sort.cercania"] };
}

/** The filters column of the loading frame: the real column, title and order; only the filters that depend on the results wait. */
export function FiltrosDelMarco({ destino }: { destino?: string }) {
  const t = useTranslations("search");
  const pathname = usePathname();
  const orden = ordenDelDestino(destino ?? pathname ?? "/");
  return (
    <FiltersColumn>
      <FiltersSidebar title={t("filters.title")}>
        {orden && (
          <SheetGroup id="sort" title={t(orden.titulo)}>
            {orden.opciones.map((opcion, i) => (
              <button key={opcion} type="button" tabIndex={-1} aria-hidden className={sheetOption(i === 0)}><OptionContent checked={i === 0}>{t(opcion)}</OptionContent></button>
            ))}
          </SheetGroup>
        )}
        <div className="space-y-4 pt-4">{[0, 1, 2, 3].map((n) => <Skeleton immediate key={n} className="h-5 w-4/5 rounded-full" />)}</div>
      </FiltersSidebar>
    </FiltersColumn>
  );
}

/**
 * The phone results screen while it loads: the SAME boxes as DirectoryQuickNav (floating card) and SearchResultsLayout
 * (sheet, handle, count row, divider), with the same classes, so nothing changes size or place when the results arrive.
 * If one of those changes, change it here: tests/e2e/search-frame-same-boxes.spec.ts compares both.
 */
export function MarcoDelTelefono({ destino }: { destino?: string }) {
  const t = useTranslations("search");
  const { titulo, zona, seccion } = useTituloDelDestino(destino);
  // A search that opens with the list over the whole screen has no map in view, so no buttons over it either.
  const actuales = useSearchParams();
  const listaEntera = (destino ? new URL(destino, "https://contratacr.com").searchParams : actuales)?.get("vista") === OPEN_LIST.vista;
  // A search opened from another screen: its map starts while the results are on their way.
  useEffect(() => { calentarMapa(); }, []);
  return (
    <>
      {!listaEntera && <BotonesDelMapa onZona={() => pedirAlMapa("zona")} onUbicacion={() => pedirAlMapa("ubicacion")} />}
      <div data-quick-nav-floating="" data-marco-busqueda="" data-marco-seccion={seccion ? "" : undefined} aria-hidden
        className="fixed left-4 right-4 top-[calc(env(safe-area-inset-top)+12px)] z-[60] lg:hidden">
        <div data-ccr-menu-row className="ccr-floating-card flex items-center gap-2 rounded-[6px] bg-white py-[3px] pl-1.5 pr-1.5 shadow-md">
          <span className="grid h-9 w-10 shrink-0 place-items-center text-[#162543]"><ArrowLeft className="h-6 w-6" strokeWidth={2.5} /></span>
          <span className="flex min-h-9 min-w-0 flex-1 items-center py-1 pl-1 pr-3 text-[14px] leading-snug text-[#162543]">
            {titulo ? <span className="min-w-0 break-words"><span className="font-extrabold">{titulo}</span><span className="ml-1.5 font-medium text-[#6b7a8f]">{zona}</span></span> : <Skeleton immediate className="h-4 w-40 rounded-full" />}
          </span>
          <span className="relative grid h-9 w-10 shrink-0 place-items-center text-[#162543]">
            <LayoutList className="ccr-card-icon-list col-start-1 row-start-1 h-[22px] w-[22px]" strokeWidth={2.2} />
            <MapIcon className="ccr-card-icon-map col-start-1 row-start-1 h-[22px] w-[22px]" strokeWidth={2.2} />
          </span>
        </div>
      </div>
      <div className="ccr-search-bottom-sheet ccr-marco-hoja fixed inset-x-0 bottom-0 z-30 flex flex-col overflow-hidden rounded-t-[20px] border-x border-t border-[#e5e7eb] bg-white shadow-[0_-12px_36px_-14px_rgba(15,23,42,0.32)] lg:hidden">
        <div className="shrink-0">
          <div className="flex h-5 items-start justify-center pt-2"><span className="h-1.5 w-10 rounded-full bg-[#d1d5db]" /></div>
          <div data-marco-cuenta="" className="flex items-center gap-3 px-4 pb-2">
            {/* The sentence starts with the number, so it waits for it: never one text and then another. */}
            <div className="min-w-0 flex-1"><Skeleton immediate className="h-4 w-44 max-w-full rounded-full" /></div>
            <div className="shrink-0" data-chip-row="marco">
              <span data-chip="filters" className="inline-flex h-11 shrink-0 items-center gap-2 whitespace-nowrap rounded-full border border-[#d7e1ea] bg-white px-4 text-[14px] font-bold text-[#162543] shadow-sm">
                <SlidersHorizontal className="h-4 w-4 shrink-0" aria-hidden /><span>{t("filters.title")}</span>
              </span>
            </div>
          </div>
          <div aria-hidden className="ccr-search-results-divider" />
        </div>
        <div data-marco-lista="" className="flex min-w-0 flex-1 flex-col gap-2 overflow-hidden bg-[#edf2f6]">
          {[0, 1, 2, 3].map((n) => <ProfessionalCardSkeleton key={n} />)}
        </div>
      </div>
    </>
  );
}
