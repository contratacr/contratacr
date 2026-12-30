/**
 * De lo que la persona escribe en una frase («Busco quien repare lavadora en Grecia») salen una PROPUESTA de servicio y de
 * cantón, con los mismos reconocedores del asistente y del buscador (sin modelo ni costo). Solo propone: la persona lo ve
 * marcado y lo puede cambiar. Ante la duda, nada: un nombre de lugar que está en varios cantones no elige ninguno.
 * Solo servidor (los reconocedores llegan hasta la base): los formularios lo piden a /api/asistente/frase.
 */
import { categoriaDe, lugarDudoso, lugarEnFrase, nucleo } from "@/lib/asistente/tools/buscar/entender";
import { acceptsRequests } from "@/lib/data/accepts-requests";
import { servicioDeUnaPalabra } from "@/lib/data/service-from-word";
import { canonicalServiceId } from "@/lib/data/service-id-aliases";
import { servicioSugerido } from "@/lib/data/sugerir-servicio";

export type DeUnaFrase = { categoryId: string; provinciaId: string; cantonId: string };

function servicioDe(frase: string, locale: "es" | "en"): string {
  const sirve = (id: string | null | undefined) => (id && acceptsRequests(id) ? id : "");
  const directo = sirve(categoriaDe(frase, locale)?.id) || sirve(servicioSugerido(frase, locale));
  if (directo) return directo;
  // Una sola palabra del oficio en la frase («seamstress», «costurera»): solo si todas apuntan al mismo servicio.
  const hallados = new Set(nucleo(frase).split(" ").map((palabra) => sirve(servicioDeUnaPalabra(palabra))).filter(Boolean).map(canonicalServiceId));
  return hallados.size === 1 ? [...hallados][0] : "";
}

export function leerFrase(texto: string, locale: "es" | "en"): DeUnaFrase {
  const frase = texto.trim();
  if (frase.length < 4) return { categoryId: "", provinciaId: "", cantonId: "" };
  const dudoso = lugarDudoso(frase);
  const lugar = dudoso ? dudoso.habitual : lugarEnFrase(frase)?.lugar ?? null;
  return { categoryId: servicioDe(frase, locale), provinciaId: lugar?.provinciaId ?? "", cantonId: lugar?.cantonId ?? "" };
}
