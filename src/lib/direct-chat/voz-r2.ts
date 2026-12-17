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

/** Borra las notas (si falla, no frena el borrado del mensaje: el objeto queda huérfano pero ya no se sirve). */
export async function borrarNotasDeVoz(keys: (string | null | undefined)[]) {
  const limpias = keys.filter((k): k is string => typeof k === "string" && k.includes("/mensajes-voz/"));
  if (!limpias.length) return;
  try { await (await bucketDeVoz())?.delete(limpias); } catch (e) { console.error("[voz] delete failed", e); }
}
