import { agruparMiles } from "@/lib/pricing";

export type PriceUnit = "trabajo" | "visita" | "hora" | "m2" | "mes" | "sesion" | "equipo" | "unidad" | "tramite" | "noche" | "curso";
const UNIT: Record<PriceUnit, readonly [string, string]> = {
  trabajo: ["por trabajo", "per job"], visita: ["por visita", "per visit"], hora: ["por hora", "per hour"], m2: ["por m²", "per m²"],
  mes: ["por mes", "per month"], sesion: ["por sesión", "per session"], equipo: ["por equipo", "per unit"], unidad: ["por unidad", "each"], tramite: ["por trámite", "per procedure"], noche: ["por noche", "per night"], curso: ["por curso", "per course"],
};
export function unitLabel(unit: PriceUnit, en: boolean) { return UNIT[unit][en ? 1 : 0]; }

/** "24 de diciembre de 2026" / "December 24, 2026"; only month and year when the day is not known. */
export function dateLabel(date: string, en: boolean) {
  const full = date.length > 7;
  return new Date(`${full ? date : `${date}-01`}T12:00:00Z`).toLocaleDateString(en ? "en-US" : "es-CR", { ...(full ? { day: "numeric" } : {}), month: "long", year: "numeric", timeZone: "UTC" });
}
/** The high is three times the low or more: the sources charge for different amounts of work, and it is said next to the figures. */
export function variesALot(job: { low: number; high: number }) { return job.high >= job.low * 3; }
export const VARIES = ["Estos precios varían mucho: dependen de cuánto trabajo incluye cada uno.", "These prices vary a lot: they depend on how much work each one includes."] as const;

/** Why a job with 5 or more sources has no typical price (rule 4 of guide-rules.mjs). */
export type NoTypical = "one_site" | "one_area";
export function noTypicalText(why: NoTypical | undefined, en: boolean): string {
  if (why === "one_site") return en ? "Most of them come from the same site, so there is no typical price." : "La mayoría sale de un mismo sitio, así que no hay un precio típico.";
  if (why === "one_area") return en ? "They all come from one area, so there is no typical price." : "Todos son de una misma zona, así que no hay un precio típico.";
  return en ? "They are too few to give a typical price." : "Son muy pocos para dar un precio típico.";
}
/** "Uvita y Osa": the prices of a job are all from there, and it is said next to them. */
export function areaText(area: string, en: boolean): string {
  const name = area === "GAM" ? (en ? "the Greater Metropolitan Area" : "la GAM") : en ? area.replaceAll(" y ", " and ") : area;
  return en ? `All these prices are from ${name}; elsewhere they may differ.` : `Todos estos precios son de ${name}; en otras zonas pueden ser distintos.`;
}
/** `n` prices spread evenly along a sorted list, as examples (same rule as `spread` in guide-rules.mjs). */
export function examples<T>(list: readonly T[], n: number): T[] {
  return n >= list.length ? [...list] : Array.from({ length: n }, (_, i) => list[Math.floor(((i + 0.5) * list.length) / n)]);
}

/** Same writing as every other price of the app: "₡15.000" in Spanish, "₡15,000" in English. */
export function money(n: number, currency: "CRC" | "USD", en: boolean): string {
  return `${currency === "USD" ? "$" : "₡"}${agruparMiles(n, en ? "," : ".")}`;
}
