/** Fotos del problema en una solicitud: como máximo 5, y solo las que la misma cuenta subió por /api/upload/photo. */
export const REQUEST_PHOTOS_MAX = 5;

export function cleanRequestPhotoUrls(raw: unknown, userId: string): string[] {
  if (!Array.isArray(raw)) return [];
  const own = `contratacr/portfolio/${userId}/`;
  const out: string[] = [];
  for (const value of raw) {
    if (typeof value !== "string" || value.length > 600) continue;
    let url: URL;
    try { url = new URL(value); } catch { continue; }
    const local = url.protocol === "http:" && (url.hostname === "127.0.0.1" || url.hostname === "localhost");
    if (url.protocol !== "https:" && !local) continue;
    // R2 y el almacén local guardan la clave con el id de quien subió; Cloudinary (respaldo viejo) solo la carpeta.
    const mine = decodeURIComponent(url.pathname).includes(own) || (url.hostname === "res.cloudinary.com" && url.pathname.includes("/contratacr/portfolio/"));
    if (!mine || out.includes(value)) continue;
    out.push(value);
    if (out.length >= REQUEST_PHOTOS_MAX) break;
  }
  return out;
}
