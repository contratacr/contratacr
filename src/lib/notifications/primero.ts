import type { SupabaseClient } from "@supabase/supabase-js";
import { areaWrite, settleArea } from "@/lib/data-d1";
import type { Call } from "@/lib/data-d1/read";

// The switch and the way to primero-d1.ts, which is only loaded when it is on (docs/infra/avisos-primero-d1.md): many routes carry this file.
/** Whether some person may have their notices saved first in D1. Which ones, D1 says. Off, nothing here is asked. */
export const avisosPrimero = () => areaWrite("avisos");
const d1 = () => import("./primero-d1");

/** The calls that `pedir` makes on a client, without making them. */
function anotadas(pedir: (db: Pick<SupabaseClient, "from">) => unknown): Call[] {
  const calls: Call[] = [];
  const q: unknown = new Proxy({}, { get: (_, nombre) => (typeof nombre === "string" && nombre !== "then" ? (...args: unknown[]) => { calls.push([nombre, args]); return q; } : undefined) });
  pedir({ from: () => q } as unknown as Pick<SupabaseClient, "from">);
  return calls;
}
/** What D1 answers to a query over `notifications` that already carries its owner; `null`: ask the database; `espera`: not now. The caller has checked who asks. */
export const leerPrimero = async (persona: string, pedir: (db: Pick<SupabaseClient, "from">) => unknown) => {
  if (!avisosPrimero()) return null;
  try { return await (await d1()).leer(persona, anotadas(pedir)); } catch { return null; }
};
export const cambiarPrimero = async (persona: string, que: "leer" | "borrar", cuales: { ids?: string[]; caso?: string }) => (avisosPrimero() ? (await d1()).cambiar(persona, que, cuales) : "base" as const);
/** The variable was turned off and this person may still have something on its way: it reaches the database before what they ask of it now. False: not yet. */
export const avisosAlDia = async (persona: string) => !process.env.NOTICES_D1_WRITE || avisosPrimero() || await settleArea("avisos", [persona], true);
/** See `traer` (primero-d1.ts). */
export const traerAvisos = async (personas: readonly string[]) => { if (avisosPrimero()) await d1().then((m) => m.traer(personas)).catch(() => {}); };
