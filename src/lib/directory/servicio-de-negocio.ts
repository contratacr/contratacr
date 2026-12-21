import { getAllCategories } from "@/lib/data/categories";
import { servicioSugerido } from "@/lib/data/sugerir-servicio";

/**
 * The service a business most likely offers, to PREFILL «Su servicio principal» in the professional registration
 * (owner test 2026-12-21: he typed / picked his business and was then asked for the service again). Only a suggestion:
 * the field stays editable («Puede cambiarlo») and is filled only while empty.
 *  1. The business name names a service (servicioSugerido: safe matches only, e.g. «Taller Mecánico El Rayo» → mecánica).
 *  2. Else the directory section, for the few sections that are one service (belleza, talleres, veterinarias, lavacar).
 * Anything else → null (nothing is prefilled: restaurants, stores, banks… are not a professional service).
 */
const POR_SECCION: Record<string, string> = {
  beauty: "belleza",
  auto_services: "mecanica",
  vet_pets: "veterinaria",
  car_wash: "lavado_vehiculos",
};

export function servicioParaNegocio(nombre: string, seccion?: string | null, locale?: string): string | null {
  const ids = new Set(getAllCategories().map((c) => c.id));
  const porNombre = nombre.trim() ? servicioSugerido(nombre, locale) : null;
  if (porNombre && ids.has(porNombre)) return porNombre;
  const porSeccion = seccion ? POR_SECCION[seccion] : undefined;
  return porSeccion && ids.has(porSeccion) ? porSeccion : null;
}
