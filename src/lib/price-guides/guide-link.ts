import light from "./services.json";
import { categorySlug } from "@/lib/data/category-slug";
import { canonicalServiceId } from "@/lib/data/service-id-aliases";
import { money, unitLabel, type PriceUnit } from "./format";

// Light list written by build-price-guides.mjs: every service with a guide and its jobs with 5 or more sources. Screens that
// only link to a guide (search, profile, request form) load this and not the guides' data.
type TypicalPrice = { es: string; en: string; unit: PriceUnit; currency: "CRC" | "USD"; typical: number; count: number };
const LIGHT = light as Record<string, TypicalPrice[]>;
const idOf = (service: string | null | undefined) => (service ? canonicalServiceId(service) : "");

/** Address of the price guide of a service, or null when there is none. */
export function priceGuideHref(service: string | null | undefined): string | null {
  const id = idOf(service);
  return Object.hasOwn(LIGHT, id) ? `/guias-de-precios/${categorySlug(id)}` : null;
}

/** "Precio típico: ₡25.000 por trabajo · Destaqueo de una tubería", the first job with 5 or more sources; null when the service has none. */
export function typicalPriceText(service: string | null | undefined, locale: string): string | null {
  const id = idOf(service);
  const job = Object.hasOwn(LIGHT, id) ? LIGHT[id][0] : undefined;
  if (!job) return null;
  const en = locale === "en";
  return `${en ? "Typical price" : "Precio típico"}: ${money(job.typical, job.currency, en)} ${unitLabel(job.unit, en)} · ${job[en ? "en" : "es"]}`;
}
