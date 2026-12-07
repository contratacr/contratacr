// Owner decision 2026-12-03: under a service category (/servicios/plomeria) the businesses that offer that service appear in
// the SAME list as the professionals. Businesses carry no service tag, so the link is this small, reviewed map:
//  - direct: the category IS what the section lists (a barber shop, a vet, a workshop): the section's businesses qualify, with
//    or without the category word in their name.
//  - related: a business that sells or does the work but is not the same trade (a hardware store for plumbing): it qualifies
//    only when its own text names the service.
// Order is never by payment or sponsorship: it is the section search's own order (relevance, then proximity/rating).
export type CategoryBusinessLink = { section: string; direct: boolean };

/**
 * SINGLE SOURCE OF TRUTH (owner 2026-12-07, "una sola lista"): service categories of the old model whose providers ARE a
 * business people visit (a restaurant, a vet, a pharmacy). Those providers belong to the business-profile model: a search
 * of the section lists them together with the places, deduplicated and ranked by one rule (rankSectionEntries in
 * ranking.ts), and scripts/directory/migrate-legacy-businesses.mjs turns each one into a place (migration 670). `vertical`
 * is dir_verticals.id and `kind` the place subtype it gets (place-verticals.ts). Never rename a category id here
 * (AGENTS.md: ids keep their professionals). Trades done for the client (cakes to order, grooming, pet sitting) are NOT
 * here: they stay services and only link to a section in CATEGORY_LINKS below.
 */
export type LegacyBusinessCategory = { section: string; vertical: string; kind?: string };
export const LEGACY_BUSINESS_CATEGORIES: Readonly<Record<string, LegacyBusinessCategory>> = {
  restaurantes_comida: { section: "restaurantes", vertical: "restaurant" },
  cafeterias: { section: "cafes", vertical: "cafe_bar", kind: "cafe" },
  panaderia: { section: "cafes", vertical: "cafe_bar", kind: "bakery" },
  farmacias: { section: "farmacias", vertical: "pharmacy" },
  gasolineras: { section: "gasolineras", vertical: "fuel" },
  supermercados_minisuper: { section: "supermercados", vertical: "grocery" },
  ferreterias: { section: "ferreterias", vertical: "hardware", kind: "hardware" },
  carnicerias_verdulerias: { section: "mercados-y-carnicerias", vertical: "food_shop", kind: "butcher" },
  papelerias_librerias: { section: "tiendas", vertical: "retail", kind: "stationery" },
  tiendas_mascotas: { section: "veterinarias", vertical: "vet_pets", kind: "pet_shop" },
  veterinaria: { section: "veterinarias", vertical: "vet_pets", kind: "veterinary" },
  optica_lentes: { section: "salud", vertical: "health", kind: "optician" },
};

/** The business category of a provider: its MAIN category when it is a business (other professions never count), or null. */
export function legacyBusinessCategory(categoryId: string | null | undefined): string | null {
  return categoryId && LEGACY_BUSINESS_CATEGORIES[categoryId] ? categoryId : null;
}

/** Old-model categories whose providers are listed inside a section ("veterinarias" → veterinaria, tiendas_mascotas). */
export function legacyCategoriesForSection(section: string): string[] {
  return Object.entries(LEGACY_BUSINESS_CATEGORIES).filter(([, v]) => v.section === section).map(([id]) => id);
}

/** The section a service category page becomes when its providers are businesses (business categories only). */
export function sectionForCategory(categoryId: string | null | undefined): string | null {
  return (categoryId && LEGACY_BUSINESS_CATEGORIES[categoryId]?.section) || null;
}

const GROUP_LINKS: Record<string, CategoryBusinessLink[]> = {
  hogar: [{ section: "ferreterias", direct: false }],
  jardin: [{ section: "ferreterias", direct: false }],
  tecnologia: [{ section: "tiendas", direct: false }],
  belleza: [{ section: "belleza", direct: true }],
  automotriz: [{ section: "talleres", direct: true }],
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
  entrenamiento_personal: [{ section: "gimnasios", direct: true }],
  entrenamiento_deportivo: [{ section: "gimnasios", direct: true }],
  odontologia: [{ section: "salud", direct: true }],
  ortodoncia: [{ section: "salud", direct: true }],
  pediatria: [{ section: "salud", direct: true }],
  optometria: [{ section: "salud", direct: true }],
  laboratorio_clinico: [{ section: "salud", direct: true }],
  psicologia: [{ section: "salud", direct: true }],
  fisioterapia: [{ section: "salud", direct: true }],
  lavado_vehiculos: [{ section: "lavacar", direct: true }],
  detailing: [{ section: "lavacar", direct: true }],
  mecanica_bicicletas: [{ section: "tiendas", direct: false }],
  grua: [{ section: "talleres", direct: false }],
  clases_manejo: [{ section: "educacion", direct: false }],
  alquiler_vehiculos: [{ section: "talleres", direct: false }],
};

/** Business sections linked to a service category, best link first; empty when the category has no businesses to mix. */
export function businessLinksForCategory(categoryId: string, groupId?: string | null): CategoryBusinessLink[] {
  return CATEGORY_LINKS[categoryId] ?? (groupId ? GROUP_LINKS[groupId] : undefined) ?? [];
}
