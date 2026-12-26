import { dibujarTarjeta } from "@/lib/seo/tarjeta";
import { OG_TAMANO, OG_TIPO, fotoDeTarjeta } from "@/lib/seo/tarjeta-de-ficha";
import { claveDeTramo, rangoDePrefijo } from "@/lib/marketplace-url";
import { createAdminClient } from "@/lib/supabase/admin";
import { publicationFromCopy } from "@/lib/marketplace/d1/boards";
import { getTranslations } from "next-intl/server";
import { employmentTypeLabel, workplaceTypeLabel } from "@/lib/marketplace-copy";
import { formatJobSalary, type JobPost } from "@/lib/jobs";
import { embedEmpleadorCliente } from "@/lib/jobs/empleador-server";
import { categoryImagePosition, categoryImageUrl } from "@/lib/data/category-images";
import { quienPublica } from "@/lib/seo/quien-publica";

export const size = OG_TAMANO;
export const contentType = OG_TIPO;
export const alt = "ContrataCR";
export const revalidate = 3600;

type Fila = JobPost & Record<string, unknown>;
const COLUMNAS = "id, title, service_category_id, location_label, salary_min, salary_max, salary_period, currency, show_salary, employment_type, workplace_type, openings, professionals!job_posts_employer_id_fkey(business_name,profiles(full_name))";

async function cargar(tramo: string): Promise<Fila | null> {
  const clave = claveDeTramo(tramo);
  if (!clave.id && !clave.prefijo) return null;
  const copia = await publicationFromCopy("empleos", tramo, { shared: true });
  if (copia) return copia.row as unknown as Fila;
  const columnas: string = `${COLUMNAS}${await embedEmpleadorCliente()}`;
  let consulta = createAdminClient().from("job_posts").select(columnas).eq("status", "published");
  if (clave.id) consulta = consulta.eq("id", clave.id);
  else { const { desde, hasta } = rangoDePrefijo(clave.prefijo!); consulta = consulta.gte("id", desde).lte("id", hasta); }
  const { data } = await consulta.limit(1).maybeSingle();
  return (data as unknown as Fila | null) ?? null;
}

export default async function Image({ params }: { params: Promise<{ locale: string; id: string }> }) {
  const { locale, id } = await params;
  const t = await getTranslations({ locale, namespace: "tarjetaSocial" });
  const fila = await cargar(id);
  const lugar = locale === "en" && fila?.location_label?.trim() === "Todo Costa Rica" ? "All Costa Rica" : fila?.location_label;
  const suyo = String(fila?.service_category_id ?? ""), servicio = categoryImageUrl(suyo) ? suyo : "consultoria";
  return dibujarTarjeta({
    etiqueta: t("empleo"),
    titulo: fila?.title ?? t("empleoNoDisponible"),
    // La foto del servicio del empleo, la misma de todo el sitio; un puesto sin servicio (o sin su foto) lleva la de la sección Empleos.
    foto: fila ? await fotoDeTarjeta(categoryImageUrl(servicio), parseInt(categoryImagePosition(servicio), 10) || 50) : null,
    detalle: [quienPublica(fila), lugar].filter(Boolean).join(" · ") || null,
    // El salario solo si quien publicó decidió mostrarlo.
    precio: fila?.show_salary && (fila.salary_min || fila.salary_max) ? formatJobSalary(fila, locale) : null,
    datos: fila ? [employmentTypeLabel(fila.employment_type, locale), workplaceTypeLabel(fila.workplace_type, locale), fila.openings > 1 ? t("vacantes", { n: fila.openings }) : null] : [],
  });
}
