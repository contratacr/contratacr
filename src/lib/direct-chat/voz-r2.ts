/**
 * R2 de las notas de voz (solo servidor). Reutiliza el binding PLACE_PHOTOS: privado, sin r2.dev ni dominio propio, y
 * ya presente en los tres Workers, así no hace falta crear otro bucket antes de desplegar. Prefijo propio
 * `<host>/mensajes-voz/`; /api/fotos-lugar lo rechaza.
 */
export type VozR2Object = { body: ReadableStream; size: number; httpMetadata?: { contentType?: string } };
export type VozR2 = {
  put(key: string, value: Uint8Array, options: { httpMetadata: { contentType: string } }): Promise<unknown>;
  get(key: string, options?: { range?: { offset: number; length: number } }): Promise<VozR2Object | null>;
  head(key: string): Promise<{ size: number } | null>;
  delete(keys: string | string[]): Promise<void>;
};

export async function bucketDeVoz(): Promise<VozR2 | null> {
  try {
    const { getCloudflareContext } = await import("@opennextjs/cloudflare");
    return (getCloudflareContext().env as { PLACE_PHOTOS?: VozR2 }).PLACE_PHOTOS ?? null;
  } catch {
    return null;
  }
}

export const hostDelProyecto = () => new URL(process.env.NEXT_PUBLIC_SUPABASE_URL!).hostname;

/** Borra las notas (si falla, no frena el borrado del mensaje: el objeto queda huérfano pero ya no se sirve). `estricto`: falla, para quien vuelve a intentarlo. */
export async function borrarNotasDeVoz(keys: (string | null | undefined)[], estricto = false) {
  const limpias = keys.filter((k): k is string => typeof k === "string" && k.includes("/mensajes-voz/"));
  if (!limpias.length) return;
  try { await (await bucketDeVoz())?.delete(limpias); } catch (e) { if (estricto) throw e; console.error("[voz] delete failed", e); }
}

/**
 * Borrado de cuenta: quita de R2 todas las notas de voz que la persona envió y deja las filas sin llave. A diferencia de
 * borrarNotasDeVoz, falla si no puede borrar (el borrado de la cuenta se reintenta en vez de dejar audio guardado).
 * Antes de la migración 776 (sin la columna) no hay nada que borrar.
 */
type DbLike = { from(t: string): any }; // eslint-disable-line @typescript-eslint/no-explicit-any
export async function borrarNotasDeVozDeLaPersona(db: DbLike, userId: string, bucket?: VozR2 | null) {
  const { data, error } = await db.from("direct_messages").select("id, voice_key").eq("sender_id", userId).not("voice_key", "is", null);
  if (error) { if (/voice_key/.test(error.message ?? "")) return 0; throw new Error(error.message); }
  const filas = ((data ?? []) as { id: string; voice_key: string | null }[]).filter((f) => f.voice_key?.includes("/mensajes-voz/"));
  if (!filas.length) return 0;
  const r2 = bucket === undefined ? await bucketDeVoz() : bucket;
  if (!r2) throw new Error("Voice notes cleanup needs the R2 binding");
  for (let i = 0; i < filas.length; i += 100) {
    const lote = filas.slice(i, i + 100);
    await r2.delete(lote.map((f) => f.voice_key!));
    const { error: e } = await db.from("direct_messages").update({ voice_key: null }).in("id", lote.map((f) => f.id));
    if (e) throw new Error(e.message);
  }
  return filas.length;
}
