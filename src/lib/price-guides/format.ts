import { agruparMiles } from "@/lib/pricing";

export type PriceUnit = "trabajo" | "visita" | "hora" | "m2" | "mes" | "sesion" | "equipo" | "unidad" | "tramite" | "noche" | "curso";
const UNIT: Record<PriceUnit, readonly [string, string]> = {
  trabajo: ["por trabajo", "per job"], visita: ["por visita", "per visit"], hora: ["por hora", "per hour"], m2: ["por m²", "per m²"],
  mes: ["por mes", "per month"], sesion: ["por sesión", "per session"], equipo: ["por equipo", "per unit"], unidad: ["por unidad", "each"], tramite: ["por trámite", "per procedure"], noche: ["por noche", "per night"], curso: ["por curso", "per course"],
};
export function unitLabel(unit: PriceUnit, en: boolean) { return UNIT[unit][en ? 1 : 0]; }

/** Same writing as every other price of the app: "₡15.000" in Spanish, "₡15,000" in English. */
export function money(n: number, currency: "CRC" | "USD", en: boolean): string {
  return `${currency === "USD" ? "$" : "₡"}${agruparMiles(n, en ? "," : ".")}`;
}
