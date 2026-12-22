/** Rules of /api/media/canvas (src/app/api/media/canvas/route.ts), without Next imports so a spec can call them. */

// NUESTROS HOSTS, no solo el CDN. Las fotos no viven todas en
// assets.contratacr.com: las hay servidas desde el propio sitio
// (contratacr.com, test.contratacr.com), y con esas el proxy respondia 400 y la
// tarjeta con QR salia con las INICIALES en vez de la foto de la cuenta.
const HOSTS = new Set([
  "assets.contratacr.com",
  "res.cloudinary.com",
  "contratacr.com",
  "www.contratacr.com",
  "test.contratacr.com",
]);

/** Photo formats only: an SVG can carry a script and would run under our own domain. */
const PHOTO_TYPES = new Set(["image/jpeg", "image/png", "image/webp", "image/avif", "image/gif"]);

export const MAX_CANVAS_BYTES = 10 * 1024 * 1024;

/** The address to fetch, or null. res.cloudinary.com is shared by every Cloudinary account: only our own cloud passes. */
export function canvasTarget(raw: string, cloudName: string | undefined): URL | null {
  let target: URL;
  try { target = new URL(raw); } catch { return null; }
  if (target.protocol !== "https:" || target.port || target.username || target.password || !HOSTS.has(target.hostname)) return null;
  if (target.hostname === "res.cloudinary.com" && (!cloudName || !target.pathname.startsWith(`/${cloudName}/`))) return null;
  // The proxy never calls itself.
  if (/^\/+api\/+media\//i.test(target.pathname)) return null;
  return target;
}

/** The plain photo type of a response («image/PNG; charset=x» → «image/png»), or null when it is not a photo. */
export function photoType(contentType: string | null): string | null {
  const type = (contentType ?? "").split(";")[0].trim().toLowerCase();
  return PHOTO_TYPES.has(type) ? type : null;
}

/** The body, or null once it goes over `max` (the declared length can be missing or false, so the bytes are counted). */
export async function readUpTo(response: Response, max = MAX_CANVAS_BYTES): Promise<Uint8Array<ArrayBuffer> | null> {
  if (Number(response.headers.get("content-length") ?? 0) > max) {
    await response.body?.cancel();
    return null;
  }
  const reader = response.body?.getReader();
  if (!reader) return new Uint8Array(0);
  const chunks: Uint8Array[] = [];
  let size = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    size += value.byteLength;
    if (size > max) { await reader.cancel(); return null; }
    chunks.push(value);
  }
  const out = new Uint8Array(size);
  let at = 0;
  for (const chunk of chunks) { out.set(chunk, at); at += chunk.byteLength; }
  return out;
}
