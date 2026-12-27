/**
 * Home hero slides with the directory on (owner 2026-12-09): a business section and a service, alternating. The services are the ones with
 * the most professionals in production (owner 2026-12-11; counted that day: electricidad 65, construccion 47,
 * remodelacion 42, aire_acondicionado 31, redes_internet 31, camaras_seguridad 26; air conditioning is left out
 * only because its photo is a blank white unit).
 * `es`/`en` is the word of the animated search hint «Busque ___» / «Find ___» (owner 2026-12-14), lower case; short enough
 * that the whole phrase stays on one line at 320 px (overlay at 15 px there; widest now «Busque técnicos de redes», ~185 of 198 px).
 * Every photo is self-hosted (public/hero/slides/<key>-<rev>-<p|l>-<width>.<avif|webp>, made by
 * scripts/generate-home-hero-slides.mjs: services from production's hero, businesses from section-visuals.ts; keep both lists in
 * sync). A plain module, not the client component, so the server page can read it. Fixed order: the server and the browser
 * must draw the same first slide.
 */
export type HomeHeroSlideDef = { key: string; es: string; en: string } & ({ section: string; /** Its own category inside a section that mixes several. */ view?: string } | { categoria: string });

export const HOME_HERO_SLIDES: readonly HomeHeroSlideDef[] = [
  // Owner 2026-12-17: the service slides use PRODUCTION's hero photos (the liniero under a blue sky first), and a business
  // slide follows each one. Prod's hero has three distinct services (its fourth photo is a second electrician whose shirt
  // shows readable text), so three of each; services ordered by prod professionals (counted 2026-12-17 on contratacr.com:
  // electricidad 66, construccion 48, plomeria 25). Businesses: the brightest vetted photos (pharmacy left out: its photo
  // shows a readable shop sign).
  // Owner 2026-12-20: eight slides with veterinarias, alternating, so a fourth service: remodelación (next by prod professionals,
  // 42 on the 2026-12-11 count). Farmacias is not in: no clean Unsplash photo
  // (no readable labels or signs) kept the hero text AA under prod's box; every bright pharmacy shelf failed on the live check.
  // Owner 2026-12-22: the service's own name (Electricidad, Plomería), the same as everywhere else, not the trade.
  { key: "electricidad", categoria: "electricidad", es: "electricidad", en: "electrical work" },
  { key: "restaurantes", section: "restaurantes", es: "restaurantes", en: "restaurants" },
  { key: "construccion", categoria: "construccion", es: "construcción", en: "construction" },
  { key: "veterinarias", section: "veterinarias", view: "kind=veterinary", es: "veterinarias", en: "vets" },
  { key: "plomeria", categoria: "plomeria", es: "fontanería", en: "plumbing" },
  { key: "supermercados", section: "supermercados", es: "supermercados", en: "supermarkets" },
  { key: "remodelacion", categoria: "remodelacion", es: "remodelación", en: "remodeling" },
  { key: "cafes", section: "cafes", view: "kind=cafe", es: "cafeterías", en: "coffee shops" }, // owner 2026-12-16: «cafeterías», not «cafés»
];

/**
 * Revision of the slide files (owner 2026-12-16: bright photos). The files are served with a one-day cache plus a week of
 * stale-while-revalidate, so a new photo gets a new file name instead of overwriting the old one: a returning visitor would
 * otherwise see the new inline blur and then the old cached photo. Bump it whenever the photos are cut again.
 */
export const HERO_SLIDES_REV = "c9";
/** File stem of a slide photo: public/hero/slides/<stem>-<p|l>-<width>.<avif|webp>. */
export const heroSlideStem = (key: string) => `${key}-${HERO_SLIDES_REV}`;

/** Every photo cut in public/hero/slides (the eight of the rotation). */
export const HOME_HERO_SLIDE_PHOTOS: readonly string[] = [
  "electricidad", "restaurantes", "construccion", "veterinarias", "plomeria", "supermercados", "remodelacion", "cafes",
];

/**
 * Where the subject is in the WHOLE landscape photo (CSS object-position), for tablets and computers: the 1920x640 box shows
 * only a third of a 3:2 photo's height, so the named subject (face, hands at work, counter, shelves) must be inside that band.
 */
export const HERO_SLIDE_FOCUS: Readonly<Record<string, string>> = {
  electricidad: "50% 22%", restaurantes: "50% 55%", construccion: "50% 34%", supermercados: "50% 45%", plomeria: "50% 30%", cafes: "50% 12%",
  veterinarias: "50% 25%", remodelacion: "50% 40%",
};
