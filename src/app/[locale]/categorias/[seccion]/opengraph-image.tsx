import { OG_TAMANO, OG_TIPO, tarjetaDeSeccion } from "@/lib/seo/tarjeta-de-seccion";

export const size = OG_TAMANO;
export const contentType = OG_TIPO;
export const alt = "ContrataCR";
export const revalidate = 86400;

// Las secciones del directorio (restaurantes, talleres…) y las pantallas sin carpeta propia de imagen: rutaDeImagenDeSeccion.
export default async function Image({ params }: { params: Promise<{ locale: string; seccion: string }> }) {
  const { locale, seccion } = await params;
  return tarjetaDeSeccion(locale, seccion);
}
