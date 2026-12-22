import { boundedSupabaseFetch, createSupabaseBreaker } from "./bounded-fetch";

// The admin panel's statistics read whole tables. Production, 2026-12-21: opening /admin/analitica sent dozens of them at
// once, several passed the 5 s bound with no answer in between, the isolate's breaker opened for 30 s and the session check
// (same isolate) got 503: the whole panel was covered by «No pudimos verificar la sesión». So these reads have:
// * their own breaker, one per client (one page load): a dead database still costs one round of timeouts, not one per
//   read, and neither their failures nor their answers move the breaker of sessions and public pages;
// * a longer bound;
// * few requests at a time, so the Nano database and its connection pool keep room for everyone else.
export const REPORT_TIMEOUT_MS = 20_000;
export const REPORT_CONCURRENCY = 3;

/** At most `max` calls at a time, in order. Per client, never per isolate: a Worker request must not wait on another one. */
export function limitConcurrency(run: typeof fetch, max: number): typeof fetch {
  let active = 0;
  const waiting: (() => void)[] = [];
  return async (input, init) => {
    if (active >= max) await new Promise<void>((resolve) => waiting.push(resolve)); // the slot is handed over, `active` stays
    else active += 1;
    try {
      return await run(input, init);
    } finally {
      const next = waiting.shift();
      if (next) next();
      else active -= 1;
    }
  };
}

/** The time limit starts when a request gets its slot, not while it waits for one. */
export function reportSupabaseFetch(timeoutMs = REPORT_TIMEOUT_MS, max = REPORT_CONCURRENCY): typeof fetch {
  return limitConcurrency(boundedSupabaseFetch(timeoutMs, createSupabaseBreaker()), max);
}
