import { categorySlug } from "@/lib/data/category-slug";

/**
 * La imagen con la que se ve un enlace al compartirlo (WhatsApp, Facebook, LinkedIn, X). Qué se dibuja: ./tarjeta.tsx.
 *
 * Hace falta ponerla A MANO en cada página que defina su propio `openGraph` o `twitter`: Next NO mezcla esos objetos con
 * los del layout, los REEMPLAZA. Una página que solo ponía `openGraph: { title, description }` perdía la imagen.
 *
 * Facebook y WhatsApp guardan la imagen por su dirección (developers.facebook.com/docs/sharing/webmasters/images): si
 * cambia el dibujo, hay que cambiar VERSION_DE_IMAGEN para que tomen la nueva.
 */
export const VERSION_DE_IMAGEN = "og-20261226c";
export const IMAGEN_ANCHO = 1200, IMAGEN_ALTO = 630;

const IDIOMAS = ["es", "en"];
/** La dirección de la imagen de una ruta. Siempre con idioma, TAMBIÉN en español: la página en español no lleva prefijo,
 *  pero la imagen sí. */
export function direccionDeImagen(locale: string, ruta = "") {
  return `/${IDIOMAS.includes(locale) ? locale : IDIOMAS[0]}${ruta === "/" ? "" : ruta}/opengraph-image?v=${VERSION_DE_IMAGEN}`;
}
export const rutaImagenSocial = (locale: string) => direccionDeImagen(locale);

/** Los campos de imagen de `openGraph` y `twitter`. `ruta` es la pantalla que dibuja la imagen ("" = la general). */
export function imagenSocial(locale: string, ruta = "", alt = "ContrataCR") {
  const url = direccionDeImagen(locale, ruta);
  return {
    openGraph: { images: [{ url, width: IMAGEN_ANCHO, height: IMAGEN_ALTO, alt }] },
    twitter: { card: "summary_large_image" as const, images: [{ url, alt }] },
  };
}

/** El título sin la marca: WhatsApp pide "the title of the content without any branding" y ya muestra contratacr.com. */
export const tituloSocial = (titulo: string) => titulo.replace(/\s+[|·-]\s+ContrataCR$/, "");

/** El resumen en 120 letras como mucho (WhatsApp muestra una o dos líneas): frases enteras; si no se puede, palabras enteras. */
export function resumenSocial(texto: string, maximo = 120) {
  const limpio = texto.replace(/\s+/gu, " ").trim();
  if (limpio.length <= maximo) return limpio;
  let frases = "";
  for (const frase of limpio.split(/(?<=[.!?])\s+/u)) {
    if (`${frases} ${frase}`.trim().length > maximo) break;
    frases = `${frases} ${frase}`.trim();
  }
  if (frases.length >= 40) return frases;
  const corte = limpio.slice(0, maximo - 1);
  return `${corte.slice(0, Math.max(corte.lastIndexOf(" "), 1)).replace(/[\s,;:·-]+$/u, "")}…`;
}

/** openGraph y twitter completos de una pantalla: título, resumen e imagen. `ruta`: quién dibuja la imagen. */
export function tarjetaSocial(locale: string, titulo: string, descripcion: string, ruta = "") {
  const title = tituloSocial(titulo), description = resumenSocial(descripcion), social = imagenSocial(locale, ruta, title);
  return {
    openGraph: { title, description, type: "website" as const, siteName: "ContrataCR", ...social.openGraph },
    twitter: { title, description, ...social.twitter },
  };
}

/** Una búsqueda: /buscar/<servicio o "todos">/<cantón, provincia o "cr">. Solo identificadores del catálogo, nunca texto escrito por la
 *  persona: con texto libre cualquiera haría una imagen de ContrataCR que dijera lo que quisiera. */
export function rutaDeImagenDeBusqueda({ servicio, provincia, canton }: { servicio?: string; provincia?: string; canton?: string }) {
  return servicio || provincia ? `/buscar/${servicio ? categorySlug(servicio) : "todos"}/${canton ?? provincia ?? "cr"}` : "/profesionales";
}

/** Una sección del directorio o una pantalla sin carpeta propia para su imagen (categorias/[seccion]/opengraph-image.tsx). */
export const rutaDeImagenDeSeccion = (seccion: string) => `/categorias/${seccion}`;
