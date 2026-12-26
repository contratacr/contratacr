// Caída detectada sola (dueño 2026-12-22): si la base de datos deja de responder, el sitio muestra la misma página de
// mantenimiento sin que nadie toque nada, y vuelve solo. El cron de cada minuto del Worker prueba la base y guarda el
// resultado en R2; cada visita solo lee ese resultado. Un tropiezo suelto no cuenta: hacen falta 3 pruebas fallidas
// seguidas para mostrarla y 2 buenas seguidas para quitarla. Ante cualquier duda (sin dato, dato viejo, R2 lento) el
// sitio sigue abierto. Sin dependencias y con tipos borrables: tests/ci/outage-watch.test.mjs lo carga con Node.

export type OutageState = { down: boolean; fails: number; oks: number; checkedAt: number; since: number | null };
export const OUTAGE_FAILS_TO_CLOSE = 3;
export const OUTAGE_OKS_TO_OPEN = 2;
/** Si el cron deja de correr, el último dato vence y el sitio queda abierto. */
export const OUTAGE_STATE_MAX_AGE_MS = 5 * 60_000;
const MEMORY_MS = 20_000;
const PROBE_TIMEOUT_MS = 10_000;

type Bucket = { get(key: string): Promise<{ json(): Promise<unknown> } | null>; put(key: string, value: string): Promise<unknown> };
type OutageEnv = { NEXT_PUBLIC_SUPABASE_URL?: string; SUPABASE_SERVICE_ROLE_KEY?: string; NEXT_INC_CACHE_R2_BUCKET?: Bucket };

export const OUTAGE_INITIAL: OutageState = { down: false, fails: 0, oks: 0, checkedAt: 0, since: null };

export function nextOutageState(previous: OutageState, ok: boolean, now: number): OutageState {
  const fails = ok ? 0 : Math.min(previous.fails + 1, 1000);
  const oks = ok ? Math.min(previous.oks + 1, OUTAGE_OKS_TO_OPEN) : 0;
  const down = previous.down ? oks < OUTAGE_OKS_TO_OPEN : fails >= OUTAGE_FAILS_TO_CLOSE;
  return { down, fails, oks, checkedAt: now, since: down ? (previous.down ? previous.since : now) : null };
}

export function isOutageActive(state: OutageState | null | undefined, now: number): boolean {
  return !!state && state.down === true && now - state.checkedAt < OUTAGE_STATE_MAX_AGE_MS;
}

function parseState(value: unknown): OutageState | null {
  const s = value as Partial<OutageState> | null;
  if (!s || typeof s.down !== "boolean" || typeof s.fails !== "number" || typeof s.oks !== "number" || typeof s.checkedAt !== "number") return null;
  return { down: s.down, fails: s.fails, oks: s.oks, checkedAt: s.checkedAt, since: typeof s.since === "number" ? s.since : null };
}

/** Una clave por base: test y producción nunca leen el dato de la otra. */
function stateKey(env: OutageEnv): string | null {
  try { return `ops/outage-${new URL(env.NEXT_PUBLIC_SUPABASE_URL ?? "").hostname}.json`; } catch { return null; }
}

async function readState(env: OutageEnv): Promise<OutageState | null> {
  const key = stateKey(env);
  if (!key || !env.NEXT_INC_CACHE_R2_BUCKET) return null;
  const object = await env.NEXT_INC_CACHE_R2_BUCKET.get(key);
  return object ? parseState(await object.json()) : null;
}

/** Una lectura mínima. Solo cuentan como caída el silencio y los 5xx; un 4xx es una base que contesta. */
export async function probeDatabase(env: OutageEnv, doFetch: typeof fetch = fetch): Promise<boolean> {
  const key = env.SUPABASE_SERVICE_ROLE_KEY ?? "";
  for (let attempt = 0; attempt < 2; attempt++) {
    try {
      const response = await doFetch(`${(env.NEXT_PUBLIC_SUPABASE_URL ?? "").replace(/\/$/, "")}/rest/v1/provincias?select=id&limit=1`, {
        headers: { apikey: key, Authorization: `Bearer ${key}` }, signal: AbortSignal.timeout(PROBE_TIMEOUT_MS),
      });
      await response.body?.cancel();
      if (response.status < 500) return true;
    } catch { /* sin respuesta: segundo intento */ }
  }
  return false;
}

/** Cron de cada minuto. Devuelve si el sitio debe seguir cerrado (los demás trabajos del minuto se saltan). `answered`: la base
 *  ya contestó en este minuto (src/lib/cron/pending.ts) y no hace falta probarla; que no lo haya hecho no es una caída. */
export async function runOutageWatch(env: OutageEnv, doFetch: typeof fetch = fetch, now: () => number = Date.now, answered = false): Promise<boolean> {
  const key = stateKey(env);
  if (!key || !env.SUPABASE_SERVICE_ROLE_KEY || !env.NEXT_INC_CACHE_R2_BUCKET) return false;
  const previous = (await readState(env).catch(() => null)) ?? OUTAGE_INITIAL;
  const next = nextOutageState(previous, answered || await probeDatabase(env, doFetch), now());
  // Sano y sin cambios: no se escribe nada (una escritura por minuto solo mientras algo anda mal).
  if (next.down || previous.down || next.fails !== previous.fails) await env.NEXT_INC_CACHE_R2_BUCKET.put(key, JSON.stringify(next));
  if (next.down !== previous.down) console.warn(next.down ? "[caida] la base no responde: página de mantenimiento activada" : "[caida] la base volvió: sitio abierto");
  return next.down;
}

let memory: { state: OutageState | null; readAt: number } | null = null;
export function resetOutageMemory() { memory = null; }

/** Lo que consulta cada visita. Con dato en memoria no espera nada; sin él, espera a R2 un instante como máximo. */
export async function outageActive(env: OutageEnv, ctx: { waitUntil(p: Promise<unknown>): void } | undefined, now: number = Date.now()): Promise<boolean> {
  if (memory && now - memory.readAt < MEMORY_MS) return isOutageActive(memory.state, now);
  const refresh = readState(env).then((state) => { memory = { state, readAt: now }; return state; }).catch(() => memory?.state ?? null);
  ctx?.waitUntil(refresh);
  // Abierto según el último dato: se responde ya y se actualiza por detrás.
  if (memory && !isOutageActive(memory.state, now)) return false;
  const waited = await Promise.race([refresh, new Promise<undefined>((resolve) => setTimeout(() => resolve(undefined), 200))]);
  return isOutageActive(waited === undefined ? memory?.state : waited, now);
}
