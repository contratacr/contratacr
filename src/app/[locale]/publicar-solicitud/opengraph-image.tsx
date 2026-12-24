import { OG_TAMANO, OG_TIPO, tarjetaDePantalla } from "@/lib/seo/tarjeta-de-seccion";

export const size = OG_TAMANO;
export const contentType = OG_TIPO;
export const alt = "ContrataCR";
export const revalidate = 86400;

export default async function Image({ params }: { params: Promise<{ locale: string }> }) {
  return tarjetaDePantalla((await params).locale, "publicar-solicitud");
}
