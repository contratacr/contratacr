import type { Carta } from "./documento";

/**
 * A letter the person already has (PDF, Word, photo or pasted text) into the four parts of ours (2026-12-26). Only moves text:
 * the header, the date, the greeting and the sign-off are left out because our letter writes its own; the body is kept whole.
 */
const SALUDO = /^(?:muy\s+)?(?:estimad[oa]s?|apreciad[oa]s?|respetad[oa]s?|distinguid[oa]s?|buen[oa]?s?\s+(?:d[ií]as?|tardes?|noches?)|hola\b|a\s+quien(?:es)?\s+(?:corresponda|interese)|señor(?:es|as?)?\b|(?:dear|hello|hi)\b|to\s+whom)[^.]{0,80}[:,]?\s*$/i;
const DESPEDIDA = /^(?:muy\s+)?(?:atentamente|cordialmente|respetuosamente|saludos(?:\s+cordiales)?|(?:reciba|le\s+env[ií]o|un)\s+(?:un\s+)?(?:cordial\s+)?saludos?|sincerely|(?:best|kind|warm)?\s*regards|yours\s+(?:truly|sincerely|faithfully)|respectfully)[^.]{0,40}[,.]?\s*$/i;
const ASUNTO = /^(?:asunto|ref(?:erencia)?|subject|re)\s*[.:]\s*(.+)$/i;
/** What each part of the editor takes. */
export const MAX_PARTE = 900;

type Partes = Pick<Carta, "apertura" | "porQueEncajo" | "porQueLaEmpresa" | "cierre" | "puesto" | "empresa"> & { asunto?: string };
/** «…al puesto de Cajera en Hotel Atenas S.A.»: only when the first sentence says it that plainly. */
const PUESTO = /(?:puesto|vacante|plaza|cargo) de ([^,;:.]{3,70}?)(?: en (?:la empresa )?(\p{Lu}[^,;:]{2,90}?))?(?=\.\s+\p{Lu}|\.?$)/u;
const POSITION = /for the ([^,;:.]{3,70}?) (?:position|job|role)(?: at (\p{Lu}[^,;:]{2,90}?))?(?=\.\s+\p{Lu}|\.?$)/u;

/** Paragraphs: a blank line, or a line that ends a sentence clearly before the right edge (a PDF has no blank lines). */
function parrafos(lineas: string[]): string[] {
  const largo = Math.max(...lineas.map((l) => l.length), 0);
  const salida: string[] = [];
  let actual: string[] = [];
  const cerrar = () => { if (actual.length) salida.push(actual.join(" ").replace(/\s+/g, " ").trim()); actual = []; };
  for (const [i, l] of lineas.entries()) {
    if (!l) { cerrar(); continue; }
    actual.push(l);
    if (largo >= 50 && /[.!?]$/.test(l)
      // Shorter, or the next word had room and still went down: that is a new paragraph.
      && (l.length < largo * 0.8 || (lineas[i + 1] && /^\p{Lu}/u.test(lineas[i + 1]) && l.length + 1 + lineas[i + 1].split(" ")[0].length < largo * 0.93))) cerrar();
  }
  cerrar();
  return salida.filter(Boolean);
}

/** Null: too short to be a letter, or too long for ours (nothing is cut in silence). */
export function cartaDesdeTexto(texto: string): Partes | "corta" | "larga" {
  let lineas = texto.replace(/\r/g, "").split("\n").map((l) => l.replace(/\s+/g, " ").trim());
  let asunto: string | undefined;
  lineas = lineas.filter((l) => { const m = ASUNTO.exec(l); if (m && !asunto) { asunto = m[1].trim().slice(0, 160); return false; } return true; });
  const saludo = lineas.findIndex((l) => SALUDO.test(l));
  if (saludo >= 0) lineas = lineas.slice(saludo + 1);
  let fin = -1;
  lineas.forEach((l, i) => { if (DESPEDIDA.test(l)) fin = i; });
  if (fin > 0) lineas = lineas.slice(0, fin);
  const cuerpo = parrafos(lineas);
  if (cuerpo.join(" ").length < 60) return "corta";

  const partes: string[] = cuerpo.length === 1 ? ["", cuerpo[0], "", ""]
    : cuerpo.length === 2 ? [cuerpo[0], cuerpo[1], "", ""]
      : cuerpo.length === 3 ? [cuerpo[0], cuerpo[1], "", cuerpo[2]]
        : [cuerpo[0], cuerpo.slice(1, -2).join("\n"), cuerpo[cuerpo.length - 2], cuerpo[cuerpo.length - 1]];
  if (partes.some((p) => p.length > MAX_PARTE)) return "larga";
  const [apertura, porQueEncajo, porQueLaEmpresa, cierre] = partes;
  // Without a plain mention the position stays empty: the one in the resume would be another job, under someone's own letter.
  const dicho = PUESTO.exec(apertura) ?? POSITION.exec(apertura);
  return { apertura, porQueEncajo, porQueLaEmpresa, cierre, puesto: dicho?.[1].trim() ?? "", empresa: (dicho?.[2]?.trim() ?? "").replace(/\b(\p{Lu}\.\p{Lu})$/u, "$1."), ...(asunto ? { asunto } : {}) };
}
