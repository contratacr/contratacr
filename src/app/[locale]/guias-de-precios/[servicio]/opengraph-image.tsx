import { getTranslations } from "next-intl/server";
import { getCategoryLabel } from "@/lib/data/categories";
import { categoryImagePosition } from "@/lib/data/category-images";
import { ensureServerCategoryCatalog } from "@/lib/data/server-category-catalog";
import { priceGuideFromSlug } from "@/lib/price-guides/guides";
import { dibujarTarjeta } from "@/lib/seo/tarjeta";
import { OG_TAMANO, OG_TIPO, fotoDeTarjeta } from "@/lib/seo/tarjeta-de-ficha";
import { tarjetaDePantalla } from "@/lib/seo/tarjeta-de-seccion";
import { categoryPhoto } from "@/lib/visuals/section-visuals";

export const size = OG_TAMANO;
export const contentType = OG_TIPO;
export const alt = "ContrataCR";
export const revalidate = 86400;

export default async function Image({ params }: { params: Promise<{ locale: string; servicio: string }> }) {
  const [{ locale, servicio }] = await Promise.all([params, ensureServerCategoryCatalog()]);
  const guia = priceGuideFromSlug(servicio);
  if (!guia) return tarjetaDePantalla(locale, "guias-de-precios");
  const t = await getTranslations({ locale, namespace: "tarjetaSocial" });
  return dibujarTarjeta({ titulo: getCategoryLabel(guia.service, locale), detalle: t("guia"), foto: await fotoDeTarjeta(categoryPhoto(guia.service, 1200), parseInt(categoryImagePosition(guia.service), 10) || 50) });
}
