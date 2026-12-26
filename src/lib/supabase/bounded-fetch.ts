import { requestStore } from "../edge-cache/gone-marks";
import { withKnownConflictCode } from "./conflict-code";

// Bounded fetch for the server Supabase clients (outage 2026-11-29: the test database stopped answering, every
// PostgREST call hung for 30-120 s, server renders piled up and the Worker died with Cloudflare 1102).
// * Each REST/RPC/auth request is aborted after the timeout. postgrest-js turns the AbortError into an ordinary `{error}`
//   result (no retry), so pages render without the optional block instead of hanging.
// * Circuit breaker, per isolate (2026-11-30: an isolate kept failing every call in ~100 ms):
//   - closed: BREAKER_FAILURES unavailability signals within BREAKER_WINDOW_MS open it. Only real unavailability counts:
//     a timeout, or a 503/504/52x answer (PGRST002 "Could not query the database for the schema cache"). A 500 is one bad
//     RPC or statement, the database answered: it never counts;
//   - open: every call fails at once for BREAKER_OPEN_MS, so a dead database costs one timeout per page, not ten;
//   - half-open after that: exactly one call goes through as the probe while the others still fail at once. Any answer
//     under 500 closes it; a 500 too (the database answered), a timeout or 503/504/52x opens it again, and a probe that
//     ends in another way (network error) lets the next call probe. Never stuck: if the probe has not settled by its
//     deadline (timeout + 1 s), the next call probes.
// * The clients also pass `db: { retry: false }`: postgrest-js otherwise retries GETs on 503 three times with 1-4 s pauses.
// * Storage and Edge Function calls (uploads, long jobs) keep the unbounded platform fetch.
const REQUEST_TIMEOUT_MS = 5_000;
// Directory readers (dir_search, dir_facets, dir_section_filter_stats, ...) scan every published place of a section: a
// COLD call (database buffers not warm) takes 5-8 s on test. With the 5 s bound above the first search of a term was
// aborted (and counted toward the breaker) while the database kept working, so the retry was fast: the page showed
// "La busqueda no esta disponible" for a query that would have succeeded. These readers get a longer bound.
export const DIRECTORY_READER_TIMEOUT_MS = 20_000;
const BREAKER_FAILURES = 3;
const BREAKER_WINDOW_MS = 30_000;
const BREAKER_OPEN_MS = 30_000;

type BreakerState = "closed" | "open" | "half-open";
/** One breaker. `probeUntil`: until when the probe owns the half-open state. A deadline, not a flag cleared in `finally`:
 * a probe whose fetch never settles (its request cancelled, the platform dropping it) must not lock the isolate again. */
export type SupabaseBreaker = { state: BreakerState; recentFailures: number[]; openUntil: number; probeUntil: number };
export function createSupabaseBreaker(): SupabaseBreaker {
  return { state: "closed", recentFailures: [], openUntil: 0, probeUntil: 0 };
}
// The isolate's breaker: sessions, public pages, everything that does not ask for its own. Admin reports bring their own
// (report-fetch.ts): a slow report says nothing about whether the database answers a session check.
const shared = createSupabaseBreaker();
// The directory's section readers (2026-12-22): a section page starts three or four of them together, so on a cold database one
// page could be the «three failures» that block sessions and every search for 30 s. They stop only one another.
const directory = createSupabaseBreaker();
export const directorySupabaseFetch = (timeoutMs = DIRECTORY_READER_TIMEOUT_MS) => boundedSupabaseFetch(timeoutMs, directory);
// What a place page adds to the place itself (brand, offers, prices, reviews...), 2026-12-22: it starts about ten reads together,
// so three slow ones on a cold database blocked the place's own read and the page answered 503 for 30 s. They stop only one another.
const placeExtras = createSupabaseBreaker();
export const placeExtrasSupabaseFetch = (timeoutMs = REQUEST_TIMEOUT_MS) => boundedSupabaseFetch(timeoutMs, placeExtras);
// The list of professionals (2026-12-22): right after a deploy its first read of a group is cold, and the slow reads of other
// screens had blocked it, so it showed «No pudimos cargar» for 30 s. It waits longer and only its own failures stop it.
const listings = createSupabaseBreaker();
export const listingsSupabaseFetch = (timeoutMs = 12_000) => boundedSupabaseFetch(timeoutMs, listings);
const PROBE_MARGIN_MS = 1_000;

/** Tests only: back to a closed breaker. */
export function resetSupabaseBreaker() {
  Object.assign(shared, createSupabaseBreaker());
  Object.assign(directory, createSupabaseBreaker());
  Object.assign(placeExtras, createSupabaseBreaker());
  Object.assign(listings, createSupabaseBreaker());
}
/** Tests and diagnostics: the shared breaker's state now. */
export function supabaseBreakerState(): BreakerState {
  if (shared.state === "open" && Date.now() >= shared.openUntil) return "half-open";
  return shared.state;
}

// IO budget (2026-11-29): the Worker's anonymous page cache (src/lib/edge-cache/page-cache.ts) must never store a page
// rendered while Supabase was failing. Each failure is noted in the store of the request it belongs to (gone-marks.ts:
// what failed, for the log) and, outside a request, as a time on the isolate's global scope.
export const SUPABASE_FAILURE_STAMP = "__ccrSupabaseLastFailureAt";
function noteFailure(reason: string) {
  const now = Date.now();
  (globalThis as Record<string, unknown>)[SUPABASE_FAILURE_STAMP] = now;
  const store = requestStore();
  if (store) {
    store.failedAt = now;
    store.failCount += 1;
    if (store.failures.length < 8 && !store.failures.includes(reason)) store.failures.push(reason);
  }
}
/** A render left out data it normally shows without a fetch failing (its own shorter time limit): not a page to keep. */
export function markDegradedRender(reason = "degraded") {
  noteFailure(reason);
}

function abortError(message: string): Error {
  const error = new Error(message);
  error.name = "AbortError";
  return error;
}

function open(b: SupabaseBreaker, now: number) {
  b.state = "open";
  b.openUntil = now + BREAKER_OPEN_MS;
  b.recentFailures = [];
}

function unavailable(b: SupabaseBreaker, now: number, probe: boolean) {
  if (probe || b.state !== "closed") return open(b, now);
  b.recentFailures = b.recentFailures.filter((t) => now - t < BREAKER_WINDOW_MS);
  b.recentFailures.push(now);
  if (b.recentFailures.length >= BREAKER_FAILURES) open(b, now);
}

function answered(b: SupabaseBreaker, probe: boolean) {
  if (probe) { b.state = "closed"; b.recentFailures = []; }
  // 2026-12-21 (prod, cold Nano database): a burst of slow reads opened the breaker for 30 s while other calls were being
  // answered, and every search showed «No pudimos cargar». Only CONSECUTIVE unavailability opens it now: any answer
  // clears the count. A real outage (no answers at all) still opens it after BREAKER_FAILURES timeouts.
  else if (b.state === "closed") b.recentFailures = [];
}

function urlOf(input: RequestInfo | URL): string {
  return typeof input === "string" ? input : input instanceof URL ? input.href : input.url;
}

/** What was called, for the log: the RPC or table, never the query string. */
function target(url: string): string {
  const path = (() => { try { return new URL(url).pathname; } catch { return ""; } })();
  return path.replace(/^\/rest\/v1\/rpc\//, "rpc:").replace(/^\/rest\/v1\//, "table:").replace(/^\/auth\/v1\//, "auth:").slice(0, 60);
}

/** Test Worker only: the request's store has `reads` when CCR_SERVER_TIMING=1 (page-cache.ts, X-CCR-Reads header). */
function noteRead(url: string, startedAt: number, status: string) {
  const store = requestStore();
  if (store?.reads && store.reads.length < 60) store.reads.push(`${target(url)} ${startedAt - (store.startedAt ?? startedAt)}+${Date.now() - startedAt} ${status}`);
}

function unbounded(url: string): boolean {
  return url.includes("/storage/v1/") || url.includes("/functions/v1/");
}

export function boundedSupabaseFetch(timeoutMs = REQUEST_TIMEOUT_MS, breaker: SupabaseBreaker = shared): typeof fetch {
  return async (input, init) => {
    const url = urlOf(input);
    if (unbounded(url)) return fetch(input, init);
    const now = Date.now();
    if (breaker.state === "open" && now >= breaker.openUntil) breaker.state = "half-open";
    let probe = false;
    if (breaker.state === "open" || (breaker.state === "half-open" && now < breaker.probeUntil)) {
      noteFailure(`breaker:${target(url)}`);
      throw abortError("supabase-unavailable");
    }
    if (breaker.state === "half-open") { probe = true; breaker.probeUntil = now + timeoutMs + PROBE_MARGIN_MS; }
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
      noteRead(url, now, String(response.status));
      // Any 5xx (also a 500 from a statement timeout) marks the render as degraded for the page cache; only
      // unavailability moves the breaker.
      if (response.status >= 500) noteFailure(`${response.status}:${target(url)}`);
      if (response.status === 503 || response.status === 504 || response.status >= 520) unavailable(breaker, Date.now(), probe);
      else answered(breaker, probe);
      return await withKnownConflictCode(response);
    } catch (error) {
      noteRead(url, now, timedOut ? "timeout" : "error");
      noteFailure(`${timedOut ? "timeout" : "error"}:${target(url)}`);
      if (timedOut) {
        unavailable(breaker, Date.now(), probe);
        throw abortError("supabase-timeout");
      }
      throw error;
    } finally {
      if (probe) breaker.probeUntil = 0;
      clearTimeout(timer);
      outer?.removeEventListener("abort", onOuterAbort);
    }
  };
}
