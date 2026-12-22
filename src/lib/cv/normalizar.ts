import type { CvDocumento } from "@/lib/cv/documento";

/** Un CV guardado, con todos sus campos en su forma: un dato que falte no puede romper el dibujo. */
export function normalizarCv(cv: Partial<CvDocumento> | undefined): CvDocumento | null {
  if (!cv || typeof cv !== "object" || typeof cv.nombre !== "string" || !cv.nombre.trim()) return null;
  const textos = ["titular", "ubicacion", "enlace", "resumen", "correo", "telefono"] as const;
  const listas = ["experiencia", "educacion", "habilidades", "idiomas", "certificaciones"] as const;
  const fijo = { ...cv } as Record<string, unknown>;
  for (const k of textos) if (typeof fijo[k] !== "string") fijo[k] = "";
  for (const k of listas) if (!Array.isArray(fijo[k])) fijo[k] = [];
  return { ...(fijo as unknown as CvDocumento), idioma: cv.idioma === "en" ? "en" : "es", sugeridas: [] };
}
