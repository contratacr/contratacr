/**
 * Home hero slides with the directory on (owner 2026-12-09): a business section and a most-searched service, alternating.
 * Every photo is self-hosted (public/hero/slides/<key>-<p|l>-<width>.<avif|webp>, made by
 * scripts/generate-home-hero-slides.mjs from the same photo section-visuals.ts / category-images.ts show; keep both lists in
 * sync). A plain module, not the client component, so the server page can read it. Fixed order: the server and the browser
 * must draw the same first slide.
 */
export type HomeHeroSlideDef = { key: string; es: string; en: string } & ({ section: string } | { categoria: string });

export const HOME_HERO_SLIDES: readonly HomeHeroSlideDef[] = [
  { key: "restaurantes", section: "restaurantes", es: "Restaurantes cerca de usted", en: "Restaurants near you" },
  { key: "electricidad", categoria: "electricidad", es: "Electricistas en su zona", en: "Electricians in your area" },
  { key: "farmacias", section: "farmacias", es: "Farmacias cerca de usted", en: "Pharmacies near you" },
  { key: "limpieza", categoria: "limpieza", es: "Limpieza de casas en su zona", en: "House cleaning in your area" },
  { key: "veterinarias", section: "veterinarias", es: "Veterinarias cerca de usted", en: "Vets near you" },
  { key: "plomeria", categoria: "plomeria", es: "Plomeros en su zona", en: "Plumbers in your area" },
  { key: "supermercados", section: "supermercados", es: "Supermercados cerca de usted", en: "Supermarkets near you" },
  { key: "pintura", categoria: "pintura", es: "Pintores en su zona", en: "Painters in your area" },
  { key: "cafes", section: "cafes", es: "Cafés cerca de usted", en: "Cafés near you" },
  { key: "carpinteria", categoria: "carpinteria", es: "Carpinteros en su zona", en: "Carpenters in your area" },
];

/** Every photo cut in public/hero/slides (some, like hospedaje and parqueos, are kept but not in the rotation). */
export const HOME_HERO_SLIDE_PHOTOS: readonly string[] = [
  "electricidad", "restaurantes", "plomeria", "hospedaje", "carpinteria", "parqueos", "farmacias",
  "limpieza", "veterinarias", "supermercados", "pintura", "cafes",
];
