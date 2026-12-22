import { getAllCategories, getCategoryLabel, normalizeText } from "@/lib/data/categories";

/**
 * Text that IS the name of a service of the catalogue («Pintura», «Peluquería», typed in a shared or saved ?q= link) is
 * that service, the same as picking it in the search bar. Without this the text could name a business section first and
 * the page said «15 pintores» over a list of hardware stores (2026-12-22).
 */
export function withServiceFromText<T extends { categoria?: string; grupo?: string; q?: string }>(params: T): T {
  if (params.grupo || (params.categoria && params.categoria !== "todas")) return params;
  const text = normalizeText((params.q ?? "").trim());
  if (text.length < 3) return params;
  const service = getAllCategories().find((item) => [item.label, getCategoryLabel(item.id, "en")].some((label) => normalizeText(label) === text));
  return service ? { ...params, categoria: service.id, q: undefined } : params;
}
