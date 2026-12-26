import { hayConversionDeFotos, webpAJpeg } from "@/lib/seo/foto-webp";

/** Las fotos de las imágenes para compartir (el dibujo está en ./tarjeta.tsx). El dibujante solo lee JPEG y PNG. */
export const OG_TAMANO = { width: 1200, height: 630 };
export const OG_TIPO = "image/png";
/** Una foto propia (promoción, anuncio, negocio) más pesada que esto no se baja. */
export const PESO_MAXIMO_DE_FOTO = 900 * 1024;

/**
 * Baja una foto para dibujarla en una tarjeta de compartir, como data URL, o
 * null si es más pesada que `maxBytes`, no es JPEG/PNG o tarda más de 4 s.
 * Bajarlas enteras sin límite agotaba la memoria del Worker (128 MB) y una
 * descarga lenta lo dejaba colgado (registros de Cloudflare, 5 y 6-oct-2026).
 */
function dimensionesDeFoto(bytes: Uint8Array): { width: number; height: number } | null {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  if (bytes.length >= 24 && view.getUint32(0) === 0x89504e47 && view.getUint32(4) === 0x0d0a1a0a && view.getUint32(12) === 0x49484452) {
    const width = view.getUint32(16), height = view.getUint32(20);
    return width && height ? { width, height } : null;
  }
  if (bytes.length < 4 || bytes[0] !== 0xff || bytes[1] !== 0xd8) return null;
  let offset = 2;
  while (offset < bytes.length) {
    if (bytes[offset++] !== 0xff) return null;
    while (bytes[offset] === 0xff) offset++;
    const marker = bytes[offset++];
    if (marker === undefined || marker === 0xda || marker === 0xd9) return null;
    if (marker === 0x01 || marker >= 0xd0 && marker <= 0xd7) continue;
    if (offset + 2 > bytes.length) return null;
    const length = view.getUint16(offset);
    if (length < 2 || offset + length > bytes.length) return null;
    if ([0xc0, 0xc1, 0xc2, 0xc3, 0xc5, 0xc6, 0xc7, 0xc9, 0xca, 0xcb, 0xcd, 0xce, 0xcf].includes(marker)) {
      if (length < 8) return null;
      const height = view.getUint16(offset + 3), width = view.getUint16(offset + 5);
      return width && height ? { width, height } : null;
    }
    offset += length;
  }
  return null;
}

export async function fotoLiviana(url: string, maxBytes: number, webp?: { hasta: number }, pedir: (url: string, opciones: { signal: AbortSignal }) => Promise<Response> = fetch): Promise<string | null> {
  try {
    const espera = webp ? Math.min(4000, webp.hasta - Date.now()) : 4000;
    if (espera <= 0) return null;
    const respuesta = await pedir(url, { signal: AbortSignal.timeout(espera) });
    if (!respuesta.ok) return null;
    if (Number(respuesta.headers.get("content-length") || 0) > maxBytes) return null;
    let tipo = respuesta.headers.get("content-type") || "image/jpeg";
    const convertir = !!webp && /^image\/webp/.test(tipo);
    if (!convertir && !/^image\/(jpeg|png)/.test(tipo)) return null;
    let datos = new Uint8Array(await respuesta.arrayBuffer());
    if (datos.byteLength > maxBytes) return null;
    if (convertir) {
      const jpeg = await webpAJpeg(datos, webp.hasta - Date.now());
      if (!jpeg || jpeg.byteLength > maxBytes) return null;
      datos = jpeg;
      tipo = "image/jpeg";
    }
    // Validate decoded dimensions without native modules: this helper is also
    // imported by Next metadata during ordinary page rendering on Workers.
    const dimensions = dimensionesDeFoto(datos);
    if (!dimensions || dimensions.width * dimensions.height > 4_000_000 || Math.max(dimensions.width, dimensions.height) > 4096) return null;
    // A JPEG or PNG keeps its original bytes and transparency; it is not recompressed.
    return `data:${tipo.split(";")[0]};base64,${Buffer.from(datos).toString("base64")}`;
  } catch {
    return null;
  }
}

/** Lo que se pide a cada servidor de fotos: a lo ancho de la tarjeta, en JPEG. `foco`: en qué parte del ancho (0-100) está lo importante,
 *  para que quede en el cuadrado central. */
export function fotoParaTarjeta(url?: string | null, foco = 50): string | null {
  if (!url) return null;
  if (/res\.cloudinary\.com\/.+\/upload\//.test(url)) return url.replace("/upload/", "/upload/f_jpg,q_80,w_1200,h_430,c_fill,g_auto/");
  if (url.startsWith("https://images.unsplash.com/")) return `${url.split("?")[0]}?w=1200&h=430&fit=crop&crop=focalpoint&fp-x=${foco / 100}${foco === 50 ? "&fp-y=0.55" : "&fp-y=0.3&fp-z=1.3"}&fm=jpg&q=75`;
  return url.startsWith("/") ? `${process.env.NEXT_PUBLIC_APP_URL || "https://contratacr.com"}${url}` : url;
}

export async function fotoDeTarjeta(url?: string | null, foco?: number): Promise<string | null> {
  const pedida = fotoParaTarjeta(url, foco);
  return pedida ? fotoLiviana(pedida, PESO_MAXIMO_DE_FOTO) : null;
}

/** Una foto que se muestra entera, sin recortar, con su proporción (ancho entre alto). */
export async function fotoEntera(url?: string | null): Promise<{ foto: string; proporcion: number } | null> {
  if (!url) return null;
  const foto = await fotoLiviana(url.replace(/(res\.cloudinary\.com\/.+\/upload\/)/, "$1f_jpg,q_82,w_800,h_640,c_fit/"), PESO_MAXIMO_DE_FOTO);
  const medidas = foto ? dimensionesDeFoto(new Uint8Array(Buffer.from(foto.slice(foto.indexOf(",") + 1), "base64"))) : null;
  return foto && medidas ? { foto, proporcion: medidas.width / medidas.height } : null;
}

/**
 * La foto propia de un negocio o de un anuncio, que puede estar en WebP (./foto-webp.ts). Con la conversión encendida pide la
 * de 1600, para tener 1200 reales, y si no se puede la de 800; todo en 6 s como máximo. Apagada, solo la de 800, como siempre.
 */
export async function fotoPropia(url800?: string | null, url1600?: string | null, pedir?: (url: string) => Promise<Response>): Promise<string | null> {
  const chica = fotoParaTarjeta(url800), grande = fotoParaTarjeta(url1600);
  if (!(await hayConversionDeFotos())) return chica ? fotoLiviana(chica, PESO_MAXIMO_DE_FOTO, undefined, pedir) : null;
  const webp = { hasta: Date.now() + 6000 };
  return (grande ? await fotoLiviana(grande, PESO_MAXIMO_DE_FOTO, webp, pedir) : null) ?? (chica && chica !== grande ? fotoLiviana(chica, PESO_MAXIMO_DE_FOTO, webp, pedir) : null);
}
