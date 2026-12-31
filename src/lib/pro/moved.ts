// Routes of "Mi negocio" that are served by the main Worker, and so cannot live under /api/pro (cloudflare-worker.js sends all of it to the aux Worker).
// Every gate of /api/pro (only the team, second step, role in the business of another, place of its data) judges them by their name of always: the database only
// knows that one, and without this the new address would be open to who gets a 404 at the old one.
const MOVED: Readonly<Record<string, string>> = { "/api/negocio/anuncios": "/api/pro/dir-listings" };
/** Also in PRO_API_PREFIXES (enabled.ts). */
export const MOVED_PREFIXES = Object.keys(MOVED);
/** The address by which the gates know this path; the same path when it was not moved. */
export const proName = (path: string): string => { const plain = path.replace(/\/+$/, ""); return Object.hasOwn(MOVED, plain) ? MOVED[plain] : path; };
