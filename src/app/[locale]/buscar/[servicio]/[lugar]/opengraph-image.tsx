import { getTranslations } from "next-intl/server";
import { getAllCategories, getCategoryLabel } from "@/lib/data/categories";
import { idDesdeDireccion } from "@/lib/data/category-slug";
import { getCantonById, getProvinceById } from "@/lib/data/cr-geography";
import { categoryImagePosition } from "@/lib/data/category-images";
import { ensureServerCategoryCatalog } from "@/lib/data/server-category-catalog";
import { dibujarTarjeta } from "@/lib/seo/tarjeta";
import { OG_TAMANO, OG_TIPO, fotoDeTarjeta } from "@/lib/seo/tarjeta-de-ficha";
import { categoryPhoto } from "@/lib/visuals/section-visuals";

export const size = OG_TAMANO;
export const contentType = OG_TIPO;
export const alt = "ContrataCR";
export const revalidate = 86400;

// Una búsqueda (rutaDeImagenDeBusqueda): el servicio en grande, con la foto que ese servicio tiene en el sitio, y el lugar.
export default async function Image({ params }: { params: Promise<{ locale: string; servicio: string; lugar: string }> }) {
  const [{ locale, servicio, lugar }] = await Promise.all([params, ensureServerCategoryCatalog()]);
  const id = idDesdeDireccion(servicio), existe = getAllCategories().some((c) => c.id === id);
  const canton = getCantonById(lugar), provincia = getProvinceById(canton?.provinceId ?? lugar);
  const t = await getTranslations({ locale, namespace: "tarjetaSocial.pantallas" });
  return dibujarTarjeta({
    titulo: existe ? getCategoryLabel(id, locale) : t("profesionales.titulo"),
    detalle: canton && canton.name !== provincia?.name ? [canton.name, provincia?.name].filter(Boolean).join(", ") : provincia?.name ?? "Costa Rica",
    foto: existe ? await fotoDeTarjeta(categoryPhoto(id, 1200), parseInt(categoryImagePosition(id), 10) || 50) : null,
  });
}
