import { getCloudflareContext } from "@opennextjs/cloudflare";
import type { Answer, Call } from "./core";
import type { CoreCode } from "./errors";
import type { SessionSource } from "./session";

// How a route reaches the business (docs/infra/negocio-en-objetos.md). One switch, off by default: while it is off nothing here is called and each route goes on as today.
export const coreOn = () => process.env.PRO_NEGOCIO_DO === "1";

const WAIT_MS = 8_000;
type Stub = { ask(call: Call): Promise<Answer> };
type Namespace = { idFromName(name: string): unknown; get(id: unknown): Stub };

const STATUS: Record<CoreCode, number> = { "42501": 403, "40001": 409, "23505": 409, "54000": 429, "22023": 400, P0002: 400, "23503": 400, "23514": 400, XX000: 503 };
export const coreStatus = (code: CoreCode) => STATUS[code];

export type CoreResult = Answer | { ok: false; code: "signed_out" | "unavailable"; message: string };
/**
 * One command to a business. With the switch on there is no way back to the database for the same thing: when the object does not answer, it says so, and the same
 * `id` may be sent again, because a change that was already made is not made twice.
 */
export async function askCore(source: SessionSource, ask: { owner: string | null; command: string; id?: string; args?: Record<string, unknown> }, needs?: { hours?: boolean; anybody?: boolean }): Promise<CoreResult> {
  const lost = { ok: false, code: "unavailable", message: "The business did not answer" } as const;
  if (!coreOn()) return lost;
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    const session = await source(ask.owner, needs);
    if (!session) return { ok: false, code: "signed_out", message: "Nobody is signed in" };
    const all = (getCloudflareContext().env as unknown as { NEGOCIO?: Namespace }).NEGOCIO, owner = ask.owner ?? session.person?.id;
    if (!all || !owner) return lost;
    const wait = new Promise<CoreResult>((resolve) => { timer = setTimeout(() => resolve(lost), WAIT_MS); });
    return await Promise.race([all.get(all.idFromName(owner)).ask({ ...ask, owner, session }), wait]);
  } catch {
    return lost;
  } finally {
    clearTimeout(timer);
  }
}
