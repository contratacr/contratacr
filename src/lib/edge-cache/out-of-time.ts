import { markDegradedRender } from "../supabase/bounded-fetch";

/** `fallback` after `ms` for a Promise.race with `work`; only when it really wins is the render marked as degraded. */
export function outOfTime<T>(work: Promise<unknown>, fallback: T, ms: number): Promise<T> {
  return new Promise((resolve) => {
    const timer = setTimeout(() => {
      markDegradedRender();
      resolve(fallback);
    }, ms);
    const done = () => clearTimeout(timer);
    work.then(done, done);
  });
}
