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

type Fila = { sender_id?: unknown; read_at?: unknown; delivered_at?: unknown; hidden_for?: unknown };
/**
 * What opening the conversation still has to write, from ALL its messages (also the ones this person hid): the same rows the three updates
 * of the route would change. An update that would change no row is not sent.
 */
export function porMarcar(todos: readonly Fila[], userId: string, sinLeer: unknown) {
  const ajenos = todos.filter((m) => m.sender_id !== userId);
  return { leer: ajenos.some((m) => !m.read_at), recibir: ajenos.some((m) => !m.delivered_at), contar: Number(sinLeer ?? 0) > 0 };
}
/** The messages this person sees, without the column that says who hid each one. */
export function visibles<T extends Fila>(todos: readonly T[], userId: string): Omit<T, "hidden_for">[] {
  return todos.filter((m) => !(Array.isArray(m.hidden_for) && m.hidden_for.includes(userId))).map(({ hidden_for: _oculto, ...m }) => { void _oculto; return m; });
}
