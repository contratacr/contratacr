import { getTranslations } from "next-intl/server";
import { placeTypeName } from "@/lib/directory/group-tree";
import { fotoDeNegocio } from "@/lib/directory/foto-de-tarjeta";
import { DIR_ENABLED, healthKindPublic } from "@/lib/directory/feature-flags";
import type { PublicPlace } from "@/lib/directory/types";
import { placeSlugSchema } from "@/lib/directory/schemas";
import { publicRpc } from "@/lib/edge-cache/public-rpc";
import { imagenGuardada } from "@/lib/seo/foto-webp";
import { dibujarTarjeta } from "@/lib/seo/tarjeta";
import { OG_TAMANO, OG_TIPO } from "@/lib/seo/tarjeta-de-ficha";
import { tarjetaDePantalla } from "@/lib/seo/tarjeta-de-seccion";

export const size = OG_TAMANO;
export const contentType = OG_TIPO;
export const alt = "ContrataCR";
export const revalidate = 3600;

// La ficha de un negocio y su menú: su nombre y, si el dibujante la puede leer, su foto real con el crédito que pida su licencia.
export default async function Image({ params }: { params: Promise<{ locale: string; slug: string }> }) {
  const { locale, slug } = await params;
  return imagenGuardada(`${locale}/negocios/${slug}`, () => dibujar(locale, slug));
}

async function dibujar(locale: string, slug: string) {
  const place = DIR_ENABLED && placeSlugSchema.safeParse(slug).success
    ? ((await publicRpc<PublicPlace>("dir_place_public", { p_slug: slug }, { freshSeconds: 300, maxStaleSeconds: 3600, maxErrorSeconds: 3600 }).catch(() => null))?.data ?? null) : null;
  if (!place || (place.vertical?.id === "health" && !healthKindPublic(place.attributes?.kind))) return tarjetaDePantalla(locale, "marca");
  const t = await getTranslations({ locale, namespace: "tarjetaSocial" }), { average, count } = place.rating;
  return dibujarTarjeta({
    titulo: place.name,
    detalle: [placeTypeName(place.vertical.id, place.attributes?.kind, locale === "en", place.vertical.nameEs, place.name), place.address.locality ?? place.address.adminArea1].filter(Boolean).join(" · "),
    datos: [average && count > 0 ? t("resenas", { rating: average.toFixed(1), count }) : null],
    ...(await fotoDeNegocio(place.media, locale)),
  });
}
