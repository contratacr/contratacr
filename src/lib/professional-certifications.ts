import type { Certification } from "@/components/professionals/professional-card";

/**
 * The certifications of a profile as the form expects them: every field is text. Some rows were stored with the year as a
 * number, and `year.trim()` then broke the whole save («e.year?.trim is not a function»).
 */
export function leerCertificaciones(valor: unknown): Certification[] {
  if (!Array.isArray(valor)) return [];
  return valor
    .filter((c): c is Record<string, unknown> => !!c && typeof c === "object")
    .map((c) => ({
      ...c,
      name: texto(c.name),
      institution: texto(c.institution) || undefined,
      year: texto(c.year) || undefined,
    }) as Certification);
}

function texto(valor: unknown): string {
  return typeof valor === "string" ? valor : typeof valor === "number" ? String(valor) : "";
}
