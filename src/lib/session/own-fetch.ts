import { createClient } from "@/lib/supabase/client";

/**
 * The browser side of own-rows.ts: asks a route for the signed-in person's own data. Null means it was not done (no session,
 * no connection, any refusal): the caller keeps what the screen shows. Never throws.
 *
 * `userId` is the account this screen belongs to and is never sent. If another account has signed in meanwhile in another tab,
 * nothing is asked: its data must not be painted here, nor changed from here.
 */
export async function ownFetch<T = { ok: true }>(path: string, { userId, method = "GET", body }: { userId?: string; method?: "GET" | "POST" | "PUT" | "PATCH" | "DELETE"; body?: unknown } = {}): Promise<T | null> {
  try {
    // Also renews an expired token before the request leaves, as the direct queries did.
    const { data } = await createClient().auth.getSession();
    if (!data.session || (userId && data.session.user.id !== userId)) return null;
    const response = await fetch(path, {
      method, cache: "no-store", credentials: "same-origin", signal: AbortSignal.timeout?.(60_000),
      ...(body === undefined ? {} : { headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) }),
    });
    return response.ok ? await response.json() as T : null;
  } catch {
    return null;
  }
}

export type OwnResult<T> = { data: T; error: null } | { data: null; error: { code: string; message: string } };

/**
 * Like ownFetch, for the screens that tell one failure from another: the answer has the shape the database client gave them.
 * `code` is the database code when the route passes it on (else empty); `message` carries it too, with the HTTP status.
 */
export async function ownRequest<T>(path: string, { userId, method = "GET", body }: { userId?: string; method?: "GET" | "POST" | "PATCH"; body?: unknown } = {}): Promise<OwnResult<T>> {
  const failed = (code: string, status: number): OwnResult<T> => ({ data: null, error: { code, message: `${code} http ${status}`.trim() } });
  try {
    const { data } = await createClient().auth.getSession();
    if (!data.session || (userId && data.session.user.id !== userId)) return failed("", 401);
    const response = await fetch(path, {
      method, cache: "no-store", credentials: "same-origin", signal: AbortSignal.timeout?.(60_000),
      ...(body === undefined ? {} : { headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) }),
    });
    if (response.ok) return { data: await response.json() as T, error: null };
    const answer = await response.json().catch(() => null) as { code?: unknown } | null;
    return failed(typeof answer?.code === "string" ? answer.code : "", response.status);
  } catch {
    return failed("", 0);
  }
}
