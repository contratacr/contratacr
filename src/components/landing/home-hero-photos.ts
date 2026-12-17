/**
 * Home hero slides with the directory on (owner 2026-12-09): a business section and a service, alternating. The services are the ones with
 * the most professionals in production (owner 2026-12-11; counted that day: electricidad 65, construccion 47,
 * remodelacion 42, aire_acondicionado 31, redes_internet 31, camaras_seguridad 26; air conditioning is left out
 * only because its photo is a blank white unit).
 * `es`/`en` is the word of the animated search hint «Busque ___» / «Find ___» (owner 2026-12-14), lower case; short enough
 * that the whole phrase stays on one line at 320 px (overlay at 15 px there; widest now «Busque técnicos de redes», ~185 of 198 px).
 * Every photo is self-hosted (public/hero/slides/<key>-<rev>-<p|l>-<width>.<avif|webp>, made by
 * scripts/generate-home-hero-slides.mjs from the same photo section-visuals.ts / category-images.ts show; keep both lists in
 * sync). A plain module, not the client component, so the server page can read it. Fixed order: the server and the browser
 * must draw the same first slide.
 */
export type HomeHeroSlideDef = { key: string; es: string; en: string } & ({ section: string } | { categoria: string });

export const HOME_HERO_SLIDES: readonly HomeHeroSlideDef[] = [
  // Owner 2026-12-14: a service first, then a business, and so on. The services are the five with the most professionals in
  // production (counted 2026-12-14: electricidad 65, construccion 47, remodelacion 42, redes_internet 31, camaras_seguridad 26;
  // aire_acondicionado 31 stays out because its photo is a blank white unit).
  { key: "electricidad", categoria: "electricidad", es: "electricistas", en: "electricians" },
  { key: "restaurantes", section: "restaurantes", es: "restaurantes", en: "restaurants" },
  { key: "construccion", categoria: "construccion", es: "constructores", en: "builders" },
  { key: "farmacias", section: "farmacias", es: "farmacias", en: "pharmacies" },
  { key: "remodelacion", categoria: "remodelacion", es: "remodelaciones", en: "remodeling pros" },
  { key: "veterinarias", section: "veterinarias", es: "veterinarias", en: "vets" },
  { key: "redes_internet", categoria: "redes_internet", es: "técnicos de redes", en: "network technicians" },
  { key: "supermercados", section: "supermercados", es: "supermercados", en: "supermarkets" },
  { key: "camaras_seguridad", categoria: "camaras_seguridad", es: "cámaras", en: "security cameras" }, // short: «Busque cámaras» fits one line at 320 px
  { key: "cafes", section: "cafes", es: "cafeterías", en: "coffee shops" }, // owner 2026-12-16: «cafeterías», not «cafés»
];

/**
 * Revision of the slide files (owner 2026-12-16: bright photos). The files are served with a one-day cache plus a week of
 * stale-while-revalidate, so a new photo gets a new file name instead of overwriting the old one: a returning visitor would
 * otherwise see the new inline blur and then the old cached photo. Bump it whenever the photos are cut again.
 */
export const HERO_SLIDES_REV = "c3";
/** File stem of a slide photo: public/hero/slides/<stem>-<p|l>-<width>.<avif|webp>. */
export const heroSlideStem = (key: string) => `${key}-${HERO_SLIDES_REV}`;

/** Every photo cut in public/hero/slides (some, like hospedaje and parqueos, are kept but not in the rotation). */
export const HOME_HERO_SLIDE_PHOTOS: readonly string[] = [
  "electricidad", "restaurantes", "plomeria", "hospedaje", "carpinteria", "parqueos", "farmacias",
  "limpieza", "veterinarias", "supermercados", "pintura", "cafes",
  "construccion", "remodelacion", "camaras_seguridad", "redes_internet",
];
