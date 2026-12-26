import "server-only";

// Reading an open conversation again without what is not needed (docs/infra/mensajes-relectura.md). Off unless CHAT_LEAN_REREAD is 1 AND `scope` is `all` in
// D1 (0035). Any doubt is "off": no binding, no table, a slow or failed read. Off, the route asks and writes exactly as before.
// It decides no permission: the route has already read the conversation and checked who asks before it looks at this.

type D1 = { prepare(sql: string): { all<T>(): Promise<{ results: T[] }> } };
const TOPE_MS = 300;

export async function relecturaCorta(): Promise<boolean> {
  if (process.env.CHAT_LEAN_REREAD !== "1") return false;
  let reloj: ReturnType<typeof setTimeout> | undefined;
  try {
    const { getCloudflareContext } = await import("@opennextjs/cloudflare");
    const d1 = (getCloudflareContext().env as { DATOS_D1?: D1 }).DATOS_D1;
    if (!d1) return false;
    const tarde = new Promise<null>((si) => { reloj = setTimeout(() => si(null), TOPE_MS); });
    const leido = await Promise.race([d1.prepare("select v from chat_reread_state where k='scope'").all<{ v: string }>(), tarde]);
    return leido?.results?.[0]?.v === "all";
  } catch { return false; } finally { clearTimeout(reloj); }
}

/** The browser already has this conversation's row in its list and asks only for the messages (relectura-cliente.ts). */
export const sinFila = (params: URLSearchParams) => params.get("fila") === "0";

export { porMarcar, visibles } from "./objeto-reglas";
