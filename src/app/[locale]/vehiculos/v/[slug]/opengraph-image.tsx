import { tarjetaDeAnuncio } from "@/lib/directory/foto-de-tarjeta";
import { OG_TAMANO, OG_TIPO } from "@/lib/seo/tarjeta-de-ficha";

export const size = OG_TAMANO;
export const contentType = OG_TIPO;
export const alt = "ContrataCR";
export const revalidate = 3600;

export default async function Image({ params }: { params: Promise<{ locale: string; slug: string }> }) {
  const { locale, slug } = await params;
  return tarjetaDeAnuncio(locale, "vehiculos", slug);
}
