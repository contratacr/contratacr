import services from "./services.json";
import { categorySlug } from "@/lib/data/category-slug";
import { canonicalServiceId } from "@/lib/data/service-id-aliases";

// Only the ids that have a guide (written by build-price-guides.mjs): screens that link to a guide do not load its data.
const WITH_GUIDE: ReadonlySet<string> = new Set(services as string[]);

/** Address of the price guide of a service, or null when there is none. */
export function priceGuideHref(service: string | null | undefined): string | null {
  const id = service ? canonicalServiceId(service) : "";
  return WITH_GUIDE.has(id) ? `/guias-de-precios/${categorySlug(id)}` : null;
}
