// Durable Object side of the shared rate limiter (cloudflare-worker-limites.js; docs/pro/rate-limits.md, "Durable Objects").
// Only used with RATE_LIMIT_DO=1; src/lib/rate-limit.ts decides and keeps the SQL path.
type LimitObject = { take(limit: number, windowMs: number): Promise<{ allowed: boolean; waitMs: number }> };
type LimitNamespace = { idFromName(name: string): unknown; get(id: unknown): LimitObject };
export type ObjectVerdict = { ok: boolean; retryAfter: number; unavailable?: boolean };

const TIMEOUT_MS = 1_500;
const MAX_DENIED = 2_000;
// Keys this isolate already saw denied, until their window ends: someone insisting does not cost one call per attempt.
// With the limit in the key, because two routes may share a counter with different limits.
const denied = new Map<string, number>();
let missingLogged = false;

const denial = (waitMs: number): ObjectVerdict => ({ ok: false, retryAfter: Math.max(1, Math.ceil(waitMs / 1000)) });

async function binding(): Promise<LimitNamespace | null> {
  try {
    const { getCloudflareContext } = await import("@opennextjs/cloudflare");
    return (getCloudflareContext().env as { LIMITES?: LimitNamespace }).LIMITES ?? null;
  } catch { return null; /* next dev, next start: no Worker */ }
}

/** The verdict of the key's object, or null: ask SQL. `hashed` is the HMAC of the key, the only thing that leaves here.
 *  Never throws. When the object fails, only `sqlFallback` buckets go on to SQL: its counter starts at zero, so for the
 *  others it would hand out the limit a second time, and they answer "unavailable" (503) instead. */
export async function takeFromObject(hashed: string, limit: number, windowMs: number, sqlFallback: boolean): Promise<ObjectVerdict | null> {
  const namespace = await binding();
  if (!namespace) {
    // Never bound in this Worker: SQL is then its only counter, not a second one.
    if (!missingLogged) console.error("[rate-limit] RATE_LIMIT_DO is on without the LIMITES binding: using SQL");
    missingLogged = true;
    return null;
  }
  const memo = `${hashed}:${limit}`;
  const until = denied.get(memo);
  if (until !== undefined) {
    const left = until - Date.now();
    if (left >= 0) return denial(left);
    denied.delete(memo);
  }
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    const late = new Promise<never>((_, reject) => { timer = setTimeout(() => reject(new Error("timeout")), TIMEOUT_MS); });
    // No retry of our own: a call that failed late may have been counted, and a key with limit 1 would answer "repeated".
    const reply = await Promise.race([namespace.get(namespace.idFromName(hashed)).take(limit, windowMs), late]);
    if (typeof reply?.allowed !== "boolean") throw new Error("invalid reply");
    if (reply.allowed) return { ok: true, retryAfter: 0 };
    const waitMs = Math.max(0, Number(reply.waitMs) || 0);
    if (denied.size >= MAX_DENIED) denied.clear();
    denied.set(memo, Date.now() + waitMs);
    return denial(waitMs);
  } catch (error) {
    console.error("[rate-limit] object unavailable:", error instanceof Error ? error.message : "unknown");
    if (!sqlFallback) return { ok: false, retryAfter: 5, unavailable: true };
    // Overloaded = about 1 000 calls a second on this one key, far over any limit: never pass that flood on to SQL.
    if ((error as { overloaded?: unknown } | null)?.overloaded === true) return denial(5_000);
    return null;
  } finally {
    clearTimeout(timer);
  }
}
