import { normalizeCv, type CvProfile } from "@/lib/cv/model";
import { nearbyContext, nearbyRank, compareNearby, ensureCantonBoundaries } from "@/lib/search/nearby";
import { professionalRevision } from "@/lib/cache/professional-revision";
import { cache } from "react";
import { markDegradedRender } from "@/lib/supabase/bounded-fetch";
import { cleanCache } from "@/lib/edge-cache/clean-cache";
import { cldThumb } from "@/lib/cloudinary";
// Avatars stay on cldThumb here (not r2Thumb): the share card (opengraph-image.tsx, Satori) reads this URL and
// cannot decode the WebP thumbnail; components apply r2Thumb themselves.
import { r2Thumb } from "@/lib/r2-image-url";
import type { ProfessionalCardData, Certification } from "@/components/professionals/professional-card";
import { createAdminClient } from "@/lib/supabase/admin";
import { safeGetUser } from "@/lib/supabase/get-user";
import { deriveDisplayPricing, type PricingType } from "@/lib/pricing";
import { getCategoryLabel, getMatchingCategoryIds, normalizeText, supportsVideoConsultCategory } from "@/lib/data/categories";
import { serviceIdsFor } from "@/lib/data/service-id-aliases";
import { getProvinceById, PROVINCES, haversineKm } from "@/lib/data/cr-geography";
import { languageSearchValues } from "@/lib/data/languages";
import { withPromiseTimeout } from "@/lib/promise-timeout";
import { repairVisibleText } from "@/lib/text/repair-visible-text";
import { compareByRating } from "@/lib/search/ranking";

// Build the real travel-coverage summary for "me desplazo" pros (item 16):
// whole country, specific provinces, and/or specific cantones (display names).
// eslint-disable-next-line @typescript-eslint/no-explicit-any
function buildCoverage(row: any): { country: boolean; provincias: string[]; cantones: string[] } {
  const country = !!row.coverage_country;
  const provincias = Array.isArray(row.coverage_provincias)
    ? (row.coverage_provincias as string[]).map((id) => getProvinceById(id)?.name ?? id).filter(Boolean)
    : [];
  const cantones = Array.isArray(row.coverage_areas)
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    ? (row.coverage_areas as any[])
        .filter((a) => (a?.level ?? (a?.cantonId ? "canton" : "")) === "canton")
        .map((a) => a?.cantonName)
        .filter(Boolean)
    : [];
  return { country, provincias, cantones };
}

const SUPABASE_CONFIGURED =
  !!process.env.NEXT_PUBLIC_SUPABASE_URL && !!process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;

const NEAR_ME_RADIUS_KM = 25;
// La búsqueda pide hasta 500 profesionales con sus columnas grandes. A 15
// segundos, cualquier visita (o un rastreador probando filtros) rehacía la
// consulta entera: era el mayor consumo de tráfico contra la base. Cinco
// minutos de retraso en ver un profesional nuevo no le cambian la vida a nadie.
const SEARCH_CACHE_SECONDS = 300;

type LocationQueryMatch =
  | { type: "province"; id: string }
  | { type: "canton"; id: string; provinceId: string };

function getMatchingLocationIds(raw: string): LocationQueryMatch[] {
  const q = normalizeText(raw.trim());
  if (q.length < 3) return [];

  const matches: LocationQueryMatch[] = [];
  const seen = new Set<string>();
  const add = (match: LocationQueryMatch) => {
    const key = `${match.type}:${match.id}`;
    if (!seen.has(key)) {
      seen.add(key);
      matches.push(match);
    }
  };

  for (const province of PROVINCES) {
    const provinceName = normalizeText(province.name);
    if (q === provinceName || q.includes(provinceName) || provinceName.includes(q)) {
      add({ type: "province", id: province.id });
    }
    for (const canton of province.cantons) {
      const cantonName = normalizeText(canton.name);
      if (q === cantonName || q.includes(cantonName) || cantonName.includes(q)) {
        add({ type: "canton", id: canton.id, provinceId: province.id });
      }
    }
  }

  return matches.slice(0, 8);
}

export type SearchFilters = {
  categoryId?: string;
  /** Familia completa: se busca en TODAS estas categorías a la vez. */
  categoryIds?: string[];
  provinceId?: string;
  cantonId?: string;
  sortBy?: string;
  query?: string;
  /** "Solo con identidad verificada" - only show verified providers. */
  verifiedOnly?: boolean;
  /** Filter by an insurance network (aseguradora) the pro belongs to. */
  insurerId?: string;
  insurerIds?: string[];
  /** Filter by a language the professional can attend in. */
  languageIds?: string[];
  /** Filter by service price type without ranking incompatible prices. */
  priceType?: "visible" | "quote";
  priceUnit?: Extract<PricingType, "por_hora" | "por_consulta" | "por_proyecto">;
  priceUnits?: Array<Extract<PricingType, "por_hora" | "por_consulta" | "por_proyecto">>;
  /** How the client wants to be attended. Video is only shown for compatible services. */
  modality?: "any" | "in_person" | "video";
  modalities?: Array<"in_person" | "video">;
  /** User coordinates (geolocation) - enables the "cerca de m?" proximity sort. */
  nearLat?: number;
  nearLng?: number;
  /** "Buscar en esta área" - keep only pros within the map's visible viewport.
   *  Applied IN ADDITION to the other filters (a JS post-filter on the results). */
  bounds?: { north: number; south: number; east: number; west: number };
};

export type ProService = {
  id: string;
  name: string;
  description?: string;
  price?: string;
  priceAmount?: number | null;
  priceType?: import("@/lib/pricing").PricingType | null;
  category?: string;
  years?: number;
  months?: number;
  startedAt?: string;
  active?: boolean;
  modalities?: Array<"in_person" | "at_home" | "video">;
};

function isDemoContrataCr(professional: Pick<ProfessionalCardData, "slug" | "businessName">): boolean {
  return professional.slug === "contratacr-desarrollo-web-atenas" || professional.businessName?.trim().toLowerCase() === "contratacr";
}

function isDemoSgSolutions(professional: Pick<ProfessionalCardData, "slug" | "businessName">): boolean {
  const name = professional.businessName?.trim().toLowerCase();
  return name === "sg solutions" || professional.slug?.includes("sg-solutions") === true;
}

function setServiceExperience<T extends { years?: number; months?: number }>(services: T[] | undefined, years: number, months = 0): T[] | undefined {
  const startedAt = monthValueFromExperience(years, months);
  return services?.map((service) => ({
    ...service,
    years,
    months,
    startedAt,
  }));
}

function monthValueFromExperience(years: number, months = 0) {
  const totalMonths = Math.max(0, years * 12 + months);
  const now = new Date();
  const date = new Date(now.getFullYear(), now.getMonth() - totalMonths, 1);
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}`;
}

function withAdvertisingDemoStats<T extends ProfessionalCardData>(professional: T): T {
  if (isDemoContrataCr(professional)) {
    return {
      ...professional,
      yearsExperience: 7,
      monthsExperience: 7,
      services: setServiceExperience(professional.services, 7, 7),
    };
  }
  if (isDemoSgSolutions(professional)) {
    return {
      ...professional,
      yearsExperience: 25,
      portfolioCount: 2,
      services: setServiceExperience(professional.services, 25),
    };
  }
  return professional;
}

function hasActiveService(services: unknown): boolean {
  return activeServices(services).length > 0;
}

function hasLegacyPublicProfession(categoryId: unknown, professions: unknown, services: unknown): boolean {
  if (hasCategorizedServices(services)) return false;
  if (typeof categoryId === "string" && categoryId.trim()) return true;
  return Array.isArray(professions) && professions.some((profession) => typeof profession === "string" && profession.trim());
}

function activeServices(services: unknown): ProService[] {
  if (!Array.isArray(services)) return [];
  return services
    .filter((service): service is ProService => {
      if (!service || typeof service !== "object") return false;
      const item = service as { active?: boolean; category?: string; name?: string };
      return item.active !== false && Boolean(item.category || item.name);
    })
    .map((service) => {
      const category = service.category?.trim();
      return category ? { ...service, name: getCategoryLabel(category) } : service;
    });
}

function uniqueIds(ids: string[]): string[] {
  return [...new Set(ids.map((id) => id.trim()).filter(Boolean))];
}

function hasCategorizedServices(services: unknown): boolean {
  return Array.isArray(services)
    && services.some((service) => !!(service && typeof service === "object" && (service as { category?: string }).category?.trim()));
}

function publicProfessionsFromServices(services: unknown, fallbackProfessions: string[]): string[] {
  const activeCategories = uniqueIds(activeServices(services).map((service) => service.category ?? ""));
  if (activeCategories.length > 0) return activeCategories;
  // Legacy records may have services without category ids; keep their old professions.
  // When categorized services exist, do not fall back or inactive categories reappear.
  return hasCategorizedServices(services) ? [] : uniqueIds(fallbackProfessions);
}

function serviceCategoryContains(categoryId: string): string {
  return `services.cs.[{"category":"${categoryId}"}]`;
}

function primaryPriceAmount(p: ProfessionalCardData): number | null {
  const amount = p.pricing?.[0]?.amount;
  if (typeof amount === "number" && amount > 0) return amount;
  return null;
}

function serviceMatchesPriceFilters(
  services: ProService[] | undefined,
  priceType: SearchFilters["priceType"],
  priceUnits: NonNullable<SearchFilters["priceUnits"]>,
  requestedCategoryIds: Set<string>
): boolean {
  if (!priceType && priceUnits.length === 0) return true;
  const list = (services ?? []).filter((service) =>
    requestedCategoryIds.size === 0 || (service.category && requestedCategoryIds.has(service.category))
  );
  if (list.length === 0) return false;
  return list.some((service) => {
    const matchesAvailability = !priceType
      || (priceType === "visible"
        ? typeof service.priceAmount === "number" && service.priceAmount > 0 && service.priceType !== "a_convenir"
        : service.priceType === "a_convenir");
    const matchesUnit = priceUnits.length === 0 || (service.priceType != null && priceUnits.includes(service.priceType as NonNullable<SearchFilters["priceUnits"]>[number]));
    return matchesAvailability && matchesUnit;
  });
}

type ProfessionalWorkplace = NonNullable<ProfessionalCardData["workplaces"]>[number];

function isExactWorkplacePin(workplace: ProfessionalWorkplace | undefined): workplace is ProfessionalWorkplace & { lat: number; lng: number } {
  if (!workplace || workplace.receivesClients === false || typeof workplace.lat !== "number" || typeof workplace.lng !== "number") return false;
  return typeof workplace.address === "string" && workplace.address.trim().length > 0;
}

// Photos attach to a SERVICE INSTANCE (serviceId); `profession` kept for legacy.
type PortfolioItem = {
  url?: string;
  serviceId?: string;
  profession?: string;
  id?: string;
  title?: string;
  description?: string;
  recipient?: string;
  date?: string;
  photos?: string[];
  likes?: number;
};

// Optional website/social links. Social networks are stored as usernames; the
// website is stored as a normalized URL. Additive to "casos de éxito" photos.
type SocialLinks = { instagram?: string; facebook?: string; tiktok?: string; linkedin?: string; website?: string };

export type ProfessionalDetail = ProfessionalCardData & {
  portfolioUrls: string[];
  portfolioItems: PortfolioItem[];
  reviews: Review[];
  services: ProService[];
  certifications: Certification[];
  cvProfile?: CvProfile;
  hasCvFile?: boolean;
  socialLinks?: SocialLinks;
};

export type Review = {
  id: string;
  clientName: string;
  clientAvatarUrl?: string;
  rating: number;
  comment: string;
  createdAt: string;
  /** The job (solicitud/proyecto) this review belongs to - shown for context. */
  jobTitle?: string | null;
  source: "verified" | "contact" | "direct";
};

// ---------------------------------------------------------------------------
// Search / list
// ---------------------------------------------------------------------------

function normalizeSearchFilters(filters: SearchFilters): SearchFilters {
  const insurerIds = uniqueIds(filters.insurerIds ?? (filters.insurerId ? [filters.insurerId] : []));
  const priceUnits = [...new Set(filters.priceUnits ?? (filters.priceUnit ? [filters.priceUnit] : []))];
  const modalities = [...new Set(filters.modalities ?? (
    filters.modality && filters.modality !== "any" ? [filters.modality] : []
  ))];
  // Duplicate service ids (service-id-aliases.ts, taxonomy 2026-12-09): a search for the live id also matches the
  // professionals saved under one of its duplicates, through the same OR filter a whole group uses.
  const selectedIds = filters.categoryIds?.filter(Boolean).length
    ? filters.categoryIds.filter(Boolean)
    : filters.categoryId && filters.categoryId !== "todas" && serviceIdsFor(filters.categoryId).length > 1 ? [filters.categoryId] : [];
  const expandedIds = [...new Set(selectedIds.flatMap(serviceIdsFor))];
  const normalized: SearchFilters = {
    categoryId: filters.categoryId || undefined,
    categoryIds: expandedIds.length ? expandedIds : undefined,
    provinceId: filters.provinceId || undefined,
    cantonId: filters.cantonId || undefined,
    sortBy: filters.sortBy || undefined,
    query: filters.query?.trim() || undefined,
    verifiedOnly: filters.verifiedOnly || undefined,
    insurerIds: insurerIds.length > 0 ? insurerIds : undefined,
    languageIds: filters.languageIds?.filter(Boolean),
    priceType: filters.priceType || undefined,
    priceUnits: priceUnits.length > 0 ? priceUnits : undefined,
    modalities: modalities.length > 0 ? modalities : undefined,
  };
  // Las coordenadas se redondean a tres decimales, que son unos 110 metros.
  // Sin esto, mover el mapa un píxel cambiaba la llave de la búsqueda y ninguna
  // se podía guardar: «Buscar en esta área» y «Cerca de mí» pedían dos consultas
  // frescas SIEMPRE, y el mapa es justo lo que más se repite.
  const aCuadricula = (valor: number) => Math.round(valor * 1000) / 1000;
  if (typeof filters.nearLat === "number" && Number.isFinite(filters.nearLat)) normalized.nearLat = aCuadricula(filters.nearLat);
  if (typeof filters.nearLng === "number" && Number.isFinite(filters.nearLng)) normalized.nearLng = aCuadricula(filters.nearLng);
  if (filters.bounds && Object.values(filters.bounds).every(Number.isFinite)) {
    normalized.bounds = {
      north: aCuadricula(filters.bounds.north),
      south: aCuadricula(filters.bounds.south),
      east: aCuadricula(filters.bounds.east),
      west: aCuadricula(filters.bounds.west),
    };
  }
  return normalized;
}

/** `throwOnError`: for screens that must tell «could not load» from «there is nobody»; the rest get an empty list. */
export async function searchProfessionals(
  filters: SearchFilters,
  options: { fresh?: boolean; throwOnError?: boolean } = {},
): Promise<ProfessionalCardData[]> {
  try {
    return await searchProfessionalsOrThrow(filters, options);
  } catch (error) {
    if (options.throwOnError) throw error;
    markDegradedRender("search-professionals");
    return [];
  }
}

async function searchProfessionalsOrThrow(
  filters: SearchFilters,
  options: { fresh?: boolean },
): Promise<ProfessionalCardData[]> {
  // Canton polygons for «cerca de mí» (a static asset, loaded once per isolate; see nearby.ts).
  await ensureCantonBoundaries();
  const normalized = normalizeSearchFilters(filters);
  // Ya redondeadas a la cuadrícula, las búsquedas por área y por cercanía sí se
  // pueden guardar: dos personas mirando la misma zona comparten el resultado
  // durante cinco minutos. Solo `fresh` —el asistente rescatando una ficha
  // recién publicada— se salta el guardado.
  const revision = options.fresh ? null : await professionalRevision();
  const results = options.fresh || revision === null
    ? await searchProfessionalsUncached(normalized)
    : await searchProfessionalsCached(normalized, revision!);

  const shouldRecoverNationwideVideoRead =
    results.length === 0
    && normalized.modalities?.[0] !== "in_person"
    && !!normalized.categoryId
    && normalized.categoryId !== "todas"
    && supportsVideoConsultCategory(normalized.categoryId)
    && (normalized.bounds != null || (typeof normalized.nearLat === "number" && typeof normalized.nearLng === "number"));
  if (!shouldRecoverNationwideVideoRead) return results;

  // Recover with the logically equivalent nationwide branch instead of
    // repeating the same compound PostgREST location query. A country-wide
    // video provider is location-independent; fetch the requested category
    // without physical filters and retain only providers that explicitly offer
    // video or national coverage. This remains bounded to a single fresh read.
  const sinUbicacion = {
    ...normalized,
    provinceId: undefined,
    cantonId: undefined,
    nearLat: undefined,
    nearLng: undefined,
    bounds: undefined,
  };
  const nationwide = options.fresh || revision === null
    ? await searchProfessionalsUncached(sinUbicacion)
    : await searchProfessionalsCached(sinUbicacion, revision!);
  return nationwide.filter((professional) => professional.videoconsulta || professional.coverage?.country);
}

/** Work photos a result card can swipe through (owner 2026-12-09: all of them, a carousel past 3); capped for the payload. */
const CARD_CASE_PHOTOS = 12;
const searchProfessionalsCached = cleanCache(
  async (filters: SearchFilters, revision: string) => { void revision; return searchProfessionalsUncached(filters); },
  ["public-professional-search-v7-cantonal-nearby"],
  { revalidate: SEARCH_CACHE_SECONDS, tags: ["public-professionals"] },
);

async function searchProfessionalsUncached(
  filters: SearchFilters
): Promise<ProfessionalCardData[]> {
  const selectedInsurerIds = filters.insurerIds ?? [];
  const selectedLanguageIds = filters.languageIds ?? [];
  const selectedPriceUnits = filters.priceUnits ?? [];
  const selectedModalities = filters.modalities ?? [];
  const videoOnly = selectedModalities.length === 1 && selectedModalities[0] === "video";
  const inPersonOnly = selectedModalities.length === 1 && selectedModalities[0] === "in_person";
  if (SUPABASE_CONFIGURED) {
    try {
      const supabase = createAdminClient();

      // Built as a closure so we can retry without the `is_banned` filter if that
      // column hasn't been migrated yet (migration 029) - search never breaks.
      // modern = use is_banned + location-aware search arrays (migrations 029/030).
      // legacy = fall back to the old single provincia_id/canton_id columns.
      const build = (modern: boolean) => {
        let query = supabase
          .from("professionals")
          .select(
            `id, profile_id, slug, hourly_rate, is_verified, is_featured, is_available,
             rating_avg, review_count, bio, whatsapp, years_experience, portfolio_urls,
             category_id, professions, pricing, services, lat, lng, service_type, videoconsulta,
             business_name, workplaces, verification_status${modern ? ", languages, no_cr_id, insurance_networks, coverage_areas, coverage_provincias, coverage_country, allow_phone_call, certifications, call_phone, public_business_name_only" : ""},
             profiles(full_name, avatar_url${modern ? ", is_disabled" : ""}),
             provincias(id, name),
             cantones(id, name)`
          );

        if (modern) query = query.eq("is_banned", false).eq("oculto_del_buscador", false);
        // Unverified professionals (no_cr_id / pending / under appeal) ARE listed -
        // shown with an explicit "Identidad sin verificar" label. Verification
        // breaks rating ties; it does not erase real reviews. Only rejected
        // profiles are never visible.
        if (modern) query = query.neq("verification_status", "rejected");
        const includeVideoNationwide =
          !inPersonOnly &&
          (videoOnly ||
            (!!filters.categoryId && filters.categoryId !== "todas" && supportsVideoConsultCategory(filters.categoryId)));

        if (modern && selectedInsurerIds.length > 0) {
          query = query.overlaps("insurance_networks", selectedInsurerIds);
        }
        if (modern && videoOnly) {
          query = query.or("videoconsulta.eq.true,coverage_country.eq.true");
        }

        // Una familia entera ("Todos los servicios de Agro"): la misma condición
        // por cada categoría suya, unidas por O.
        if (filters.categoryIds && filters.categoryIds.length > 0) {
          query = query.or(filters.categoryIds.flatMap((id) => [
            `category_id.eq.${id}`,
            `professions.cs.{${id}}`,
            serviceCategoryContains(id),
          ]).join(","));
        } else if (filters.categoryId && filters.categoryId !== "todas") {
          // Match the professional if the selected service is their main category,
          // one of their professions, or one of the service rows they added in the
          // professional panel. The last case matters for multi-service profiles.
          query = query.or(`category_id.eq.${filters.categoryId},professions.cs.{${filters.categoryId}},${serviceCategoryContains(filters.categoryId)}`);
        }
        if (filters.provinceId && filters.provinceId !== "todas") {
          // Hierarchy-aware: appears under every covered provincia (pins + cantón/
          // provincia coverage) OR whole-country coverage. Legacy fallback for
          // un-migrated pros.
          query = modern
            ? query.or([
                `search_provincias.cs.{${filters.provinceId}}`,
                `provincia_id.eq.${filters.provinceId}`,
                // «Cubro todo Costa Rica» cuenta SIEMPRE, no solo en los
                // oficios que se dan a distancia. La casilla dice que trabaja
                // en todo el país y hacía justo lo contrario: dejaba al
                // profesional fuera de TODAS las búsquedas por zona (63 de 288
                // perfiles, medido). Quien la marca sale en cualquier zona,
                // pero de último (ver `soloPorTodoElPais` más abajo).
                inPersonOnly ? "" : "coverage_country.eq.true",
                includeVideoNationwide ? "videoconsulta.eq.true" : "",
              ].filter(Boolean).join(","))
            : query.eq("provincia_id", filters.provinceId);
        }
        if (filters.cantonId && filters.cantonId !== "todos") {
          // A searched cantón matches if covered directly (search_cantones), via its
          // whole provincia (coverage_provincias), or via whole-country coverage.
          const parts = [`search_cantones.cs.{${filters.cantonId}}`, `canton_id.eq.${filters.cantonId}`];
          if (modern) {
            if (filters.provinceId && filters.provinceId !== "todas") parts.push(`coverage_provincias.cs.{${filters.provinceId}}`);
            // Con «Presencial», quien solo llega por «todo el país» (casi siempre por
            // videoconsulta) no cuenta: se buscan los que atienden AHÍ (4-oct-2026).
            if (!inPersonOnly) parts.push("coverage_country.eq.true");
            if (includeVideoNationwide) parts.push("videoconsulta.eq.true");
          }
          query = modern ? query.or(parts.join(",")) : query.eq("canton_id", filters.cantonId);
        }
        if (filters.verifiedOnly) {
          query = query.eq("verification_status", "verified");
        }
        if (filters.query) {
          // Sanitize before interpolating into the PostgREST `.or()` filter:
          // strip the structural chars (`,` `(` `)` `:`) that could inject extra
          // conditions and the LIKE wildcards (`% _ *`) a user could abuse, and
          // cap the length. Letters/numbers/accents/spaces (normal search) pass.
          const q = filters.query.trim().slice(0, 80).replace(/[,()*%_:\\"']/g, " ").replace(/\s+/g, " ").trim();
          // Match text against bio/name AND expand keyword synonyms to category IDs
          const keywordCategoryIds = getMatchingCategoryIds(filters.query.trim());
          const queryIncludesVideoNationwide =
            includeVideoNationwide ||
            (!inPersonOnly && keywordCategoryIds.some((id) => supportsVideoConsultCategory(id)));
          const locationMatches = getMatchingLocationIds(filters.query.trim());
          const locationFilterParts = locationMatches.flatMap((loc) => {
            if (loc.type === "province") {
              return modern
                ? [
                    `search_provincias.cs.{${loc.id}}`,
                    `provincia_id.eq.${loc.id}`,
                    inPersonOnly ? "" : "coverage_country.eq.true",
                    queryIncludesVideoNationwide ? "videoconsulta.eq.true" : "",
                  ].filter(Boolean)
                : [`provincia_id.eq.${loc.id}`];
            }
            return modern
              ? [
                  `search_cantones.cs.{${loc.id}}`,
                  `canton_id.eq.${loc.id}`,
                  `coverage_provincias.cs.{${loc.provinceId}}`,
                  inPersonOnly ? "" : "coverage_country.eq.true",
                  queryIncludesVideoNationwide ? "videoconsulta.eq.true" : "",
                ].filter(Boolean)
              : [`canton_id.eq.${loc.id}`];
          });
          const categoryFilterParts =
            keywordCategoryIds.length > 0 && !filters.categoryId
              ? keywordCategoryIds.flatMap((id) => [
                  `category_id.eq.${id}`,
                  `professions.cs.{${id}}`,
                  serviceCategoryContains(id),
                ])
              : [];
          const appliedStructuredTextFilter = categoryFilterParts.length > 0 && locationFilterParts.length > 0;
          if (appliedStructuredTextFilter) {
            query = query.or(categoryFilterParts.join(","));
            query = query.or(locationFilterParts.join(","));
            // A query like "desarrollo web nicoya guanacaste" should mean:
            // service AND place, while still allowing nationwide videoconsulta
            // providers for compatible services.
          } else if (!q) {
            const parts = [...locationFilterParts];
            parts.push(...categoryFilterParts);
            if (parts.length > 0) {
              query = query.or(parts.join(","));
            }
            // No usable text after sanitizing -> skip the text filter entirely.
          } else {
            const textFilter = `bio.ilike.%${q}%,business_name.ilike.%${q}%`;
            const parts = [textFilter, ...locationFilterParts];
            parts.push(...categoryFilterParts);
            query = query.or(parts.join(","));
          }
        }

        switch (filters.sortBy) {
          case "reviews":
            query = query.order("review_count", { ascending: false });
            break;
          case "priceAsc":
            query = query.order("hourly_rate", { ascending: true, nullsFirst: false });
            break;
          case "priceDesc":
            query = query.order("hourly_rate", { ascending: false, nullsFirst: false });
            break;
          case "newest":
            query = query.order("created_at", { ascending: false });
            break;
          default:
            // No filters / "Mejor calificados": reviewed pros first (best-rated,
            // most reviews), then recently active. JS below keeps unrated pros from
            // being treated like real 0.0 ratings.
            query = query
              .order("rating_avg", { ascending: false })
              .order("review_count", { ascending: false })
              .order("is_verified", { ascending: false })
              .order("created_at", { ascending: false });
        }
        // Public visibility checks happen below after PostgREST returns the rows.
        // Keep enough candidates so an excluded row never consumes a visible
        // professional's place in the ordered result.
        return query.limit(500);
      };

      let { data, error } = await build(true);
      if (error && /is_banned|oculto_del_buscador|search_provincias|search_cantones|coverage_|no_cr_id|certifications|call_phone|public_business_name_only|column/i.test(error.message)) {
        ({ data, error } = await build(false)); // pre-migration fallback
      }
      if (error) throw error;

      let mapped = (data ?? [])
        // Hide soft-disabled accounts (item 17). undefined (pre-migration) -> shown.
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        .filter((row: any) => !row.profiles?.is_disabled)
        // Modern profiles must have at least one active service. Legacy profiles
        // created before services were normalized may still only have
        // category_id/professions; keep those visible until they edit their services.
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        .filter((row: any) => hasActiveService(row.services) || hasLegacyPublicProfession(row.category_id, row.professions, row.services))
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        .map((row: any) => {
          const rowActiveServices = activeServices(row.services);
          const legacyProfessions = (row.professions as string[]) ?? (row.category_id ? [row.category_id] : []);
          const publicProfessions = publicProfessionsFromServices(row.services, legacyProfessions);
          return ({
        id: row.id,
        slug: row.slug,
        fullName: repairVisibleText(row.profiles?.full_name ?? "Profesional"),
        avatarUrl: row.profiles?.avatar_url ? cldThumb(row.profiles.avatar_url, 160) : undefined,
        categoryId: publicProfessions[0] ?? row.category_id ?? "",
        categoryIcon: "",
        professions: publicProfessions,
        // Price now lives ONLY in Servicios - derive the card "Desde" from the
        // services (legacy profile-level pricing/hourly_rate kept as fallback).
        pricing: deriveDisplayPricing(rowActiveServices, row.pricing as ProfessionalCardData["pricing"], row.hourly_rate),
        bio: row.bio,
        whatsapp: row.whatsapp,
        provinceName: row.provincias?.name ?? "",
        cantonName: row.cantones?.name ?? "",
        ratingAvg: Number(row.rating_avg ?? 0),
        reviewCount: row.review_count ?? 0,
        yearsExperience: row.years_experience,
        hourlyRate: row.hourly_rate,
        isVerified: row.is_verified ?? false,
        isFeatured: row.is_featured ?? false,
        isAvailable: row.is_available ?? true,
        businessName: repairVisibleText(row.business_name ?? undefined),
        publicBusinessNameOnly: !!row.business_name && row.public_business_name_only === true,
        workplaces: (row.workplaces as ProfessionalCardData["workplaces"]) ?? [],
        verificationStatus: (row.verification_status as ProfessionalCardData["verificationStatus"]) ?? "pending",
        languages: Array.isArray(row.languages) && row.languages.length > 0 ? row.languages as string[] : ["es"],
        lat: row.lat ?? null,
        lng: row.lng ?? null,
        serviceType: row.service_type ?? null,
        videoconsulta: !!row.videoconsulta,
        portfolioCount: Array.isArray(row.portfolio_urls) ? (row.portfolio_urls as unknown[]).filter((u) => typeof u === "string" && !!u && u !== row.profiles?.avatar_url).length : 0,
        // Case photos only: the profile photo is never repeated in the strip (owner 2026-11-22).
        casePhotos: Array.isArray(row.portfolio_urls) ? (row.portfolio_urls as unknown[]).filter((u): u is string => typeof u === "string" && !!u && u !== row.profiles?.avatar_url).slice(0, CARD_CASE_PHOTOS).map((u) => r2Thumb(u, 360)) : undefined,
        certificationCount: Array.isArray(row.certifications) ? row.certifications.length : 0,
        insuranceNetworks: (row.insurance_networks as string[]) ?? [],
        coverage: buildCoverage(row),
        allowPhoneCall: row.allow_phone_call ?? false,
        profileId: row.profile_id ?? undefined,
        callPhone: row.call_phone ?? undefined,
        services: rowActiveServices,
          });
        });

      const requestedCategoryIds = new Set<string>();
      if (filters.categoryId && filters.categoryId !== "todas") requestedCategoryIds.add(filters.categoryId);
      for (const id of filters.categoryIds ?? []) requestedCategoryIds.add(id);
      if (filters.query) {
        for (const id of getMatchingCategoryIds(filters.query.trim())) for (const same of serviceIdsFor(id)) requestedCategoryIds.add(same);
      }
      if (requestedCategoryIds.size > 0) {
        mapped = mapped.filter((p) => (p.professions ?? []).some((id) => requestedCategoryIds.has(id)));
      }

      if (selectedLanguageIds.length > 0) {
        const wanted = new Set(
          selectedLanguageIds.flatMap((id) => languageSearchValues(id)).map((value) => normalizeText(value)),
        );
        mapped = mapped.filter((p) => (p.languages ?? []).some((language) => wanted.has(normalizeText(language))));
      }

      if (selectedInsurerIds.length > 0) {
        mapped = mapped.filter((p) => (p.insuranceNetworks ?? []).some((id) => selectedInsurerIds.includes(id)));
      }

      if (filters.priceType || selectedPriceUnits.length > 0) {
        mapped = mapped.filter((p) => serviceMatchesPriceFilters(
          p.services,
          filters.priceType,
          selectedPriceUnits,
          requestedCategoryIds,
        ));
      }

      if (!filters.sortBy || filters.sortBy === "rating") {
        // Ranking neutrality (F0, /como-ordenamos): ties keep the query order; no paid or featured boost.
        mapped.sort((a, b) => compareByRating(a, b));
      }

      if (filters.sortBy === "priceAsc" || filters.sortBy === "priceDesc") {
        mapped.sort((a, b) => {
          const pa = primaryPriceAmount(a);
          const pb = primaryPriceAmount(b);
          const aHasPrice = pa != null;
          const bHasPrice = pb != null;
          if (aHasPrice && bHasPrice) return (filters.sortBy === "priceDesc" ? pb - pa : pa - pb) || compareByRating(a, b);
          if (aHasPrice) return -1;
          if (bHasPrice) return 1;
          return compareByRating(a, b);
        });
      }

      // "Cerca de mí" is a real location filter: exact professional pins or
      // exact workplace pins inside a short radius count first. For video-compatible
      // services, keep nationwide videoconsulta pros as remote results after that.
      if (mapped.length > 0) {
        try {
          const { data: follows } = await supabase
            .from("professional_follows")
            .select("professional_id")
            .in("professional_id", mapped.map((p) => p.id));
          const counts = new Map<string, number>();
          for (const row of follows ?? []) {
            const id = (row as { professional_id?: string }).professional_id;
            if (id) counts.set(id, (counts.get(id) ?? 0) + 1);
          }
          mapped = mapped.map((p) => ({ ...p, followerCount: counts.get(p.id) ?? 0 }));
        } catch {
          mapped = mapped.map((p) => ({ ...p, followerCount: 0 }));
        }
        mapped = mapped.map(withAdvertisingDemoStats);
      }

      if (typeof filters.nearLat === "number" && typeof filters.nearLng === "number") {
        const { nearLat, nearLng } = filters;
        const administrativeAreaActive =
          (!!filters.provinceId && filters.provinceId !== "todas") ||
          (!!filters.cantonId && filters.cantonId !== "todos");
        const includeVideoNationwideForNear =
          !inPersonOnly &&
          (videoOnly ||
            (!!filters.categoryId && filters.categoryId !== "todas" && supportsVideoConsultCategory(filters.categoryId)));
        const distOfExactPin = (p: ProfessionalCardData): number => {
          const distances: number[] = [];
          for (const wp of p.workplaces ?? []) {
            if (isExactWorkplacePin(wp)) {
              distances.push(haversineKm(nearLat, nearLng, wp.lat as number, wp.lng as number));
            }
          }
          return distances.length ? Math.min(...distances) : Number.POSITIVE_INFINITY;
        };
        const context=nearbyContext(nearLat,nearLng);
        if (!administrativeAreaActive) {
          mapped = mapped.filter((p) => context
            ? Number.isFinite(nearbyRank(p,context)[0]) || (includeVideoNationwideForNear && p.videoconsulta)
            : distOfExactPin(p)<=NEAR_ME_RADIUS_KM || (includeVideoNationwideForNear && p.videoconsulta));
        }
        if (filters.sortBy === "cercania") mapped.sort((a,b)=>{
          if(context)return compareNearby(nearbyRank(a,context),nearbyRank(b,context))||compareByRating(a,b);
          const da=distOfExactPin(a),db=distOfExactPin(b);
          return (da===db?0:da<db?-1:1)||compareByRating(a,b);
        });
      }

      // "Buscar en esta área" - keep only pros whose exact pin/workplace falls
      // within the map's visible viewport. A broad canton/province coverage zone
      // is not precise enough for a zoomed-in map rectangle.
      if (filters.bounds) {
        const b = filters.bounds;
        const includeVideoNationwideForBounds =
          !inPersonOnly &&
          (videoOnly ||
            (!!filters.categoryId && filters.categoryId !== "todas" && supportsVideoConsultCategory(filters.categoryId)));
        const within = (lat: number, lng: number) => lat <= b.north && lat >= b.south && lng <= b.east && lng >= b.west;
        return mapped.filter((p) => {
          if ((p.workplaces ?? []).some((w) => isExactWorkplacePin(w) && within(w.lat as number, w.lng as number))) return true;
          return includeVideoNationwideForBounds && (p.videoconsulta || !!p.coverage?.country);
        });
      }

      return mapped;
    } catch (err) {
      console.error("[searchProfessionals] Supabase error:", err);
      // Thrown, so no cache keeps it as an empty result (unstable_cache never stores a rejection).
      markDegradedRender("search-professionals");
      throw err;
    }
  }

  // No fake/seed fallback - only real professionals are ever listed.
  return [];
}

// ---------------------------------------------------------------------------
// Real zone coverage (home "Encuentra profesionales en tu zona")
// ---------------------------------------------------------------------------
// Returns, per province id, the set of cantón ids that GENUINELY have at least
// one listed professional - mirroring /buscar search semantics so a clicked
// zone never lands on an empty result. NO fabricated counts: a province with no
// professionals returns an empty list, and the UI then hides the count / shows
// an honest empty state. Best-effort + column-fallback so it never breaks home.
export type ZoneCoverage = {
  /** province id -> covered cantón ids (deduped). Empty array = no coverage yet. */
  byProvince: Record<string, string[]>;
  /** True if ANY professional covers the whole country (every zone then matches). */
  countryWide: boolean;
  /** The query failed or timed out: nothing is known, which is not the same as no coverage. */
  failed?: boolean;
};
const NO_COVERAGE = "cobertura vacía";

// La cobertura por zona recorre a TODOS los profesionales, y la portada la pedía
// entera en cada visita: era lo que más alargaba la espera (y la pantalla de
// carga) antes de ver la portada. Cambia cuando alguien se registra o mueve su
// zona, así que diez minutos de retraso no se notan. Un resultado vacío NO se
// guarda: si la base falló, la próxima visita vuelve a intentar.
const COBERTURA_CACHE_SECONDS = 600;
const getZoneCoverageCached = cleanCache(
  async () => {
    const cobertura = await getZoneCoverageUncached();
    if (!cobertura.countryWide && Object.keys(cobertura.byProvince).length === 0) throw new Error(NO_COVERAGE);
    return cobertura;
  },
  ["home-zone-coverage-v1"],
  { revalidate: COBERTURA_CACHE_SECONDS },
);

export async function getZoneCoverage(): Promise<ZoneCoverage> {
  try {
    return await getZoneCoverageCached();
  } catch (error) {
    if (error instanceof Error && error.message === NO_COVERAGE) return { byProvince: {}, countryWide: false };
    // Includes the 4 s limit below, which fires before any fetch fails: this home is not one for the page cache to keep.
    markDegradedRender("zone-coverage");
    return { byProvince: {}, countryWide: false, failed: true };
  }
}

async function getZoneCoverageUncached(): Promise<ZoneCoverage> {
  const empty: ZoneCoverage = { byProvince: {}, countryWide: false };
  if (!SUPABASE_CONFIGURED) return empty;
  try {
    const supabase = createAdminClient();

    const select = (modern: boolean) =>
      supabase
        .from("professionals")
        .select(
          `provincia_id, canton_id${modern ? ", search_provincias, search_cantones, coverage_provincias, coverage_country, is_banned" : ""}, verification_status, profiles(is_disabled)`
        );

    let res = await withPromiseTimeout(
      select(true).eq("is_banned", false).eq("oculto_del_buscador", false).neq("verification_status", "rejected"),
      4_000,
      "home-zone-coverage-timeout",
    );
    if (res.error && /is_banned|oculto_del_buscador|search_|coverage_|column/i.test(res.error.message)) {
      res = await withPromiseTimeout(
        select(false).neq("verification_status", "rejected"),
        4_000,
        "home-zone-coverage-fallback-timeout",
      );
    }
    if (res.error || !res.data) throw new Error(res.error?.message ?? "zone-coverage-no-data");

    const byProvince: Record<string, Set<string>> = {};
    let countryWide = false;
    const add = (prov?: string | null, canton?: string | null) => {
      if (!prov) return;
      (byProvince[prov] ??= new Set<string>());
      if (canton) byProvince[prov].add(canton);
    };

    for (const row of res.data as unknown as Record<string, unknown>[]) {
      if ((row.profiles as { is_disabled?: boolean } | null)?.is_disabled) continue;

      add(row.provincia_id as string, row.canton_id as string);

      const searchProvs = Array.isArray(row.search_provincias) ? (row.search_provincias as string[]) : [];
      const searchCants = Array.isArray(row.search_cantones) ? (row.search_cantones as string[]) : [];
      for (const p of searchProvs) add(p, null);
      for (const c of searchCants) {
        const prov = getProvinceById((c.split("-")[0] as string) || "")?.id ?? c.split("-")[0];
        add(prov, c);
      }

      // Whole-province coverage -> every cantón in that province genuinely matches.
      const covProvs = Array.isArray(row.coverage_provincias) ? (row.coverage_provincias as string[]) : [];
      for (const pid of covProvs) {
        const prov = getProvinceById(pid);
        if (prov) prov.cantons.forEach((ct) => add(prov.id, ct.id));
      }

      if (row.coverage_country) countryWide = true;
    }

    return {
      byProvince: Object.fromEntries(Object.entries(byProvince).map(([k, v]) => [k, [...v]])),
      countryWide,
    };
  } catch (err) {
    console.error("[getZoneCoverage] Supabase error:", err);
    throw err;
  }
}

// ---------------------------------------------------------------------------
// Single professional by slug
// ---------------------------------------------------------------------------

// La ficha pública cuesta siete consultas (la principal con todas sus reseñas,
// más seis de una sola columna). Sin caché, cada visita —y cada rastreador—
// las repetía. Los datos de un perfil cambian poco: cinco minutos de retraso
// son invisibles para quien mira y ahorran casi todo el tráfico.
const PERFIL_CACHE_SECONDS = 300;

// Una sola vez por petición: los metadatos (layout) y la página la piden los
// dos, y cada llamada eran viajes a la base (cache de React = por petición).
export const getProfessionalBySlug = cache(getProfessionalBySlugEnVivo);

async function getProfessionalBySlugEnVivo(slug: string): Promise<ProfessionalDetail | null> {
  const pro = await cachedProfessional(slug);
  if (!pro) return null;

  // Una suspensión lo saca de la búsqueda, del mapa y del sitemap, pero la ficha
  // seguía abriendo por enlace directo —el que la tenía guardada, o llegó por
  // Google— y ahí el baneo no servía de nada. La suspensión se consulta FUERA de
  // la caché de la ficha: si esperara al recálculo, el perfil suspendido seguiría
  // visible hasta media hora después de suspenderlo.
  //
  // El correo se consulta solo con sesión; nunca se prueba una columna
  // protegida en cada visita anónima para después ignorar el error.
  const suspendido = (async () => {
    try {
      const { createPublicClient } = await import("@/lib/supabase/server");
      const publico = await createPublicClient();
      const { data: estado, error } = await publico
        .from("professionals")
        .select("is_banned")
        .eq("id", pro.id)
        .maybeSingle();
      return !error && !!(estado as { is_banned?: boolean | null } | null)?.is_banned;
    } catch {
      /* columna ausente o base sin responder: la ficha se comporta como siempre */
      return false;
    }
  })();
  // La ficha guardada en caché es la que ve cualquiera. El correo de contacto
  // solo está permitido para quien inició sesión, así que se pide aparte: si no
  // hay sesión la consulta no devuelve nada y la ficha se queda como está.
  const correo = (async () => {
    try {
      const { createClient } = await import("@/lib/supabase/server");
      const supabase = await createClient();
      // getSession skips the check for anonymous visitors; the identity is confirmed before the server reads the column.
      const { data: session } = await supabase.auth.getSession();
      if (!session.session || !(await safeGetUser(supabase))) return null;
      const { data } = await createAdminClient()
        .from("professionals")
        .select("contact_email")
        .eq("id", pro.id)
        .maybeSingle();
      return (data as { contact_email?: string | null } | null)?.contact_email ?? null;
    } catch {
      /* sin sesión o sin permiso: la ficha pública ya está completa */
      return null;
    }
  })();
  const archivoCv = (async () => {
    try {
      const { createPublicClient } = await import("@/lib/supabase/server");
      const publico = await createPublicClient();
      const [archivo, delPanel] = await Promise.all([
        publico.from("professional_cv_files").select("professional_id").eq("professional_id", pro.id).eq("visible", true).maybeSingle(),
        // Un CV del panel elegido como público (20-nov-2026); sin la función
        // (antes de la migración 291) simplemente no cuenta.
        publico.rpc("has_public_cv_document", { p_professional: pro.id }),
      ]);
      return (!archivo.error && !!archivo.data) || (!delPanel.error && delPanel.data === true);
    } catch { return false; }
  })();
  const formacionActual = (async () => {
    try {
      const { createPublicClient } = await import("@/lib/supabase/server");
      const publico = await createPublicClient();
      const { data, error } = await publico.from("professionals").select("cv_profile, certifications, workplaces").eq("id", pro.id).maybeSingle();
      if (error || !data) return { cvProfile: normalizeCv(null), certifications: pro.certifications, workplaces: [] };
      return { workplaces: Array.isArray(data.workplaces) ? data.workplaces as ProfessionalCardData["workplaces"] : [], cvProfile: normalizeCv(data.cv_profile), certifications: Array.isArray(data.certifications) ? data.certifications as Certification[] : [] };
    } catch { return { cvProfile: normalizeCv(null), certifications: pro.certifications, workplaces: [] }; }
  })();
  const [estaSuspendido, contactEmail, hasCvFile, formacion] = await Promise.all([suspendido, correo, archivoCv, formacionActual]);
  if (estaSuspendido) return null;
  return { ...pro, ...formacion, hasCvFile, ...(contactEmail ? { contactEmail } : {}) };
}

async function getProfessionalBySlugUncached(
  slug: string
): Promise<ProfessionalDetail | null> {
  if (SUPABASE_CONFIGURED) {
    try {
      // Visitante anónimo a propósito: esta función vive dentro de
      // `unstable_cache` y leer cookies ahí rompe la ficha entera. El correo de
      // contacto, que solo ve quien tiene sesión, se consulta fuera de la caché.
      const { createPublicClient } = await import("@/lib/supabase/server");
      const supabase = await createPublicClient();
      const normalizedSlug = (() => {
        try {
          return decodeURIComponent(slug);
        } catch {
          return slug;
        }
      })().trim().toLowerCase();

      // Use LEFT joins (not !inner) so missing categories/provincias/cantones
      // rows don't silently drop the professional from results.
      // reviews has two foreign keys to profiles (client_id and moderated_by).
      // Keep the author relationship explicit or PostgREST rejects the whole
      // professional query as ambiguous and the UI falls back to "not found".
      const detailSelect = (withBusinessNameOnly: boolean) => `id, profile_id, slug, hourly_rate, is_verified, is_featured, is_available,
           rating_avg, review_count, bio, years_experience, portfolio_urls,
           category_id, professions, pricing, services, languages, business_name${withBusinessNameOnly ? ", public_business_name_only" : ""}, workplaces, verification_status, insurance_networks, lat, lng, service_type, videoconsulta,
           profiles(full_name, avatar_url),
           provincias(id, name),
           cantones(id, name),
           reviews(id, rating, comment, created_at, profiles!reviews_client_id_fkey(full_name, avatar_url))`;

      async function fetchBySlug(select: string) {
        let { data, error } = await supabase
          .from("professionals")
          .select(select)
          .eq("slug", normalizedSlug)
          .maybeSingle();

        // Historical business/personal links remain valid after a trade-name
        // change. Public RLS still decides whether the destination is visible.
        if (!data && !error) {
          const aliases = await supabase.from("professional_slug_aliases")
            .select("professional_id").eq("slug", normalizedSlug).limit(2);
          if (!aliases.error && (aliases.data?.length ?? 0) > 1) return { data: null, error: null };
          if (!aliases.error && aliases.data?.length === 1) {
            ({ data, error } = await supabase.from("professionals").select(select)
              .eq("id", aliases.data[0].professional_id).maybeSingle());
          }
        }

        // Enlace corto: "nombre-apellido" sin el sufijo aleatorio del slug.
        // Solo cuenta como candidato el slug que es exactamente el nombre + un
        // sufijo de 8 caracteres (así "juan-perez" no se confunde con
        // "juan-perez-lopez-ab12cd34"), y solo resuelve si hay uno.
        if (!data && !error) {
          const porNombre = await supabase
            .from("professionals")
            .select(select)
            .ilike("slug", `${normalizedSlug}-%`)
            .limit(20);
          const exacto = new RegExp(`^${normalizedSlug.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}-[a-z0-9]{8}$`);
          // eslint-disable-next-line @typescript-eslint/no-explicit-any
          const filas = (porNombre.data ?? []) as any[];
          const candidatos = filas.filter((row) => exacto.test(String(row?.slug ?? "")));
          if (!porNombre.error && candidatos.length === 1) {
            data = candidatos[0];
          }
        }

        if (!data && !error) {
          const suffix = normalizedSlug.split("-").filter(Boolean).at(-1);
          if (suffix && suffix.length >= 6) {
            const fallback = await supabase
              .from("professionals")
              .select(select)
              .ilike("slug", `%-${suffix}`)
              .limit(2);
            if (fallback.error) {
              error = fallback.error;
            } else if ((fallback.data ?? []).length === 1) {
              data = fallback.data![0];
            }
          }
        }

        return { data, error };
      }

      let { data: pro, error } = await fetchBySlug(detailSelect(true));
      if (error && /public_business_name_only|column|schema cache|PGRST204|permission denied|42501/i.test(`${error.code ?? ""} ${error.message}`)) {
        ({ data: pro, error } = await fetchBySlug(detailSelect(false)));
      }

      if (error) throw error;
      // Un slug que no existe no es un error: es un 404 normal (bots que
      // prueban rutas, enlaces viejos). Antes se registraba como «Supabase
      // error» y ensuciaba los registros de Cloudflare (6-oct-2026).
      if (!pro) return null;
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const proRow = pro as any;

      // These are public columns. One read on a cold profile instead of five
      // single-column round trips; keep the old-schema fallback only on error.
      // Contact columns are read by the server only (migration 781); the callers decide what each viewer receives.
      const [extras, contactResult] = await Promise.all([
        supabase.from("professionals")
          .select("portfolio_items, allow_phone_call, coverage_areas, coverage_provincias, coverage_country, certifications, cv_profile, social_links")
          .eq("id", proRow.id).maybeSingle(),
        createAdminClient().from("professionals").select("whatsapp, call_phone").eq("id", proRow.id).maybeSingle(),
      ]);
      if (contactResult.error) throw contactResult.error;
      const contactRow = contactResult.data as { whatsapp?: string | null; call_phone?: string | null } | null;
      async function profileExtras(columns: string) {
        if (!extras.error) return { data: extras.data };
        return supabase.from("professionals").select(columns).eq("id", proRow.id).maybeSingle();
      }

      // Tagged casos-de-éxito + phone-call opt-in + coverage. Best-effort:
      // the grouped read falls back on old schemas without breaking the profile.
      let portfolioItems: PortfolioItem[] = [];
      try {
        const { data: pi } = await profileExtras("portfolio_items");
        if (pi && Array.isArray((pi as { portfolio_items?: PortfolioItem[] }).portfolio_items)) {
          portfolioItems = (pi as { portfolio_items: PortfolioItem[] }).portfolio_items;
        }
      } catch { /* column not migrated yet */ }
      let allowPhoneCall = false;
      let coverage = { country: false, provincias: [] as string[], cantones: [] as string[] };
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      let certifications: any[] = [];
      try {
        const { data: extra } = await profileExtras("allow_phone_call, coverage_areas, coverage_provincias, coverage_country");
        if (extra) {
          allowPhoneCall = !!(extra as { allow_phone_call?: boolean }).allow_phone_call;
          coverage = buildCoverage(extra);
        }
      } catch { /* columns not migrated yet */ }
      try {
        const { data: certRow } = await profileExtras("certifications");
        if (certRow && Array.isArray((certRow as { certifications?: unknown[] }).certifications)) {
          certifications = (certRow as { certifications: unknown[] }).certifications;
        }
      } catch { /* column not migrated yet */ }
      const { data: cvRow } = await profileExtras("cv_profile");
      const cvProfile = normalizeCv((cvRow as { cv_profile?: unknown } | null)?.cv_profile);
      const callPhone = contactRow?.call_phone ?? undefined;
      // Optional social links (URLs only). Best-effort so an unmigrated DB doesn't 500.
      let socialLinks: SocialLinks | undefined;
      try {
        const { data: slRow } = await profileExtras("social_links");
        const raw = (slRow as { social_links?: SocialLinks } | null)?.social_links;
        if (raw && typeof raw === "object") socialLinks = raw;
      } catch { /* column not migrated yet */ }
      if (portfolioItems.length === 0) {
        portfolioItems = (proRow.portfolio_urls ?? []).map((url: string) => ({ url }));
      }

      // Job-title snapshot per review (best-effort; column from migration 036) so
      // each review shows which job it belongs to. (Edited timestamps are NOT
      // surfaced publicly - only the author sees that, item 4.)
      const reviewContextMap: Record<string, { title: string | null; source: Review["source"] }> = {};
      let visibleReviewIds: Set<string> | null = null;
      try {
        const { data: rj, error: reviewContextError } = await supabase
          .from("reviews")
          .select("id, job_title, project_id, whatsapp_contact_id, moderation_status")
          .eq("professional_id", proRow.id);
        if (reviewContextError) throw reviewContextError;
        visibleReviewIds = new Set<string>();
        for (const r of (rj ?? []) as { id: string; job_title?: string | null; project_id?: string | null; whatsapp_contact_id?: string | null; moderation_status?: string | null }[]) {
          if (r.moderation_status !== "published") continue;
          visibleReviewIds.add(r.id);
          reviewContextMap[r.id] = {
            title: r.job_title ?? null,
            source: r.project_id ? "verified" : r.whatsapp_contact_id ? "contact" : "direct",
          };
        }
      } catch { /* column not migrated yet */ }

      /* eslint-disable @typescript-eslint/no-explicit-any */
      const reviews: Review[] = ((proRow.reviews as any[]) ?? [])
        .filter((r: any) => !visibleReviewIds || visibleReviewIds.has(r.id))
        .map((r: any) => ({
        id: r.id,
        jobTitle: reviewContextMap[r.id]?.title ?? null,
        source: reviewContextMap[r.id]?.source ?? "direct",
        clientName: repairVisibleText(r.profiles?.full_name ?? "Cliente"),
        clientAvatarUrl: r.profiles?.avatar_url,
        rating: r.rating,
        comment: repairVisibleText(r.comment),
        createdAt: r.created_at,
      }));
      const rawServices = proRow.services as ProService[] | undefined;
      const visibleServices = activeServices(rawServices);
      const legacyProfessions = (proRow.professions as string[]) ?? (proRow.category_id ? [proRow.category_id] : []);
      const publicProfessions = publicProfessionsFromServices(rawServices, legacyProfessions);
      let followerCount = 0;
      try {
        const { count } = await supabase
          .from("professional_follows")
          .select("id", { count: "exact", head: true })
          .eq("professional_id", proRow.id);
        followerCount = count ?? 0;
      } catch { /* table not migrated yet */ }

      return withAdvertisingDemoStats({
        id: proRow.id,
        slug: proRow.slug,
        fullName: repairVisibleText((proRow.profiles as any)?.full_name ?? "Profesional"),
        avatarUrl: (proRow.profiles as any)?.avatar_url ? cldThumb((proRow.profiles as any).avatar_url, 160) : undefined,
        // category_id is a plain text column - no join needed
        categoryId: publicProfessions[0] ?? proRow.category_id ?? "",
        categoryIcon: "",
        professions: publicProfessions,
        // Price derived from Servicios (single source), legacy fields as fallback.
        pricing: deriveDisplayPricing(visibleServices, proRow.pricing as ProfessionalCardData["pricing"], proRow.hourly_rate),
        bio: proRow.bio,
        whatsapp: contactRow?.whatsapp ?? "",
        provinceName: (proRow.provincias as any)?.name ?? "",
        cantonName: (proRow.cantones as any)?.name ?? "",
        // The summary never disagrees with the list (owner 2026-12-11: «1 reseña» over «Aún no hay reseñas»): when the
        // published reviews were read, they are the count and the average; the stored columns are only a fallback.
        ratingAvg: visibleReviewIds ? (reviews.length ? Math.round(reviews.reduce((n, r) => n + Number(r.rating || 0), 0) / reviews.length * 10) / 10 : 0) : Number(proRow.rating_avg ?? 0),
        reviewCount: visibleReviewIds ? reviews.length : proRow.review_count ?? 0,
        followerCount,
        yearsExperience: proRow.years_experience,
        hourlyRate: proRow.hourly_rate,
        isVerified: proRow.is_verified ?? false,
        isFeatured: proRow.is_featured ?? false,
        isAvailable: proRow.is_available ?? true,
        lat: proRow.lat ?? null,
        lng: proRow.lng ?? null,
        serviceType: proRow.service_type ?? null,
        videoconsulta: !!proRow.videoconsulta,
        portfolioUrls: proRow.portfolio_urls ?? [],
        portfolioItems,
        allowPhoneCall,
        coverage,
        reviews,
        services: visibleServices,
        languages: Array.isArray(proRow.languages) && proRow.languages.length > 0 ? proRow.languages as string[] : ["es"],
        businessName: repairVisibleText((proRow.business_name as string) ?? undefined),
        publicBusinessNameOnly: !!proRow.business_name && proRow.public_business_name_only === true,
        workplaces: (proRow.workplaces as ProfessionalCardData["workplaces"]) ?? [],
        verificationStatus: (proRow.verification_status as ProfessionalCardData["verificationStatus"]) ?? "pending",
        insuranceNetworks: (proRow.insurance_networks as string[]) ?? [],
        certifications: certifications as Certification[],
        cvProfile,
        profileId: proRow.profile_id ?? undefined,
        callPhone,
        socialLinks,
      });
      /* eslint-enable @typescript-eslint/no-explicit-any */
    } catch (err) {
      console.error("[getProfessionalBySlug] Supabase error:", err);
      // null means «there is no such profile»; a failed read throws, so nothing says «not found» and nothing is cached.
      throw err;
    }
  }

  // No fake/seed fallback.
  return null;
}

/** La ficha en caché, sin las comprobaciones en vivo: solo para saber su id
 *  y adelantar otras consultas en paralelo (ver la página del perfil). */
export const fichaEnCache = cache((slug: string) => cachedProfessional(slug));

const getProfessionalBySlugCached = cleanCache(
  (slug: string, revision: string) => { void revision; return getProfessionalBySlugUncached(slug); },
  ["public-professional-detail-v2"],
  { revalidate: PERFIL_CACHE_SECONDS, tags: ["public-professionals"] },
);


async function cachedProfessional(slug: string) {
  const revision = await professionalRevision();
  return revision === null ? getProfessionalBySlugUncached(slug) : getProfessionalBySlugCached(slug, revision);
}
