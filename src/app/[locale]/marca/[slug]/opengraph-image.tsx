import { getTranslations } from "next-intl/server";
import { DIR_ENABLED } from "@/lib/directory/feature-flags";
import type { PublicBrand } from "@/lib/directory/place-features";
import { placeSlugSchema } from "@/lib/directory/schemas";
import { publicRpc } from "@/lib/edge-cache/public-rpc";
import { dibujarTarjeta } from "@/lib/seo/tarjeta";
import { OG_TAMANO, OG_TIPO } from "@/lib/seo/tarjeta-de-ficha";
import { tarjetaDePantalla } from "@/lib/seo/tarjeta-de-seccion";

export const size = OG_TAMANO;
export const contentType = OG_TIPO;
export const alt = "ContrataCR";
export const revalidate = 86400;

export default async function Image({ params }: { params: Promise<{ locale: string; slug: string }> }) {
  const { locale, slug } = await params;
  const marca = DIR_ENABLED && placeSlugSchema.safeParse(slug).success
    ? (await publicRpc<PublicBrand | { mergedInto: string }>("dir_brand_public", { p_slug: slug }, { freshSeconds: 300, maxStaleSeconds: 3600, maxErrorSeconds: 3600 }).catch(() => null))?.data : null;
  if (!marca || "mergedInto" in marca) return tarjetaDePantalla(locale, "marca");
  const t = await getTranslations({ locale, namespace: "tarjetaSocial" });
  return dibujarTarjeta({ titulo: marca.name, detalle: t("marcaDetalle") });
}
