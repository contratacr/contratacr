import "server-only";
import { publicValue } from "@/lib/edge-cache/public-rpc";

/** How long a live read may keep a visitor waiting when there is a kept answer to show. */
const PATIENCE_MS = 2500;

/**
 * A live public read that is never an error screen while a good answer is at hand (owner 2026-12-22: right after a deploy every
 * page asks the database at once, and for a minute Profesionales, Empleos and Solicitudes said «No pudimos cargar»).
 * The live answer always wins when it arrives in time, so publishing and editing show at once. A failed or slow read shows the
 * last good answer; with none, the read is awaited and tried once more. `toKeep` removes what must not be stored.
 */
export async function liveOrKept<T>(key: string, read: () => Promise<T>, { toKeep = (value: T) => value, renewSeconds = 60, maxAgeSeconds = 21_600 }: { toKeep?: (value: T) => T; renewSeconds?: number; maxAgeSeconds?: number } = {}): Promise<T> {
  const options = { freshSeconds: renewSeconds, maxStaleSeconds: renewSeconds, maxErrorSeconds: maxAgeSeconds };
  const name = encodeURIComponent(key);
  const keep = (value: T) => publicValue(name, async () => toKeep(value), options).then(() => undefined, () => undefined);
  const live = read();
  let timer: ReturnType<typeof setTimeout> | undefined;
  const first = await Promise.race([
    live.then((value) => ({ value }), () => "failed" as const),
    new Promise<"slow">((done) => { timer = setTimeout(() => done("slow"), PATIENCE_MS); }),
  ]);
  clearTimeout(timer);
  if (typeof first === "object") { await keep(first.value); return first.value; }
  const kept = await publicValue<T>(name, async () => { throw new Error(`live read ${first}`); }, options).then((value) => ({ value }), () => null);
  if (kept) return kept.value;
  const value = await live.catch(async () => { await new Promise((done) => setTimeout(done, 250)); return read(); });
  await keep(value);
  return value;
}
