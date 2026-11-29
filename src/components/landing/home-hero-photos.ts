/**
 * Phone home hero slides with a self-hosted photo (public/hero/slides/<key>-<p|l>-<width>.<avif|webp>, made by
 * scripts/generate-home-hero-slides.mjs; keep both lists in sync). A plain module, not the client component, so the
 * server page can read it as an array.
 */
export const HOME_HERO_SLIDE_PHOTOS: readonly string[] = ["electricidad", "restaurantes", "plomeria", "hospedaje", "carpinteria", "parqueos", "farmacias"];
