import { esServicioDelCatalogo, getCategoryLabel } from "@/lib/data/categories";
import { canonicalServiceId } from "@/lib/data/service-id-aliases";
import type { ProfessionalOffer } from "@/lib/offers";

/**
 * A promotion stores its service and coverage as text, in the language of whoever published it. These two show them in the
 * reader's language. Filters and searches keep using the stored text.
 */
export function etiquetaServicioDeOferta(offer: Pick<ProfessionalOffer, "service_category_id" | "service_label">, locale: string): string | null {
  const id = offer.service_category_id;
  if (offer.service_label && id && (esServicioDelCatalogo(id) || esServicioDelCatalogo(canonicalServiceId(id)))) return getCategoryLabel(id, locale);
  return offer.service_label;
}

export function lugarDeOferta(guardado: string | null | undefined, locale: string): string | null {
  const lugar = guardado?.trim();
  if (!lugar) return null;
  const en = locale === "en";
  if (/^(?:todo costa rica|all (?:of )?costa rica)$/i.test(lugar)) return en ? "All of Costa Rica" : "Todo Costa Rica";
  const provincia = /^(?:toda la provincia de|entire province of)\s+(.+)$/i.exec(lugar)?.[1];
  if (provincia) return en ? `Entire province of ${provincia}` : `Toda la provincia de ${provincia}`;
  return lugar;
}
