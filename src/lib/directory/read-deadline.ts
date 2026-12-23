/**
 * Server-side wait for directory reads (dir_search RPC and its extras) before a page gives up on them.
 * Production (~26k places) takes 1-3 s cold and spikes higher, so 1.8 s made searches show «No pudimos cargar» (2026-12-21).
 * Espera máxima del servidor para lecturas del directorio; pasado este tiempo la página sigue sin ese bloque.
 */
export const DIRECTORY_READ_DEADLINE_MS = 6000;
/** Section pages (2026-12-22): how old an answer may be served while it is refreshed behind, in the data center and from R2 (three days: a province of a quiet section
 * may have no visitor in one).
 * Only for calls without «open now» or offers filters; what depends on the clock is computed again (open-now.ts). */
/** How long a whole-section answer counts as new. Each one reads every place of the section (6 653 restaurants, 4 s and most of
 * the memory of the database, 2026-12-22), and places change slowly: three hours instead of half an hour. */
export const SECTION_FRESH_SECONDS=10_800;
export const SECTION_LAST_GOOD={maxStaleSeconds:43_200,lastGoodSeconds:259_200} as const;
