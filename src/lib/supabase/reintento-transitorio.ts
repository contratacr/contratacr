// One quick server retry for a list that failed for a TRANSIENT reason (QA prod 2026-12-21: /empleos showed «No pudimos
// cargar esta información» once in eight visits, with the database answering again a moment later). A timeout, an
// aborted request (bounded-fetch), a network failure or an unavailable answer (503/504/52x, PGRST002, statement timeout)
// is retried once after a short pause; any other error (a bad query, a missing column) fails at once, as before.

const CODIGOS_TRANSITORIOS = /^(?:PGRST002|57014|57P0[1-3]|08\d{3}|53\d{3}|50[34]|52\d)$/;
const TEXTO_TRANSITORIO = /abort|timeout|timed out|fetch failed|network|ECONNRESET|ECONNREFUSED|ETIMEDOUT|socket|unavailable|temporarily|\b50[34]\b|\b52\d\b/i;

/** Whether an error looks like a passing outage rather than a fault in the request. */
export function esFallaTransitoria(error: unknown): boolean {
  if (!error) return false;
  const e = error as { name?: unknown; message?: unknown; code?: unknown };
  const code = typeof e.code === "string" ? e.code : "";
  if (code) return CODIGOS_TRANSITORIOS.test(code);
  const name = typeof e.name === "string" ? e.name : "";
  if (name === "AbortError" || name === "TimeoutError") return true;
  const message = typeof e.message === "string" ? e.message : String(error);
  // marketplacePage throws `marketplace-unavailable: <PostgREST code>`; an empty code is a request that never got an
  // answer (aborted or network), which is transient.
  const marketplace = /marketplace-unavailable: ?(\S*)/.exec(message);
  if (marketplace) return !marketplace[1] || marketplace[1] === "undefined" || CODIGOS_TRANSITORIOS.test(marketplace[1]);
  return TEXTO_TRANSITORIO.test(message);
}

/** Runs `load`; after a transient failure, waits `pausaMs` and runs it once more. The second error is the one thrown. */
export async function conReintentoTransitorio<T>(load: () => Promise<T>, pausaMs = 300): Promise<T> {
  try {
    return await load();
  } catch (error) {
    if (!esFallaTransitoria(error)) throw error;
    await new Promise((resolve) => setTimeout(resolve, pausaMs));
    return load();
  }
}
