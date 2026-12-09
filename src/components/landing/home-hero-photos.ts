/**
 * Home hero slides with the directory on (owner 2026-12-09): a business section and a most-searched service, alternating.
 * `es`/`en` is the short name on the slide's caption chip (the hero headline itself is fixed).
 * Every photo is self-hosted (public/hero/slides/<key>-<p|l>-<width>.<avif|webp>, made by
 * scripts/generate-home-hero-slides.mjs from the same photo section-visuals.ts / category-images.ts show; keep both lists in
 * sync). A plain module, not the client component, so the server page can read it. Fixed order: the server and the browser
 * must draw the same first slide.
 */
export type HomeHeroSlideDef = { key: string; es: string; en: string } & ({ section: string } | { categoria: string });

export const HOME_HERO_SLIDES: readonly HomeHeroSlideDef[] = [
  { key: "restaurantes", section: "restaurantes", es: "Restaurantes", en: "Restaurants" },
  { key: "electricidad", categoria: "electricidad", es: "Electricistas", en: "Electricians" },
  { key: "farmacias", section: "farmacias", es: "Farmacias", en: "Pharmacies" },
  { key: "limpieza", categoria: "limpieza", es: "Limpieza de casas", en: "House cleaning" },
  { key: "veterinarias", section: "veterinarias", es: "Veterinarias", en: "Vets" },
  { key: "plomeria", categoria: "plomeria", es: "Plomeros", en: "Plumbers" },
  { key: "supermercados", section: "supermercados", es: "Supermercados", en: "Supermarkets" },
  { key: "pintura", categoria: "pintura", es: "Pintores", en: "Painters" },
  { key: "cafes", section: "cafes", es: "Cafés", en: "Cafés" },
  { key: "carpinteria", categoria: "carpinteria", es: "Carpinteros", en: "Carpenters" },
];

/** Every photo cut in public/hero/slides (some, like hospedaje and parqueos, are kept but not in the rotation). */
export const HOME_HERO_SLIDE_PHOTOS: readonly string[] = [
  "electricidad", "restaurantes", "plomeria", "hospedaje", "carpinteria", "parqueos", "farmacias",
  "limpieza", "veterinarias", "supermercados", "pintura", "cafes",
];
