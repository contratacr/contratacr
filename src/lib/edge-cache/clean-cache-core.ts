import { requestStore } from "./gone-marks";

// A cross-request cache (unstable_cache) must never keep what a failing database left: the reader would catch the error
// and return [] or {}, the cache would keep it for minutes, and every later page would be "good" with an empty band and be
// kept by the page cache (2026-11-30 review). Here a value computed while a Supabase failure was recorded in this request
// (bounded-fetch.ts, or markDegradedRender) is returned to this request only, and not stored: the next request computes
// it again. The failure is already in this request, so its page is not kept either. Other errors propagate as before.
const DEGRADED = Symbol.for("ccr.clean-cache.degraded");
type Degraded = { [DEGRADED]: true; value: unknown };
type Memo = <A extends unknown[], R>(fn: (...args: A) => Promise<R>, keys?: string[], opts?: { revalidate?: number | false; tags?: string[] }) => (...args: A) => Promise<R>;

export function cleanCacheWith(memo: Memo): Memo {
  return <A extends unknown[], R>(fn: (...args: A) => Promise<R>, keys?: string[], opts?: { revalidate?: number | false; tags?: string[] }) => {
    const cached = memo(async (...args: A): Promise<R> => {
      const before = requestStore()?.failCount ?? 0;
      const value = await fn(...args);
      if ((requestStore()?.failCount ?? 0) > before) throw { [DEGRADED]: true, value } satisfies Degraded;
      return value;
    }, keys, opts);
    return async (...args: A): Promise<R> => {
      try {
        return await cached(...args);
      } catch (error) {
        if (error && typeof error === "object" && DEGRADED in error) return (error as Degraded).value as R;
        throw error;
      }
    };
  };
}
