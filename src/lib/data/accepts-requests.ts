// SINGLE SOURCE OF TRUTH (owner 2026-12-09, Yelp model): guided requests ("Publicar solicitud", /solicitudes, the AI assistant's
// request creation and every "publique una solicitud" CTA) are only offered for categories where a provider PERFORMS A JOB for
// the client and can quote it (home, auto, events, care...). Walk-in businesses (restaurants, shops, pharmacies, fuel stations)
// are found in the directory, never requested.
//
// Rule: a category accepts requests unless it is (a) a business-only category of the old model (LEGACY_BUSINESS_CATEGORIES),
// (b) one of NON_REQUEST_EXTRA below, or (c) a directory place section slug (restaurantes, farmacias...).
// Borderline decisions:
//  - panaderia (the bakery shop) false; panaderias (cakes and pastries to order) true.
//  - veterinaria (clinic) false; peluqueria_canina, cuido_mascotas, transporte_mascotas true (a job for the client).
//  - optica_lentes (the shop) false; optometria (exam) true. Health professionals stay true: patient requests already exist.
//  - venta_equipo_medico_dental (pure retail) false; venta_sistemas_de_sonido (installation too) true.
//  - alquiler_vehiculos and alquiler_vacacional (rental by catalogue/booking) false; alquiler_mobiliario (quoted per event) true.
//  - lavado_vehiculos (drive-in car wash) false; detailing true. lavanderia (walk-in laundromat) false.
//  - floristeria (arrangements to order) true; catering, chef, agencia_viajes, operador_turistico true.
import { LEGACY_BUSINESS_CATEGORIES } from "@/lib/directory/service-business-sections";

const NON_REQUEST_EXTRA: ReadonlySet<string> = new Set([
  "venta_equipo_medico_dental",
  "alquiler_vehiculos",
  "alquiler_vacacional",
  "lavado_vehiculos",
  "lavanderia",
]);

/** Directory place sections (the walk-in businesses). Slugs as used in /restaurantes, /farmacias... */
export const NON_REQUEST_SECTIONS: ReadonlySet<string> = new Set([
  "restaurantes", "cafes", "supermercados", "pulperias", "ferreterias", "farmacias", "mercados-y-carnicerias", "tiendas",
  "centros-comerciales", "salud", "veterinarias", "belleza", "gimnasios", "gasolineras", "talleres", "parqueos", "lavacar",
  "transporte", "hospedaje", "atracciones", "tours", "bancos", "tramites", "educacion",
]);

const norm = (id: string) => id.trim().toLowerCase();

/** True when the value is a directory section slug ("restaurantes"), not a service category id. */
export function isDirectorySection(value: string | null | undefined): boolean {
  return !!value && NON_REQUEST_SECTIONS.has(norm(value).replace(/_/g, "-"));
}

/** Can a client publish a request for this category? Empty and unknown ids (custom categories, "otro") accept. */
export function acceptsRequests(categoryId: string | null | undefined): boolean {
  if (!categoryId) return true;
  const id = norm(categoryId);
  if (LEGACY_BUSINESS_CATEGORIES[id] || NON_REQUEST_EXTRA.has(id)) return false;
  return !isDirectorySection(id);
}

/** The directory section to send the client to instead of a request ("restaurantes_comida" -> "restaurantes"), or null. */
export function directorySectionFor(categoryId: string | null | undefined): string | null {
  if (!categoryId) return null;
  const id = norm(categoryId);
  if (LEGACY_BUSINESS_CATEGORIES[id]) return LEGACY_BUSINESS_CATEGORIES[id].section;
  if (isDirectorySection(id)) return id.replace(/_/g, "-");
  return null;
}

/** Short note for a refused category. `label` is its visible name (lower case works best). */
export function requestRefusalMessage(label: string, locale?: string): string {
  return locale === "en"
    ? `For ${label} and other businesses, find them in the directory.`
    : `Para ${label} y otros negocios, búsquelos en el directorio.`;
}
