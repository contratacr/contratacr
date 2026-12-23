import raw from "./data.json";
import { categorySlug, idDesdeDireccion } from "@/lib/data/category-slug";

// Price guides of services (/guias-de-precios). data.json is written by
// scripts/directory/service-prices/build-price-guides.mjs (the rule is in guide-rules.mjs); it is never edited by hand.
export type PriceSource = { name: string; url: string; type: "negocio" | "anuncio" | "guia" | "prensa"; low: number; high?: number; from?: boolean; tax: "incluido" | "mas_iva" | "no_indica" | "exento"; zone: string; published: string | null; readOn: string };
export type PriceUnit = "trabajo" | "visita" | "hora" | "m2" | "mes" | "sesion" | "equipo" | "unidad" | "tramite";
type JobBase = { id: string; es: string; en: string; unit: PriceUnit; currency: "CRC" | "USD"; count: number; sources: PriceSource[] };
export type PriceJob = JobBase & ({ level: "range"; low: number; typical: number; high: number } | { level: "reference" });
export type OfficialPrice = { es: string; en: string; low: number; unitEs: string; unitEn: string; sourceEs: string; sourceEn: string; url: string; validFrom: string };
export type PriceGuide = { service: string; jobs: PriceJob[]; official: OfficialPrice[] };

const DATA = raw as unknown as { updated: string; guides: PriceGuide[] };
export const PRICE_GUIDES_UPDATED = DATA.updated;
export const PRICE_GUIDES = DATA.guides;

export function priceGuide(service: string): PriceGuide | null {
  return PRICE_GUIDES.find((g) => g.service === service) ?? null;
}
export function priceGuideFromSlug(slug: string): PriceGuide | null {
  return priceGuide(idDesdeDireccion(slug));
}
export function priceGuidePath(service: string): string {
  return `/guias-de-precios/${categorySlug(service)}`;
}
export function hasRange(guide: PriceGuide): boolean {
  return guide.jobs.some((j) => j.level === "range");
}

/** "₡15 000" / "$1 200": digits grouped with a non-breaking space, so an amount never splits across lines. */
export function money(n: number, currency: "CRC" | "USD"): string {
  return `${currency === "USD" ? "$" : "₡"}${Math.round(n).toString().replace(/\B(?=(\d{3})+(?!\d))/g, "\u00a0")}`;
}
