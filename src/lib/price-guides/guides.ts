import raw from "./data.json";
import summary from "./summary.json";
import { officialMinimumOver } from "./official-minimum.mjs";
import type { NoTypical, PriceUnit } from "./format";
import { money } from "./format";
export { money };
import { categorySlug, idDesdeDireccion } from "@/lib/data/category-slug";

// Price guides of services (/guias-de-precios). data.json is written by
// scripts/directory/service-prices/build-price-guides.mjs (the rule is in guide-rules.mjs); it is never edited by hand.
export type PriceSource = { name: string; url: string; type: "negocio" | "anuncio" | "guia" | "prensa"; low: number; high?: number; from?: boolean; tax: "incluido" | "mas_iva" | "no_indica" | "exento"; zone: string; published: string | null; readOn: string };
type JobBase = { id: string; es: string; en: string; unit: PriceUnit; currency: "CRC" | "USD"; /** Sources that count for the figures. */count: number; /** All the sources, when one area or author had more than half and not all of them count. */total?: number; /** All the sources are from this area. */area?: string; sources: PriceSource[] };
export type PriceJob = JobBase & ({ level: "range"; low: number; typical: number; high: number } | { level: "reference"; /** With 5 or more sources and no typical price. Absent: fewer than 5. */why?: NoTypical });
/** `kind`: a minimum ("minimo") or a set amount or band ("tarifa"). Always in colones, never part of a range. */
export type OfficialPrice = {
  kind: "minimo" | "tarifa"; high?: number; /** What it includes or leaves out. */ noteEs?: string; noteEn?: string; validTo?: string; readOn?: string; es: string; en: string; low: number; unitEs: string; unitEn: string; sourceEs: string; sourceEn: string; url: string; /** Only when the source says since when. */ validFrom?: string };
export type PriceGuide = { service: string; jobs: PriceJob[]; official: OfficialPrice[] };

const DATA = raw as unknown as { updated: string; guides: PriceGuide[] };
export const PRICE_GUIDES_UPDATED = DATA.updated;
export const PRICE_GUIDES = DATA.guides;

// Estimate of a job without a typical price, written by the same build (summarize in guide-rules.mjs).
const ESTIMATES = new Map(Object.values(summary as unknown as Record<string, { others: { id: string; low: number; high: number }[] }>).flatMap((g) => g.others).map((o) => [o.id, o]));
/** The two amounts shown as the estimated price of a job. */
export function estimate(job: PriceJob): { low: number; high: number } {
  const { low, high } = job.level === "range" ? job : ESTIMATES.get(job.id)!;
  return { low, high };
}
// Jobs whose estimate starts below the official minimum: only the official figure is shown for them.
const OVER = new Map(PRICE_GUIDES.flatMap((g) => g.jobs.flatMap((j) => { const o = officialMinimumOver(g.official, j, estimate(j).low); return o ? [[j.id, o] as const] : []; })));
/** The official minimum to show in place of the estimated price of a job, or undefined when the estimate is shown. */
export const officialInstead = (job: PriceJob): OfficialPrice | undefined => OVER.get(job.id);
/** The same, for who has the job by its name (the assistant). */
export function officialInsteadOf(service: string, jobName: string): OfficialPrice | undefined {
  const job = priceGuide(service)?.jobs.find((j) => j.es === jobName);
  return job && officialInstead(job);
}
/** "Mínimo oficial: ₡90.750 por hora". */
export function officialText(o: OfficialPrice, en: boolean): string {
  return `${en ? "Official minimum" : "Mínimo oficial"}: ${money(o.low, "CRC", en)} ${en ? o.unitEn : o.unitEs}`;
}
export function priceGuide(service: string): PriceGuide | null {
  return PRICE_GUIDES.find((g) => g.service === service) ?? null;
}
/** Guides that were public and have no prices left (docs/directory/guias-de-precios.md). One that comes back is shown again by itself. */
export const RETIRED_GUIDES: readonly string[] = ["camaras_seguridad", "cuidado_infantil", "maquillaje", "mecanica", "pintura", "tutorias", "veterinaria"];
export const priceGuideId = (slug: string): string => idDesdeDireccion(slug);
export function priceGuideFromSlug(slug: string): PriceGuide | null {
  return priceGuide(priceGuideId(slug));
}
export function priceGuidePath(service: string): string {
  return `/guias-de-precios/${categorySlug(service)}`;
}
/** The last time one of its own sources was read: reading another service does not make this guide newer. */
export function guideUpdated(guide: PriceGuide): string {
  return guide.jobs.flatMap((j) => j.sources.map((s) => s.readOn)).sort().at(-1) ?? PRICE_GUIDES_UPDATED;
}
export function hasRange(guide: PriceGuide): boolean {
  return guide.jobs.some((j) => j.level === "range");
}
