import { getAllCategories, getCategoryLabel, normalizeText, resolveCategoryIntent, wordsOutsideCatalogue } from "@/lib/data/categories";
import { resolveLocation } from "@/lib/data/location-search";
import { stripSearchNoise } from "@/lib/directory/vertical-vocabulary";

/**
 * Text that IS the name of a service of the catalogue («Pintura», «Peluquería», typed in a shared or saved ?q= link) is
 * that service, the same as picking it in the search bar. Without this the text could name a business section first and
 * the page said «15 pintores» over a list of hardware stores (2026-12-22).
 */
export function withServiceFromText<T extends { categoria?: string; grupo?: string; q?: string }>(params: T): T {
  if (params.grupo || (params.categoria && params.categoria !== "todas")) return params;
  const text = normalizeText((params.q ?? "").trim());
  if (text.length < 3) return params;
  // Its id too: it is the name it had before («Plomería» is shown as «Fontanería» since migration 922) and people keep typing it.
  const service = getAllCategories().find((item) => [item.label, getCategoryLabel(item.id, "en"), item.id.replace(/_/g, " ")].some((label) => normalizeText(label) === text));
  return service ? { ...params, categoria: service.id, q: undefined } : params;
}

/** Words that only qualify a request («electricista barato»): they are not part of anybody's name. */
const QUALIFIERS = /^(?:barat[oa]s?|economic[oa]s?|urgentes?|urgencias?|buen[oa]?s?|mejor(?:es)?|confiables?|rapid[oa]s?|profesional(?:es)?|certificad[oa]s?|recomendad[oa]s?|disponibles?|cerca|cercan[oa]s?|hoy|ahora|horas?|domicilio|emergencias?|precios?|presupuestos?|cotizacion(?:es)?|peque[nñ][oa]s?|grandes?|nuev[oa]s?|complet[oa]s?|cheap|affordable|urgent|good|best|reliable|fast|professionals?|certified|recommended|available|near|nearby|today|now|hours?|emergency|prices?|quotes?|small|big|large|new|\d+)$/;

/** The typed text without a place name at its end («plomero Escazú» → «plomero»). */
function withoutFinalPlace(text: string): string {
  const words = text.split(" ");
  for (let n = Math.min(3, words.length - 1); n > 0; n--) {
    const place = words.slice(-n).join(" ");
    const found = resolveLocation(place);
    if (found && normalizeText(found.label) === place) return words.slice(0, -n).join(" ");
  }
  return text;
}

/** «Redes Bahía», «Pinturas Lanco»: a service word next to one that no service uses reads as somebody's name. */
export function readsAsOwnName(text: string): boolean {
  return wordsOutsideCatalogue(withoutFinalPlace(stripSearchNoise(text))).some((word) => !QUALIFIERS.test(word));
}

/** The service a typed text opens, or null when it has to be searched as text (a name: its category is still listed there). */
export function serviceForTypedText(text: string, locale?: string) {
  return readsAsOwnName(text) ? null : resolveCategoryIntent(text, locale);
}
