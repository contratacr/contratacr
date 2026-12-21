/**
 * Server-side wait for directory reads (dir_search RPC and its extras) before a page gives up on them.
 * Production (~26k places) takes 1-3 s cold and spikes higher, so 1.8 s made searches show «No pudimos cargar» (2026-12-21).
 * Espera máxima del servidor para lecturas del directorio; pasado este tiempo la página sigue sin ese bloque.
 */
export const DIRECTORY_READ_DEADLINE_MS = 6000;
