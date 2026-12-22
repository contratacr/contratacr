// How a server read tells the Worker's page cache (page-cache.ts) that a public page is gone. The cache cannot always see it
// in the answer: an RSC navigation to a missing place is a 200 whose body says NEXT_HTTP_ERROR_FALLBACK;404 (checked on test,
// 2026-11-30), and people's texts travel raw in that body, so it is never searched. The read knows, whatever the request was:
// document, RSC, HEAD, background refresh, signed-in, English, encoded slug.
// The store is one per request (AsyncLocalStorage on the global scope, shared by the Worker wrapper and the Next handler).
// Outside the Worker there is none and these calls do nothing.
export const GONE_STORE = Symbol.for("ccr.page-cache.gone");
// It also collects what failed in this request (bounded-fetch.ts): a page is kept only when its own render had no failure;
// a failure of another request in the same isolate does not count.
export type GoneStore = { gone(scope: string): Promise<void>; failures: string[]; failedAt: number; failCount: number;
  /** Test Worker only (CCR_SERVER_TIMING=1): each Supabase call of the request, «call start+duration status» in ms. */ reads?: string[]; startedAt?: number };
type Storage = { getStore(): GoneStore | undefined };

/** The store of the request this code runs in, if any. */
export function requestStore(): GoneStore | undefined {
  return (globalThis as unknown as Record<symbol, Storage | undefined>)[GONE_STORE]?.getStore();
}

/** A clean "there is no such place" (never a failed read). `part` "/menu" = only its menu is gone. */
export async function notePlaceGone(slug: string, part: "" | "/menu" = ""): Promise<void> {
  await requestStore()?.gone(slug + part);
}
