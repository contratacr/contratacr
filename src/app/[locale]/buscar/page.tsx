import { redirect } from "next/navigation";
import { PriceGuideLink } from "@/components/price-guides/price-guide-link";
import { placeTypeName, placeViewLabel } from "@/lib/directory/group-tree";
import { resolveSearchSort } from "@/lib/search/sort";
import {DirectoryQuickNav} from '@/components/landing/directory-nav';
import { nearbyContext, nearbyRank } from "@/lib/search/nearby";
import { ProfessionalCardSkeleton, SearchCardContactBoundary } from "@/components/search/professional-card-loading";
import { LateHeadline, LateResultsRegistrar } from "@/components/search/late-results";
import { CONTACTS_BUDGET_MS, PAINT_BUDGET_MS, SAME_SCREEN_BUDGET_MS, withinBudget } from "@/lib/search/paint-budget";
import { ContactAvailabilityProvider } from "@/hooks/use-profesional-con-app";
import { initialContactAvailability } from "@/lib/direct-chat/availability";
import { contactosDelMes } from "@/lib/queries/contactos-del-mes";
import { rutaDeImagenDeBusqueda, tarjetaSocial } from "@/lib/seo/imagen-social";
import { alternativasDeIdioma } from "@/lib/seo/alternates";
import type { Metadata } from "next";
import { Fragment, Suspense, type ReactNode } from "react";
import { getTranslations, getLocale } from "next-intl/server";
import { categoryWhat, nearHeadline, resultsHeadline, sectionWhat, type HeadlineWhat } from "@/lib/search/results-headline";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { Link } from "@/i18n/navigation";
import { EnlaceDeFiltro } from "@/components/search/enlace-de-filtro";
import { FooterSoloWeb } from "@/components/landing/footer-solo-web";
import { acceptsRequests } from "@/lib/data/accepts-requests";
import { SearchEmptyState } from "@/components/search/search-empty-state";
import { LoadFailed } from "@/components/error/load-failed";
import { DIRECTORY_READ_DEADLINE_MS } from "@/lib/directory/read-deadline";
import { LoadFailedScreen } from "@/components/error/load-failed-screen";
import { TarjetaPublicarProyecto } from "@/components/projects/tarjeta-publicar-proyecto";
import { LandingNavbar } from "@/components/landing/landing-navbar";
import { SearchFilters } from "@/components/search/search-filters";
import { ProfessionalCard } from "@/components/professionals/professional-card";
import { SaveableCard } from "@/components/professionals/save-button";
import type { ProService } from "@/lib/queries/professionals";
import { primaryPricingLabel } from "@/lib/pricing";
import { esServicioDelCatalogo, getAllCategories, getAllCategoryGroups, getCategoryGroupLabel, getCategoryLabel, isHealthCategory, normalizeText, supportsVideoConsultCategory } from "@/lib/data/categories";
import { haversineKm, PROVINCES } from "@/lib/data/cr-geography";
import { SearchResultsLayout } from "@/components/search/search-results-layout";
import { TextoCruzado } from "@/components/search/texto-cruzado";
import { SearchResultsInfinite } from "@/components/search/search-results-infinite";
import { WorkHoursChips } from "@/components/search/work-hours-chips";
import { cardData, resolveSearchResults, RESULTS_PER_PAGE } from "@/lib/search/query-core";
import { serviceForTypedText, withServiceFromText } from "@/lib/search/service-from-text";
import { createClient } from "@/lib/supabase/server";
import { redactContactEnListado } from "@/lib/contact/redact";
import { knownPerson } from "@/lib/supabase/get-user";
import { recordServerInteraction } from "@/lib/analytics/server-events";
import { esRutaDeBusqueda, rutaDeBusqueda } from "@/lib/buscar-url";
import { perfilesBloqueadosPor } from "@/lib/queries/bloqueos";
import { despuesDeResponder } from "@/lib/after-response";
import { orLate } from "@/lib/directory/business-mix-core";
import { loadCategoryBusinessMix, loadNameBusinessMix, loadZoneBusinessMix, matchedBusinessSections, type BusinessMix } from "@/components/search/businesses-block";
import { directorySectionHref, directorySectionLabel, directorySectionQuery, withDirectoryLocation } from "@/lib/search/directory-search";
import { exactPlaceHref } from "@/lib/search/exact-place-search";
import { canonicalServiceId } from "@/lib/data/service-id-aliases";
import { namedPlace, namedPlaceFilter, namedPlaceInside } from "@/lib/search/named-place";
import { foldChains, type ChainCounts, type Folded } from "@/lib/directory/chains";
import { chainNode } from "@/components/directory/chain-line";
import { mergeSectionEntries, mergeServiceBusinesses, withoutDuplicatePros } from "@/lib/directory/section-merge";
import type { MapProfessional } from "@/components/maps/search-map-panel";
import { rutaConIdioma } from "@/lib/prefijo-de-idioma";
import { placeSectionById, reviewsOn } from "@/lib/directory/place-verticals";
import { placeCardPhoto, placePrimaryAction } from "@/lib/directory/place-map-points";
import { PlaceCard } from "@/components/directory/place-card";
import type { PlaceSearchItem } from "@/lib/directory/search-schemas";
import type { CardExtra } from "@/lib/directory/card-extras";
import { sitemapSections } from "@/lib/directory/sitemap-sections";
import { placeInText } from "@/lib/directory/vertical-vocabulary";
import { comoSePidio, pintarConNombres } from "@/lib/ui/primera-pintura";
import { SearchLoadingFrame } from "@/components/search/search-loading-frame";
import { ensureServerCategoryCatalog } from "@/lib/data/server-category-catalog";
import { treeGroup, treeGroupLabel } from "@/lib/directory/group-tree";
import { loadPlaceResults, PlaceResultsMobile, type PlaceFilters, type PlaceResults } from "@/components/directory/place-results";
import { AddListingCard } from "@/components/search/add-listing-card";
import { ResultChips } from "@/components/directory/result-chips";
import { TAKEOUT_SECTIONS } from "@/lib/directory/section-filters";
import { sectionFilterForCategory } from "@/lib/directory/service-business-sections";

interface SearchPageProps {
  searchParams: Promise<{
    categoria?: string;
    grupo?: string;
    provincia?: string;
    canton?: string;
    sortBy?: string;
    q?: string;
    aseguradora?: string;
    idioma?: string;
    precio?: "visible" | "quote" | "por_hora" | "por_consulta" | "por_proyecto";
    unidadPrecio?: string;
    modalidad?: string;
    lat?: string;
    lng?: string;
    ubicacion?: string;
    // "Buscar en esta area" - the map's visible bounds (N/S/E/W).
    n?: string;
    s?: string;
    e?: string;
    w?: string;
    page?: string;
    /** «Atiende hoy» / «Atiende ahora» (horario de atención, migration 630). */
    atiende?: string;
    // App results (phones, directory on): place chips and the entry-screen shortcut.
    orden?: string;
    abierto?: string;
    nivel?: string;
    llevar?: string;
    mod?: string;
    /** Regression-only cache bypass; ignored unless isolated fixtures are enabled. */
    regression?: string;
  }>;
}

const MAPS_API_KEY = process.env.NEXT_PUBLIC_GOOGLE_MAPS_API_KEY ?? "";
function parseMultiParam(value: string | undefined): string[] {
  return [...new Set((value ?? "").split(",").map((item) => item.trim()).filter(Boolean))];
}

function isModality(value: string): value is "in_person" | "video" {
  return value === "in_person" || value === "video";
}

type SearchWorkplace = {
  id?: string;
  name?: string;
  address?: string;
  lat?: number;
  lng?: number;
  provinciaId?: string;
  provinceId?: string;
  cantonId?: string;
};

function isExactWorkplacePin(workplace: SearchWorkplace | undefined): workplace is SearchWorkplace & { lat: number; lng: number } {
  if (!workplace || typeof workplace.lat !== "number" || typeof workplace.lng !== "number") return false;
  return typeof workplace.address === "string" && workplace.address.trim().length > 0;
}



// Título propio por oficio y provincia: la página llegaba a Google y al anuncio
// con el título genérico del sitio aunque fuera "Electricidad en Alajuela".
export async function generateMetadata({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }): Promise<Metadata> {
  const params = await searchParams;
  const locale = await getLocale();
  const categoria = params.categoria && params.categoria !== "todas" ? params.categoria : undefined;
  // Una búsqueda con filtros (precio, idioma, aseguradora, coordenadas, el área
  // del mapa) es una combinación entre miles: si se deja indexar, el rastreo de
  // Google se gasta ahí en vez de en los perfiles, y ninguna de esas
  // direcciones aporta nada nuevo. Solo oficio y provincia tienen página propia
  // —/profesionales/[oficio]/[provincia]— y ahí apunta la canónica de abajo.
  // El cantón ya tiene página propia (/profesionales/<oficio>/<provincia>/<cantón>),
  // así que dejó de ser un filtro sin dirección.
  const filtrosQueNoSeIndexan = ["aseguradora", "idioma", "precio", "unidadPrecio", "modalidad", "lat", "lng", "n", "s", "e", "w", "q", "sortBy"];
  const tieneFiltrosFinos = filtrosQueNoSeIndexan.some((clave) => (params[clave] ?? "").toString().trim().length > 0);
  const indexable = !!categoria && getAllCategories().some((c) => c.id === categoria) && !tieneFiltrosFinos;

  // Lo que se ve al pegar el enlace en WhatsApp. Antes toda búsqueda con cantón,
  // texto libre o «cerca de mí» —casi todas las que se comparten— salía como
  // «ContrataCR · Ofrece y encuentra servicios en Costa Rica»: quien lo recibía
  // no sabía qué le habían mandado. No indexar (para Google) y tener un buen
  // título (para quien recibe el enlace) son cosas distintas.
  const categoriaValida = categoria && getAllCategories().some((c) => c.id === categoria) ? categoria : undefined;
  const texto = (params.q ?? "").trim();
  const que = categoriaValida ? getCategoryLabel(categoriaValida, locale) : texto ? texto.charAt(0).toLocaleUpperCase("es-CR") + texto.slice(1) : undefined;
  const provincia = params.provincia && params.provincia !== "todas" ? PROVINCES.find((p) => p.id === params.provincia) : undefined;
  const canton = provincia && params.canton && params.canton !== "todos" ? provincia.cantons.find((c) => c.id === params.canton) : undefined;
  const lugarEscrito = (params.ubicacion ?? "").trim();
  const place = canton && provincia ? `${canton.name}, ${provincia.name}` : provincia?.name ?? (lugarEscrito || "Costa Rica");
  if (!que) {
    // Sin servicio: la búsqueda general.
    const tg = await getTranslations("search");
    // A place without a service («Profesionales en Alajuela»): the link says the place, not «Costa Rica».
    const conLugar = place !== "Costa Rica";
    const title = conLugar ? tg("metaTitle", { category: tg("title.default"), place }) : tg("metaTitleGeneral");
    const description = conLugar ? tg("metaDesc", { category: tg("title.default").toLocaleLowerCase(locale), place }) : tg("metaDescGeneral");
    const general = { title, description, ...tarjetaSocial(locale, title, description, rutaDeImagenDeBusqueda({ provincia: provincia?.id, canton: canton?.id })) };
    return indexable ? general : { ...general, robots: { index: false, follow: true } };
  }
  const t = await getTranslations("search");
  const title = t("metaTitle", { category: que, place });
  // Shown as "Fontanería"; many people type "plomero" in Google, so its description says both (2026-12-27).
  const description = t("metaDesc", { category: categoriaValida === "plomeria" && locale === "es" ? "fontaneros y plomeros" : que, place });
  const compartir = { title, description, ...tarjetaSocial(locale, title, description, rutaDeImagenDeBusqueda({ servicio: categoriaValida, provincia: provincia?.id, canton: canton?.id })) };
  if (!indexable) return { ...compartir, robots: { index: false, follow: true } };
  // El canónico es la dirección REAL de esta búsqueda, la misma que arman los enlaces (rutaDeBusqueda), con sus dos
  // idiomas. Apuntaba a /servicios/<oficio>, que desde el 3-oct-2026 responde 308 hacia aquí: un canónico que redirige
  // es un canónico que Google descarta.
  return { ...compartir, alternates: alternativasDeIdioma(locale, rutaDeBusqueda({ categoria, provincia: provincia?.id, canton: canton?.id })) };
}

/** A business card in the results list (no kind label: the card never says what kind it is, owner 2026-12-09). */
function BusinessMixCard({ item, extra, locale, rank, tail, chain, branch }: { item: PlaceSearchItem; extra: CardExtra | null; locale: string; rank?: number; /** Its "N sucursales" line. */ chain?: ReactNode; /** One of several of the same name: its address too. */ branch?: boolean; /** After the last professional: waits for the list to be complete (globals.css). */ tail?: boolean }) {
  return (
    <div data-list-tail={tail ? "" : undefined} id={`pro-card-biz-${item.slug}`} data-pro-id={`biz-${item.slug}`} data-business-card="" className="ccr-search-card-slot relative w-full scroll-mt-24 lg:max-w-none lg:rounded-2xl">
      <PlaceCard item={item} locale={locale} extra={extra} rank={rank} chain={chain} branch={branch} />
    </div>
  );
}

/** A streamed piece of the page: waits for `promise` (server side) and renders it. */
async function Streamed<T>({ promise, render }: { promise: Promise<T>; render: (value: T) => ReactNode }) {
  return render(await promise);
}

/** The results column while a place search's places are on their way: the loading frame's own rows. */
function ResultsColumnSkeleton() {
  return (
    <div data-results-streaming role="status" aria-busy="true" className="-mx-4 flex w-[calc(100%+2rem)] max-w-none flex-col gap-2 bg-[#edf2f6] lg:mx-0 lg:w-full lg:gap-3 lg:bg-transparent">
      {[0, 1, 2, 3, 4].map((n) => <ProfessionalCardSkeleton key={n} />)}
    </div>
  );
}

/** The businesses of a service while they are on their way, after this page's professionals. */
function MixBlockSkeleton() {
  return (
    <div data-business-mix-streaming role="status" aria-busy="true" className="contents">
      {[0, 1].map((n) => <div key={n} className="ccr-search-card-slot relative w-full lg:max-w-none lg:rounded-2xl"><ProfessionalCardSkeleton /></div>)}
    </div>
  );
}

/** /profesionales/lavacar/alajuela/atenas: a word people use, not a service of the catalogue. It listed whatever there was in Atenas under «8 resultados de
 *  Lavacar» (2026-12-27). It goes to what the search opens for that word; without one, the page stays and says there is nothing. */
async function goToRealService(asked: Awaited<SearchPageProps["searchParams"]>, locale: string) {
  const id = asked.categoria;
  const known = () => !id || id === "todas" || getAllCategories().some((c) => c.id === canonicalServiceId(id));
  if (known()) return;
  await ensureServerCategoryCatalog();
  if (known()) return;
  const word = id!.replace(/[_-]+/g, " "), service = serviceForTypedText(word, locale);
  const href = service
    ? rutaDeBusqueda({ categoria: service.id, provincia: asked.provincia, canton: asked.canton })
    : exactPlaceHref(word, sitemapSections().map((s) => s.section as string), { provinceId: asked.provincia, cantonId: asked.canton });
  if (href) redirect(rutaConIdioma(locale, href));
}

// The cards come with the first HTML; the loading frame only when the search takes long (primera-pintura.tsx). Inside the app
// SearchPendingScreen draws the same frame from the tap, and a change on the results keeps the cards.
export default async function SearchPage(props: SearchPageProps) {
  await goToRealService(await props.searchParams, await getLocale());
  const asked = Object.entries(await props.searchParams).filter((e): e is [string, string] => typeof e[1] === "string" && !!e[1]);
  return pintarConNombres(Resultados(props), <SearchLoadingFrame destino={rutaDeBusqueda(new URLSearchParams(asked))} />, { alNavegar: "esperar", mismaPantalla: (ruta) => esRutaDeBusqueda(ruta, esServicioDelCatalogo) });
}

async function Resultados({ searchParams }: SearchPageProps) {
  // The live catalogue (already being read by the layout, same request) before deciding whether the text is a service.
  const [asked] = await Promise.all([searchParams, ensureServerCategoryCatalog()]);
  const params = withServiceFromText(asked);
  // La misma señal que usa el armazón raíz para saber que es la app. Se lee
  // aquí, en el servidor, para que la hoja nazca ya extendida: si lo decidiera
  // el navegador después, se vería el mapa un instante y luego el salto.
  const t = await getTranslations("search");
  const tDir = await getTranslations("directoryRoutes");
  const locale = await getLocale();
  const catLabel = (id?: string | null) => id ? getCategoryLabel(id, locale) : "";
  const modalities = parseMultiParam(params.modalidad).filter(isModality);
  const videoOnly = modalities.length === 1 && modalities[0] === "video";
  const inPersonOnly = modalities.length === 1 && modalities[0] === "in_person";
  const selectedCategory = params.categoria && params.categoria !== "todas" ? params.categoria : undefined;
  // "Todos los servicios de Agro": una familia entera, no una sola categoría.
  // Directory on: the groups are those of the group tree (lib/directory/group-tree.ts), e.g. "comer" or "dinero".
  const arbolActivo = sitemapSections().length > 0;
  const selectedGroupId = !selectedCategory && params.grupo
    ? (arbolActivo ? treeGroup(params.grupo)?.id : undefined) ?? (getAllCategoryGroups().find((group) => group.id === params.grupo)?.id)
    : undefined;
  const selectedCantonId = params.canton && params.canton !== "todos" ? params.canton : undefined;
  const selectedProvinceId = params.provincia && params.provincia !== "todas"
    ? params.provincia
    : selectedCantonId
      ? PROVINCES.find((province) => province.cantons.some((canton) => canton.id === selectedCantonId))?.id
      : undefined;
  const parsedNearLat = params.lat ? Number(params.lat) : undefined;
  const parsedNearLng = params.lng ? Number(params.lng) : undefined;
  const nearLat = typeof parsedNearLat === "number" && Number.isFinite(parsedNearLat) ? parsedNearLat : undefined;
  const nearLng = typeof parsedNearLng === "number" && Number.isFinite(parsedNearLng) ? parsedNearLng : undefined;
  const sortBy: string = resolveSearchSort(params);

  // Who is viewing - so we can hide self-service actions on a pro's OWN card.
  // knownPerson never throws on a stale session (would otherwise crash this
  // public page for returning users with an expired token).
  const viewerPromise = createClient().then((supabaseViewer) => knownPerson(supabaseViewer));
  // The blocked-profiles lookup only needs the viewer, so it runs while the search resolves (it used to wait for it).
  const bloqueadosPromise = viewerPromise.then((v) => perfilesBloqueadosPor(v?.id));

  // "Buscar en esta area" filters to the map's visible viewport (ADDS to the active
  // filters; the map sends N/S/E/W when the user searches the moved area).
  const parsedMapBounds = params.n && params.s && params.e && params.w
    ? { north: Number(params.n), south: Number(params.s), east: Number(params.e), west: Number(params.w) }
    : undefined;
  const mapBounds = parsedMapBounds && Object.values(parsedMapBounds).every(Number.isFinite)
    ? parsedMapBounds
    : undefined;

  const canFilterByInsurer = isHealthCategory(params.categoria);
  // Language is a single-choice filter. Older shared URLs may still contain a
  // comma-separated value, so keep the first valid choice for compatibility.
  const languageIds = parseMultiParam(params.idioma);

  // The same resolver the "load more" endpoint uses, so the first screen and
  // every later slice come from one ordered list (kept for a minute).
  const [viewer, resolvedSearch] = await Promise.all([viewerPromise, resolveSearchResults(params).catch((error) => {
    console.error("[buscar] the search could not be loaded", error);
    return null;
  })]);
  // A failed search is not «0 results».
  if (!resolvedSearch) { void bloqueadosPromise.catch(() => undefined); return <LoadFailedScreen />; }
  const allResults = resolvedSearch.ordered;
  // Horario de atención (630): the chips exist only when enough of the unfiltered results published hours.
  const workHours = resolvedSearch.workHours;
  const viewerProfileId = viewer?.id;

  const businessSection = resolvedSearch.businessSection;
  // «restaurantes en Heredia», «Delta en Heredia»: the place written in the text is the place of the businesses, unless
  // the search already carries one (province, canton, coordinates or the map's area).
  const written = placeInText(params.q);
  const businessText = written?.text ?? params.q;
  const writtenPlace = written && !selectedProvinceId && nearLat == null && !mapBounds && !params.ubicacion ? written : null;
  const businessLocation = { provinceId: selectedProvinceId ?? writtenPlace?.provinceId, cantonId: selectedCantonId ?? writtenPlace?.cantonId, lat: nearLat, lng: nearLng };
  // App results on phones: a search that names a place section ("restaurantes", "farmacias en Heredia") shows the places
  // as the Yelp list (rows, place chips). Desktop keeps the mixed list below; services keep the professional cards.
  const appEnglish = locale === "en";
  const directorySectionIds = sitemapSections().map((s) => s.section as string);
  const directoryOn = directorySectionIds.length > 0;
  // «sushi», «zapatos» in a ?q= link: the category of those businesses, not the word inside their names (2026-12-23).
  const named = businessSection && !selectedCategory ? namedPlace(businessText ?? "", directorySectionIds) : null;
  const namedFilter = named ? namedPlaceFilter(named) : {};
  const placeText = Object.keys(namedFilter).length ? "" : businessText;
  // «panadería artesanal»: only bakeries, and the rest of the text is looked for among them (owner 2026-12-26).
  const inside = businessSection && !selectedCategory && !named && businessText ? namedPlaceInside(businessText, businessSection, directorySectionIds) : null;
  const placeFilters: PlaceFilters = {
    abierto: params.abierto === "1" || params.mod === "open",
    nivel: (params.nivel ?? "").split(",").map(Number).filter((n) => n >= 1 && n <= 4),
    // «Para llevar» only exists for food and drink sections (owner 2026-12-09); elsewhere an old URL value is ignored.
    llevar: (params.llevar === "1" || params.mod === "takeout") && TAKEOUT_SECTIONS.has(businessSection ?? ""),
    orden: params.orden === "rating" || params.orden === "distance" || params.orden === "reviews" ? params.orden : "relevance",
    // Taxonomy 2026-12-09: «Hotel», «Pizzería»… list only their subcategory of the section.
    ...(sectionFilterForCategory(params.categoria) ?? {}),
    ...namedFilter,
    ...(inside ? namedPlaceFilter(inside) : {}),
  };
  const placeView = { kind: placeFilters.kind, cuisine: placeFilters.cuisine, soda: placeFilters.soda, q: placeFilters.q };
  const placeViewName = businessSection ? placeViewLabel(businessSection, placeView)?.[appEnglish ? "en" : "es"] ?? null : null;
  const cargarMezcla = (pagina1: boolean) => {
    // Owner 2026-12-26: ONE list, whether the result is a professional or a business (derive below: reviewed, then with an
    // account, then the rest). Which businesses join it: a service category's related ones (2026-12-03), or, for free text
    // that names no service and no section («Delta»), the ones with that name, or, for a zone without a service or text, a
    // few of its businesses; a business section is one list of places.
    const mixLocation = businessLocation;
    const mixSections = sitemapSections().map((s) => s.section as string);
    const serviceCategory = selectedCategory ? getAllCategories().find((c) => c.id === selectedCategory) : undefined;
    const freeText = (businessText ?? "").trim();
    const businessMixPromise: Promise<BusinessMix | null> = !pagina1 || businessSection || !mixSections.length ? Promise.resolve(null)
      : serviceCategory ? loadCategoryBusinessMix(serviceCategory.id, serviceCategory.groupId, getCategoryLabel(serviceCategory.id, locale), mixSections, locale, mixLocation)
        : !selectedGroupId && freeText.length >= 2 ? loadNameBusinessMix(freeText, mixSections, locale, mixLocation)
          : !selectedCategory && !selectedGroupId && !freeText && mixLocation.provinceId && mixLocation.lat == null ? loadZoneBusinessMix(mixSections, locale, mixLocation)
          : Promise.resolve(null);
    // Same race (DIRECTORY_READ_DEADLINE_MS) as the business mix: the list never waits for them (desktop ignores this block).
    const placeResultsPromise = directoryOn && businessSection && pagina1
      ? orLate(loadPlaceResults(placeText, businessSection, locale, businessLocation, placeFilters).catch(() => null),
          () => null, DIRECTORY_READ_DEADLINE_MS, (work) => despuesDeResponder(work, "section places"))
      : Promise.resolve(null);
    return { businessMixPromise, placeResultsPromise };
  };
  // Page 1 is what the mix needs; asking for it early is only a head start (the final check below uses currentPage).
  const requestedPage = Number.parseInt(params.page ?? "1", 10);
  const empezoEnPagina1 = !(requestedPage > 1);
  const mezcla0 = cargarMezcla(empezoEnPagina1);
  // Lo de un usuario bloqueado no se muestra (6-oct-2026, regla 1.2 de Apple).
  const bloqueadosPorMi = await bloqueadosPromise;
  const orderedResults = bloqueadosPorMi.size ? allResults.filter((pro) => !bloqueadosPorMi.has(String(pro.profileId ?? ""))) : allResults;
  // One list per business section (owner 2026-12-07): the section the search is about and its providers of the old model
  // (already out of the professionals' list, query-core.ts). They are listed with the section's places, page 1 only.
  const businessPros = bloqueadosPorMi.size ? resolvedSearch.businessPros.filter((pro) => !bloqueadosPorMi.has(String(pro.profileId ?? ""))) : resolvedSearch.businessPros;

  const videoMode = videoOnly;

  const experienceMonths = (professional: (typeof allResults)[number]) => {
    const services = professional.services as ProService[] | undefined;
    const service = services?.find((item) => {
      if (typeof item.startedAt === "string" && item.startedAt.trim()) return true;
      const years = typeof item.years === "number" ? item.years : 0;
      const months = typeof item.months === "number" ? item.months : 0;
      return years > 0 || months > 0;
    });
    if (service?.startedAt && /^\d{4}-\d{2}$/.test(service.startedAt)) {
      const [yearRaw, monthRaw] = service.startedAt.split("-");
      const year = Number(yearRaw);
      const month = Number(monthRaw);
      if (Number.isFinite(year) && Number.isFinite(month) && month >= 1 && month <= 12) {
        const now = new Date();
        return Math.max(0, (now.getFullYear() * 12 + now.getMonth()) - (year * 12 + (month - 1)));
      }
    }
    const years = typeof service?.years === "number" ? service.years : professional.yearsExperience ?? 0;
    const months = typeof service?.months === "number" ? service.months : professional.monthsExperience ?? 0;
    return Math.max(0, years) * 12 + Math.max(0, Math.min(11, months));
  };
  // Map pins only represent exact workplace pins marked on the map. Broad
  // province/canton coverage and legacy professional coordinates stay card-only.
  const totalPages = Math.max(1, Math.ceil(orderedResults.length / RESULTS_PER_PAGE));
  const currentPage = Number.isFinite(requestedPage)
    ? Math.min(Math.max(requestedPage, 1), totalPages)
    : 1;
  // Only when the requested page was clamped back to page 1 (a page past the end) was the mix not started yet.
  const mezcla1 = currentPage === 1 && !empezoEnPagina1 ? cargarMezcla(true) : null;
  const mezcla = mezcla1 ?? mezcla0;
  const resultOffset = (currentPage - 1) * RESULTS_PER_PAGE;
  const results = orderedResults.slice(resultOffset, resultOffset + RESULTS_PER_PAGE);
  // Resolve the first batch once, before hydration, instead of a separate browser round trip.
  // On timeout keep the existing client retry; never guess the channel.
  const shownBusinessPros = currentPage === 1 ? businessPros : [];
  // Owner 2026-12-21: the professionals paint at once. The directory's businesses (started above, in parallel with the
  // search) get PAINT_BUDGET_MS more and the contact lookups CONTACTS_BUDGET_MS; what is back by then is painted with the list, as before.
  // What is not does not hold the page: the businesses stream in below with their skeleton (still within the 6 s
  // DIRECTORY_READ_DEADLINE_MS of each read), and the contact buttons are completed by the browser (skeleton pills).
  // A filter or another order on the results already on screen: those cards stay meanwhile, so the businesses get longer
  // before the column falls back to grey rows.
  const pedido = await comoSePidio();
  const enElSitio = !pedido.documento && esRutaDeBusqueda(pedido.desde, esServicioDelCatalogo);
  const presupuesto = new Promise<void>((resolve) => setTimeout(resolve, enElSitio && (businessSection || results.length === 0) ? SAME_SCREEN_BUDGET_MS : PAINT_BUDGET_MS));
  const presupuestoContactos = new Promise<void>((resolve) => setTimeout(resolve, CONTACTS_BUDGET_MS));
  const [contactsS, contactosS, mixS, placesS] = await Promise.all([
    withinBudget(initialContactAvailability(viewerProfileId, [...shownBusinessPros, ...results]), presupuestoContactos),
    withinBudget(contactosDelMes([...shownBusinessPros, ...results].map((pro) => pro.id)), presupuestoContactos),
    withinBudget(mezcla.businessMixPromise, presupuesto),
    withinBudget(mezcla.placeResultsPromise, presupuesto),
  ]);
  const initialContacts = contactsS.done ? contactsS.value : { viewerId: viewerProfileId ?? "", values: {}, resolvedAt: 0 };
  const contactos = contactosS.done ? contactosS.value : {};
  const popupMetricLabelFor = (pro: (typeof allResults)[number]): string | null => {
    if (sortBy === "experience") {
      const years = Math.floor(experienceMonths(pro) / 12);
      if (years <= 0) return null;
      return locale === "en"
        ? `${years} ${years === 1 ? "year of experience" : "years of experience"}`
        : `${years} ${years === 1 ? "año experiencia" : "años experiencia"}`;
    }
    if (sortBy === "successCases") {
      const count = pro.portfolioCount ?? 0;
      if (count <= 0) return null;
      return locale === "en"
        ? `${count} ${count === 1 ? "success story" : "success stories"}`
        : `${count} ${count === 1 ? "caso de éxito" : "casos de éxito"}`;
    }
    if (sortBy === "followers") {
      const count = pro.followerCount ?? 0;
      if (count <= 0) return null;
      return locale === "en"
        ? `${count} ${count === 1 ? "follower" : "followers"}`
        : `${count} ${count === 1 ? "seguidor" : "seguidores"}`;
    }
    if ((pro.reviewCount ?? 0) <= 0) return null;
    return locale === "en"
      ? `★ ${pro.ratingAvg.toFixed(1)} (${pro.reviewCount} ${pro.reviewCount === 1 ? "review" : "reviews"})`
      : `★ ${pro.ratingAvg.toFixed(1)} (${pro.reviewCount} ${pro.reviewCount === 1 ? "reseña" : "reseñas"})`;
  };
  // Every professional with a pin marked on the map shows there, not just the
  // ones already rendered as cards: the map is the overview of the whole search.
  const mapDataPros: MapProfessional[] = [...shownBusinessPros, ...orderedResults].flatMap((pro) => {
    const base = {
      id: pro.id,
      proId: pro.id,
      slug: pro.slug,
      fullName: pro.fullName,
      businessName: pro.businessName,
      publicBusinessNameOnly: pro.publicBusinessNameOnly,
      avatarUrl: pro.avatarUrl ?? null,
      ratingAvg: pro.ratingAvg,
      reviewCount: pro.reviewCount,
      categoryLabel: catLabel(pro.categoryId),
      // Profession labels + verified flag power the pin popup mini-card.
      professions: ((pro.professions && pro.professions.length > 0) ? pro.professions : (pro.categoryId ? [pro.categoryId] : []))
        .map((id) => catLabel(id)),
      verified: pro.verificationStatus === "verified",
      hourlyRate: pro.hourlyRate ?? null,
      priceLabel: primaryPricingLabel(pro.pricing, pro.hourlyRate, locale),
      popupMetricLabel: popupMetricLabelFor(pro),
      provinceName: pro.provinceName,
      // Phone pin card (owner 2026-12-09): the WhatsApp FLAG only (never the number), a real photo, the zone.
      hasWhatsapp: !!pro.hasWhatsapp || (pro.whatsapp ?? "").replace(/\D/g, "").length > 0,
      canCall: pro.hasCallPhone ?? (!!pro.allowPhoneCall && !!(pro.callPhone || pro.whatsapp)),
      ...(pro.contactPaused ? { contactPaused: true } : {}),
      serviceIds: pro.professions ?? [],
      photoUrl: pro.casePhotos?.[0] ?? pro.avatarUrl ?? null,
      zone: [pro.cantonName, pro.provinceName].filter(Boolean).join(", ") || undefined,
      categoryId: pro.categoryId || null,
    };
    const places = ((pro.workplaces ?? []) as SearchWorkplace[]).filter(isExactWorkplacePin);
    if (places.length > 0) {
      return places.map((w, i) => ({ ...base, id: `${pro.id}-${w.id ?? i}`, lat: w.lat as number, lng: w.lng as number }));
    }
    return [];
  });


  // Con ?categoria= viene explícito. Si se buscó escribiendo el servicio, se
  // resuelve desde el texto para que la tarjeta destaque ese y no la lista
  // completa de servicios del profesional.
  const activeCategoryId = selectedCategory;
  // The icon inside every pin: the business section, else the service's group icon (section-visuals.ts).
  const mapPinIcon = businessSection
    ? { kind: "section" as const, id: businessSection }
    : activeCategoryId
      ? { kind: "category" as const, id: activeCategoryId }
      : selectedGroupId
        ? { kind: "group" as const, id: selectedGroupId }
        : undefined;
  // Yelp model: a request is only offered for jobs done for the client, never for walk-in businesses (restaurants, shops...).
  const sinSolicitudes = !!businessSection || !acceptsRequests(activeCategoryId);
  const activeProvince = selectedProvinceId
    ? PROVINCES.find((p) => p.id === selectedProvinceId)
    : undefined;
  const activeCanton = activeProvince && params.canton && params.canton !== "todos"
    ? activeProvince.cantons.find((c) => c.id === params.canton)
    : undefined;
  const videoCompatibleSearch = !!activeCategoryId && supportsVideoConsultCategory(activeCategoryId);
  const selectedProvinceName = activeProvince?.name ?? "";
  const selectedCantonName = activeCanton?.name ?? "";
  const nearReference=typeof nearLat==="number"&&typeof nearLng==="number"&&!activeProvince?nearbyContext(nearLat,nearLng):null;
  // Lo buscado, para que la tarjeta rotule la cobertura amplia con ese lugar.
  const searchedPlace = activeProvince
    ? { provinceId: activeProvince.id, provinceName: activeProvince.name, cantonId: activeCanton?.id, cantonName: activeCanton?.name }
    : nearReference?{provinceId:nearReference.province.id,provinceName:nearReference.province.name,cantonId:nearReference.canton.id,cantonName:nearReference.canton.name}:undefined;
  const exactLocationActive = typeof nearLat === "number" && typeof nearLng === "number";

  function matchesSelectedPhysicalLocation(pro: (typeof results)[number]) {
    if(nearReference)return Number.isFinite(nearbyRank(pro,nearReference)[0]);
    if (exactLocationActive) {
      const distances: number[] = [];
      for (const wp of (pro.workplaces ?? []) as SearchWorkplace[]) {
        if (isExactWorkplacePin(wp)) {
          distances.push(haversineKm(nearLat, nearLng, wp.lat as number, wp.lng as number));
        }
      }
      return distances.some((distance) => distance <= 25);
    }
    if (!activeProvince && !activeCanton) return true;
    const workplaces = (pro.workplaces ?? []) as SearchWorkplace[];
    if (activeCanton) {
      // Misma regla que query-core (la API de «cargar más» la usa): cubrir la
      // provincia entera, o el país con un lugar de trabajo real, ES atender
      // en ese cantón. Esta copia y la de query-core tienen que ir a la par.
      const cubreProvinciaEntera = !!selectedProvinceName && !!pro.coverage?.provincias?.includes(selectedProvinceName);
      const cubreElPaisConSede = workplaces.some((w) => (w as { level?: string }).level === "country" || w.id === "wp_todo_costa_rica" || /^Todo Costa Rica$/i.test(w.name ?? ""));
      return pro.cantonName === selectedCantonName ||
        pro.coverage?.cantones?.includes(selectedCantonName) ||
        workplaces.some((w) => w.cantonId === activeCanton.id || w.name?.includes(selectedCantonName) || w.address?.includes(selectedCantonName)) ||
        cubreProvinciaEntera || cubreElPaisConSede;
    }
    return pro.provinceName === selectedProvinceName ||
      pro.coverage?.provincias?.includes(selectedProvinceName) ||
      workplaces.some((w) => w.provinciaId === activeProvince?.id || w.provinceId === activeProvince?.id || w.name?.includes(selectedProvinceName) || w.address?.includes(selectedProvinceName));
  }

  function shouldPreferVideoLocation(pro: (typeof results)[number]) {
    if (inPersonOnly) return false;
    if (!videoCompatibleSearch || (!pro.videoconsulta && !pro.coverage?.country)) return false;
    if (videoMode) return true;
    if (!activeProvince && !activeCanton && !exactLocationActive) return false;
    return !matchesSelectedPhysicalLocation(pro);
  }

  function shouldShowContactOnly(pro: (typeof results)[number]) {
    const preferVideo = shouldPreferVideoLocation(pro);
    if (preferVideo) return false;
    if (inPersonOnly) return false;
    if (!videoCompatibleSearch || (!pro.videoconsulta && !pro.coverage?.country)) return false;
    if (!activeProvince && !activeCanton && !exactLocationActive) return false;
    return !matchesSelectedPhysicalLocation(pro);
  }

  // Con una búsqueda escrita que no cayó en una categoría, el título repite lo
  // que la persona escribió; "Todos los servicios" la desorientaba.
  const queryText = typeof params.q === "string" ? params.q.trim() : "";
  const pageTitle = activeCategoryId
    ? catLabel(activeCategoryId)
    : selectedGroupId
      ? (arbolActivo && treeGroupLabel(selectedGroupId, locale)) || getCategoryGroupLabel(selectedGroupId, locale)
      : queryText
        ? t("title.withQuery", { q: queryText })
        : t("title.default");

  // Area-aware count label: exact map bounds -> "esta area"; otherwise canton
  // (most specific) -> province -> generic "en Costa Rica".
  const areaName = mapBounds ? t("thisArea") : nearReference?.canton.name ?? params.ubicacion ?? activeCanton?.name ?? activeProvince?.name
    ?? (businessSection ? writtenPlace?.cantonName ?? writtenPlace?.provinceName : undefined);
  // What was typed, without the place the heading already says.
  const sectionText = businessSection && written ? written.text : queryText;
  // Everything that depends on the directory's businesses (the section's places, or the businesses mixed into a service):
  // computed once with what is back, and again by the streamed block when they arrive late.
  const derive = (mixRead: BusinessMix | null, placeResults: PlaceResults | null, late: boolean) => {
    // ONE list (owner 2026-12-26): reviewed first, then the ones with an account, then the rest, whether the result is a
    // professional or a business. A business that arrives after the paint never pushes the cards on screen: it goes last.
    const merged = mergeServiceBusinesses(results, orderedResults, mixRead?.items ?? [], !late && sortBy === "rating" && currentPage === 1);
    const businessMix: BusinessMix | null = !mixRead ? null : mixRead.failed ? mixRead
      : merged.places.length ? { ...mixRead, items: merged.places, total: mixRead.total - (mixRead.items.length - merged.places.length) } : null;
    // A pin carries the number its card has in the list; if one professional has
    // several pins, every pin repeats that same number.
    const numbering: Record<string, number> = {};

    // ONE list for the section: its places and its providers of the old model (minus the ones that are already one of these
    // places), ranked together by ranking.ts. No side note and no second list (owner 2026-12-07).
    const sectionPros = businessSection && currentPage === 1 ? withoutDuplicatePros(businessPros, placeResults?.items ?? []) : [];
    const sectionPlaceFilter = (() => {
      const province = businessLocation.provinceId ? PROVINCES.find((p) => p.id === businessLocation.provinceId) : undefined;
      return { adminArea1: province?.name, adminArea2: businessLocation.cantonId ? province?.cantons.find((c) => c.id === businessLocation.cantonId)?.name : undefined };
    })();
    const sectionEntriesRanked = businessSection && currentPage === 1
      ? mergeSectionEntries(placeResults?.items ?? [], sectionPros, {
          text: selectedCategory ? "" : directorySectionQuery(businessSection, placeText ?? ""),
          ...sectionPlaceFilter,
          sort: placeFilters.orden === "rating" ? "rating" : placeFilters.orden === "distance" && nearLat != null ? "distance" : "relevance",
        }, nearLat != null && nearLng != null ? { lat: nearLat, lng: nearLng } : null)
      : [];
    const entryReviews = (e: (typeof sectionEntriesRanked)[number]) => e.kind === "place" ? e.item.rating.count : e.pro.reviewCount ?? 0;
    const sectionEntries = placeFilters.orden === "reviews" ? [...sectionEntriesRanked].sort((a, b) => entryReviews(b) - entryReviews(a)) : sectionEntriesRanked;
    const hasSectionList = sectionEntries.length > 0;
    // One card per chain (chains.ts), in both lists: its other branches open under it. The counts below are of businesses.
    const chainSearch = { q: params.q };
    const chainOn = (f: Folded<unknown, PlaceSearchItem>, extras: Record<string, CardExtra>, href: string, counts: ChainCounts, complete: boolean) => ({
      chain: chainNode(f, { counts, complete, href: rutaConIdioma(locale, href), list: null, locale, extras }), branch: f.asked || f.branches.length > 0,
    });
    const sectionCards = foldChains(sectionEntries, (e) => (e.kind === "place" ? e.item : null), chainSearch).rows.map((f) => ({
      entry: f.row, branches: f.branches, ...chainOn(f, placeResults?.extras ?? {}, placeResults?.sectionHref ?? "", placeResults?.chains, placeResults?.complete ?? true),
    }));
    // The section's places could not be read (error, or not within DIRECTORY_READ_DEADLINE_MS): with nothing else to list, say that.
    const placesFailed = directoryOn && !!businessSection && currentPage === 1 && (!placeResults || placeResults.failed);
    const nothingLoaded = placesFailed && allResults.length === 0 && !businessMix && !hasSectionList;
    // Sin resultados ni empresas cargadas (falló o tardó la consulta) pero la búsqueda nombra una sección: el camino sigue abierto.
    const fallbackMatch = !businessMix && !hasSectionList ? matchedBusinessSections(params.q, sitemapSections().map((s) => s.section), locale)[0] : undefined;
    const sectionFallback = fallbackMatch
      ? { section: fallbackMatch.section, label: placeViewName ?? fallbackMatch.label, href: named ? withDirectoryLocation(named.href, businessLocation) : directorySectionHref(fallbackMatch.section, (businessText ?? "").trim(), businessLocation) }
      : null;
    const mapData: MapProfessional[] = [...mapDataPros];
    const mappedPlaces = [...(businessMix?.items ?? []), ...sectionEntries.flatMap((e) => (e.kind === "place" ? [e.item] : []))];
    if (mappedPlaces.length) {
      for (const item of mappedPlaces) {
        if (!item.location) continue;
        const withReviews = reviewsOn(item.vertical.id, item.attributes?.kind);
        const km = item.distanceKm == null ? null : Number(item.distanceKm);
        const zone = [item.address?.adminArea3, item.address?.adminArea2].filter(Boolean).join(", ");
        mapData.push({
          id: `biz-${item.slug}`, proId: `biz-${item.slug}`, slug: item.slug, fullName: item.name,
          ratingAvg: withReviews && item.rating.average != null ? Number(item.rating.average) : 0,
          reviewCount: withReviews ? item.rating.count : 0,
          lat: item.location.lat, lng: item.location.lng,
          kind: "business", href: rutaConIdioma(locale, `/negocios/${item.slug}`),
          // Pin label + phone pin card: category, «distance • zone», open now; claimed/verified → the navy star pin.
          categoryLabel: placeTypeName(item.vertical.id, item.attributes?.kind, appEnglish, item.vertical.nameEs, item.name),
          zone: [km != null && Number.isFinite(km) ? `${km < 1 ? Math.round(km * 1000) + " m" : km.toLocaleString(appEnglish ? "en-US" : "es-CR", { maximumFractionDigits: 1 }) + " km"}` : "", zone].filter(Boolean).join(" • ") || undefined,
          featured: ["claimed", "verified", "license_verified"].includes(item.verificationLevel),
          openLabel: item.openNow === true ? (appEnglish ? "Open now" : "Abierto ahora") : item.openNow === false ? (appEnglish ? "Closed now" : "Cerrado ahora") : undefined,
          openNow: item.openNow,
          // Phone pin card: the place's own photo and its most useful direct action (WhatsApp, else Llamar, else Cómo llegar).
          photoUrl: placeCardPhoto(placeResults?.extras[item.slug] ?? businessMix?.extras[item.slug]),
          businessAvatar: { verticalId: item.vertical.id, logo: (placeResults?.extras[item.slug] ?? businessMix?.extras[item.slug])?.logo },
          primaryAction: placePrimaryAction(item, locale, placeResults?.extras[item.slug] ?? businessMix?.extras[item.slug]),
        });
      }
    }
    // One numbering for the whole list (owner 2026-12-09): every card is 1..N in display order, with no gaps, and its pin
    // carries the same number. First the section list (places and its providers), then this page's professionals with the
    // service's businesses interleaved (one business before every two professionals, the rest after them), then the
    // professionals the infinite list adds.
    const sectionOffset = sectionCards.length;
    const mixItems = businessMix?.items ?? [];
    type MixRow = (typeof merged.entries)[number] & { tail?: boolean };
    const mixRows: MixRow[] = [...merged.entries, ...merged.tail.map((item) => ({ kind: "biz" as const, item, tail: true }))];
    // A zone shows a few of its businesses: nobody counted the rest.
    const mixCards = foldChains(mixRows, (e) => (e.kind === "biz" ? e.item : null), chainSearch).rows.map((f) => ({
      entry: f.row, branches: f.branches,
      ...chainOn(f, businessMix?.extras ?? {}, f.row.kind === "biz" ? directorySectionHref(placeSectionById(f.row.item.vertical.id)?.section ?? "", "", businessLocation) : "", null, !!businessMix && businessMix.section !== "zona" && businessMix.total <= mixItems.length),
    }));
    const pageEntries = mixCards.filter((c) => !c.entry.tail);
    const shownMix = pageEntries.filter((c) => c.entry.kind === "biz").length;
    // The businesses nobody manages yet: after every professional, numbered after them.
    const tailItems = mixCards.flatMap((c) => (c.entry.tail && c.entry.kind === "biz" ? [{ ...c, item: c.entry.item }] : []));
    const tailOffset = sectionOffset + shownMix + orderedResults.length;
    // The pin of a branch carries the number of its chain's card.
    const numberPlaces = (places: readonly PlaceSearchItem[], n: number) => { for (const p of places) numbering[`biz-${p.slug}`] = n; };
    tailItems.forEach(({ item, branches }, i) => numberPlaces([item, ...branches], tailOffset + i + 1));
    // Professionals not on this page (the infinite list, other pages): after everything this page shows.
    orderedResults.forEach((pro, index) => { numbering[pro.id] = sectionOffset + shownMix + index + 1; });
    sectionCards.forEach(({ entry: e, branches }, i) => { if (e.kind === "place") numberPlaces([e.item, ...branches], i + 1); else numbering[e.pro.id] = i + 1; });
    pageEntries.forEach(({ entry: e, branches }, i) => { const n = sectionOffset + resultOffset + i + 1; if (e.kind === "biz") numberPlaces([e.item, ...branches], n); else numbering[e.pro.id] = n; });
    // The header count is the TOTAL of cards this list shows (owner 2026-12-09), computed here on the server so the first
    // paint already carries it: the section list + the professionals of every page/infinite load (blocked ones excluded,
    // the same total the pagination uses) + the businesses mixed into page 1. Phones with the place list
    // (PlaceResultsMobile) show only the section list, so their count is that section's total.
    // The section list shows its first places and links to the rest ("Ver los N resultados"): it counts the section's total,
    // except with the price/takeout filters, which are applied after loading (the facet total would overcount).
    const sectionTotal = sectionEntries.length + (placeResults && !placeFilters.nivel?.length && !placeFilters.llevar ? Math.max(0, placeResults.total - placeResults.items.length) : 0);
    const listTotal = sectionTotal + orderedResults.length + mixItems.length;
    // For the admin panel's «nobody offers this»: a service's related businesses do not count as someone who offers it.
    const offerTotal = sectionTotal + orderedResults.length + (businessMix?.section === "nombre" ? mixItems.length : 0);
    // «¿Ofrece este servicio?» card (owner 2026-12-09): pure professional lists, page 1 only; also on computers since the
    // parity audit of 2026-12-11 (place lists already showed it there).
    const showProAddCard = currentPage === 1 && !placeResults && !hasSectionList;
    // One-line heading (owner 2026-12-11): count + what + where, «287 profesionales en Costa Rica», «12 electricistas en
    // Alajuela», «35 resultados para "pizza" en Heredia». Pros only → «profesionales»/the trade; mixed lists → «resultados».
    const enHeadline = locale === "en";
    const baseWhat: HeadlineWhat = activeCategoryId ? categoryWhat(activeCategoryId, catLabel(activeCategoryId))
      : selectedGroupId ? { kind: "label", label: pageTitle }
        : queryText ? { kind: "query", q: queryText } : { kind: "pros" };
    const mixedWhat: HeadlineWhat = sectionTotal === 0 && mixItems.length === 0 ? baseWhat
      : baseWhat.kind === "pros" ? { kind: "results" }
        : baseWhat.kind === "noun" ? { kind: "label", label: pageTitle } : baseWhat;
    const placeWhat: HeadlineWhat | null = placeResults
      ? (activeCategoryId && baseWhat.kind === "noun" ? baseWhat
        // Free text that is not just the section's own name («pizza») keeps the person's words.
        : queryText && !named && !activeCategoryId && normalizeText(sectionText) !== normalizeText(placeResults.label ?? "") ? { kind: "query", q: sectionText }
          : sectionWhat(placeResults.section, placeResults.label ?? pageTitle, placeView, locale === "en"))
      : null;
    // «Cerca de mí»: the places come from the whole country, nearest first, so their number is not the one of that canton («3.439
    // cafés y bares en Atenas», owner 2026-12-26). The heading then says what is near, without a number.
    const nearbyPlaces = !!placeResults && !!nearReference && !mapBounds && !businessLocation.provinceId;
    const headlineFor = (count: number, what: HeadlineWhat) => nearbyPlaces ? nearHeadline(what, areaName ?? null, enHeadline)
      : resultsHeadline({ count, what, en: enHeadline, area: !!mapBounds, where: mapBounds ? null : areaName });
    const desktopWhat: HeadlineWhat = placeWhat
      ? (orderedResults.length === 0 && mixItems.length === 0 ? placeWhat : queryText ? { kind: "query", q: queryText } : { kind: "label", label: placeResults?.label ?? pageTitle })
      : mixedWhat;
    const subtitle = headlineFor(listTotal, desktopWhat);
    // Phones and computers say the same sentence (owner 2026-12-24): the bare number looked empty.
    const phoneCountLabel = placeWhat ? headlineFor(sectionTotal, placeWhat) : subtitle;
    return { businessMix, placeResults, sectionEntries, sectionCards, hasSectionList, nothingLoaded, placesFailed, sectionFallback, mapData, numbering, sectionOffset, pageEntries, shownMix, tailItems, tailOffset, sectionTotal, listTotal, offerTotal, showProAddCard, subtitle, phoneCountLabel };
  };
  type Derived = ReturnType<typeof derive>;
  const filterInitialValues = {
    q: params.q,
    categoria: params.categoria,
    grupo: selectedGroupId,
    provincia: selectedProvinceId,
    canton: selectedCantonId,
    sortBy,
    modalidad: params.modalidad,
    aseguradora: params.aseguradora,
    idioma: languageIds.join(","),
    ubicacion: nearReference ? `${nearReference.canton.name}, ${nearReference.province.name}` : params.ubicacion ?? (activeCanton && activeProvince ? `${activeCanton.name}, ${activeProvince.name}` : activeProvince?.name),
    lat: params.lat,
    lng: params.lng,
  };
  const mapFocusTarget = mapBounds
    ? null
    : nearLat != null && nearLng != null
    ? {
        key: `coords:${nearLat.toFixed(5)},${nearLng.toFixed(5)}:${params.ubicacion ?? ""}`,
        lat: nearLat,
        lng: nearLng,
        zoom: 13,
      }
    : activeCanton && activeProvince
    ? {
        key: `canton:${activeCanton.id}`,
        label: `${activeCanton.name}, ${activeProvince.name}, Costa Rica`,
        zoom: 12,
      }
    : activeProvince
    ? {
        key: `province:${activeProvince.id}`,
        label: `${activeProvince.name}, Costa Rica`,
        zoom: 9,
      }
    : null;
  const hasActiveFilters =
    !!selectedCategory ||
    !!selectedGroupId ||
    !!activeProvince ||
    !!activeCanton ||
    !!mapBounds ||
    languageIds.length > 0 ||
    !!nearLat ||
    (!!params.aseguradora && canFilterByInsurer) ||
    (!!params.sortBy && params.sortBy !== "rating" && params.sortBy !== "cercania") ||
    (!!params.modalidad && params.modalidad !== "any");
  // Solo lo que se puso DESDE LAS PASTILLAS: el servicio y la ubicación son lo
  // que la persona vino a buscar, no un filtro que se le quita.
  const hayFiltrosDePastilla =
    !!workHours.active ||
    languageIds.length > 0 ||
    (!!params.aseguradora && canFilterByInsurer) ||
    (!!params.sortBy && params.sortBy !== "rating" && params.sortBy !== "cercania") ||
    (!!params.modalidad && params.modalidad !== "any");
  // What can leave the list empty: the same filters without the order, plus the map area, which that way out also drops.
  const filtrosQueRecortan =
    !!workHours.active ||
    languageIds.length > 0 ||
    !!mapBounds ||
    (!!params.aseguradora && canFilterByInsurer) ||
    (!!params.modalidad && params.modalidad !== "any");
  // La salida del vacío: se queda lo que la persona BUSCÓ —el texto, la
  // categoría y la ubicación— y se sueltan los filtros que recortaron la lista.
  // Borrarlo todo la devolvía al catálogo entero, que no es lo que pidió.
  const sinFiltrosHref = (() => {
    const quedan = new URLSearchParams();
    for (const clave of ["q", "categoria", "ubicacion", "provincia", "canton", "lat", "lng"] as const) {
      const valor = params[clave];
      if (typeof valor === "string" && valor) quedan.set(clave, valor);
    }
    return rutaDeBusqueda(quedan);
  })();
  const searchReturnParams = new URLSearchParams();
  for (const [key, value] of Object.entries(params)) {
    if (value) searchReturnParams.set(key, value);
  }
  const searchReturnHref = rutaDeBusqueda(searchReturnParams);
  // What the growing list sends to the endpoint: the same filters, never a page.
  const infiniteQuery = (() => {
    const search = new URLSearchParams();
    for (const [key, value] of Object.entries(params)) {
      if (key === "page" || !value) continue;
      search.set(key, String(value));
    }
    return search.toString();
  })();

  const paginationParams = new URLSearchParams(searchReturnParams);
  paginationParams.delete("page");
  const pageHref = (page: number) => {
    const next = new URLSearchParams(paginationParams);
    if (page > 1) next.set("page", String(page));
    return rutaDeBusqueda(next);
  };
  // A sliding window of pages, like Yelp: as you advance, one page drops off the
  // start and one appears at the end, so the strip never jumps or shows gaps.
  const PAGE_WINDOW = 9;
  const paginationPages: number[] = (() => {
    if (totalPages <= PAGE_WINDOW) return Array.from({ length: totalPages }, (_, index) => index + 1);
    const half = Math.floor(PAGE_WINDOW / 2);
    const start = Math.min(Math.max(1, currentPage - half), totalPages - PAGE_WINDOW + 1);
    return Array.from({ length: PAGE_WINDOW }, (_, index) => start + index);
  })();

  // One professional card (the list, and a provider inside a business section's list). data-pro-id + scroll-mt let the
  // map highlight/scroll to this card on pin hover; the number badge matches the map pin.
  const proCard = (pro: (typeof allResults)[number], rank?: number) => (
    <div key={pro.id} id={`pro-card-${pro.id}`} data-pro-id={pro.id} className="ccr-search-card-slot relative w-full scroll-mt-24 lg:max-w-none lg:rounded-2xl">
      <SearchCardContactBoundary professionalId={pro.id}>
      <SaveableCard pro={pro} isOwn={!!viewerProfileId && viewerProfileId === pro.profileId}>
        <ProfessionalCard
          professional={redactContactEnListado({ ...cardData(pro), contactsThisMonth: contactos[pro.id] })}
          activeCategory={activeCategoryId}
          viewerProfileId={viewerProfileId}
          rank={rank}
          highlightMetric={sortBy === "experience" ? "experience" : "rating"}
          forceContactOnly={shouldShowContactOnly(pro)}
          preferredLocationId={shouldPreferVideoLocation(pro) ? "videoconsulta" : undefined}
          restrictToPreferredLocation={shouldPreferVideoLocation(pro)}
          searchedPlace={searchedPlace}
          searchReturnHref={searchReturnHref}
          workStatus={workHours.statusById[pro.id] ?? null}
        />
      </SaveableCard>
      </SearchCardContactBoundary>
    </div>
  );

  // The results column (phones: the place list or the cards; computers: the cards). Rendered by the page, or by the
  // streamed block below when the businesses of the search arrive late.
  // The end of the list (owner 2026-12-26: one list, no «Negocios» heading): the businesses nobody manages yet, numbered
  // after the professionals, and the way to more of them. A failed or late read says «No pudimos cargar», never «no hay».
  // Siblings of the other cards, not a wrapper: the bands between cards are drawn on the list's own children.
  const listTail = (dc: Derived) => {
    const mix = dc.businessMix;
    // «¿Ofrece este servicio?» goes after the 5th result; with fewer professionals than that, its place is in here.
    const addAfter = dc.showProAddCard && dc.pageEntries.length < 5 ? Math.min(5 - dc.pageEntries.length, dc.tailItems.length) : -1;
    const addCard = <div data-list-tail="" className="ccr-search-card-slot min-w-0"><AddListingCard kind="professional" locale={locale} /></div>;
    return (
      <>
        {addAfter === 0 && addCard}
        {dc.tailItems.map(({ item, chain, branch }, i) => (
          <Fragment key={`biz-${item.slug}`}>
            <BusinessMixCard tail item={item} extra={mix?.extras[item.slug] ?? null} locale={locale} rank={dc.tailOffset + i + 1} chain={chain} branch={branch} />
            {addAfter === i + 1 && addCard}
          </Fragment>
        ))}
        {mix?.failed && <div data-list-tail="" data-businesses-failed><LoadFailed what="businesses" className="justify-start px-4 py-6 lg:px-0" /></div>}
        {mix?.href && !mix.failed && mix.total > mix.items.length && (
          <p data-list-tail="" className="px-4 py-2 lg:px-0">
            <Link href={mix.href} data-businesses-more className="inline-flex min-h-11 items-center gap-1 text-[14px] font-bold text-[#007fae] hover:underline">
              {mix.brand ? t("brandAll", { count: mix.total, brand: mix.brand.name }) : mix.section === "nombre" ? t("businessesAll", { count: mix.total }) : t("sectionAll", { section: mix.label })}<ChevronRight aria-hidden className="h-4 w-4" />
            </Link>
          </p>
        )}
      </>
    );
  };
  const renderColumn = (dc: Derived, mixSlot?: ReactNode) => (
          <>
            {/* The section's places did not load but there is something else to list: say it, never just leave them out. */}
            {dc.placesFailed && !dc.nothingLoaded && <div data-places-failed className={dc.placeResults && !dc.hasSectionList ? "hidden lg:block" : undefined}><LoadFailed what="businesses" className="px-4 py-6 lg:px-0" /></div>}
            {/* Phones, place search: the Yelp-style list of places (the mixed list below stays for lg and up). */}
            {dc.placeResults && (
              <div className="lg:hidden" data-app-place-results>
                <ContactAvailabilityProvider {...initialContacts}>
                  <PlaceResultsMobile results={dc.placeResults} locale={locale} query={sectionText} nearText={typeof areaName === "string" ? areaName : null}
                    entries={dc.sectionCards.map(({ entry: e, chain, branch }, i) => e.kind === "place" ? { key: e.key, place: e.item, chain, branch } : { key: e.key, node: proCard(e.pro, i + 1) })} />
                </ContactAvailabilityProvider>
              </div>
            )}
            {/* Results list */}
            <div className={dc.placeResults ? "hidden min-w-0 lg:block" : "min-w-0"}>
              {allResults.length === 0 && !dc.hasSectionList && (!dc.businessMix || dc.businessMix.failed || (filtrosQueRecortan && dc.businessMix.section !== "nombre")) ? (
                // Tres cosas y en este orden: qué pasó, qué hacer, y la salida,
                // con el MISMO dibujo que el resto del app en su tamaño
                // compacto. Sobre el mapa el alto es caro: con el mosaico de
                // 80px que tenía copiado a mano, «Publicar proyecto»
                // caía bajo el borde de la pantalla.
                <>
                {dc.sectionFallback && (
                  <p data-businesses-fallback={dc.sectionFallback.section} className="px-4 pt-3 text-[13px] text-[#526277] lg:px-0">
                    <Link href={dc.sectionFallback.href} className="inline-flex min-h-8 items-center gap-1 font-bold text-[#007fae] hover:underline">
                      {t("seeBusinesses", { section: dc.sectionFallback.label })} &rarr;
                    </Link>
                  </p>
                )}
                {/* No professionals but there are businesses (QA 2026-12-23): the businesses ARE the results, first and without
                    any «nothing here» above them. The message stays when there is nothing, or when filters emptied the list. */}
                {dc.businessMix && <div className="ccr-search-results-list -mx-4 flex w-[calc(100%+2rem)] min-w-0 flex-col gap-1.5 bg-white lg:mx-0 lg:w-full lg:gap-3 lg:bg-transparent">{listTail({ ...dc, showProAddCard: false })}</div>}
                {dc.nothingLoaded ? <LoadFailed what="businesses" className="justify-start py-8" /> : <>
                {(!dc.businessMix || filtrosQueRecortan) && <SearchEmptyState
                  compact={!!dc.businessMix}
                  title={t("noResults.title")}
                  description={filtrosQueRecortan
                    ? t("noResults.descFiltros")
                    : areaName
                      ? t(sinSolicitudes ? "noResults.descSinSolicitud" : "noResults.desc")
                      : queryText
                        ? t(sinSolicitudes ? "noResults.descTextoSinSolicitud" : "noResults.descTexto", { q: queryText })
                        : t(sinSolicitudes ? "noResults.descPaisSinSolicitud" : "noResults.descPais")}
                  cta={filtrosQueRecortan ? t("filters.clearAll") : sinSolicitudes ? undefined : t("noResults.publishCta")}
                  replace={filtrosQueRecortan}
                  href={filtrosQueRecortan ? sinFiltrosHref : `/publicar-solicitud?${new URLSearchParams(Object.entries({ categoria: selectedCategory, provincia: selectedProvinceId, canton: selectedCantonId }).filter((e): e is [string, string] => !!e[1])).toString()}`}
                />}
                {dc.businessMix && !filtrosQueRecortan && !sinSolicitudes && (
                  <div className="mt-2 lg:mt-4">
                    <TarjetaPublicarProyecto titulo={t("proyectoTarjeta.titulo")} texto={t("proyectoTarjeta.texto")} boton={t("proyectoTarjeta.boton")}
                      categoria={selectedCategory} provincia={selectedProvinceId} canton={selectedCantonId} />
                  </div>
                )}
                {!dc.placeResults && <AddListingCard kind="professional" locale={locale} className="mt-2 border-y border-[#e5e7eb] lg:mx-auto lg:mb-6 lg:max-w-xl" />}
                </>}
                </>
              ) : (
                <>
                  {/* SINGLE vertical column - one card per row. On MOBILE/tablet the card is
                      a single stacked column capped for readability (`max-w-[520px]`); on
                      DESKTOP (lg+) the card goes TWO-column (info | schedule) and fills the
                      wider results column (`lg:max-w-none`), which hugs the card width while
                      the map takes the rest (see search-results-layout). Content-driven
                      height - one card per row, each grows to its content. */}
                  <div className="ccr-search-results-list -mx-4 flex min-h-full w-[calc(100%+2rem)] min-w-0 max-w-none flex-col gap-1.5 overflow-x-clip bg-white lg:mx-0 lg:min-h-0 lg:w-full lg:gap-3 lg:bg-transparent lg:overflow-visible">
                    <ContactAvailabilityProvider {...initialContacts}>
                    {/* The business section first, as ONE list: places and the section's providers ranked together. */}
                    {dc.sectionCards.map(({ entry, chain, branch }, i) => entry.kind === "place"
                      ? <BusinessMixCard key={`biz-${entry.item.slug}`} item={entry.item} extra={dc.placeResults?.extras[entry.item.slug] ?? null} locale={locale} rank={i + 1} chain={chain} branch={branch} />
                      : proCard(entry.pro, i + 1))}
                    {dc.hasSectionList && dc.placeResults && dc.placeResults.total > dc.placeResults.items.length && (
                      <p data-section-more={dc.placeResults.section} className="px-4 py-2 text-center lg:px-0">
                        <Link href={dc.placeResults.sectionHref} className="inline-flex min-h-11 items-center gap-1 text-[14px] font-bold text-[#007fae] hover:underline">
                          {t("moreSectionResults")}<ChevronRight aria-hidden className="h-4 w-4" />
                        </Link>
                      </p>
                    )}
                    {dc.pageEntries.map(({ entry, chain, branch }, i) => (
                      <Fragment key={entry.kind === "biz" ? `biz-${entry.item.slug}` : `pro-${entry.pro.id}`}>
                        {entry.kind === "biz"
                          ? <BusinessMixCard item={entry.item} extra={dc.businessMix?.extras[entry.item.slug] ?? null} locale={locale} rank={dc.sectionOffset + resultOffset + i + 1} chain={chain} branch={branch} />
                          : proCard(entry.pro, dc.sectionOffset + resultOffset + i + 1)}
                        {/* Professional search (owner 2026-12-09): «¿Ofrece este servicio?» after the 5th result of page 1. */}
                        {dc.showProAddCard && i === 4 && (
                          <div className="ccr-search-card-slot min-w-0"><AddListingCard kind="professional" locale={locale} /></div>
                        )}
                      </Fragment>
                    ))}
                    {/* From here the list grows on its own as the person scrolls. */}
                    {/* `key` con la búsqueda: al buscar otra cosa sin recargar (la
                        barra de arriba navega dentro de la app), React reusaba el
                        componente y los profesionales que ya había cargado la
                        búsqueda anterior seguían debajo de los nuevos. En
                        producción, tras bajar por «todos» y buscar «nutrición»,
                        quedaban 302 tarjetas de más bajo las 8 de verdad
                        (8-oct-2026). */}
                    <SearchResultsInfinite
                      key={infiniteQuery}
                      query={infiniteQuery}
                      initialCount={results.length}
                      initialOffset={resultOffset}
                      rankOffset={dc.sectionOffset + dc.shownMix}
                      lateKey={streaming ? lateKey : undefined}
                      total={orderedResults.length}
                      activeCategory={activeCategoryId}
                      viewerProfileId={viewerProfileId}
                      highlightMetric={sortBy === "experience" ? "experience" : "rating"}
                      searchReturnHref={searchReturnHref}
                      searchedPlace={searchedPlace}
                      loadingLabel={t("pagination.loadingMore")}
                      failedLabel={t("pagination.loadMoreFailed")}
                      retryLabel={t("pagination.retry")}
                    />
                    </ContactAvailabilityProvider>
                    {/* The same list goes on (owner 2026-12-26), in time or streamed. */}
                    {mixSlot ?? listTail(dc)}
                    {/* Al final de los resultados: quien no se decidió puede pedir que
                        le escriban (4-oct-2026). Solo en la última página. Va DENTRO
                        de la lista: puesta debajo, subía 332 px en computadora cuando
                        la lista —que nace a pantalla completa— se encogía a sus tarjetas. */}
                    {currentPage === totalPages && !sinSolicitudes && (
                      <div className="mt-2 lg:mt-4">
                        <TarjetaPublicarProyecto
                          titulo={t("proyectoTarjeta.titulo")}
                          texto={t("proyectoTarjeta.texto")}
                          boton={t("proyectoTarjeta.boton")}
                          categoria={selectedCategory}
                          provincia={selectedProvinceId}
                          canton={selectedCantonId}
                        />
                      </div>
                    )}
                  </div>

                  {totalPages > 1 && (
                    <nav data-search-pagination aria-label={t("pagination.label")} className="-mx-4 bg-white px-4 pb-4 lg:mx-0 lg:mt-5 lg:border-t lg:border-[#e5e7eb] lg:bg-transparent lg:px-0 lg:pb-0 lg:pt-4">
                      {/* The very same divider the results count uses above the list. */}
                      <div aria-hidden className="-mx-4 mb-4 h-1 bg-[#f6f8fb] shadow-[inset_0_1px_0_rgba(226,232,240,0.58)] lg:hidden" />
                      <div className="flex items-center justify-between gap-3 sm:hidden">
                        {currentPage > 1 ? (
                          <Link href={pageHref(currentPage - 1)} prefetch aria-label={t("pagination.prev")} className="inline-flex min-h-11 min-w-24 shrink-0 items-center justify-center gap-1.5 rounded-full border border-[#d7e2ea] bg-white px-4 text-sm font-bold text-[#1A2744] transition hover:border-[#009FD9] hover:text-[#009FD9]">
                            <ChevronLeft className="h-4 w-4" />
                            <span>{t("pagination.prev")}</span>
                          </Link>
                        ) : (
                          <span aria-hidden className="inline-flex min-h-11 min-w-24 shrink-0 items-center justify-center gap-1.5 rounded-full border border-[#e5e7eb] bg-white px-4 text-sm font-bold text-[#cbd5e1]">
                            <ChevronLeft className="h-4 w-4" />
                            <span>{t("pagination.prev")}</span>
                          </span>
                        )}
                        <span className="min-w-0 text-center text-xs font-bold uppercase tracking-[0.08em] text-[#64748b]">
                          {currentPage} / {totalPages}
                        </span>
                        {currentPage < totalPages ? (
                          <Link href={pageHref(currentPage + 1)} prefetch aria-label={t("pagination.next")} className="inline-flex min-h-11 min-w-24 shrink-0 items-center justify-center gap-1.5 rounded-full bg-[#009FD9] px-4 text-sm font-bold text-white shadow-sm transition hover:bg-[#0089BB]">
                            <span>{t("pagination.next")}</span>
                            <ChevronRight className="h-4 w-4" />
                          </Link>
                        ) : (
                          <span aria-hidden className="inline-flex min-h-11 min-w-24 shrink-0 items-center justify-center gap-1.5 rounded-full border border-[#e5e7eb] bg-white px-4 text-sm font-bold text-[#cbd5e1]">
                            <span>{t("pagination.next")}</span>
                            <ChevronRight className="h-4 w-4" />
                          </span>
                        )}
                      </div>
                      {/* Desktop, like Yelp: a chevron on each side of the sliding page
                          strip, and the next-page button at the end of the row. */}
                      <div className="hidden items-center justify-between gap-4 sm:flex">
                        <div className="flex min-w-0 items-center gap-1">
                          {currentPage > 1 ? (
                            <Link href={pageHref(currentPage - 1)} prefetch aria-label={t("pagination.prev")} className="grid h-9 w-9 shrink-0 place-items-center rounded-full text-[#334155] transition hover:bg-[#f1f5f9]">
                              <ChevronLeft className="h-5 w-5" />
                            </Link>
                          ) : (
                            <span aria-hidden className="grid h-9 w-9 shrink-0 place-items-center rounded-full text-[#cbd5e1]">
                              <ChevronLeft className="h-5 w-5" />
                            </span>
                          )}
                          <div className="flex min-w-0 items-center gap-0.5 overflow-x-auto [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
                            {paginationPages.map((page) => page === currentPage ? (
                              <span key={page} aria-current="page" className="grid h-9 min-w-9 shrink-0 place-items-center rounded-lg bg-[#009FD9] px-2.5 text-sm font-bold text-white">{page}</span>
                            ) : (
                              <Link key={page} href={pageHref(page)} prefetch aria-label={t("pagination.status", { page, total: totalPages })} className="grid h-9 min-w-9 shrink-0 place-items-center rounded-lg px-2.5 text-sm font-semibold text-[#526277] transition hover:bg-[#f1f5f9] hover:text-[#009FD9]">
                                {page}
                              </Link>
                            ))}
                          </div>
                          {currentPage < totalPages ? (
                            <Link href={pageHref(currentPage + 1)} prefetch aria-label={t("pagination.next")} className="grid h-9 w-9 shrink-0 place-items-center rounded-full text-[#334155] transition hover:bg-[#f1f5f9]">
                              <ChevronRight className="h-5 w-5" />
                            </Link>
                          ) : (
                            <span aria-hidden className="grid h-9 w-9 shrink-0 place-items-center rounded-full text-[#cbd5e1]">
                              <ChevronRight className="h-5 w-5" />
                            </span>
                          )}
                        </div>
                        {currentPage < totalPages && (
                          <Link href={pageHref(currentPage + 1)} prefetch className="inline-flex min-h-10 shrink-0 items-center justify-center gap-1.5 rounded-full bg-[#009FD9] px-5 text-sm font-bold text-white transition hover:bg-[#008dbf]">
                            <span className="leading-none">{t("pagination.next")}</span>
                            <ChevronRight className="h-4 w-4 shrink-0" />
                          </Link>
                        )}
                      </div>
                    </nav>
                  )}

                </>
              )}
            </div>
          </>
  );
  // What arrived within the paint budget is painted now, exactly as before. Otherwise (owner 2026-12-21) the professionals
  // paint at once and the businesses stream in: a place search (restaurantes, farmacias) shows the skeleton rows of its
  // list until its places arrive (or «No pudimos cargar» after a real failure or the 6 s deadline); a service with
  // businesses keeps its professionals on screen and adds the businesses after them. The map pins, the numbers and the
  // counts of what arrives late reach the already-painted frame through LateResultsRegistrar (late-results.tsx).
  const d = derive(mixS.done ? mixS.value : null, placesS.done ? placesS.value : null, false);
  const placesPending = !placesS.done;
  const mixPending = !mixS.done;
  if (currentPage === 1) {
    // What the person was shown: professionals, the section's places and the businesses by name. The admin panel lists the
    // searches with 0 as «nobody offers this», so a total not known yet (late or failed read) is left out, never sent as 0.
    const unknown = placesPending || d.placesFailed || !!d.businessMix?.failed || (mixPending && !selectedCategory);
    void recordServerInteraction({
      type: "search_performed",
      source: "search",
      locale,
      categoryId: params.categoria ?? null,
      metadata: { q: asked.q ?? null, provincia: params.provincia ?? null, canton: params.canton ?? null, sortBy: params.sortBy ?? null, ...(d.offerTotal > 0 || !unknown ? { results: d.offerTotal } : {}) },
    });
  }
  const streamColumn = placesPending || (mixPending && results.length === 0);
  const streamMixBlock = mixPending && !streamColumn;
  const streaming = streamColumn || streamMixBlock;
  const lateKey = `${currentPage}:${paginationParams.toString()}`;
  const expectPlaces = directoryOn && !!businessSection && currentPage === 1;
  // The place-list frame (chips instead of the professionals' filters) is known before the places arrive.
  const placeChrome = !!d.placeResults || (placesPending && expectPlaces);
  const placeSection = d.placeResults?.section ?? (placeChrome ? businessSection ?? undefined : undefined);
  // What is known before the count: «Restaurantes en Heredia», then «128 restaurantes en Heredia». Never a grey line.
  const headlineSinConteo = t("title.inPlace", { what: pageTitle, place: areaName ?? "Costa Rica" });
  const lateCountLabel = (dl: Derived) => dl.nothingLoaded || (dl.placeResults && dl.sectionEntries.length === 0) ? undefined : dl.phoneCountLabel;
  const lateResultsTotal = (dl: Derived) => dl.placeResults || dl.nothingLoaded ? undefined : dl.listTotal;
  const registrar = (dl: Derived) => (
    <LateResultsRegistrar search={lateKey} mapData={dl.mapData} numbering={dl.numbering} countLabel={lateCountLabel(dl)}
      resultsTotal={lateResultsTotal(dl)} headline={dl.nothingLoaded ? pageTitle : dl.subtitle} rankOffset={dl.sectionOffset + dl.shownMix}
      sinResultados={allResults.length === 0 && !dl.businessMix && !dl.hasSectionList} />
  );
  const column = streamColumn ? (
    <Suspense fallback={<ResultsColumnSkeleton />}>
      <Streamed promise={Promise.all([mezcla.businessMixPromise, mezcla.placeResultsPromise])}
        render={([mix, places]) => { const dl = derive(mix, places, false); return <>{renderColumn(dl)}{registrar(dl)}</>; }} />
    </Suspense>
  ) : renderColumn(d, streamMixBlock ? (
    <Suspense fallback={<MixBlockSkeleton />}>
      <Streamed promise={mezcla.businessMixPromise} render={(mix) => {
        const dl = derive(mix, null, true);
        return <>
          {listTail(dl)}
          {registrar(dl)}
        </>;
      }} />
    </Suspense>
  ) : undefined);

  return (
    <div className="ccr-buscar-pagina min-h-screen flex flex-col bg-white">
      {/* Mobile keeps the header to logo + search + menu; filters float over the map. */}
      <LandingNavbar forceCompactSearch mobileSearch />
      {/* En teléfono no hay espaciador: el mapa va debajo de la barra desde el
          servidor. Antes se pintaba de 124px y, al fijar la página a la altura
          de la pantalla tras hidratar, la columna lo aplastaba a 0 y el mapa
          subía 124px de golpe (salto medido de 0,19 en cada apertura). */}
      <div className="ccr-navbar-spacer hidden h-16 lg:block" aria-hidden />
      {/* Phones (owner 2026-11-26): like the map sections — no bar, one floating search card over the map. */}
      <DirectoryQuickNav floating={{ title: d.placeResults?.label ?? (placeSection ? directorySectionLabel(placeSection, locale) : pageTitle), subtitle: areaName ?? "Costa Rica", back: appEnglish ? "Back to home" : "Volver al inicio", listToggle: { list: appEnglish ? "Show list" : "Ver lista", map: appEnglish ? "Show map" : "Ver mapa" } }}/>

      {/* Top bar - title + subtitle. Background MATCHES the page/results area (#f4f7fa)
          and is FLUSH with it: no shadow, divider or raised band, so the title reads as
          part of one continuous page. A brand accent bar sits to the left of the title.
          HIDDEN on mobile (Yelp layout) so the map gets full prominence - the in-sheet
          count carries the result total there. */}
      <div className="hidden lg:block bg-white">
        <div className="mx-auto max-w-[1920px] px-4 pb-2.5 pt-3 sm:px-6 lg:px-8">
          <div className="flex items-center gap-2.5">
            <span className="h-5 w-1.5 shrink-0 rounded-full bg-[#009FD9]" aria-hidden />
            {/* One line (owner 2026-12-11): «287 profesionales en Costa Rica». Long names wrap; nothing is cut. */}
            <div className="flex min-w-0 flex-wrap items-baseline gap-x-3 gap-y-0.5">
              <h1 data-results-headline className="min-w-0 break-words text-lg font-bold leading-tight text-[#162543]">{streaming ? <LateHeadline resultsKey={lateKey} canal="busqueda-titulo" fallback={headlineSinConteo} /> : <TextoCruzado canal="busqueda-titulo" texto={d.nothingLoaded ? pageTitle : d.subtitle} />}</h1>
              {/* The filters sidebar has its own «Limpiar filtros»; a business section's sidebar does not know these filters. */}
              {hayFiltrosDePastilla && placeSection && <EnlaceDeFiltro href={sinFiltrosHref} className="text-[13px] font-semibold leading-tight text-[#007fae] hover:underline">{t("filters.clearAll")}</EnlaceDeFiltro>}
            </div>
            {/* No chips beside the title (owner 2026-12-11): every filter lives in the «Filtros» sidebar on the left. */}
          </div>
        </div>
      </div>


      {/* Main content - 3-column shell (filters / results / map). On mobile the padding is
          zeroed so the Yelp map + bottom sheet go edge-to-edge; desktop keeps its gutters. */}
      <main className="flex-1 bg-white">
        <div className="mx-auto max-w-[1920px] px-0 py-0 lg:px-8 lg:pb-0 lg:pt-0">
          <SearchResultsLayout
            mapData={d.mapData}
            apiKey={MAPS_API_KEY}
            locale={locale}
            numbering={d.numbering}
            countLabel={streaming ? undefined : lateCountLabel(d)} conteoPendiente={streaming}
            lateKey={streaming ? lateKey : undefined}
            limpiar={hayFiltrosDePastilla ? { href: sinFiltrosHref, label: t("filters.clearAll") } : undefined}
            resultsTotal={streaming ? undefined : lateResultsTotal(d)}
            hasActiveFilters={hasActiveFilters}
            mapFocusTarget={mapFocusTarget}
            mapPinIcon={mapPinIcon}
            movimiento="busqueda"
            resetKey={`${currentPage}:${paginationParams.toString()}`}
            sinResultados={!streaming && allResults.length === 0 && !d.businessMix && !d.hasSectionList}
            // No <Suspense> around the filters: with one they left the first paint and the column popped in after the cards.
            filters={<SearchFilters offered={resolvedSearch.options} initialValues={filterInitialValues} />}
            sidebar={placeSection
              ? <ResultChips sidebar offered={d.placeResults?.offered} section={placeSection} total={d.placeResults ? d.sectionTotal : undefined} />
              : <SearchFilters sidebar offered={resolvedSearch.options} initialValues={filterInitialValues} panelExtras={workHours.useful ? <WorkHoursChips panel offered={workHours.offered} /> : undefined} />}
            // Professionals (owner 2026-11-26): exactly production's sheet (its chips, no title row, no assistant card);
            // only the place search keeps the directory chips and title row.
            quickFilters={placeSection
              ? <ResultChips offered={d.placeResults?.offered} section={placeSection} total={d.placeResults ? d.sectionTotal : undefined} />
              : <SearchFilters variant="chips" single offered={resolvedSearch.options} workNow={workHours.useful} initialValues={filterInitialValues} />}
            // No title row on phones (owner 2026-12-11): the count row already says what and where in one line.
            drawerFilters={<SearchFilters closable offered={resolvedSearch.options} initialValues={filterInitialValues} panelExtras={!placeSection && workHours.useful ? <WorkHoursChips panel offered={workHours.offered} /> : undefined} />}
          >

            {column}
            <PriceGuideLink service={selectedCategory} locale={locale} className="mx-4 mb-4 lg:mx-0" />
          </SearchResultsLayout>
        </div>
      </main>

      {/* Pie también en /buscar (web): la página tiene salida como el resto del
          sitio. En la app no se pinta: ahí manda la barra de abajo. */}
      <FooterSoloWeb />
    </div>
  );
}
