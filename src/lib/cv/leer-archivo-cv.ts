/**
 * LEER UN CV DESDE CUALQUIER ARCHIVO (14-dic-2026): PDF, Word (.docx) o una
 * foto. El PDF y el Word se leen con lib/cv/read-file; la foto, con el lector
 * de texto del propio dispositivo (lib/cv/leer-imagen: la imagen nunca sale del
 * teléfono). Lo leído pasa por la misma revisión por reglas (reviewCv), que solo
 * agrega datos y no inventa nada.
 */
import type { CvProfile } from "@/lib/cv/model";
import type { DatosSueltos } from "@/lib/cv/datos-sueltos";

export const ACEPTA_CV = ".pdf,.docx,application/pdf,application/vnd.openxmlformats-officedocument.wordprocessingml.document,image/png,image/jpeg,image/webp,image/heic,image/heif";

export class LecturaFallida extends Error {}

const TEXTOS: Record<string, [string, string]> = {
  format: ["Elija un PDF, un Word (.docx) o una foto.", "Choose a PDF, a Word file (.docx) or a photo."],
  size: ["El archivo está vacío o pesa demasiado (máximo 5 MB, o 10 MB si es foto).", "The file is empty or too large (5 MB max, or 10 MB for a photo)."],
  protected: ["El archivo tiene contraseña. Exporte una copia sin contraseña.", "The file is password-protected. Export an unprotected copy."],
  photo: ["No pudimos leer texto en la foto. Tómela de frente, con buena luz, o use el PDF.", "We couldn't read text in the photo. Take it straight on, in good light, or use the PDF."],
  unreadable: ["No pudimos leerlo. Use un PDF con texto seleccionable, un Word o una foto clara.", "We couldn't read it. Use a PDF with selectable text, a Word file or a clear photo."],
};

const fallo = (codigo: string, en: boolean) => new LecturaFallida((TEXTOS[codigo] ?? TEXTOS.unreadable)[en ? 1 : 0]);

/** El texto del archivo, tal como se leyó. */
export async function textoDelArchivo(archivo: File, en: boolean, alProgreso?: (avance: number) => void): Promise<string> {
  if (archivo.type.startsWith("image/")) {
    const { imagenValida, leerTextoDeImagen } = await import("@/lib/cv/leer-imagen");
    const valida = imagenValida(archivo);
    if (valida !== "ok") throw fallo(valida === "tipo" ? "format" : "size", en);
    let texto = "";
    try { texto = await leerTextoDeImagen(archivo, alProgreso); } catch { throw fallo("photo", en); }
    if (texto.replace(/\s+/g, "").length < 30) throw fallo("photo", en);
    return texto;
  }
  const { readCvFile, CvReadError } = await import("@/lib/cv/read-file");
  try {
    return await readCvFile(archivo);
  } catch (err) {
    throw fallo(err instanceof CvReadError ? err.code : "unreadable", en);
  }
}

/** Lo que dice un CV en texto, para sumarlo al documento. */
export async function leerTextoDeCv(texto: string): Promise<CvProfile & { sueltos: DatosSueltos }> {
  const [{ reviewCv }, { datosSueltosDeCv }] = await Promise.all([import("@/lib/cv/model"), import("@/lib/cv/datos-sueltos")]);
  return { ...reviewCv(texto).profile, sueltos: datosSueltosDeCv(texto) };
}

/** Lo que se pudo sacar del archivo: experiencia, estudios, habilidades y los datos sueltos. */
export async function leerArchivoDeCv(archivo: File, en: boolean, alProgreso?: (avance: number) => void): Promise<CvProfile & { sueltos: DatosSueltos }> {
  return leerTextoDeCv(await textoDelArchivo(archivo, en, alProgreso));
}
