import resumen from '@/lib/price-guides/summary.json';
import {categorySlug} from '@/lib/data/category-slug';
import {canonicalServiceId} from '@/lib/data/service-id-aliases';

/** `priceGuideHref` read from the summary the route already carries: the light list of guide-link.ts is for the screens and would be a second copy here (round 138). */
export function priceGuideHref(service:string|null|undefined):string|null{
  const id=service?canonicalServiceId(service):'';
  return Object.hasOwn(resumen,id)?`/guias-de-precios/${categorySlug(id)}`:null;
}
