/**
 * Claim-flow return path (owner test 2026-12-21): the claim page is carried in the URL (?redirect=/negocios/<slug>/reclamar)
 * through sign-in and account creation, never in browser storage. Only that exact internal path puts a registration in
 * «claim» mode.
 */
const SLUG = /^[a-z0-9][a-z0-9-]{0,199}$/;

/** /negocios/<slug>/reclamar (with or without /es|/en) → slug; anything else → null. */
export function slugDeRutaDeReclamo(ruta: string | null | undefined): string | null {
  const m = /^(?:\/(?:es|en))?\/negocios\/([a-z0-9][a-z0-9-]*)\/reclamar\/?$/.exec((ruta ?? "").split("?")[0] ?? "");
  return m && SLUG.test(m[1]!) ? m[1]! : null;
}
