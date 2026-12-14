/**
 * Home hero slides with the directory on (owner 2026-12-09): a business section and a service, alternating. The services are the ones with
 * the most professionals in production (owner 2026-12-11; counted that day: electricidad 65, construccion 47,
 * remodelacion 42, aire_acondicionado 31, redes_internet 31, camaras_seguridad 26; air conditioning is left out
 * only because its photo is a blank white unit).
 * `es`/`en` is the short name on the slide's caption chip (the hero headline itself is fixed).
 * Every photo is self-hosted (public/hero/slides/<key>-<p|l>-<width>.<avif|webp>, made by
 * scripts/generate-home-hero-slides.mjs from the same photo section-visuals.ts / category-images.ts show; keep both lists in
 * sync). A plain module, not the client component, so the server page can read it. Fixed order: the server and the browser
 * must draw the same first slide.
 */
export type HomeHeroSlideDef = { key: string; es: string; en: string } & ({ section: string } | { categoria: string });

export const HOME_HERO_SLIDES: readonly HomeHeroSlideDef[] = [
  // Owner 2026-12-14: a service first, then a business, and so on. The services are the five with the most professionals in
  // production (counted 2026-12-14: electricidad 65, construccion 47, remodelacion 42, redes_internet 31, camaras_seguridad 26;
  // aire_acondicionado 31 stays out because its photo is a blank white unit).
  { key: "electricidad", categoria: "electricidad", es: "Electricistas", en: "Electricians" },
  { key: "restaurantes", section: "restaurantes", es: "Restaurantes", en: "Restaurants" },
  { key: "construccion", categoria: "construccion", es: "Construcción", en: "Construction" },
  { key: "farmacias", section: "farmacias", es: "Farmacias", en: "Pharmacies" },
  { key: "remodelacion", categoria: "remodelacion", es: "Remodelación", en: "Remodeling" },
  { key: "veterinarias", section: "veterinarias", es: "Veterinarias", en: "Vets" },
  { key: "redes_internet", categoria: "redes_internet", es: "Redes e internet", en: "Networks and internet" },
  { key: "supermercados", section: "supermercados", es: "Supermercados", en: "Supermarkets" },
  { key: "camaras_seguridad", categoria: "camaras_seguridad", es: "Cámaras de seguridad", en: "Security cameras" },
  { key: "cafes", section: "cafes", es: "Cafés", en: "Cafés" },
];

/** Every photo cut in public/hero/slides (some, like hospedaje and parqueos, are kept but not in the rotation). */
export const HOME_HERO_SLIDE_PHOTOS: readonly string[] = [
  "electricidad", "restaurantes", "plomeria", "hospedaje", "carpinteria", "parqueos", "farmacias",
  "limpieza", "veterinarias", "supermercados", "pintura", "cafes",
  "construccion", "remodelacion", "camaras_seguridad", "redes_internet",
];
