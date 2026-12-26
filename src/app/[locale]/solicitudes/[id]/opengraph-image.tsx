import { dibujarTarjeta } from "@/lib/seo/tarjeta";
import { OG_TAMANO, OG_TIPO } from "@/lib/seo/tarjeta-de-ficha";
import { cargarProyectosPublicos } from "@/lib/queries/proyectos-publicos";
import { idCoincide } from "@/lib/marketplace-url";
import { getCategoryLabel } from "@/lib/data/categories";
import { getCantonById, getProvinceById, nombreDeLugar } from "@/lib/data/cr-geography";
import { getTranslations } from "next-intl/server";
import { fotoDeServicio } from "@/lib/seo/foto-de-servicio";

export const size = OG_TAMANO;
export const contentType = OG_TIPO;
export const alt = "ContrataCR";
export const revalidate = 3600;

export default async function Image({ params }: { params: Promise<{ locale: string; id: string }> }) {
  const { locale, id } = await params;
  const t = await getTranslations({ locale, namespace: "tarjetaSocial" });
  const proyectos = await cargarProyectosPublicos();
  const proyecto = proyectos.find((p) => idCoincide(p.id, id));
  const categoria = proyecto?.category_id ? getCategoryLabel(proyecto.category_id, locale) : "";
  const lugar = nombreDeLugar(proyecto?.canton_id ? getCantonById(proyecto.canton_id) : undefined, proyecto?.provincia_id ? getProvinceById(proyecto.provincia_id) : undefined);
  return dibujarTarjeta({
    etiqueta: t("proyecto"),
    titulo: proyecto ? (proyecto.title ?? t("proyectoSinTitulo")) : t("proyectoNoDisponible"),
    detalle: proyecto ? [categoria, lugar].filter(Boolean).join(" · ") : null,
    // La foto del servicio, la misma de todo el sitio. Quien la pide nunca aparece aquí.
    foto: await fotoDeServicio(proyecto?.category_id),
    datos: proyecto?.answer_chips,
  });
}
