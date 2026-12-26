import type { SupabaseClient } from "@supabase/supabase-js";
import { avisosPrimero } from "./primero";

/**
 * THE ONE DOOR OF THE NOTICES (docs/infra/puerta-de-avisos.md). Every notice the server gives goes through here: the row in
 * `notifications` and its push. Both live in Supabase, and the push leaves from the queue the row fills (167). With
 * NOTICES_D1_WRITE, whoever has their notices in D1 gets the row there first and Supabase receives it after (primero-d1.ts).
 * A notice given anywhere else fails tests/direct-chat/puerta-de-avisos.test.mjs.
 *
 * It decides nothing about people: who is told, and with what words, is the business of whoever calls, after its own checks.
 */
export type Aviso = { user_id: string; type: string; title: string; message: string; data?: Record<string, unknown>; read?: boolean };

export type AvisoConLlave = Aviso & {
  /** What happened, never when it was told: `solicitud:<id>:nueva`. If it can happen again, it carries what tells one time from
   * the other and is saved with it. The person is added here, so the notice of one never takes the place of another's. */
  llave: string;
  /** Only for the notices that already had an identifier of their own before this door. */
  id?: string;
};

export type AvisoConId = Aviso & { id: string; created_at?: string };
type Db = Pick<SupabaseClient, "from">;
export type ErrorDeAviso = { message: string; code?: string };

/** The identifier of a notice comes from its key, so the primary key of the table already refuses the second one. */
export async function idDeAviso(texto: string): Promise<string> {
  const h = new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(texto))).slice(0, 16);
  h[6] = (h[6] & 0x0f) | 0x50; h[8] = (h[8] & 0x3f) | 0x80;
  const x = Array.from(h, (b) => b.toString(16).padStart(2, "0")).join("");
  return `${x.slice(0, 8)}-${x.slice(8, 12)}-${x.slice(12, 16)}-${x.slice(16, 20)}-${x.slice(20)}`;
}

/** Saves the notices and sends their push. The ones already given are left alone and send nothing. All in one write: all or none. With
 * people on both sides (D1 first), the write of each side: `nuevos` says who already has theirs even when the other one failed. */
export async function avisar(db: Db, avisos: AvisoConLlave | AvisoConLlave[]): Promise<{ nuevos: Aviso[]; error: ErrorDeAviso | null }> {
  let filas: AvisoConId[] = await Promise.all([avisos].flat().map(async ({ llave, id, ...aviso }) => ({ id: id ?? await idDeAviso(`${llave}:${aviso.user_id}`), ...aviso })));
  if (!filas.length) return { nuevos: [], error: null };
  // Always in the same order: two calls with the same people wait for each other instead of getting stuck.
  filas.sort((a, b) => a.user_id.localeCompare(b.user_id) || a.id.localeCompare(b.id));
  const guardados: Aviso[] = [];
  if (avisosPrimero()) {
    // The same hour in both places: if D1 took too long to answer, the row the database gets is the same notice.
    const created_at = new Date().toISOString().replace(/\.?0*Z$/, "+00:00");
    const { guardar } = await import("./primero-d1");
    const { nuevos, resto, personas } = await guardar(filas.map((fila) => ({ ...fila, created_at })));
    if (personas.length) (await import("@/lib/realtime/emitir")).avisarCopiado(personas, { tema: "avisos", que: "nuevo" });
    guardados.push(...nuevos);
    if (!resto.length) return { nuevos: guardados, error: null };
    filas = resto;
  }
  const { data, error } = await db.from("notifications")
    .upsert(filas.length === 1 ? filas[0] : filas, { onConflict: "id", ignoreDuplicates: true }).select("id");
  if (error) return { nuevos: guardados, error };
  const entraron = new Set((data ?? []).map((fila) => fila.id as string));
  const nuevos = filas.filter((fila) => entraron.has(fila.id));
  await empujar(nuevos);
  return { nuevos: [...guardados, ...nuevos], error: null };
}

/** The push of a notice that the database saved by itself, in the same transaction as what happened (a message, an answer of support). */
export async function empujarGuardado(aviso: Pick<Aviso, "user_id" | "title" | "message" | "data">): Promise<void> {
  await empujar([aviso]);
}

/** Loaded only when there is something to push: more than twenty routes carry this file. Never throws: the notice is already saved. */
async function empujar(avisos: Pick<Aviso, "user_id" | "title" | "message" | "data">[]) {
  if (!avisos.length) return;
  try {
    const { sendNotificationPush } = await import("@/lib/push/notify");
    const enviar = (a: (typeof avisos)[number]) => sendNotificationPush({ userId: a.user_id, title: a.title, message: a.message, data: a.data });
    // The first one finds out whether the queue exists; the rest already know.
    await enviar(avisos[0]);
    await Promise.all(avisos.slice(1).map(enviar));
  } catch (error) {
    console.error("[avisar] push", error);
  }
}
