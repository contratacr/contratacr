import { fotoDeServicio } from "./foto-de-servicio";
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

/** La foto de cada pantalla general: la de un servicio que la representa, la misma del sitio. Las demás van solo con la marca. */
const FOTO_DE_PANTALLA: Partial<Record<PantallaConImagen, string>> = {
  profesionales: "mecanica", empleos: "consultoria", promociones: "pintura", solicitudes: "plomeria", "publicar-solicitud": "remodelacion",
  cotizar: "contabilidad", "guias-de-precios": "construccion", categorias: "carpinteria", inmuebles: "bienes_raices", eventos: "dj_sonido",
};

/** Las que van en claro, para que no todo lo compartido se vea igual. */
const EN_CLARO: ReadonlySet<PantallaConImagen> = new Set(["empleos", "solicitudes", "publicar-solicitud", "asistente", "herramientas", "precios", "vehiculos", "ayuda", "como-funciona", "contratacr-pro"]);

export async function tarjetaDePantalla(locale: string, pantalla: PantallaConImagen) {
  const t = await getTranslations({ locale, namespace: "tarjetaSocial.pantallas" });
  return dibujarTarjeta({
    titulo: t(`${pantalla}.titulo`), detalle: t(`${pantalla}.detalle`),
    etiqueta: t.has(`${pantalla}.etiqueta`) ? t(`${pantalla}.etiqueta`) : null,
    foto: await fotoDeServicio(FOTO_DE_PANTALLA[pantalla]),
    tema: EN_CLARO.has(pantalla) ? "claro" : "marino",
  });
}

/** Una sección del directorio, con la misma foto que tiene en la portada; cualquier otra cosa, la imagen general. */
export async function tarjetaDeSeccion(locale: string, seccion: string) {
  if ((PANTALLAS_CON_IMAGEN as readonly string[]).includes(seccion)) return tarjetaDePantalla(locale, seccion as PantallaConImagen);
  const nombre = placeSection(seccion) ? SECTION_LABELS[seccion] : undefined;
  if (!nombre) return tarjetaDePantalla(locale, "marca");
  return dibujarTarjeta({ titulo: nombre[locale as "es" | "en"] ?? nombre.es, detalle: "Costa Rica", foto: await fotoDeTarjeta(sectionPhoto(seccion, 1200)) });
}
