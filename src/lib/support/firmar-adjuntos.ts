import type { SupabaseClient } from "@supabase/supabase-js";
import { fileBucket } from "@/lib/files";
import { attachmentUrl } from "@/lib/files/access";
import { quarantinedPaths } from "@/lib/moderation/files";
import { BUCKET_SOPORTE, type AdjuntoDeSoporte } from "./adjuntos";

/**
 * Pone a cada adjunto su enlace: la ruta propia, que revisa el permiso en cada pedido, o el enlace firmado de Supabase
 * (1 h, en una sola llamada). `casoSinCuenta`: el caso abierto con el enlace del correo, que tiene su propia ruta.
 */
export async function firmarAdjuntos<T extends { attachments?: AdjuntoDeSoporte[] | null }>(db: SupabaseClient, mensajes: T[], casoSinCuenta?: string): Promise<T[]> {
  const rutas = mensajes.flatMap((m) => (m.attachments ?? []).map((a) => a.path));
  if (!rutas.length) return mensajes;
  const held = await quarantinedPaths(db, BUCKET_SOPORTE, rutas);
  const porRuta = new Map<string | null, string>();
  const porFirmar: string[] = [];
  for (const ruta of rutas) {
    if (held.has(ruta)) continue;
    const propia = attachmentUrl(BUCKET_SOPORTE, ruta, casoSinCuenta);
    if (propia) porRuta.set(ruta, propia); else porFirmar.push(ruta);
  }
  if (porFirmar.length) {
    const { data } = await fileBucket(db, BUCKET_SOPORTE).createSignedUrls(porFirmar, 60 * 60);
    for (const f of data ?? []) porRuta.set(f.path, f.signedUrl);
  }
  return mensajes.map((m) => (m.attachments?.length
    ? { ...m, attachments: m.attachments.map((a) => ({ ...a, url: porRuta.get(a.path) ?? null })) }
    : m));
}
