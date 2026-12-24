import { despuesDeResponder } from "@/lib/after-response";
import type { CloudflareImagesBinding } from "@/lib/directory/photo-codec-cf-images";
import { VERSION_DE_IMAGEN } from "@/lib/seo/imagen-social";

/**
 * Fotos guardadas en WebP dentro de las imágenes para compartir. El dibujante solo lee JPEG y PNG: el enlace de Cloudflare
 * Images (`IMAGES`) las pasa a JPEG. Sin ese enlace todo esto queda apagado y la tarjeta lleva el símbolo.
 *
 * Plan gratis de Images: 5000 transformaciones distintas al mes; al pasarlo da el error 9422 y no cobra. Con el plan de pago
 * SÍ cobra lo que pase de ahí (https://developers.cloudflare.com/images/pricing/). El enlace va solo en el Worker que dibuja
 * (wrangler.pro.jsonc): en los otros, pickPhotoCodec empezaría a gastar el mismo cupo con las fotos que se suben.
 */
const ANCHO = 1200, ESPERA_MS = 2500, GUARDADA_S = 3600;

async function enlaceDeImagenes(): Promise<CloudflareImagesBinding | null> {
  try {
    const { getCloudflareContext } = await import("@opennextjs/cloudflare");
    return (getCloudflareContext().env as { IMAGES?: CloudflareImagesBinding }).IMAGES ?? null;
  } catch {
    return null;
  }
}
export const hayConversionDeFotos = async () => (await enlaceDeImagenes()) !== null;

const esWebp = (b: Uint8Array) => b.length > 12 && String.fromCharCode(...b.subarray(0, 4), ...b.subarray(8, 12)) === "RIFFWEBP";

/** WebP → JPEG de 1200 de ancho como máximo, o null: sin enlace, sin cupo, con error o si tarda más de `espera`. */
export async function webpAJpeg(bytes: Uint8Array<ArrayBuffer>, espera = ESPERA_MS): Promise<Uint8Array<ArrayBuffer> | null> {
  const images = esWebp(bytes) && espera > 0 ? await enlaceDeImagenes() : null;
  if (!images) return null;
  let reloj: ReturnType<typeof setTimeout> | undefined;
  const convertir = (async () => {
    const r = await images.input(new Blob([bytes]).stream()).transform({ width: ANCHO, fit: "scale-down" }).output({ format: "image/jpeg", quality: 82, metadata: "none" });
    return new Uint8Array(await new Response(r.image()).arrayBuffer());
  })().catch(() => null);
  try {
    return await Promise.race([convertir, new Promise<null>((listo) => { reloj = setTimeout(() => listo(null), Math.min(espera, ESPERA_MS)); })]);
  } finally {
    clearTimeout(reloj);
  }
}

/**
 * La imagen terminada de una dirección, guardada una hora en la caché del centro de datos, para no repetir la conversión en
 * cada visita. Una hora, como el `revalidate` de estas imágenes: una foto retirada deja de salir pronto. Solo se guardan las
 * que llevan foto (JPEG): el símbolo por una falla pasajera no se queda. Sin el enlace no se guarda ni se lee nada.
 */
export async function imagenGuardada(ruta: string, dibujar: () => Promise<Response>): Promise<Response> {
  let cache: Cache | null = null;
  try { cache = (await enlaceDeImagenes()) ? (globalThis as unknown as { caches?: { default?: Cache } }).caches?.default ?? null : null; } catch { /* sin caché */ }
  if (!cache) return dibujar();
  const clave = new Request(`${(process.env.NEXT_PUBLIC_APP_URL || "https://contratacr.com").replace(/\/$/, "")}/__ccr-edge-cache/v1/imagen/${VERSION_DE_IMAGEN}/${encodeURIComponent(process.env.NEXT_PUBLIC_SUPABASE_URL || "")}/${ruta.split("/").map(encodeURIComponent).join("/")}`);
  const guardada = await cache.match(clave).catch(() => undefined);
  const conCache = (cuerpo: BodyInit | null, control: string) => new Response(cuerpo, { headers: { "Content-Type": "image/jpeg", "Cache-Control": control } });
  if (guardada) return conCache(guardada.body, `public, max-age=${GUARDADA_S}`);
  const imagen = await dibujar();
  if (imagen.headers.get("Content-Type") !== "image/jpeg") return imagen;
  const bytes = await imagen.arrayBuffer();
  despuesDeResponder(cache.put(clave, conCache(bytes, `public, max-age=${GUARDADA_S}`)), "imagen para compartir");
  return new Response(bytes, { headers: imagen.headers });
}
