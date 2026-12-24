import { getTranslations } from "next-intl/server";
import { dibujarTarjeta } from "@/lib/seo/tarjeta";
import { OG_TAMANO, OG_TIPO, fotoDeTarjeta } from "@/lib/seo/tarjeta-de-ficha";
import { SECTION_LABELS } from "@/lib/directory/group-tree";
import { placeSection } from "@/lib/directory/place-verticals";
import { sectionPhoto } from "@/lib/visuals/section-visuals";

export { OG_TAMANO, OG_TIPO };

/** Pantallas del sitio con su propio texto en `tarjetaSocial.pantallas` (messages/es.json y en.json). */
export const PANTALLAS_CON_IMAGEN = [
  "marca", "profesionales", "empleos", "promociones", "solicitudes", "publicar-solicitud", "cotizar", "guias-de-precios", "categorias", "asistente",
  "herramientas", "eventos", "precios", "vehiculos", "inmuebles", "ayuda", "como-funciona", "contratacr-pro",
] as const;
export type PantallaConImagen = (typeof PANTALLAS_CON_IMAGEN)[number];

export async function tarjetaDePantalla(locale: string, pantalla: PantallaConImagen) {
  const t = await getTranslations({ locale, namespace: "tarjetaSocial.pantallas" });
  return dibujarTarjeta({ titulo: t(`${pantalla}.titulo`), detalle: t(`${pantalla}.detalle`) });
}

/** Una sección del directorio, con la misma foto que tiene en la portada; cualquier otra cosa, la imagen general. */
export async function tarjetaDeSeccion(locale: string, seccion: string) {
  if ((PANTALLAS_CON_IMAGEN as readonly string[]).includes(seccion)) return tarjetaDePantalla(locale, seccion as PantallaConImagen);
  const nombre = placeSection(seccion) ? SECTION_LABELS[seccion] : undefined;
  if (!nombre) return tarjetaDePantalla(locale, "marca");
  return dibujarTarjeta({ titulo: nombre[locale as "es" | "en"] ?? nombre.es, detalle: "Costa Rica", foto: await fotoDeTarjeta(sectionPhoto(seccion, 1200)) });
}
