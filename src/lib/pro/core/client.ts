import type { Answer, Call } from "./core";
import type { CoreCode } from "./errors";
import type { Needs, SessionSource } from "./session";
import { homeOf, livesThere } from "./place-today";
import { coreAll, coreOn } from "./switch";

// How a route reaches the business (docs/infra/negocio-en-objetos.md), when the switch is on.
export { coreOn };

const WAIT_MS = 8_000;
type Stub = { ask(call: Call): Promise<Answer> };
type Namespace = { idFromName(name: string): unknown; get(id: unknown): Stub };
/** The businesses, without the package of the adapter: the middleware would carry all of it (as in src/lib/session/session-copy.ts). */
export const businesses = () => ((globalThis as Record<symbol, unknown>)[Symbol.for("__cloudflare-context__")] as { env?: { NEGOCIO?: Namespace } } | undefined)?.env?.NEGOCIO;

const STATUS: Record<CoreCode, number> = { "42501": 403, "40001": 409, "23505": 409, "54000": 429, "22023": 400, P0002: 400, "23503": 400, "23514": 400, XX000: 503 };
export const coreStatus = (code: CoreCode) => STATUS[code];

export type CoreResult = Answer | { ok: false; code: "signed_out" | "unavailable"; message: string };
/**
 * One command to a business. With the switch on there is no way back to the database for the same thing: when the object does not answer, it says so, and the same
 * `id` may be sent again, because a change that was already made is not made twice.
 */
export async function askCore(source: SessionSource, ask: { owner: string | null; command: string; id?: string; args?: Record<string, unknown> }, needs?: Needs): Promise<CoreResult> {
  const lost = { ok: false, code: "unavailable", message: "The business did not answer" } as const;
  if (!coreOn()) return lost;
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    const session = await source(ask.owner, needs);
    if (!session) return { ok: false, code: "signed_out", message: "Nobody is signed in" };
    const all = businesses(), owner = ask.owner ?? session.person?.id;
    if (!all || !owner) return lost;
    // Nobody asks the object of a business that is in the database: it would be an empty one, or a copy.
    const home = coreAll() ? "object" : await homeOf(owner); if (!home || !livesThere(home)) return lost;
    const wait = new Promise<CoreResult>((resolve) => { timer = setTimeout(() => resolve(lost), WAIT_MS); });
    return await Promise.race([all.get(all.idFromName(owner)).ask({ ...ask, owner, session }), wait]);
  } catch {
    return lost;
  } finally {
    clearTimeout(timer);
  }
}
