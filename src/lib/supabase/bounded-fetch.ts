// Bounded fetch for the server Supabase clients (outage 2026-11-29: the test database stopped answering, every
// PostgREST call hung for 30-120 s, server renders piled up and the Worker died with Cloudflare 1102).
// * Each REST/RPC/auth request is aborted after REQUEST_TIMEOUT_MS. postgrest-js turns the AbortError into an ordinary
//   `{error}` result (no retry), so pages render without the optional block instead of hanging.
// * Circuit breaker: after BREAKER_TIMEOUTS timeouts within BREAKER_WINDOW_MS, new requests fail at once for
//   BREAKER_OPEN_MS. Then it is half-open: requests go through again, a single further timeout reopens it and the
//   first answer closes it. A page with ten sequential waves then costs one timeout, not ten, and a dead database
//   is not hammered by requests nobody waits for. Module state holds only timestamps (never a pending promise).
// * A 503/504/52x answer (PGRST002 "Could not query the database for the schema cache" while the database is down)
//   counts like a timeout. The clients also pass `db: { retry: false }`: postgrest-js otherwise retries GETs on 503
//   three times with 1-4 s pauses (about 11 s per query on a cold isolate).
// * Storage and Edge Function calls (uploads, long jobs) keep the unbounded platform fetch.
const REQUEST_TIMEOUT_MS = 5_000;
const BREAKER_TIMEOUTS = 3;
const BREAKER_WINDOW_MS = 30_000;
const BREAKER_OPEN_MS = 30_000;

let recentTimeouts: number[] = [];
let openUntil = 0;
// Set when the breaker opens, cleared by the first answer: while set, one timeout is enough to reopen.
let tripped = false;

function abortError(message: string): Error {
  const error = new Error(message);
  error.name = "AbortError";
  return error;
}

function noteTimeout(now: number) {
  recentTimeouts = recentTimeouts.filter((t) => now - t < BREAKER_WINDOW_MS);
  recentTimeouts.push(now);
  if (tripped || recentTimeouts.length >= BREAKER_TIMEOUTS) {
    tripped = true;
    openUntil = now + BREAKER_OPEN_MS;
    recentTimeouts = [];
  }
}

function unbounded(input: RequestInfo | URL): boolean {
  const url = typeof input === "string" ? input : input instanceof URL ? input.href : input.url;
  return url.includes("/storage/v1/") || url.includes("/functions/v1/");
}

export function boundedSupabaseFetch(timeoutMs = REQUEST_TIMEOUT_MS): typeof fetch {
  return async (input, init) => {
    if (unbounded(input)) return fetch(input, init);
    const now = Date.now();
    if (now < openUntil) throw abortError("supabase-unavailable");
    const controller = new AbortController();
    let timedOut = false;
    const timer = setTimeout(() => {
      timedOut = true;
      controller.abort(abortError("supabase-timeout"));
    }, timeoutMs);
    const outer = init?.signal;
    const onOuterAbort = () => controller.abort(outer?.reason);
    if (outer) {
      if (outer.aborted) controller.abort(outer.reason);
      else outer.addEventListener("abort", onOuterAbort, { once: true });
    }
    try {
      const response = await fetch(input, { ...init, signal: controller.signal });
      if (response.status === 503 || response.status === 504 || response.status >= 520) noteTimeout(Date.now());
      else tripped = false;
      return response;
    } catch (error) {
      if (timedOut) {
        noteTimeout(Date.now());
        throw abortError("supabase-timeout");
      }
      throw error;
    } finally {
      clearTimeout(timer);
      outer?.removeEventListener("abort", onOuterAbort);
    }
  };
}
