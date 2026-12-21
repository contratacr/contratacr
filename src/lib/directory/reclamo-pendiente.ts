/**
 * «Reclamo pendiente de completar» (owner test 2026-12-21): someone who opened «Reclamar negocio» and left before
 * sending it (back arrow, account creation, closing the tab) gets a reminder with a link back to that claim.
 * Only a reminder in THIS browser (localStorage, no database): it never grants anything. Ownership exists only after
 * the claim is verified (code) or approved by the ContrataCR team (dir_claim_finish → dir_place_managers).
 * Set when the claim page opens, cleared when the claim is sent (code verified or sent to review). Expires in 30 days.
 */
export type ReclamoPendiente = { slug: string; name: string; at: number };
const CLAVE = "ccr:reclamo-pendiente";
const VIGENCIA_MS = 30 * 24 * 60 * 60 * 1000;
const SLUG = /^[a-z0-9][a-z0-9-]{0,199}$/;

export function leerReclamoPendiente(ahora = Date.now()): ReclamoPendiente | null {
  try {
    const v = JSON.parse(localStorage.getItem(CLAVE) ?? "null") as Partial<ReclamoPendiente> | null;
    if (!v || typeof v.slug !== "string" || !SLUG.test(v.slug) || typeof v.at !== "number" || ahora - v.at > VIGENCIA_MS) return null;
    return { slug: v.slug, name: typeof v.name === "string" ? v.name.slice(0, 300) : "", at: v.at };
  } catch {
    return null;
  }
}

export function anotarReclamoPendiente(slug: string, name: string, ahora = Date.now()): void {
  if (!SLUG.test(slug)) return;
  try { localStorage.setItem(CLAVE, JSON.stringify({ slug, name: name.slice(0, 300), at: ahora })); } catch { /* sin almacenamiento: sin recordatorio */ }
}

export function borrarReclamoPendiente(slug?: string): void {
  try {
    if (slug && leerReclamoPendiente()?.slug !== slug) return;
    localStorage.removeItem(CLAVE);
  } catch { /* nada que borrar */ }
}

/** /negocios/<slug>/reclamar (with or without /es|/en) → slug; anything else → null. */
export function slugDeRutaDeReclamo(ruta: string | null | undefined): string | null {
  const m = /^(?:\/(?:es|en))?\/negocios\/([a-z0-9][a-z0-9-]*)\/reclamar\/?$/.exec((ruta ?? "").split("?")[0] ?? "");
  return m && SLUG.test(m[1]!) ? m[1]! : null;
}
