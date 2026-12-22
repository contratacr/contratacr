/**
 * La imagen con la que se ve un enlace de ContrataCR al compartirlo (WhatsApp,
 * LinkedIn, Facebook, X): la tarjeta de 1200×630 con el símbolo de los dos azules
 * sobre blanco, la misma de la portada.
 *
 * Hace falta ponerla A MANO en cada página que defina su propio `openGraph` o
 * `twitter`: Next NO mezcla esos objetos con los del layout, los REEMPLAZA. Una
 * página que solo ponía `openGraph: { title, description }` perdía la imagen, y
 * sin imagen la red social cae al ícono del sitio —el símbolo con la R blanca,
 * que sobre el fondo blanco de la tarjeta no se ve—. Así salían /buscar y las
 * páginas por oficio, justo las que más se comparten.
 */
/** Dónde vive la imagen general: /<idioma>/opengraph-image, TAMBIÉN en español
 *  (el español no lleva prefijo en las direcciones, pero el archivo sí). */
export function rutaImagenSocial(locale: string) {
  const IDIOMAS = ["es", "en"];
  return `/${IDIOMAS.includes(locale) ? locale : IDIOMAS[0]}/opengraph-image?v=marca-20261122b`;
}

export function imagenSocial(locale: string) {
  const url = rutaImagenSocial(locale);
  return {
    openGraph: { images: [{ url, width: 1200, height: 630, alt: "ContrataCR" }] },
    twitter: { card: "summary_large_image" as const, images: [url] },
  };
}

/** La tarjeta propia de una sección, para páginas que se sirven por una
 *  reescritura y a las que Next no les enchufa el archivo de al lado (la
 *  búsqueda vive en /buscar pero se ve en /profesionales). */
export function imagenDeSeccion(locale: string, seccion: string) {
  const idioma = ["es", "en"].includes(locale) ? locale : "es";
  // A fresh URL makes social crawlers fetch the corrected centered thumbnail.
  const version = "?v=marca-20261122b";
  const url = `/${idioma}${seccion}/opengraph-image${version}`;
  return {
    openGraph: { images: [{ url, width: 1200, height: 630, alt: "ContrataCR" }] },
    twitter: { card: "summary_large_image" as const, images: [url] },
  };
}

/** openGraph y twitter completos de una pantalla del directorio (secciones, fichas, marcas): título, resumen y la tarjeta de la marca. */
export function tarjetaSocial(locale: string, title: string, description: string) {
  const social = imagenSocial(locale);
  return {
    openGraph: { title, description, type: "website" as const, siteName: "ContrataCR", ...social.openGraph },
    twitter: { title, description, ...social.twitter },
  };
}
