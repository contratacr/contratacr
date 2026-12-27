/**
 * Cloudflare accepts 128 text values in a Worker, secrets included, and test went over it (2026-12-27). The switches of the copies in D1 travel together in one,
 * `DATOS_D1_INTERRUPTORES` ("CHAT_D1_SYNC=1 CHAT_D1_READ=1 …", scripts/cloudflare/data-d1-binding.mjs), and here each one is again a value of `env`, before
 * OpenNext copies it to process.env and before the scheduled jobs read it. The three Workers go through this. Without that value `env` is returned as it came.
 */
const UNO = /^([A-Z][A-Z0-9_]*)=([01])$/;
const hechos = new WeakMap<object, object>();

export function conInterruptores<E extends object>(env: E): E {
  const juntos = (env as { DATOS_D1_INTERRUPTORES?: unknown } | undefined)?.DATOS_D1_INTERRUPTORES;
  if (typeof juntos !== "string" || !juntos) return env;
  const hecho = hechos.get(env);
  if (hecho) return hecho as E;
  const todo = { ...env } as Record<string, unknown>;
  for (const par of juntos.split(" ")) {
    const x = UNO.exec(par);
    // One that is also set on its own wins.
    if (x && !(x[1]! in env)) todo[x[1]!] = x[2];
  }
  hechos.set(env, todo);
  return todo as E;
}
