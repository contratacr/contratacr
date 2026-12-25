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

/** Same writing as every other price of the app: "₡15.000" in Spanish, "₡15,000" in English. */
export function money(n: number, currency: "CRC" | "USD", en: boolean): string {
  return `${currency === "USD" ? "$" : "₡"}${agruparMiles(n, en ? "," : ".")}`;
}
