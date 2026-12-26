// Realtime in Durable Objects (docs/infra/tiempo-real-do.md): what travels, shared by the browser, the site and the object.
// A signal says WHAT changed, never the content: the browser then asks the usual routes, which check the permission again.
// Relative imports only: the main Worker and the object's Worker bundle this without the "@/" alias.

export const RUTA_TIEMPO_REAL = "/api/tiempo-real";
export const AREAS = ["avisos", "chat"] as const;
export type Area = (typeof AREAS)[number];

export type SenalDeAviso = { tema: "avisos"; que: "nuevo" | "cambio" };
/**
 * `c` is the conversation and `a` the server time in ms.
 *  mensaje   the other person wrote           hilo      a message of the thread was edited or deleted
 *  bandeja   the list or its counters moved   visto / recibido   my messages up to `a` were read / delivered
 */
export type SenalDeChat = { tema: "chat"; que: "mensaje" | "hilo" | "bandeja" | "visto" | "recibido"; c?: string; a?: number };
export type Senal = SenalDeAviso | SenalDeChat;

/** Close codes of the object. RENOVAR: the permission ended, connect again to be checked again. */
export const CIERRE = { renovar: 4001, abandonada: 4002, cuenta: 4003 } as const;

const QUE: Record<Area, readonly string[]> = { avisos: ["nuevo", "cambio"], chat: ["mensaje", "hilo", "bandeja", "visto", "recibido"] };
const UUID = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;

/** Only the known fields of a known signal, or null: nothing else can ever be sent, not even by a mistake of ours. */
export function senalLimpia(valor: unknown): Senal | null {
  if (!valor || typeof valor !== "object") return null;
  const { tema, que, c, a } = valor as Record<string, unknown>;
  if ((tema !== "avisos" && tema !== "chat") || typeof que !== "string" || !QUE[tema].includes(que)) return null;
  if (tema === "avisos") return { tema, que } as SenalDeAviso;
  return {
    tema, que,
    ...(typeof c === "string" && UUID.test(c) ? { c } : {}),
    ...(typeof a === "number" && Number.isFinite(a) ? { a } : {}),
  } as SenalDeChat;
}
