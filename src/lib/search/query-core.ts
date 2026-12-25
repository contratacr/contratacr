import { resolveSearchSort } from "@/lib/search/sort";
import { nearbyContext, nearbyRank, compareNearby, ensureCantonBoundaries } from "@/lib/search/nearby";
import { searchProfessionals, type ProService } from "@/lib/queries/professionals";
import { catalogoAntesDeBuscar } from "@/lib/data/server-category-catalog";
import { getAllCategories, isHealthCategory, supportsVideoConsultCategory } from "@/lib/data/categories";
import { haversineKm, PROVINCES } from "@/lib/data/cr-geography";
import { compareByRating } from "@/lib/search/ranking";
import { loweredLast, noResponseRulesOn } from "@/lib/contact/no-response";
import { professionalRevision } from "@/lib/cache/professional-revision";
import { readsAsOwnName, withServiceFromText } from "@/lib/search/service-from-text";
import { nameHasWords, typedNameWords } from "@/lib/search/business-name";
import { workHoursIndex } from "@/lib/work-hours-server";
import { narrows } from "@/lib/directory/section-filters";
import { opcionesDeResultados, type OpcionesDeBusqueda } from "@/lib/search/opciones-de-filtro";
import { matchesWorkFilter, parseWorkFilter, workHoursUseful, workStatus, type WorkFilter, type WorkStatus } from "@/lib/work-hours";
import { sitemapSections } from "@/lib/directory/sitemap-sections";
import { treeGroup, treeGroupServiceIds } from "@/lib/directory/group-tree";
import { suggestDirectorySections } from "@/lib/search/directory-search";
import { namedPlace } from "@/lib/search/named-place";
import { legacyBusinessCategory, legacyCategoriesForSection, sectionForCategory } from "@/lib/directory/service-business-sections";
import { confirmedLegacyLinks } from "@/lib/directory/legacy-links-server";

// Everything /buscar needs to turn a URL into an ordered list of professionals,
// in one place so the page and the "load more" endpoint can never drift apart:
// the same filters, the same order and the same per-card location decisions.

export const RESULTS_PER_PAGE = 20;

export type SearchPageParams = {
  categoria?: string;
  /** Familia de servicios: "Todos los servicios de Agro". */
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
  n?: string;
  s?: string;
  e?: string;
  w?: string;
  page?: string;
  regression?: string;
  /** «Atiende hoy» / «Atiende ahora» (horario de atención, migración 630). Only narrows, never reorders. */
  atiende?: string;
};

type PriceUnit = "por_hora" | "por_consulta" | "por_proyecto";
export type SearchResult = Awaited<ReturnType<typeof searchProfessionals>>[number];
type SearchWorkplace = { receivesClients?: boolean; id?: string; lat?: number; lng?: number; cantonId?: string; provinciaId?: string; provinceId?: string; name?: string; address?: string };

export function parseMultiParam(value: string | undefined): string[] {
  return [...new Set((value ?? "").split(",").map((item) => item.trim()).filter(Boolean))];
}

function isModality(value: string): value is "in_person" | "video" {
  return value === "in_person" || value === "video";
}

export function isExactWorkplacePin(workplace: SearchWorkplace) {
  return workplace.receivesClients !== false && typeof workplace.lat === "number" && typeof workplace.lng === "number";
}

/** «Buscar en esta área»: an exact pin inside the visible map (the same rule as searchProfessionals). */
const isPinnedWithin = (b: { north: number; south: number; east: number; west: number }) => (pro: SearchResult) =>
  ((pro.workplaces ?? []) as SearchWorkplace[]).some((w) => isExactWorkplacePin(w) && w.lat! <= b.north && w.lat! >= b.south && w.lng! <= b.east && w.lng! >= b.west);

/** Every decision the URL implies, resolved once. */
function parseSearchParams(params: SearchPageParams) {
  // El filtro de precio salió de la búsqueda: el precio se compara en la
  // tarjeta. Los enlaces viejos con ?precio= o ?unidadPrecio= abren la
  // búsqueda completa en vez de una lista recortada sin forma de quitarlo.
  const priceType: "visible" | "quote" | undefined = undefined;
  const priceUnits: PriceUnit[] = [];
  const modalities = parseMultiParam(params.modalidad).filter(isModality);
  const videoOnly = modalities.length === 1 && modalities[0] === "video";
  const inPersonOnly = modalities.length === 1 && modalities[0] === "in_person";
  const selectedCategory = params.categoria && params.categoria !== "todas" ? params.categoria : undefined;
  // Una familia entera: se expande a sus categorías visibles. Si el grupo no
  // existe o quedó sin categorías, se ignora en vez de buscar sin filtro.
  const grupoPedido = !selectedCategory && params.grupo ? params.grupo : undefined;
  // Directory on: the group is one of the group tree (lib/directory/group-tree.ts): «Finanzas y seguros», «Comida y catering»…
  const selectedGroupCategoryIds = grupoPedido
    ? sitemapSections().length > 0 && treeGroup(grupoPedido)
      ? treeGroupServiceIds(grupoPedido, getAllCategories())
      : getAllCategories().filter((category) => category.groupId === grupoPedido).map((category) => category.id)
    : [];
  const selectedGroupId = selectedGroupCategoryIds.length > 0 ? grupoPedido : undefined;
  const selectedCantonId = params.canton && params.canton !== "todos" ? params.canton : undefined;
  const selectedProvinceId = params.provincia && params.provincia !== "todas"
    ? params.provincia
    : selectedCantonId
      ? PROVINCES.find((province) => province.cantons.some((canton) => canton.id === selectedCantonId))?.id
      : undefined;
  const effectiveQuery = selectedCategory || selectedGroupId ? undefined : params.q;
  const parsedNearLat = params.lat ? Number(params.lat) : undefined;
  const parsedNearLng = params.lng ? Number(params.lng) : undefined;
  const nearLat = typeof parsedNearLat === "number" && Number.isFinite(parsedNearLat) ? parsedNearLat : undefined;
  const nearLng = typeof parsedNearLng === "number" && Number.isFinite(parsedNearLng) ? parsedNearLng : undefined;
  const sortBy = resolveSearchSort(params);
  const parsedMapBounds = params.n && params.s && params.e && params.w
    ? { north: Number(params.n), south: Number(params.s), east: Number(params.e), west: Number(params.w) }
    : undefined;
  const mapBounds = parsedMapBounds && Object.values(parsedMapBounds).every(Number.isFinite) ? parsedMapBounds : undefined;
  const languageIds = parseMultiParam(params.idioma);
  // Insurers only narrow health services; elsewhere the parameter is ignored.
  const insurerIds = isHealthCategory(params.categoria) ? parseMultiParam(params.aseguradora) : [];

  return {
    sortBy, priceType, priceUnits, modalities, videoOnly, inPersonOnly,
    selectedCategory, selectedGroupId, selectedGroupCategoryIds, selectedCantonId, selectedProvinceId, effectiveQuery,
    nearLat, nearLng, mapBounds, languageIds, insurerIds,
  };
}

export type SearchFiltersResolved = ReturnType<typeof parseSearchParams>;

/** Months of experience the card and the "experiencia" order both use. */
export function experienceMonths(professional: SearchResult) {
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
}

function sortResults(results: SearchResult[], sortBy: string) {
  const ratingTieBreak = (a: SearchResult, b: SearchResult) =>
    compareByRating(a, b) ||
    experienceMonths(b) - experienceMonths(a);
  if (sortBy === "successCases") return [...results].sort((a, b) => (b.portfolioCount ?? 0) - (a.portfolioCount ?? 0) || ratingTieBreak(a, b));
  if (sortBy === "experience") return [...results].sort((a, b) => experienceMonths(b) - experienceMonths(a) || ratingTieBreak(a, b));
  if (sortBy === "followers") return [...results].sort((a, b) => (b.followerCount ?? 0) - (a.followerCount ?? 0) || ratingTieBreak(a, b));
  return results;
}

/**
 * Qué tan puntual es la cobertura de un profesional para la zona que se pidió.
 * 3 = marcó ese cantón (o vive ahí, o tiene un local ahí), 2 = cubre toda la
 * provincia, 1 = cubre todo el país, 0 = llega por otra vía (videoconsulta).
 * Buscando solo una provincia: 3 = está en ella, 2 = la cubre entera, 1 = país.
 *
 * Desempata perfiles con la misma evidencia de calidad para que quien trabaja
 * en el cantón aparezca antes que quien cubre una zona más amplia.
 */
function localityTier(pro: SearchResult, filters: SearchFiltersResolved) {
  const provincia = filters.selectedProvinceId ? PROVINCES.find((p) => p.id === filters.selectedProvinceId) : undefined;
  const canton = provincia && filters.selectedCantonId
    ? provincia.cantons.find((c) => c.id === filters.selectedCantonId)
    : undefined;
  if (!provincia && !canton) return 0;
  const workplaces = (pro.workplaces ?? []) as SearchWorkplace[];
  if (canton) {
    const enElCanton = pro.cantonName === canton.name
      || pro.coverage?.cantones?.includes(canton.name)
      || workplaces.some((w) => w.cantonId === canton.id || w.name?.includes(canton.name) || w.address?.includes(canton.name));
    if (enElCanton) return 3;
  }
  if (provincia) {
    const enLaProvincia = pro.provinceName === provincia.name
      || pro.coverage?.provincias?.includes(provincia.name)
      // Marcar cantones sueltos de esa provincia también es estar en la
      // provincia: si no, en una búsqueda por provincia caía por debajo de
      // quien solo marcó "todo el país".
      || provincia.cantons.some((c) => pro.coverage?.cantones?.includes(c.name))
      || workplaces.some((w) => w.provinciaId === provincia.id || w.provinceId === provincia.id || w.name?.includes(provincia.name) || w.address?.includes(provincia.name)
        || (!!w.cantonId && provincia.cantons.some((c) => c.id === w.cantonId)));
    if (enLaProvincia && canton) return 2;
    // Buscando solo la provincia, el mismo orden que dice la tarjeta: quien
    // ESTÁ en ella (vive ahí, o tiene un lugar o un cantón suyo dentro) va
    // antes que quien solo marcó «toda la provincia», y este antes que el país.
    if (enLaProvincia) {
      const estaEnElla = pro.provinceName === provincia.name
        || provincia.cantons.some((c) => pro.coverage?.cantones?.includes(c.name))
        || workplaces.some((w) => !!w.cantonId && provincia.cantons.some((c) => c.id === w.cantonId));
      return estaEnElla ? 3 : 2;
    }
  }
  return pro.coverage?.country ? 1 : 0;
}

/**
 * EL ORDEN FINAL: el filtro que la persona eligió MANDA, la zona DESEMPATA.
 *
 * Antes esto era un pase aparte que corría DESPUÉS de ordenar y repartía por
 * cercanía, así que le pasaba por encima al filtro: con «Mejor calificados»,
 * en electricidad + Atenas, el único electricista con reseñas (5,0) se iba al
 * fondo por no ser de Atenas, y arriba quedaban diez sin una sola reseña. Si
 * la persona pide los mejor calificados, el mejor calificado va primero.
 *
 * La zona sigue contando, pero después del criterio elegido y la verificación:
 * quien trabaja EN la zona desempata frente a quien cubre la provincia o viaja
 * a todo el país. Sin reseñas, un perfil verificado gana el empate aunque el
 * otro marque una cobertura más puntual.
 *
 * Al final, siempre: a quien varios clientes distintos dijeron que no les respondió (lib/contact/no-response.ts).
 */
export function ordenFinal(results: SearchResult[], filters: SearchFiltersResolved) {
  return loweredLast(ordenDelCriterio(results, filters));
}

function ordenDelCriterio(results: SearchResult[], filters: SearchFiltersResolved) {
  // «Cerca de mí» conserva el orden por distancia. Las coordenadas por sí
  // solas no cambian «Mejor calificados» a un orden distinto del visible.
  if (filters.sortBy === "cercania" && typeof filters.nearLat === "number" &&
      typeof filters.nearLng === "number") {
    const context=nearbyContext(filters.nearLat,filters.nearLng);
    return context?[...results].sort((a,b)=>compareNearby(nearbyRank(a,context),nearbyRank(b,context))):results;
  }
  const tier = new Map<SearchResult, number>();
  for (const pro of results) tier.set(pro, localityTier(pro, filters));
  const venia = new Map<SearchResult, number>();
  results.forEach((pro, i) => venia.set(pro, i));
  // Somebody's name typed in the search («Redes Bahía»): whoever carries it goes before the rest of that service.
  const nameWords = (!filters.sortBy || filters.sortBy === "rating") && filters.effectiveQuery && readsAsOwnName(filters.effectiveQuery) ? typedNameWords(filters.effectiveQuery) : [];
  const carriesName = (pro: SearchResult) => nameWords.length > 0 && [pro.businessName, pro.fullName].some((name) => !!name && nameHasWords(name, nameWords));

  return [...results].sort((a, b) => {
    const byName = Number(carriesName(b)) - Number(carriesName(a));
    if (byName) return byName;
    const criterion = filters.sortBy === "experience"
      ? experienceMonths(b) - experienceMonths(a) || compareByRating(a, b)
      : compareByRating(a, b);
    // Ranking neutrality (F0, /como-ordenamos): no paid or featured signal ever changes the order.
    return criterion || (tier.get(b) ?? 0) - (tier.get(a) ?? 0) || (venia.get(a) ?? 0) - (venia.get(b) ?? 0);
  });
}

/** Which location a card should show, and whether it drops to contact-only. */
export function locationDecisions(params: SearchPageParams, filters: SearchFiltersResolved) {
  const activeCategoryId = params.categoria && params.categoria !== "todas" ? params.categoria : undefined;
  const activeProvince = filters.selectedProvinceId ? PROVINCES.find((p) => p.id === filters.selectedProvinceId) : undefined;
  const activeCanton = activeProvince && params.canton && params.canton !== "todos"
    ? activeProvince.cantons.find((c) => c.id === params.canton)
    : undefined;
  const videoCompatibleSearch = !!activeCategoryId && supportsVideoConsultCategory(activeCategoryId);
  const selectedProvinceName = activeProvince?.name ?? "";
  const selectedCantonName = activeCanton?.name ?? "";
  const exactLocationActive = typeof filters.nearLat === "number" && typeof filters.nearLng === "number";

  const nearReference=exactLocationActive&&!activeProvince&&!activeCanton?nearbyContext(filters.nearLat!,filters.nearLng!):null;
  function matchesSelectedPhysicalLocation(pro: SearchResult) {
    if(nearReference)return Number.isFinite(nearbyRank(pro,nearReference)[0]);
    if (exactLocationActive) {
      const distances: number[] = [];
      for (const wp of (pro.workplaces ?? []) as SearchWorkplace[]) {
        if (isExactWorkplacePin(wp)) {
          distances.push(haversineKm(filters.nearLat as number, filters.nearLng as number, wp.lat as number, wp.lng as number));
        }
      }
      return distances.some((distance) => distance <= 25);
    }
    if (!activeProvince && !activeCanton) return true;
    const workplaces = (pro.workplaces ?? []) as SearchWorkplace[];
    if (activeCanton) {
      // Cubrir la provincia entera (o el país entero con un lugar de trabajo
      // real) ES atender en ese cantón: la consulta ya trae a esos perfiles y
      // el orden ya los pone después de quien está en el cantón. Sin esto se
      // les escondía la cobertura presencial y salían como «Videoconsulta» o
      // solo con contacto, cuando sí van a Atenas.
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

  function shouldPreferVideoLocation(pro: SearchResult) {
    if (filters.inPersonOnly) return false;
    if (!videoCompatibleSearch || (!pro.videoconsulta && !pro.coverage?.country)) return false;
    if (filters.videoOnly) return true;
    if (!activeProvince && !activeCanton && !exactLocationActive) return false;
    return !matchesSelectedPhysicalLocation(pro);
  }

  function shouldShowContactOnly(pro: SearchResult) {
    if (shouldPreferVideoLocation(pro)) return false;
    if (filters.inPersonOnly) return false;
    if (!videoCompatibleSearch || (!pro.videoconsulta && !pro.coverage?.country)) return false;
    if (!activeProvince && !activeCanton && !exactLocationActive) return false;
    return !matchesSelectedPhysicalLocation(pro);
  }

  return { activeCategoryId, activeProvince, activeCanton, videoCompatibleSearch, exactLocationActive, matchesSelectedPhysicalLocation, shouldPreferVideoLocation, shouldShowContactOnly };
}

// The ordered list for a URL is kept for a minute in this process: the first
// screen renders it, and every "load more" of the same search reads it back
// instead of running the query and the sort again. Regression runs bypass it.
const RESOLVED_TTL_MS = 60_000;
const resolved = new Map<string, { at: number; value: Promise<{ filters: SearchFiltersResolved; ordered: SearchResult[]; workHours: SearchWorkHours; options: OpcionesDeBusqueda; businessSection: string | null; businessPros: SearchResult[] }> }>();

function resolvedKey(params: SearchPageParams) {
  return Object.entries(params)
    .filter(([key, value]) => key !== "page" && value)
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([key, value]) => `${key}=${value}`)
    .join("&");
}

/** The ordered result set for a URL — the single source of truth for both callers. */
export async function resolveSearchResults(searchParams: SearchPageParams) {
  // Canton polygons for «cerca de mí» (a static asset, loaded once per isolate; see nearby.ts) and the services: the text of
  // the search is matched against them.
  await Promise.all([ensureCantonBoundaries(), catalogoAntesDeBuscar()]);
  const params = withServiceFromText(searchParams);
  // With the no-response rules on, a change of somebody's place is seen at once here too.
  const key = noResponseRulesOn() ? `${resolvedKey(params)}#${await professionalRevision()}` : resolvedKey(params);
  const cached = resolved.get(key);
  if (!params.regression && cached && Date.now() - cached.at < RESOLVED_TTL_MS) return cached.value;
  const value = resolveSearchResultsUncached(params);
  if (!params.regression) {
    resolved.set(key, { at: Date.now(), value });
    value.catch(() => resolved.delete(key));
    if (resolved.size > 200) resolved.delete(resolved.keys().next().value as string);
  }
  return value;
}

/** What a search card needs, and nothing heavier: descriptions and long bios
 *  never reach the browser from the list. */
export function cardData<T extends SearchResult>(professional: T): T {
  const services = (professional.services as Array<Record<string, unknown>> | undefined)?.map((service) => {
    const { description: _description, ...rest } = service;
    void _description;
    return rest;
  });
  return { ...professional, bio: (professional.bio ?? "").slice(0, 240), services } as T;
}

async function resolveSearchResultsUncached(params: SearchPageParams) {
  const filters = parseSearchParams(params);
  const results = await searchProfessionals({
    categoryId: filters.selectedCategory,
    categoryIds: filters.selectedGroupCategoryIds,
    provinceId: filters.selectedProvinceId,
    cantonId: filters.selectedCantonId,
    sortBy: filters.sortBy,
    query: filters.effectiveQuery,
    insurerIds: filters.insurerIds,
    languageIds: filters.languageIds,
    priceType: filters.priceType,
    priceUnits: filters.priceUnits,
    modalities: filters.modalities,
    nearLat: filters.nearLat,
    nearLng: filters.nearLng,
    bounds: filters.mapBounds,
  }, {
    fresh: process.env.E2E_FIXTURES_READY === "1" && Boolean(params.regression),
    throwOnError: true,
  });
  const all = ordenFinal(sortResults(results, filters.sortBy), filters);
  // One list per business section (owner 2026-12-07): providers that ARE that kind of business leave the
  // professionals' list (here, so the page and the "load more" endpoint agree) and the page lists them with the places.
  // Providers already turned into a place (migration 670) are dropped: the place is their profile.
  const businessSection = businessSectionForSearch(params);
  const sectionCategories = new Set(businessSection ? legacyCategoriesForSection(businessSection) : []);
  const isBusiness = (pro: SearchResult) => {
    // Main category only (the migration uses the same rule): a plumber who also lists "Ferreterías" stays a professional.
    const id = legacyBusinessCategory(pro.categoryId);
    return !!id && sectionCategories.has(id);
  };
  // Owner 2026-12-21: professionals and businesses are never one list. A search about a business section lists only the
  // section (its places and these providers): the professionals that merely match the text are not shown with them.
  const ordered = businessSection ? [] : all;
  const businessCandidates = sectionCategories.size ? all.filter(isBusiness) : [];
  const linked = await confirmedLegacyLinks(businessCandidates.map((pro) => pro.id));
  const businessPros = businessCandidates.filter((pro) => !linked.has(pro.id));
  const workHours = await resolveWorkHours(ordered, params);
  const shown = workHours.active ? ordered.filter((pro) => matchesWorkFilter(workHours.statusById[pro.id], workHours.active!)) : ordered;
  // «Presencial» only removes who appears here just because of video or national coverage; without a place it removes nobody.
  const placed = !!filters.selectedProvinceId || filters.nearLat != null || !!filters.mapBounds;
  const inPlace = filters.mapBounds ? isPinnedWithin(filters.mapBounds) : locationDecisions(params, filters).matchesSelectedPhysicalLocation;
  const options = opcionesDeResultados(shown, {
    presencial: (pro) => !placed || inPlace(pro),
    experiencia: (pro) => experienceMonths(pro) > 0,
  });
  // The filter runs AFTER the final order and only removes cards: the order of who stays is exactly the same
  // (ranking neutrality, /como-ordenamos). Without enough hours in this result set it is ignored, never emptied.
  return {
    filters,
    ordered: shown,
    options,
    workHours,
    businessSection,
    businessPros,
  };
}

/**
 * The business section a search is about, or null: the old business category chosen ("Veterinaria" → veterinarias,
 * "Restaurantes y comida" → restaurantes) or, without a category or group, the typed text when it names a section.
 * Only sections that are on (none in production while the directory is off).
 */
export function businessSectionForSearch(params: Pick<SearchPageParams, "categoria" | "grupo" | "q">): string | null {
  const enabled = sitemapSections().map((s) => s.section as string);
  if (!enabled.length) return null;
  const category = params.categoria && params.categoria !== "todas" ? params.categoria : undefined;
  if (category) {
    const section = sectionForCategory(category);
    return section && enabled.includes(section) ? section : null;
  }
  if (params.grupo) return null;
  const text = (params.q ?? "").trim();
  return text.length >= 3 ? namedPlace(text, enabled)?.section ?? suggestDirectorySections(text, enabled, "es", 1)[0]?.section ?? null : null;
}

export type SearchWorkHours = {
  /** Enough of the UNFILTERED result set has hours to offer the chips (workHoursUseful). */
  useful: boolean;
  /** The filter actually applied (null when not requested or not useful). */
  active: WorkFilter | null;
  /** The chips that change this list (some have it, some do not), plus the one that is on. */
  offered: WorkFilter[];
  /** Today's status of every result that published hours (Costa Rica clock at resolve time). */
  statusById: Record<string, WorkStatus>;
};

async function resolveWorkHours(ordered: SearchResult[], params: SearchPageParams): Promise<SearchWorkHours> {
  const requested = parseWorkFilter(params.atiende);
  const index = ordered.length ? await workHoursIndex({ fresh: Boolean(params.regression) }) : {};
  const now = Date.now();
  const statusById: Record<string, WorkStatus> = {};
  for (const pro of ordered) {
    const status = workStatus(index[pro.id], now);
    if (status) statusById[pro.id] = status;
  }
  const useful = workHoursUseful(ordered.length, Object.keys(statusById).length);
  const offered = (["hoy", "ahora"] as const).filter((filter) => {
    const count = ordered.filter((pro) => matchesWorkFilter(statusById[pro.id], filter)).length;
    return requested === filter || narrows(count, ordered.length);
  });
  return { useful: useful && offered.length > 0, active: useful ? requested : null, offered, statusById };
}
