import { DurableObject } from "cloudflare:workers";

// Rate limit Worker (docs/pro/rate-limits.md, "Durable Objects"): one Durable Object per limited key, with the same fixed
// window as the SQL function app_rate_limit_take. It is its own Worker so that the main, Pro and aux Workers share the same
// counters and never carry a Durable Object migration (their versions can always be rolled back). No public URL: only the
// LIMITES binding reaches it. It receives the HMAC of the key, never an IP, a user id or a token.
const VENTANA = "v";
/** How long after the window ends the object erases itself; someone who comes back sooner reuses the same alarm slot. */
const GRACIA_MS = 60_000;
const entero = (n, min, max) => Number.isInteger(n) && n >= min && n <= max;

export class LimiteDeUso extends DurableObject {
  /** Everything up to the write is synchronous, so parallel calls are counted one by one. A denied call is not counted. */
  async take(limit, windowMs) {
    if (!entero(limit, 1, 100_000) || !entero(windowMs, 1_000, 86_400_000)) throw new Error("Invalid rate limit");
    const { kv } = this.ctx.storage;
    const ahora = Date.now();
    const ventana = kv.get(VENTANA);
    if (ventana && ahora <= ventana.fin) {
      if (ventana.usos >= limit) return { allowed: false, waitMs: ventana.fin - ahora };
      kv.put(VENTANA, { usos: ventana.usos + 1, fin: ventana.fin });
      return { allowed: true, waitMs: 0 };
    }
    // On disk, not only in memory: an idle object leaves memory in seconds, long before a 10 minute or 1 day window ends.
    kv.put(VENTANA, { usos: 1, fin: ahora + windowMs });
    await this.ctx.storage.setAlarm(ahora + windowMs + GRACIA_MS);
    return { allowed: true, waitMs: 0 };
  }

  /** An object with empty storage stops existing: nothing is left of a key that is no longer used. */
  async alarm() {
    const ventana = this.ctx.storage.kv.get(VENTANA);
    if (ventana && Date.now() <= ventana.fin) await this.ctx.storage.setAlarm(ventana.fin + GRACIA_MS);
    else await this.ctx.storage.deleteAll();
  }
}

const worker = {
  fetch() { return new Response(null, { status: 404 }); },
};
export default worker;
