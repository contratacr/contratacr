import { categoryImagePosition, categoryImageUrl } from "@/lib/data/category-images";
import { canonicalServiceId } from "@/lib/data/service-id-aliases";
import { fotoDeTarjeta } from "./tarjeta-de-ficha";

/** La foto de un servicio, la misma de todo el sitio, centrada en lo que importa. Un identificador duplicado usa la de su servicio vigente. */
export async function fotoDeServicio(id: string | null | undefined, respaldo?: string): Promise<string | null> {
  const servicio = [id ? canonicalServiceId(id) : null, id, respaldo].find((uno) => uno && categoryImageUrl(uno));
  return servicio ? fotoDeTarjeta(categoryImageUrl(servicio), parseInt(categoryImagePosition(servicio), 10) || 50) : null;
}
