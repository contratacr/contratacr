"use client";

import { soloNavegador } from "@/lib/solo-navegador";
import type { ArchivoDeRespuesta } from "@/lib/asistente/types";

/**
 * Files the assistant hands over (ArchivoDeRespuesta): a private url of this site, or a generator that draws the PDF in the
 * browser with the code the section already uses. To add one: a line in GENERADORES, loaded only when it is needed.
 */
export type Generador = (datos: unknown, lang: "es" | "en") => Promise<Blob>;
export const GENERADORES: Record<string, () => Promise<Generador>> = {
  cotizacion: async () => (await (typeof window === "undefined" ? soloNavegador() : import("./pdf-cotizacion"))).pdfDeCotizacionGuardada,
};

export async function archivoComoFile(archivo: ArchivoDeRespuesta, lang: "es" | "en"): Promise<File> {
  let blob: Blob;
  if (archivo.generar) {
    const cargar = GENERADORES[archivo.generar.tipo];
    if (!cargar) throw new Error("generador");
    blob = await (await cargar())(archivo.generar.datos, lang);
  } else {
    // Only files of this same site: the address arrives in a reply.
    const url = new URL(archivo.url ?? "", window.location.origin);
    if (!archivo.url || url.origin !== window.location.origin) throw new Error("url");
    const res = await fetch(url, { credentials: "same-origin" });
    if (!res.ok) throw new Error("archivo");
    blob = await res.blob();
  }
  return new File([blob], archivo.name, { type: archivo.mime || blob.type });
}
