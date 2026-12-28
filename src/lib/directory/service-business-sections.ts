import { canonicalServiceId } from "@/lib/data/service-id-aliases";
// Owner decision 2026-12-03: under a service category (/servicios/plomeria) the businesses that offer that service appear in
// the SAME list as the professionals. Businesses carry no service tag, so the link is this small, reviewed map:
//  - direct: the category IS what the section lists (a barber shop, a vet, a workshop): the section's businesses qualify, with
//    or without the category word in their name.
//  - related: a business that sells or does the work but is not the same trade (a hardware store for plumbing): it qualifies
//    only when its own text names the service.
// Order is never by payment or sponsorship: it is the section search's own order (relevance, then proximity/rating).
export type CategoryBusinessLink = { section: string; direct: boolean;
  /** The word those businesses carry in their name, when the label of the service is longer than what they write («Polarizado Díaz», not «Aire acondicionado automotriz»). */ text?: string };

/**
 * SINGLE SOURCE OF TRUTH (owner 2026-12-07, "una sola lista"): service categories of the old model whose providers ARE a
 * business people visit (a restaurant, a vet, a pharmacy). Those providers belong to the business-profile model: a search
 * of the section lists them together with the places, deduplicated and ranked by one rule (rankSectionEntries in
 * ranking.ts), and scripts/directory/migrate-legacy-businesses.mjs turns each one into a place (migration 670). `vertical`
 * is dir_verticals.id and `kind` the place subtype it gets (place-verticals.ts). Never rename a category id here
 * (AGENTS.md: ids keep their professionals). Trades done for the client (cakes to order, grooming, pet sitting) are NOT
 * here: they stay services and only link to a section in CATEGORY_LINKS below.
 */
export type LegacyBusinessCategory = {
  section: string;
  vertical: string;
  kind?: string;
  /** Taxonomy 2026-12-09 (step 5): the category is ONE subcategory of the section, so its page lists only that subtype
   *  (`kind` or `cuisine`, the section's own filters). Without it, the page lists the whole section as before. */
  filter?: { kind?: string; cuisine?: string };
};
export const LEGACY_BUSINESS_CATEGORIES: Readonly<Record<string, LegacyBusinessCategory>> = {
  restaurantes_comida: { section: "restaurantes", vertical: "restaurant" },
  cafeterias: { section: "cafes", vertical: "cafe_bar", kind: "cafe", filter: { kind: "cafe" } },
  panaderia: { section: "cafes", vertical: "cafe_bar", kind: "bakery", filter: { kind: "bakery" } },
  farmacias: { section: "farmacias", vertical: "pharmacy" },
  gasolineras: { section: "gasolineras", vertical: "fuel" },
  supermercados_minisuper: { section: "supermercados", vertical: "grocery" },
  ferreterias: { section: "ferreterias", vertical: "hardware", kind: "hardware" },
  carnicerias_verdulerias: { section: "mercados-y-carnicerias", vertical: "food_shop", kind: "butcher", filter: { kind: "butcher" } },
  papelerias_librerias: { section: "tiendas", vertical: "retail", kind: "stationery", filter: { kind: "stationery" } },
  tiendas_mascotas: { section: "veterinarias", vertical: "vet_pets", kind: "pet_shop", filter: { kind: "pet_shop" } },
  veterinaria: { section: "veterinarias", vertical: "vet_pets", kind: "veterinary", filter: { kind: "veterinary" } },
  optica_lentes: { section: "salud", vertical: "health", kind: "optician", filter: { kind: "optician" } },
  // Taxonomy 2026-12-09 (step 5, owner OK). Duplicate ids of the business categories above (service-id-aliases.ts sends
  // their pages to the live id; their providers still count as businesses of the section).
  cafeteria: { section: "cafes", vertical: "cafe_bar", kind: "cafe", filter: { kind: "cafe" } },
  farmacia: { section: "farmacias", vertical: "pharmacy" },
  gasolinera: { section: "gasolineras", vertical: "fuel" },
  gimnasio: { section: "gimnasios", vertical: "fitness", kind: "gym", filter: { kind: "gym" } },
  // Lodging types and cuisines that were services: each one points to its directory subcategory. Ids never change;
  // «airbnb» is labelled «Casas y apartamentos por días» (no platform names, migration 700).
  hotel: { section: "hospedaje", vertical: "lodging", kind: "hotel", filter: { kind: "hotel" } },
  hostel: { section: "hospedaje", vertical: "lodging", kind: "hostel", filter: { kind: "hostel" } },
  cabina: { section: "hospedaje", vertical: "lodging", kind: "cabins", filter: { kind: "cabins" } },
  airbnb: { section: "hospedaje", vertical: "lodging", kind: "vacation_rental", filter: { kind: "vacation_rental" } },
  pizzeria: { section: "restaurantes", vertical: "restaurant", filter: { cuisine: "pizza" } },
  mariscos: { section: "restaurantes", vertical: "restaurant", filter: { cuisine: "mariscos" } },
  comida_asiatica: { section: "restaurantes", vertical: "restaurant", filter: { cuisine: "asiatica" } },
  comida_rapida: { section: "restaurantes", vertical: "restaurant", filter: { cuisine: "comida-rapida" } },
};

/** The business category of a provider: its MAIN category when it is a business (other professions never count), or null. */
export function legacyBusinessCategory(categoryId: string | null | undefined): string | null {
  return categoryId && LEGACY_BUSINESS_CATEGORIES[categoryId] ? categoryId : null;
}

/** The service id IS a business type (a restaurant, a vet), itself or through its live id (alquiler_vacacional → airbnb). */
export const isBusinessServiceId = (id: string): boolean => !!(LEGACY_BUSINESS_CATEGORIES[id] ?? LEGACY_BUSINESS_CATEGORIES[canonicalServiceId(id)]);

/**
 * The business ids listed by a section page with these filters: all of the section's without a type filter; with one, only
 * those of that type (/cafes?kind=bakery → panaderia). A type the old id does not say (a restaurant's cuisine) never matches.
 */
export function businessIdsForView(section: string, filters: { kind?: string; cuisine?: string; soda?: string } = {}): string[] {
  const list = (v?: string) => (v ?? "").split(",").filter(Boolean);
  const kinds = list(filters.kind), cuisines = list(filters.cuisine);
  if (filters.soda === "1" || filters.soda === "true") return [];
  return Object.entries(LEGACY_BUSINESS_CATEGORIES)
    .filter(([, v]) => v.section === section && (!kinds.length || (!!v.kind && kinds.includes(v.kind))) && (!cuisines.length || (!!v.filter?.cuisine && cuisines.includes(v.filter.cuisine))))
    .map(([id]) => id);
}

/** Old-model categories whose providers are listed inside a section ("veterinarias" → veterinaria, tiendas_mascotas). */
export function legacyCategoriesForSection(section: string): string[] {
  return Object.entries(LEGACY_BUSINESS_CATEGORIES).filter(([, v]) => v.section === section).map(([id]) => id);
}

/** The subtype filter of a business category that is one subcategory of its section (hotel → kind hotel), or null. */
export function sectionFilterForCategory(categoryId: string | null | undefined): { kind?: string; cuisine?: string } | null {
  return (categoryId && LEGACY_BUSINESS_CATEGORIES[categoryId]?.filter) || null;
}

/** The section a service category page becomes when its providers are businesses (business categories only). */
export function sectionForCategory(categoryId: string | null | undefined): string | null {
  return (categoryId && LEGACY_BUSINESS_CATEGORIES[categoryId]?.section) || null;
}

// A whole GROUP is never the same trade as a section (2026-12-27): «Mudanzas» and «Fletes» are filed under Automotriz, and with `direct` there every
// workshop and spare-parts shop of the town was listed, and counted, as a mover. Through its group a business qualifies only when its own text names the
// service; the trades that ARE a type of business have their row in the tree (mergedRowOfService: mechanics, tyres, hairdressers) and show that type.
const GROUP_LINKS: Record<string, CategoryBusinessLink[]> = {
  hogar: [{ section: "ferreterias", direct: false }],
  jardin: [{ section: "ferreterias", direct: false }],
  tecnologia: [{ section: "tiendas", direct: false }],
  belleza: [{ section: "belleza", direct: false }],
  automotriz: [{ section: "talleres", direct: false }],
  turismo: [{ section: "tours", direct: false }, { section: "hospedaje", direct: false }],
  educacion: [{ section: "educacion", direct: false }],
  salud: [{ section: "salud", direct: false }],
};

const CATEGORY_LINKS: Record<string, CategoryBusinessLink[]> = {
  // Every business category links to its own section (derived: never listed twice).
  ...Object.fromEntries(Object.entries(LEGACY_BUSINESS_CATEGORIES).map(([id, v]) => [id, [{ section: v.section, direct: true }]])),
  panaderias: [{ section: "cafes", direct: false }],
  peluqueria_canina: [{ section: "veterinarias", direct: true }],
  cuido_mascotas: [{ section: "veterinarias", direct: false }],
  entrenamiento_personal: [{ section: "gimnasios", direct: false }],
  entrenamiento_deportivo: [{ section: "gimnasios", direct: false }],
  odontologia: [{ section: "salud", direct: true }],
  ortodoncia: [{ section: "salud", direct: true }],
  pediatria: [{ section: "salud", direct: true }],
  optometria: [{ section: "salud", direct: true }],
  laboratorio_clinico: [{ section: "salud", direct: true }],
  psicologia: [{ section: "salud", direct: true }],
  fisioterapia: [{ section: "salud", direct: true }],
  lavado_vehiculos: [{ section: "lavacar", direct: true }],
  detailing: [{ section: "lavacar", direct: false, text: "detailing" }],
  unhas: [{ section: "belleza", direct: false, text: "uñas" }],
  aire_acondicionado_automotriz: [{ section: "talleres", direct: false, text: "aire acondicionado" }],
  alarmas_para_vehiculos: [{ section: "talleres", direct: false, text: "alarmas" }],
  electricidad_automotriz: [{ section: "talleres", direct: false, text: "eléctrico" }],
  tapiceria_automotriz: [{ section: "talleres", direct: false, text: "tapicería" }],
  transmisiones_automaticas: [{ section: "talleres", direct: false, text: "transmisiones" }],
  // Filed under Automotriz, but no business of the sections does them.
  mudanzas: [], fletes: [], mensajeria: [], transporte_privado: [],
  venta_sistemas_de_sonido: [{ section: "tiendas", direct: false, text: "audio" }],
  hojalateria: [{ section: "ferreterias", direct: false }],
  mecanica_bicicletas: [{ section: "tiendas", direct: false }],
  grua: [{ section: "talleres", direct: false }],
  clases_manejo: [{ section: "educacion", direct: false }],
  alquiler_vehiculos: [{ section: "talleres", direct: false }],
};

/** Business sections linked to a service category, best link first; empty when the category has no businesses to mix. */
export function businessLinksForCategory(categoryId: string, groupId?: string | null): CategoryBusinessLink[] {
  return CATEGORY_LINKS[categoryId] ?? (groupId ? GROUP_LINKS[groupId] : undefined) ?? [];
}
